mod db;
mod metadata;
mod models;
mod scanner;
mod steamgriddb;

use models::{
    CalendarEvent, Game, GameCollection, GameRequirements, LocalizedGameMetadata, SteamDetails,
    SteamSearchResult, WishlistGame, WishlistGameFullDetails,
};
use rusqlite::Connection;
use serde::Serialize;
use serde_json::Value;
#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::{
    path::{Path, PathBuf},
    process::{Child, Command},
    sync::{
        Mutex, OnceLock,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, LogicalPosition, LogicalSize, Manager, State, WebviewBuilder, WebviewUrl,
    WindowEvent,
};
use tauri_plugin_dialog::DialogExt;
#[cfg(target_os = "windows")]
use webview2_com::Microsoft::Web::WebView2::Win32::ICoreWebView2Settings3;
#[cfg(target_os = "windows")]
use windows::core::Interface;

struct AppDatabase(Mutex<Connection>);
struct AppHttpClient(reqwest::Client);

static DATA_DIR: OnceLock<PathBuf> = OnceLock::new();
static HTTP_CLIENT: OnceLock<Result<reqwest::Client, String>> = OnceLock::new();
static ACTIVE_SESSIONS: Mutex<Vec<i64>> = Mutex::new(Vec::new());

/// Keeps one play time monitor for each game. A second launch of a game that
/// is already running does not start a new monitor.
struct SessionGuard(i64);

impl SessionGuard {
    fn acquire(game_id: i64) -> Option<Self> {
        let mut active = ACTIVE_SESSIONS.lock().ok()?;
        if active.contains(&game_id) {
            return None;
        }
        active.push(game_id);
        Some(Self(game_id))
    }
}

impl Drop for SessionGuard {
    fn drop(&mut self) {
        if let Ok(mut active) = ACTIVE_SESSIONS.lock() {
            active.retain(|id| *id != self.0);
        }
    }
}

pub(crate) const MAX_API_RESPONSE_BYTES: usize = 5 * 1024 * 1024;
pub(crate) const MAX_ARTWORK_BYTES: usize = 15 * 1024 * 1024;

#[macro_export]
macro_rules! debug_log {
    ($($argument:tt)*) => {{
        if cfg!(debug_assertions) {
            eprintln!($($argument)*);
        }
    }};
}

pub(crate) fn shared_http_client() -> Result<reqwest::Client, String> {
    HTTP_CLIENT
        .get_or_init(|| {
            reqwest::Client::builder()
                .connect_timeout(Duration::from_secs(3))
                .timeout(Duration::from_secs(6))
                .https_only(true)
                .user_agent(concat!("Ludex/", env!("CARGO_PKG_VERSION")))
                .redirect(reqwest::redirect::Policy::limited(5))
                .build()
                .map_err(|error| error.to_string())
        })
        .clone()
}

pub(crate) async fn bounded_response_bytes(
    mut response: reqwest::Response,
    max_bytes: usize,
) -> Result<Vec<u8>, String> {
    if response
        .content_length()
        .is_some_and(|length| length > max_bytes as u64)
    {
        return Err(format!(
            "Risposta HTTP oltre il limite di {} MB.",
            max_bytes / 1024 / 1024
        ));
    }
    let capacity = response
        .content_length()
        .unwrap_or_default()
        .min(max_bytes as u64) as usize;
    let mut bytes = Vec::with_capacity(capacity);
    while let Some(chunk) = response.chunk().await.map_err(|error| error.to_string())? {
        if bytes.len().saturating_add(chunk.len()) > max_bytes {
            return Err(format!(
                "Risposta HTTP oltre il limite di {} MB.",
                max_bytes / 1024 / 1024
            ));
        }
        bytes.extend_from_slice(&chunk);
    }
    Ok(bytes)
}

pub(crate) async fn bounded_response_json(response: reqwest::Response) -> Result<Value, String> {
    let bytes = bounded_response_bytes(response, MAX_API_RESPONSE_BYTES).await?;
    serde_json::from_slice(&bytes).map_err(|error| format!("JSON HTTP non valido: {error}"))
}

fn validate_http_url(value: &str) -> Result<reqwest::Url, String> {
    if value.chars().any(char::is_control) {
        return Err("L'URL contiene caratteri di controllo non consentiti.".into());
    }
    let parsed = reqwest::Url::parse(value).map_err(|error| error.to_string())?;
    if !matches!(parsed.scheme(), "http" | "https")
        || parsed.host_str().is_none()
        || !parsed.username().is_empty()
        || parsed.password().is_some()
    {
        return Err("Sono consentiti solo URL HTTP o HTTPS validi.".into());
    }
    Ok(parsed)
}

#[derive(Debug, Clone)]
struct SteamWishlistMetadata {
    app_id: i64,
    title: String,
    description: Option<String>,
    genres: Vec<String>,
    release_text: Option<String>,
    release_iso: Option<String>,
    coming_soon: bool,
    price_cents: Option<i64>,
    initial_price_cents: Option<i64>,
    discount_percent: i64,
    price_formatted: Option<String>,
    currency: String,
    header_image: Option<String>,
    background_image: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct HltbTimes {
    main: Option<f64>,
    extra: Option<f64>,
    completionist: Option<f64>,
}

fn seconds_to_hours(value: &Value) -> Option<f64> {
    let seconds = value.as_f64()?;
    (seconds > 0.0).then(|| (seconds / 3600.0 * 2.0).round() / 2.0)
}

#[tauri::command]
async fn get_game_hltb(
    game_id: i64,
    state: State<'_, AppDatabase>,
) -> Result<Option<HltbTimes>, String> {
    let (title, cached, cached_at) = {
        let db = state.0.lock().map_err(|error| error.to_string())?;
        let title: String = db
            .query_row("SELECT title FROM games WHERE id=?1", [game_id], |row| {
                row.get(0)
            })
            .map_err(|_| "Gioco non trovato".to_owned())?;
        let cached: (Option<f64>, Option<f64>, Option<f64>, i64) = db.query_row(
            "SELECT hltb_main,hltb_extra,hltb_completionist,hltb_updated_at FROM games WHERE id=?1",
            [game_id], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        ).map_err(|error| error.to_string())?;
        (title, cached, cached.3)
    };
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_secs() as i64)
        .unwrap_or_default();
    if cached_at > 0 && now.saturating_sub(cached_at) < 30 * 24 * 60 * 60 {
        return Ok(
            (cached.0.is_some() || cached.1.is_some() || cached.2.is_some()).then_some(HltbTimes {
                main: cached.0,
                extra: cached.1,
                completionist: cached.2,
            }),
        );
    }
    let client = match shared_http_client() {
        Ok(client) => client,
        Err(_) => return Ok(None),
    };
    let request_body = serde_json::json!({
        "searchType": "games", "searchTerms": title.split_whitespace().collect::<Vec<_>>(),
        "searchPage": 1, "size": 20,
        "searchOptions": { "games": { "userId": 0, "platform": "", "sortCategory": "popular",
            "rangeCategory": "main", "rangeTime": { "min": null, "max": null },
            "gameplay": { "perspective": "", "flow": "", "genre": "" },
            "year": "", "modifier": "" }, "users": { "sortCategory": "postcount" },
            "lists": { "sortCategory": "follows" }, "filter": "", "sort": 0, "randomizer": 0 },
        "useCache": true
    });
    let mut value = None;
    for attempt in 0..2 {
        let timestamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|duration| duration.as_millis())
            .unwrap_or_default();
        let token_response = client
            .get(format!(
                "https://howlongtobeat.com/api/search/site/init?t={timestamp}"
            ))
            .timeout(Duration::from_secs(15))
            .header("referer", "https://howlongtobeat.com/")
            .send()
            .await;
        let Ok(token_response) = token_response else {
            return Ok(None);
        };
        if !token_response.status().is_success() {
            return Ok(None);
        }
        let Ok(token_data) = bounded_response_json(token_response).await else {
            return Ok(None);
        };
        let Some(token) = token_data
            .get("token")
            .and_then(Value::as_str)
            .filter(|token| !token.is_empty())
        else {
            return Ok(None);
        };
        let response = client
            .post("https://howlongtobeat.com/api/search/site")
            .header("origin", "https://howlongtobeat.com")
            .header("referer", "https://howlongtobeat.com/")
            .header("content-type", "application/json")
            .header("x-auth-token", token)
            .json(&request_body)
            .timeout(Duration::from_secs(15))
            .send()
            .await;
        let Ok(response) = response else {
            return Ok(None);
        };
        if response.status() == reqwest::StatusCode::FORBIDDEN && attempt == 0 {
            continue;
        }
        if !response.status().is_success() {
            return Ok(None);
        }
        let Ok(response_value) = bounded_response_json(response).await else {
            return Ok(None);
        };
        value = Some(response_value);
        break;
    }
    let Some(value) = value else {
        return Ok(None);
    };
    let wanted = normalize_game_title(&title);
    let item = value
        .get("data")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .find(|item| {
            item.get("game_name")
                .and_then(Value::as_str)
                .is_some_and(|name| normalize_game_title(name) == wanted)
        });
    let times = item.and_then(|item| {
        let times = HltbTimes {
            main: item.get("comp_main").and_then(seconds_to_hours),
            extra: item.get("comp_plus").and_then(seconds_to_hours),
            completionist: item.get("comp_100").and_then(seconds_to_hours),
        };
        (times.main.is_some() || times.extra.is_some() || times.completionist.is_some())
            .then_some(times)
    });
    if let Some(times) = &times {
        let db = state.0.lock().map_err(|error| error.to_string())?;
        db.execute("UPDATE games SET hltb_main=?1,hltb_extra=?2,hltb_completionist=?3,hltb_updated_at=?4 WHERE id=?5",
            rusqlite::params![times.main,times.extra,times.completionist,now,game_id]).map_err(|error| error.to_string())?;
    }
    Ok(times)
}

fn normalize_game_title(value: &str) -> String {
    value
        .chars()
        .flat_map(char::to_lowercase)
        .filter(|character| character.is_alphanumeric())
        .collect()
}

const EPIC_SECURITY_SCRIPT: &str = r#"(() => {
  const isEditable = target => target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target?.isContentEditable;
  const blockContext = event => { event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation(); };
  window.addEventListener('contextmenu', blockContext, true);
  window.addEventListener('wheel', event => { if (event.ctrlKey) event.preventDefault(); }, { passive: false, capture: true });
  window.addEventListener('keydown', event => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const ctrl = event.ctrlKey || event.metaKey;
    const alt = event.altKey;
    const shift = event.shiftKey;
    if (isEditable(event.target)) {
      const standardEdit = !alt && (['Backspace', 'Tab', 'Enter', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(key) || (ctrl && !shift && ['c', 'v', 'x', 'a', 'z'].includes(key)));
      if (standardEdit) return;
    }
    const functionKey = ['F1', 'F3', 'F5', 'F6', 'F7', 'F11', 'F12'].includes(key);
    const altNavigation = alt && ['ArrowLeft', 'ArrowRight', 'Home', 'F4'].includes(key);
    const browserCombo = ctrl && ['s', 'p', 'o', 'w', 'n', 't', 'l', 'h', 'j', 'd', 'e', 'k', 'r', 'u', '+', '=', '-', '0'].includes(key);
    const devtoolsCombo = ctrl && shift && ['i', 'j', 'c', 'k', 'n', 't', 'r'].includes(key);
    if (functionKey || altNavigation || browserCombo || devtoolsCombo) {
      event.preventDefault(); event.stopPropagation(); event.stopImmediatePropagation();
    }
  }, true);
  const blockExternalDrop = event => { event.preventDefault(); event.stopPropagation(); };
  window.addEventListener('dragover', blockExternalDrop, true);
  window.addEventListener('drop', blockExternalDrop, true);
})();"#;

#[cfg(target_os = "windows")]
fn harden_webview(webview: &tauri::Webview) {
    let result = webview.with_webview(|platform_webview| unsafe {
        let Ok(core_webview) = platform_webview.controller().CoreWebView2() else {
            return;
        };
        let Ok(settings) = core_webview.Settings() else {
            return;
        };
        let _ = settings.SetAreDefaultContextMenusEnabled(false);
        let _ = settings.SetAreDevToolsEnabled(false);
        let _ = settings.SetIsStatusBarEnabled(false);
        let _ = settings.SetIsZoomControlEnabled(false);
        if let Ok(settings3) = settings.cast::<ICoreWebView2Settings3>() {
            let _ = settings3.SetAreBrowserAcceleratorKeysEnabled(false);
        }
    });
    if let Err(error) = result {
        crate::debug_log!("WebView2 hardening non riuscito: {error}");
    }
}

#[cfg(not(target_os = "windows"))]
fn harden_webview(_webview: &tauri::Webview) {}

fn bounds_changed(previous: Option<(f64, f64, f64, f64)>, next: (f64, f64, f64, f64)) -> bool {
    previous.is_none_or(|old| {
        (old.0 - next.0).abs() >= 1.0
            || (old.1 - next.1).abs() >= 1.0
            || (old.2 - next.2).abs() >= 1.0
            || (old.3 - next.3).abs() >= 1.0
    })
}

struct EpicWebviewState {
    should_be_visible: AtomicBool,
    last_bounds: Mutex<Option<(f64, f64, f64, f64)>>,
}

impl Default for EpicWebviewState {
    fn default() -> Self {
        Self {
            should_be_visible: AtomicBool::new(false),
            last_bounds: Mutex::new(None),
        }
    }
}

fn data_dir() -> PathBuf {
    std::env::var_os("GAME_LAUNCHER_DATA_DIR")
        .map(PathBuf::from)
        .or_else(|| DATA_DIR.get().cloned())
        .or_else(|| {
            directories::ProjectDirs::from("com", "GameLibrary", "GameLauncher")
                .map(|d| d.data_local_dir().to_path_buf())
        })
        .unwrap_or_else(|| std::env::temp_dir().join("GameLauncher"))
}

fn artwork_dir() -> PathBuf {
    data_dir().join("artwork")
}

fn copy_missing_data(source: &Path, destination: &Path) -> std::io::Result<()> {
    if !source.is_dir() {
        return Ok(());
    }
    std::fs::create_dir_all(destination)?;
    let destination_has_database = destination
        .join("library.sqlite3")
        .metadata()
        .is_ok_and(|metadata| metadata.is_file() && metadata.len() > 0);
    for entry in std::fs::read_dir(source)? {
        let entry = entry?;
        let source_path = entry.path();
        let target_path = destination.join(entry.file_name());
        let file_type = entry.file_type()?;
        if file_type.is_dir() {
            copy_missing_data(&source_path, &target_path)?;
        } else if file_type.is_file() {
            let file_name = entry.file_name();
            let file_name = file_name.to_string_lossy();
            let database_file = matches!(
                file_name.as_ref(),
                "library.sqlite3" | "library.sqlite3-wal" | "library.sqlite3-shm"
            );
            if destination_has_database && database_file {
                continue;
            }
            let source_size = entry.metadata()?.len();
            let should_copy = match std::fs::symlink_metadata(&target_path) {
                Ok(metadata) if metadata.file_type().is_symlink() => {
                    std::fs::remove_file(&target_path)?;
                    true
                }
                Ok(metadata) => metadata.is_file() && metadata.len() == 0 && source_size > 0,
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => true,
                Err(error) => return Err(error),
            };
            if !should_copy {
                continue;
            }
            if let Some(parent) = target_path.parent() {
                std::fs::create_dir_all(parent)?;
            }
            std::fs::copy(source_path, target_path)?;
        }
    }
    Ok(())
}

fn initialize_data_dir(app: &AppHandle) -> Result<Option<PathBuf>, String> {
    let override_dir = std::env::var_os("GAME_LAUNCHER_DATA_DIR").map(PathBuf::from);
    let destination = match override_dir.as_ref() {
        Some(path) => path.clone(),
        None => app
            .path()
            .app_data_dir()
            .map_err(|error| error.to_string())?,
    };
    std::fs::create_dir_all(&destination).map_err(|error| error.to_string())?;

    let mut migrated_from = None;
    let migration_marker = destination.join(".legacy-local-data-migrated-v1");
    if override_dir.is_none()
        && !migration_marker.is_file()
        && let Some(legacy) = directories::ProjectDirs::from("com", "GameLibrary", "GameLauncher")
            .map(|dirs| dirs.data_local_dir().to_path_buf())
            .filter(|path| path != &destination && path.is_dir())
    {
        copy_missing_data(&legacy, &destination).map_err(|error| {
            format!("Migrazione non distruttiva dei dati esistenti non riuscita: {error}")
        })?;
        migrated_from = Some(legacy);
    }

    DATA_DIR
        .set(destination)
        .map_err(|_| "Directory dati già inizializzata.".to_owned())?;
    Ok(migrated_from)
}

pub(crate) fn validate_artwork_stem(stem: &Path) -> Result<(), String> {
    let root = artwork_dir();
    std::fs::create_dir_all(&root).map_err(|error| error.to_string())?;
    let canonical_root = root.canonicalize().map_err(|error| error.to_string())?;
    let canonical_data = data_dir()
        .canonicalize()
        .map_err(|error| error.to_string())?;
    if canonical_root == canonical_data || !canonical_root.starts_with(&canonical_data) {
        return Err("Directory artwork non valida.".into());
    }
    let parent = stem
        .parent()
        .ok_or("Percorso artwork senza cartella genitore.")?;
    let canonical_parent = parent.canonicalize().map_err(|error| error.to_string())?;
    if canonical_parent != canonical_root && !canonical_parent.starts_with(&canonical_root) {
        return Err("Il percorso artwork esce dalla directory consentita.".into());
    }
    if stem.file_name().is_none() {
        return Err("Nome file artwork non valido.".into());
    }
    Ok(())
}

fn validate_artwork_file(path: &Path) -> Result<PathBuf, String> {
    let canonical_root = artwork_dir()
        .canonicalize()
        .map_err(|error| error.to_string())?;
    let canonical = path.canonicalize().map_err(|error| error.to_string())?;
    let extension = canonical
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if !canonical.starts_with(&canonical_root)
        || !canonical.is_file()
        || !matches!(extension.as_str(), "png" | "jpg" | "jpeg" | "webp")
        || canonical
            .metadata()
            .map_err(|error| error.to_string())?
            .len()
            > MAX_ARTWORK_BYTES as u64
    {
        return Err(
            "Il file deve essere un'immagine PNG, JPG o WebP valida nella cartella artwork.".into(),
        );
    }
    Ok(canonical)
}

pub(crate) async fn write_artwork_bytes(path: &Path, bytes: &[u8]) -> Result<String, String> {
    if bytes.is_empty() || bytes.len() > MAX_ARTWORK_BYTES {
        return Err("Dimensione artwork non valida.".into());
    }
    let extension = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if !matches!(extension.as_str(), "png" | "jpg" | "jpeg" | "webp") {
        return Err("Estensione artwork non consentita.".into());
    }
    let stem = path.with_extension("");
    validate_artwork_stem(&stem)?;
    if std::fs::symlink_metadata(path).is_ok() {
        tokio::fs::remove_file(path)
            .await
            .map_err(|error| error.to_string())?;
    }
    tokio::fs::write(path, bytes)
        .await
        .map_err(|error| error.to_string())?;
    let canonical = validate_artwork_file(path)?;
    Ok(normalized_display_path(&canonical))
}

fn copy_custom_artwork(source: &Path, game_id: i64, asset_type: &str) -> Result<String, String> {
    if !matches!(asset_type, "cover" | "hero" | "logo" | "icon") || !source.is_file() {
        return Err("File o tipo di immagine non valido.".into());
    }
    let extension = source
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_ascii_lowercase();
    if !matches!(extension.as_str(), "png" | "jpg" | "jpeg" | "webp") {
        return Err("Sono consentite solo immagini PNG, JPG e WebP.".into());
    }
    if source.metadata().map_err(|error| error.to_string())?.len() > MAX_ARTWORK_BYTES as u64 {
        return Err("L'immagine supera il limite di 15 MB.".into());
    }
    let stem = artwork_dir().join(format!("game_{game_id}_custom_{asset_type}"));
    validate_artwork_stem(&stem)?;
    let target = stem.with_extension(&extension);
    let source_canonical = source.canonicalize().map_err(|error| error.to_string())?;
    if std::fs::symlink_metadata(&target).is_ok_and(|metadata| metadata.file_type().is_file())
        && target
            .canonicalize()
            .is_ok_and(|target_path| target_path == source_canonical)
    {
        return validate_artwork_file(&target).map(|path| normalized_display_path(&path));
    }
    if std::fs::symlink_metadata(&target).is_ok() {
        std::fs::remove_file(&target).map_err(|error| error.to_string())?;
    }
    std::fs::copy(source, &target)
        .map_err(|error| format!("Impossibile copiare l'immagine: {error}"))?;
    Ok(normalized_display_path(&validate_artwork_file(&target)?))
}

fn normalized_display_path(path: &Path) -> String {
    let value = path.to_string_lossy();
    value.strip_prefix(r"\\?\").unwrap_or(&value).to_owned()
}

fn downloads_dir() -> Option<PathBuf> {
    directories::UserDirs::new()
        .and_then(|user| user.download_dir().map(Path::to_path_buf))
        .or_else(|| {
            std::env::var_os("USERPROFILE").map(|profile| PathBuf::from(profile).join("Downloads"))
        })
}

fn import_custom_covers(db: &Connection) -> Result<(), String> {
    let Some(downloads) = downloads_dir() else {
        return Ok(());
    };
    import_custom_covers_from(db, &downloads, &artwork_dir())
}

fn import_custom_covers_from(
    db: &Connection,
    downloads: &Path,
    destination_dir: &Path,
) -> Result<(), String> {
    const COVER_MAP: [(&str, &str, &str); 3] = [
        (
            "Professor_Layton_and_the_New_World_of_Steam_cover.jpg",
            "professor layton",
            "professor_layton_custom_cover.jpg",
        ),
        (
            "Final_Fantasy_Resonance_cover.jpg",
            "final fantasy resonance",
            "final_fantasy_resonance_custom_cover.jpg",
        ),
        (
            "Potato_Please_cover.jpg",
            "potato please",
            "potato_please_custom_cover.jpg",
        ),
    ];
    std::fs::create_dir_all(destination_dir).map_err(|error| error.to_string())?;

    for (source_name, title_fragment, destination_name) in COVER_MAP {
        let source = downloads.join(source_name);
        if !source.is_file() {
            continue;
        }
        let destination = destination_dir.join(destination_name);
        std::fs::copy(&source, &destination).map_err(|error| {
            format!("Impossibile importare {source_name} nella libreria: {error}")
        })?;
        let path = normalized_display_path(&destination);
        db::set_custom_cover(db, title_fragment, &path).map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn get_games(state: State<'_, AppDatabase>) -> Result<Vec<Game>, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db::list(&db).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_settings(state: State<'_, AppDatabase>) -> Result<Value, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db::settings(&db).map_err(|e| e.to_string())
}

#[tauri::command]
fn tray_open_view(app: AppHandle, view: String) -> Result<(), String> {
    if !matches!(view.as_str(), "home" | "library" | "settings") {
        return Err("Destinazione tray non valida".into());
    }
    if let Some(epic) = app.get_webview("epic-store") {
        let _ = epic.hide();
    }
    app.emit("tray-navigate", view)
        .map_err(|error| error.to_string())?;
    if let Some(window) = app.get_webview_window("main") {
        window.show().map_err(|error| error.to_string())?;
        window.set_focus().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn tray_quit_app(app: AppHandle) {
    app.exit(0);
}

const UPDATE_MANIFEST_URL: &str = "https://ludex-bev.pages.dev/update/manifest.json";

#[tauri::command]
async fn check_update() -> Result<Option<serde_json::Value>, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(12))
        .build()
        .map_err(|error| error.to_string())?;
    let response = client
        .get(UPDATE_MANIFEST_URL)
        .send()
        .await
        .map_err(|error| format!("Controllo aggiornamenti non riuscito: {error}"))?;
    if !response.status().is_success() {
        return Err(format!("Il server ha risposto {}", response.status()));
    }
    let text = response.text().await.map_err(|error| error.to_string())?;
    let manifest: serde_json::Value =
        serde_json::from_str(&text).map_err(|error| error.to_string())?;
    let remote = manifest
        .get("version")
        .and_then(|value| value.as_str())
        .unwrap_or_default()
        .trim_start_matches('v');
    if remote.is_empty() || !is_newer_version(remote, env!("CARGO_PKG_VERSION")) {
        Ok(None)
    } else {
        Ok(Some(manifest))
    }
}

fn parse_version(value: &str) -> Option<(u64, u64, u64)> {
    let trimmed = value.trim().trim_start_matches(['v', 'V']);
    let mut parts = trimmed.split('.');
    let major = parts.next()?.parse().ok()?;
    let minor = parts.next()?.parse().ok()?;
    let patch = parts
        .next()
        .unwrap_or("0")
        .split(['-', '+', ' '])
        .next()?
        .parse()
        .ok()?;
    Some((major, minor, patch))
}

fn is_newer_version(remote: &str, local: &str) -> bool {
    match (parse_version(remote), parse_version(local)) {
        (Some(remote), Some(local)) => remote > local,
        _ => false,
    }
}

const UPDATE_SETUP_URL: &str = "https://ludex-bev.pages.dev/download/Ludex-Setup.exe";

#[tauri::command]
async fn run_update_setup() -> Result<(), String> {
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let setup = Path::new(&local)
            .join("Programs")
            .join("Ludex")
            .join("Ludex-Setup.exe");
        if setup.is_file() {
            return Command::new(&setup)
                .spawn()
                .map(|_| ())
                .map_err(|error| format!("Impossibile avviare il setup: {error}"));
        }
    }
    if let Ok(bytes) = download_update_setup(UPDATE_SETUP_URL).await {
        let folder = std::env::temp_dir().join("LudexSetup");
        let setup = folder.join("Ludex-Setup.exe");
        let saved = std::fs::create_dir_all(&folder)
            .and_then(|_| std::fs::write(&setup, bytes))
            .is_ok();
        if saved && Command::new(&setup).spawn().is_ok() {
            return Ok(());
        }
    }
    open_external_url(UPDATE_SETUP_URL.to_string())
}

async fn download_update_setup(url: &str) -> Result<Vec<u8>, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(120))
        .build()
        .map_err(|error| error.to_string())?;
    let response = client
        .get(url)
        .send()
        .await
        .map_err(|error| format!("Download del setup non riuscito: {error}"))?;
    if !response.status().is_success() {
        return Err(format!("Il server ha risposto {}", response.status()));
    }
    response
        .bytes()
        .await
        .map(|bytes| bytes.to_vec())
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn open_external_url(url: String) -> Result<(), String> {
    validate_http_url(&url)?;

    #[cfg(windows)]
    let mut command = {
        let mut command = Command::new("rundll32");
        command.args(["url.dll,FileProtocolHandler", url.as_str()]);
        command.creation_flags(0x08000000);
        command
    };

    #[cfg(target_os = "macos")]
    let mut command = {
        let mut command = Command::new("open");
        command.arg(&url);
        command
    };

    #[cfg(all(unix, not(target_os = "macos")))]
    let mut command = {
        let mut command = Command::new("xdg-open");
        command.arg(&url);
        command
    };

    command
        .spawn()
        .map(|_| ())
        .map_err(|error| format!("Impossibile aprire il browser predefinito: {error}"))
}

fn validate_epic_bounds(x: f64, y: f64, width: f64, height: f64) -> Result<(), String> {
    if ![x, y, width, height].iter().all(|value| value.is_finite())
        || x < 0.0
        || y < 0.0
        || width < 50.0
        || height < 50.0
        || width > 10000.0
        || height > 10000.0
    {
        return Err("Dimensioni della WebView Epic non valide.".into());
    }
    Ok(())
}

fn restore_epic_webview(app: &AppHandle) {
    let Some(main) = app.get_webview_window("main") else {
        return;
    };
    if main.is_minimized().unwrap_or(false) {
        return;
    }
    let state = app.state::<EpicWebviewState>();
    if !state.should_be_visible.load(Ordering::SeqCst) {
        return;
    }
    let bounds = state.last_bounds.lock().ok().and_then(|bounds| *bounds);
    let Some((x, y, width, height)) = bounds else {
        return;
    };
    let Some(epic) = app.get_webview("epic-store") else {
        return;
    };
    if epic.set_position(LogicalPosition::new(x, y)).is_err()
        || epic.set_size(LogicalSize::new(width, height)).is_err()
        || epic.show().is_err()
    {
        return;
    }
    let _ = main.emit("epic-webview-restore", ());
}

fn hide_epic_webview_for_minimize(app: &AppHandle) {
    if let Some(epic) = app.get_webview("epic-store") {
        let _ = epic.hide();
    }
}

#[tauri::command]
async fn epic_webview_show(
    app: AppHandle,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    if width < 50.0
        || height < 50.0
        || app
            .get_webview_window("main")
            .is_some_and(|main| main.is_minimized().unwrap_or(false))
    {
        return Ok(());
    }
    validate_epic_bounds(x, y, width, height)?;
    let previous_bounds = {
        let state = app.state::<EpicWebviewState>();
        state.should_be_visible.store(true, Ordering::SeqCst);
        let mut last_bounds = state
            .last_bounds
            .lock()
            .map_err(|error| error.to_string())?;
        let previous = *last_bounds;
        *last_bounds = Some((x, y, width, height));
        previous
    };
    let (webview, created) = if let Some(webview) = app.get_webview("epic-store") {
        (webview, false)
    } else {
        let parent = app
            .get_webview("main")
            .ok_or_else(|| "WebView principale non disponibile.".to_owned())?
            .window();
        let data_directory = data_dir().join("epic-webview-data");
        std::fs::create_dir_all(&data_directory).map_err(|error| error.to_string())?;
        let url = reqwest::Url::parse("https://store.epicgames.com")
            .map_err(|error| error.to_string())?;
        let builder = WebviewBuilder::new("epic-store", WebviewUrl::External(url))
            .data_directory(data_directory)
            .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0")
            .on_new_window(|url, _features| {
                if matches!(url.scheme(), "http" | "https")
                    && url.host_str().is_some()
                    && url.username().is_empty()
                    && url.password().is_none()
                    && !url.as_str().chars().any(char::is_control)
                {
                    tauri::webview::NewWindowResponse::Allow
                } else {
                    tauri::webview::NewWindowResponse::Deny
                }
            })
            .focused(false)
            .devtools(false)
            .initialization_script(EPIC_SECURITY_SCRIPT);
        let webview = parent
            .add_child(
                builder,
                LogicalPosition::new(x, y),
                LogicalSize::new(width, height),
            )
            .map_err(|error| format!("Creazione WebView Epic non riuscita: {error}"))?;
        (webview, true)
    };
    if created {
        harden_webview(&webview);
    }
    if bounds_changed(previous_bounds, (x, y, width, height)) {
        webview
            .set_position(LogicalPosition::new(x, y))
            .map_err(|error| error.to_string())?;
        webview
            .set_size(LogicalSize::new(width, height))
            .map_err(|error| error.to_string())?;
    }
    webview.show().map_err(|error| error.to_string())
}

#[tauri::command]
fn epic_webview_hide(app: AppHandle) -> Result<(), String> {
    app.state::<EpicWebviewState>()
        .should_be_visible
        .store(false, Ordering::SeqCst);
    if let Some(webview) = app.get_webview("epic-store") {
        webview.hide().map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn epic_webview_resize(
    app: AppHandle,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    if width < 50.0
        || height < 50.0
        || app
            .get_webview_window("main")
            .is_some_and(|main| main.is_minimized().unwrap_or(false))
    {
        return Ok(());
    }
    validate_epic_bounds(x, y, width, height)?;
    let previous = {
        let state = app.state::<EpicWebviewState>();
        let mut last_bounds = state
            .last_bounds
            .lock()
            .map_err(|error| error.to_string())?;
        let previous = *last_bounds;
        *last_bounds = Some((x, y, width, height));
        previous
    };
    if let Some(webview) = app.get_webview("epic-store")
        && bounds_changed(previous, (x, y, width, height))
    {
        webview
            .set_position(LogicalPosition::new(x, y))
            .map_err(|error| error.to_string())?;
        webview
            .set_size(LogicalSize::new(width, height))
            .map_err(|error| error.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn epic_webview_navigate(app: AppHandle, url: String) -> Result<(), String> {
    let parsed = reqwest::Url::parse(&url).map_err(|error| error.to_string())?;
    let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
    if parsed.scheme() != "https" || !(host == "epicgames.com" || host.ends_with(".epicgames.com"))
    {
        return Err("La navigazione Epic è limitata al dominio epicgames.com in HTTPS.".into());
    }
    let webview = app
        .get_webview("epic-store")
        .ok_or_else(|| "WebView Epic non inizializzata.".to_owned())?;
    let target = serde_json::to_string(parsed.as_str()).map_err(|error| error.to_string())?;
    let script = format!(
        "(() => {{ const target = new URL({target}); const current = new URL(window.location.href); const clean = value => value.pathname.replace(/\\/$/, '') || '/'; if (current.origin === target.origin && clean(current) === clean(target) && current.search === target.search) return; if (current.origin === target.origin) {{ const link = Array.from(document.querySelectorAll('a[href]')).find(anchor => {{ try {{ const href = new URL(anchor.href, location.href); return href.origin === target.origin && clean(href) === clean(target); }} catch {{ return false; }} }}); if (link) {{ link.click(); return; }} }} window.location.assign(target.href); }})();"
    );
    webview.eval(&script).map_err(|error| error.to_string())
}

#[tauri::command]
fn epic_webview_action(app: AppHandle, action: String) -> Result<(), String> {
    let script = match action.as_str() {
        "back" => "window.history.back();",
        "forward" => "window.history.forward();",
        "reload" => "window.location.reload();",
        _ => return Err("Azione Epic non riconosciuta.".into()),
    };
    let webview = app
        .get_webview("epic-store")
        .ok_or_else(|| "WebView Epic non inizializzata.".to_owned())?;
    webview.eval(script).map_err(|error| error.to_string())
}

#[tauri::command]
fn open_install_folder(game_id: i64, state: State<'_, AppDatabase>) -> Result<(), String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    let game = db::get(&db, game_id).map_err(|e| e.to_string())?;
    let saved_install_dir = db::install_dir(&db, game_id).map_err(|e| e.to_string())?;
    let is_steam =
        game.source_id.starts_with("steam:") || game.executable.starts_with("steam://rungameid/");
    let app_id = game
        .source_id
        .strip_prefix("steam:")
        .or_else(|| game.executable.strip_prefix("steam://rungameid/"));
    let saved_folder = saved_install_dir
        .filter(|path| !path.trim().is_empty())
        .map(|path| scanner::normalize_windows_path(&path))
        .filter(|path| path.is_dir());
    let folder = if let Some(saved) = saved_folder {
        saved
    } else if is_steam {
        let app_id = app_id.ok_or("ID Steam non disponibile per questo gioco.")?;
        let resolved = scanner::resolve_steam_install_dir(app_id)?.ok_or_else(|| {
            format!("Impossibile trovare la cartella di installazione Steam per l'AppID {app_id}. Verifica che il gioco sia installato e che la libreria Steam sia accessibile.")
        })?;
        let saved = resolved.to_string_lossy().into_owned();
        db::update_install_dir(&db, game_id, &saved).map_err(|e| e.to_string())?;
        resolved
    } else {
        Path::new(&game.executable)
            .parent()
            .map(Path::to_path_buf)
            .ok_or("Cartella di installazione non disponibile: percorso eseguibile senza cartella genitore.")?
    };
    drop(db);

    let normalized_folder = scanner::normalize_windows_path(&folder.to_string_lossy());
    let normalized_path = normalized_folder.to_string_lossy().into_owned();
    let folder = normalized_folder;
    if !folder.exists() || !folder.is_dir() {
        return Err(format!(
            "La cartella di installazione non esiste o non è accessibile: {normalized_path}"
        ));
    }
    #[cfg(windows)]
    {
        let mut command = Command::new("explorer.exe");
        command.arg(&normalized_path);
        command.creation_flags(0x08000000);
        command
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("Impossibile aprire Esplora Risorse: {e}"))
    }
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(folder)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        Command::new("xdg-open")
            .arg(folder)
            .spawn()
            .map(|_| ())
            .map_err(|e| e.to_string())
    }
}

#[tauri::command]
fn save_settings(values: Value, state: State<'_, AppDatabase>) -> Result<Value, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    if let Some(map) = values.as_object() {
        for (key, value) in map {
            let serialized = match value {
                Value::String(s) => s.clone(),
                _ => value.to_string(),
            };
            if key == "theme"
                && !matches!(
                    serialized.as_str(),
                    "pure-black"
                        | "lime"
                        | "crimson-obsidian"
                        | "emerald-abyss"
                        | "amethyst-dusk"
                        | "arctic-light"
                )
            {
                return Err("Tema non supportato.".into());
            }
            db::set_setting(&db, key, &serialized).map_err(|e| e.to_string())?;
        }
    }
    db::settings(&db).map_err(|e| e.to_string())
}

fn has_unsafe_launch_characters(value: &str) -> bool {
    value
        .chars()
        .any(|character| character.is_control() || matches!(character, '&' | '|' | ';' | '`'))
}

fn validate_steam_launch_uri(value: &str) -> Result<(), String> {
    if has_unsafe_launch_characters(value) {
        return Err("URI Steam contenente caratteri non consentiti.".into());
    }
    let parsed = reqwest::Url::parse(value).map_err(|error| error.to_string())?;
    let app_id = parsed.path().trim_matches('/');
    if parsed.scheme() != "steam"
        || parsed.host_str() != Some("rungameid")
        || app_id.is_empty()
        || !app_id.bytes().all(|byte| byte.is_ascii_digit())
        || parsed.query().is_some()
        || parsed.fragment().is_some()
    {
        return Err("URI Steam non valida. È consentito solo steam://rungameid/APPID.".into());
    }
    Ok(())
}

fn validate_epic_launch_uri(value: &str) -> Result<(), String> {
    if value.chars().any(char::is_control) || value.contains(['|', ';', '`']) {
        return Err("URI Epic contenente caratteri non consentiti.".into());
    }
    let parsed = reqwest::Url::parse(value).map_err(|error| error.to_string())?;
    let app_name = parsed
        .path_segments()
        .and_then(|mut segments| segments.next())
        .unwrap_or_default();
    if parsed.scheme() != "com.epicgames.launcher"
        || parsed.host_str() != Some("apps")
        || app_name.is_empty()
        || !app_name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || matches!(byte, b'-' | b'_' | b'.'))
    {
        return Err("URI Epic non valida.".into());
    }
    Ok(())
}

fn validate_apps_folder_uri(value: &str) -> Result<(), String> {
    let Some(app_id) = value.strip_prefix("shell:AppsFolder\\") else {
        return Err("Percorso Xbox AppsFolder non valido.".into());
    };
    if app_id.is_empty()
        || has_unsafe_launch_characters(app_id)
        || !app_id.bytes().all(|byte| {
            byte.is_ascii_alphanumeric() || matches!(byte, b'.' | b'_' | b'-' | b'!' | b'\\')
        })
    {
        return Err("Identificativo Xbox AppsFolder non valido.".into());
    }
    Ok(())
}

#[tauri::command]
fn launch_game(id: i64, app: AppHandle, state: State<'_, AppDatabase>) -> Result<(), String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    let game = db::get(&db, id).map_err(|e| e.to_string())?;
    if game.launch_kind == "demo" {
        return Err("Questo elemento dimostrativo non è avviabile.".into());
    }
    if has_unsafe_launch_characters(&game.launch_args) {
        return Err("Gli argomenti di avvio contengono caratteri non consentiti.".into());
    }
    let is_epic =
        game.executable.starts_with("com.epicgames.launcher://") || game.launch_kind == "epic";
    let is_steam = game.launch_kind == "steam";
    let is_apps_folder = matches!(game.launch_kind.as_str(), "xbox" | "apps_folder")
        || game.executable.starts_with("shell:AppsFolder\\");

    let mut command = if is_epic {
        validate_epic_launch_uri(&game.executable)?;
        let mut c = Command::new("rundll32.exe");
        c.args(["url.dll,FileProtocolHandler", game.executable.as_str()]);
        c
    } else if is_steam {
        validate_steam_launch_uri(&game.executable)?;
        let mut c = Command::new("explorer.exe");
        let target = if game.launch_args.trim().is_empty() {
            game.executable.clone()
        } else {
            format!("{}//{}", game.executable, game.launch_args.trim())
        };
        c.arg(target);
        c
    } else if is_apps_folder {
        validate_apps_folder_uri(&game.executable)?;
        let mut c = Command::new("explorer.exe");
        let target = game
            .executable
            .strip_prefix("shell:")
            .unwrap_or(&game.executable);
        c.arg(format!("shell:{target}"));
        c
    } else {
        let executable = Path::new(&game.executable);
        if !executable.is_file() {
            return Err("Il file eseguibile del gioco non esiste o non è accessibile.".into());
        }
        let canonical = executable
            .canonicalize()
            .map_err(|error| error.to_string())?;
        Command::new(canonical)
    };
    if !is_steam && !is_epic && !is_apps_folder {
        command.args(parse_windows_arguments(&game.launch_args));
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    if matches!(game.launch_kind.as_str(), "exe" | "gog" | "riot") {
        let working_dir = game
            .install_path
            .as_deref()
            .map(PathBuf::from)
            .filter(|path| path.is_dir())
            .or_else(|| {
                Path::new(&game.executable)
                    .parent()
                    .map(Path::to_path_buf)
                    .filter(|path| path.is_dir())
            });
        if let Some(working_dir) = working_dir {
            command.current_dir(working_dir);
        }
    }
    let child = command
        .spawn()
        .map_err(|e| format!("Avvio non riuscito: {e}"))?;
    db.execute(
        "UPDATE games SET launches=launches+1,session_count=session_count+1,last_played=datetime('now','localtime') WHERE id=?1",
        [id],
    )
    .map_err(|e| e.to_string())?;
    let minimize = db::setting(&db, "minimize_on_launch").unwrap_or_default() == "true";
    drop(db);
    let roots = session_roots(&game);
    let watch_child = matches!(game.launch_kind.as_str(), "exe" | "gog" | "riot").then_some(child);
    let database_path = data_dir().join("library.sqlite3");
    let app_handle = app.clone();
    if let Some(session) = SessionGuard::acquire(id) {
        thread::spawn(move || {
            let _session = session;
            monitor_game_session(watch_child, roots, id, database_path, app_handle);
        });
    }
    if minimize && let Some(window) = app.get_webview_window("main") {
        let _ = window.minimize();
    }
    Ok(())
}

fn parse_windows_arguments(value: &str) -> Vec<String> {
    let mut arguments = Vec::new();
    let mut current = String::new();
    let mut chars = value.chars().peekable();
    let mut quoted = false;
    while let Some(character) = chars.next() {
        match character {
            '\\' => {
                let mut slashes = 1usize;
                while chars.peek() == Some(&'\\') {
                    chars.next();
                    slashes += 1;
                }
                if chars.peek() == Some(&'"') {
                    current.extend(std::iter::repeat_n('\\', slashes / 2));
                    chars.next();
                    if slashes % 2 == 1 {
                        current.push('"');
                    } else {
                        quoted = !quoted;
                    }
                } else {
                    current.extend(std::iter::repeat_n('\\', slashes));
                }
            }
            '"' => quoted = !quoted,
            character if character.is_whitespace() && !quoted => {
                if !current.is_empty() {
                    arguments.push(std::mem::take(&mut current));
                }
            }
            other => current.push(other),
        }
    }
    if !current.is_empty() {
        arguments.push(current);
    }
    arguments
}

/// Folders where the game processes run: the install folder, the folder of the
/// executable, and the Steam library folder when the game comes from Steam.
fn session_roots(game: &Game) -> Vec<PathBuf> {
    let mut roots: Vec<PathBuf> = Vec::new();
    let mut remember = |path: PathBuf| {
        if path.is_dir() && !roots.iter().any(|known| known == &path) {
            roots.push(path);
        }
    };
    if let Some(path) = game
        .install_path
        .as_deref()
        .filter(|path| !path.trim().is_empty())
    {
        remember(scanner::normalize_windows_path(path));
    }
    if !game.executable.contains("://") && !game.executable.starts_with("shell:") {
        let executable = scanner::normalize_windows_path(&game.executable);
        if let Some(parent) = executable.parent() {
            remember(parent.to_path_buf());
        }
    }
    let steam_id = game
        .source_id
        .strip_prefix("steam:")
        .or_else(|| game.executable.strip_prefix("steam://rungameid/"));
    if let Some(app_id) = steam_id
        && let Ok(Some(directory)) = scanner::resolve_steam_install_dir(app_id)
    {
        remember(directory);
    }
    roots
}

fn path_is_inside(path: &Path, root: &Path) -> bool {
    let mut root_text = root.to_string_lossy().to_lowercase();
    while root_text.ends_with('\\') {
        root_text.pop();
    }
    if root_text.is_empty() {
        return false;
    }
    path.to_string_lossy()
        .to_lowercase()
        .starts_with(&format!("{root_text}\\"))
}

#[cfg(windows)]
fn process_running_in(roots: &[PathBuf]) -> bool {
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, PROCESSENTRY32W, Process32FirstW, Process32NextW,
        TH32CS_SNAPPROCESS,
    };
    use windows::Win32::System::Threading::{
        OpenProcess, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
        QueryFullProcessImageNameW,
    };

    if roots.is_empty() {
        return false;
    }
    unsafe {
        let Ok(snapshot) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else {
            return false;
        };
        let mut entry = PROCESSENTRY32W {
            dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32,
            ..Default::default()
        };
        let mut running = false;
        let mut has_entry = Process32FirstW(snapshot, &mut entry).is_ok();
        while has_entry {
            let process_id = entry.th32ProcessID;
            if process_id != 0
                && let Ok(handle) =
                    OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, process_id)
            {
                let mut buffer = [0u16; 1024];
                let mut length = buffer.len() as u32;
                let named = QueryFullProcessImageNameW(
                    handle,
                    PROCESS_NAME_WIN32,
                    windows::core::PWSTR(buffer.as_mut_ptr()),
                    &mut length,
                )
                .is_ok();
                let _ = CloseHandle(handle);
                if named {
                    let path = PathBuf::from(String::from_utf16_lossy(
                        &buffer[..(length as usize).min(buffer.len())],
                    ));
                    if roots.iter().any(|root| path_is_inside(&path, root)) {
                        running = true;
                        break;
                    }
                }
            }
            has_entry = Process32NextW(snapshot, &mut entry).is_ok();
        }
        let _ = CloseHandle(snapshot);
        running
    }
}

#[cfg(not(windows))]
fn process_running_in(_roots: &[PathBuf]) -> bool {
    false
}

fn store_playtime(database_path: &Path, game_id: i64, minutes: i64, app: &AppHandle) {
    if minutes <= 0 {
        return;
    }
    match db::open(database_path).and_then(|connection| {
        db::add_playtime(&connection, game_id, minutes)?;
        Ok(())
    }) {
        Ok(()) => {
            let _ = app.emit(
                "game-playtime-updated",
                serde_json::json!({"gameId": game_id, "minutes": minutes}),
            );
        }
        Err(error) => crate::debug_log!("Salvataggio tempo di gioco non riuscito: {error}"),
    }
}

/// Counts the minutes of a session for every launch kind: the direct process for
/// local executables, and the game folders for Steam, Epic, GOG and Xbox games,
/// that start through the store launcher and not as a child process.
fn monitor_game_session(
    mut child: Option<Child>,
    roots: Vec<PathBuf>,
    game_id: i64,
    database_path: PathBuf,
    app: AppHandle,
) {
    let waited = Instant::now();
    let mut session_start: Option<Instant> = None;
    let mut saved = 0i64;
    let mut idle_checks = 0u32;
    loop {
        let mut running = false;
        if let Some(handle) = child.as_mut() {
            let exited = !matches!(handle.try_wait(), Ok(None));
            if exited {
                child = None;
            } else {
                running = true;
            }
        }
        if !running && !roots.is_empty() && process_running_in(&roots) {
            running = true;
        }
        if running {
            let started = *session_start.get_or_insert_with(Instant::now);
            idle_checks = 0;
            let minutes = (started.elapsed().as_secs() / 60) as i64;
            if minutes - saved >= 5 {
                store_playtime(&database_path, game_id, minutes - saved, &app);
                saved = minutes;
            }
        } else if session_start.is_some() {
            idle_checks += 1;
            if idle_checks >= 3 {
                break;
            }
        } else if waited.elapsed() > Duration::from_secs(180) {
            return;
        }
        thread::sleep(Duration::from_secs(2));
    }
    if let Some(started) = session_start {
        let minutes = (started.elapsed().as_secs() / 60) as i64;
        store_playtime(&database_path, game_id, minutes - saved, &app);
    }
}

#[tauri::command]
fn update_game_status(
    game_id: i64,
    status: String,
    state: State<'_, AppDatabase>,
) -> Result<(), String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db::update_completion_status(&db, game_id, &status).map_err(|e| e.to_string())
}

#[tauri::command]
fn update_game_notes(
    game_id: i64,
    notes: String,
    state: State<'_, AppDatabase>,
) -> Result<(), String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db::update_personal_notes(&db, game_id, &notes).map_err(|e| e.to_string())
}

fn calculate_directory_size(path: &Path) -> Option<u64> {
    let mut total = 0u64;
    let mut stack = vec![path.to_path_buf()];
    let mut opened_directories = 0usize;
    while let Some(folder) = stack.pop() {
        let Ok(entries) = std::fs::read_dir(folder) else {
            continue;
        };
        opened_directories += 1;
        for entry in entries.flatten() {
            let Ok(file_type) = entry.file_type() else {
                continue;
            };
            if file_type.is_dir() {
                stack.push(entry.path());
            } else if file_type.is_file()
                && let Ok(metadata) = entry.metadata()
            {
                total = total.saturating_add(metadata.len());
            }
        }
    }
    (opened_directories > 0).then_some(total)
}

fn resolve_game_install_directory(
    game: &Game,
    saved_install_dir: Option<String>,
) -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Some(path) = saved_install_dir.filter(|path| !path.trim().is_empty()) {
        candidates.push(scanner::normalize_windows_path(&path));
    }
    if let Some(path) = game
        .install_path
        .as_deref()
        .filter(|path| !path.trim().is_empty())
    {
        candidates.push(scanner::normalize_windows_path(path));
    }
    if !game.executable.contains("://") && !game.executable.starts_with("shell:") {
        let executable = scanner::normalize_windows_path(&game.executable);
        candidates.push(executable.clone());
        if let Some(parent) = executable.parent() {
            candidates.push(parent.to_path_buf());
        }
    }

    for candidate in candidates {
        if candidate.is_dir() {
            return Some(candidate);
        }
        if candidate.is_file() {
            return candidate
                .parent()
                .map(Path::to_path_buf)
                .filter(|path| path.is_dir());
        }
    }

    let app_id = game
        .source_id
        .strip_prefix("steam:")
        .or_else(|| game.executable.strip_prefix("steam://rungameid/"));
    app_id.and_then(|id| scanner::resolve_steam_install_dir(id).ok().flatten())
}

async fn calculate_missing_disk_sizes_internal(state: &AppDatabase) -> Result<Vec<Game>, String> {
    let targets = {
        let db = state.0.lock().map_err(|error| error.to_string())?;
        let games = db::list(&db).map_err(|error| error.to_string())?;
        games
            .into_iter()
            .filter(|game| game.disk_size_bytes.unwrap_or_default() == 0)
            .map(|game| {
                let install_dir =
                    db::install_dir(&db, game.id).map_err(|error| error.to_string())?;
                Ok((game, install_dir))
            })
            .collect::<Result<Vec<_>, String>>()?
    };

    let calculated = tokio::task::spawn_blocking(move || {
        let mut measured_sizes = std::collections::HashMap::<PathBuf, u64>::new();
        targets
            .into_iter()
            .filter_map(|(game, install_dir)| {
                let path = resolve_game_install_directory(&game, install_dir)?;
                let size = if let Some(size) = measured_sizes.get(&path).copied() {
                    size
                } else {
                    let size = calculate_directory_size(&path)?;
                    measured_sizes.insert(path, size);
                    size
                };
                Some((game.id, size.min(i64::MAX as u64) as i64))
            })
            .collect::<Vec<_>>()
    })
    .await
    .map_err(|error| format!("Calcolo dimensioni non riuscito: {error}"))?;

    if !calculated.is_empty() {
        let db = state.0.lock().map_err(|error| error.to_string())?;
        let transaction = db
            .unchecked_transaction()
            .map_err(|error| error.to_string())?;
        for (game_id, size) in calculated {
            transaction.execute(
                "UPDATE games SET disk_size_bytes=?1 WHERE id=?2 AND (disk_size_bytes IS NULL OR disk_size_bytes=0)",
                rusqlite::params![size, game_id],
            ).map_err(|error| error.to_string())?;
        }
        transaction.commit().map_err(|error| error.to_string())?;
    }
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::list(&db).map_err(|error| error.to_string())
}

#[tauri::command]
async fn calculate_game_disk_size(
    game_id: i64,
    state: State<'_, AppDatabase>,
) -> Result<Option<u64>, String> {
    let (game, install_dir) = {
        let db = state.0.lock().map_err(|error| error.to_string())?;
        let game = db::get(&db, game_id).map_err(|error| error.to_string())?;
        let install_dir = db::install_dir(&db, game_id).map_err(|error| error.to_string())?;
        (game, install_dir)
    };
    let size = tokio::task::spawn_blocking(move || {
        let path = resolve_game_install_directory(&game, install_dir)?;
        calculate_directory_size(&path)
    })
    .await
    .map_err(|error| format!("Calcolo dimensione non riuscito: {error}"))?;
    let db = state.0.lock().map_err(|error| error.to_string())?;
    if let Some(size) = size {
        db.execute(
            "UPDATE games SET disk_size_bytes=?1,updated_at=CURRENT_TIMESTAMP WHERE id=?2",
            rusqlite::params![size.min(i64::MAX as u64) as i64, game_id],
        )
        .map_err(|error| error.to_string())?;
    }
    Ok(size)
}

#[tauri::command]
async fn calculate_missing_disk_sizes(state: State<'_, AppDatabase>) -> Result<Vec<Game>, String> {
    calculate_missing_disk_sizes_internal(&state).await
}

#[tauri::command]
fn get_collections(state: State<'_, AppDatabase>) -> Result<Vec<GameCollection>, String> {
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::list_collections(&db).map_err(|error| error.to_string())
}

#[tauri::command]
fn create_collection(
    name: String,
    state: State<'_, AppDatabase>,
) -> Result<Vec<GameCollection>, String> {
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::create_collection(&db, &name).map_err(|error| error.to_string())?;
    db::list_collections(&db).map_err(|error| error.to_string())
}

#[tauri::command]
fn rename_collection(
    id: i64,
    name: String,
    state: State<'_, AppDatabase>,
) -> Result<Vec<GameCollection>, String> {
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::rename_collection(&db, id, &name).map_err(|error| error.to_string())?;
    db::list_collections(&db).map_err(|error| error.to_string())
}

#[tauri::command]
fn delete_collection(
    id: i64,
    state: State<'_, AppDatabase>,
) -> Result<Vec<GameCollection>, String> {
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::delete_collection(&db, id).map_err(|error| error.to_string())?;
    db::list_collections(&db).map_err(|error| error.to_string())
}

#[tauri::command]
fn toggle_game_in_collection(
    collection_id: i64,
    game_id: i64,
    state: State<'_, AppDatabase>,
) -> Result<bool, String> {
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::toggle_game_in_collection(&db, collection_id, game_id).map_err(|error| error.to_string())
}

#[tauri::command]
fn set_game_collections(
    game_id: i64,
    collection_ids: Vec<i64>,
    state: State<'_, AppDatabase>,
) -> Result<Vec<Game>, String> {
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::set_game_collections(&db, game_id, &collection_ids).map_err(|error| error.to_string())?;
    db::list(&db).map_err(|error| error.to_string())
}

#[tauri::command]
fn update_game_details(
    game_id: i64,
    title: String,
    exe_path: String,
    launch_args: String,
    is_pinned_hero: bool,
    state: State<'_, AppDatabase>,
) -> Result<Game, String> {
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::update_game_details(
        &db,
        game_id,
        &title,
        &exe_path,
        &launch_args,
        is_pinned_hero,
    )
    .map_err(|error| error.to_string())?;
    db::get(&db, game_id).map_err(|error| error.to_string())
}

#[tauri::command]
async fn set_game_custom_asset(
    game_id: i64,
    asset_type: String,
    source_path: String,
    state: State<'_, AppDatabase>,
) -> Result<Game, String> {
    let copy_type = asset_type.clone();
    let saved_path = tokio::task::spawn_blocking(move || {
        copy_custom_artwork(Path::new(&source_path), game_id, &copy_type)
    })
    .await
    .map_err(|error| error.to_string())??;
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::set_game_custom_asset(&db, game_id, &asset_type, Some(&saved_path))
        .map_err(|error| error.to_string())?;
    db::get(&db, game_id).map_err(|error| error.to_string())
}

#[tauri::command]
fn delete_game(game_id: i64, state: State<'_, AppDatabase>) -> Result<Vec<Game>, String> {
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::delete_game(&db, game_id).map_err(|error| error.to_string())?;
    db::list(&db).map_err(|error| error.to_string())
}

#[tauri::command]
fn pick_executable_file(app: AppHandle) -> Option<String> {
    app.dialog()
        .file()
        .add_filter("Programmi", &["exe", "lnk", "bat", "cmd"])
        .blocking_pick_file()
        .map(|path| path.to_string())
}

#[tauri::command]
fn pick_image_file(app: AppHandle) -> Option<String> {
    app.dialog()
        .file()
        .add_filter("Immagini", &["png", "jpg", "jpeg", "webp"])
        .blocking_pick_file()
        .map(|path| path.to_string())
}

#[tauri::command]
fn toggle_favorite(id: i64, state: State<'_, AppDatabase>) -> Result<bool, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.execute(
        "UPDATE games SET favorite=CASE WHEN favorite=1 THEN 0 ELSE 1 END WHERE id=?1",
        [id],
    )
    .map_err(|e| e.to_string())?;
    db.query_row("SELECT favorite FROM games WHERE id=?1", [id], |r| {
        r.get::<_, i64>(0)
    })
    .map(|v| v != 0)
    .map_err(|e| e.to_string())
}

#[tauri::command]
async fn update_hero_image(
    id: i64,
    hero_path: String,
    state: State<'_, AppDatabase>,
) -> Result<(), String> {
    let saved_path =
        tokio::task::spawn_blocking(move || copy_custom_artwork(Path::new(&hero_path), id, "hero"))
            .await
            .map_err(|error| error.to_string())??;
    let db = state.0.lock().map_err(|e| e.to_string())?;
    let changed = db
        .execute(
            "UPDATE games SET hero_path=?1,custom_hero=1,updated_at=CURRENT_TIMESTAMP WHERE id=?2",
            rusqlite::params![saved_path, id],
        )
        .map_err(|e| e.to_string())?;
    if changed == 0 {
        return Err("Gioco non trovato.".into());
    }
    Ok(())
}

#[tauri::command]
async fn add_game(
    title: String,
    platform: String,
    executable: String,
    cover_path: Option<String>,
    hero_path: Option<String>,
    state: State<'_, AppDatabase>,
) -> Result<Vec<Game>, String> {
    let title = title.trim();
    let executable = PathBuf::from(executable.trim());
    if title.is_empty() || !executable.is_file() {
        return Err("Inserisci un titolo e un percorso eseguibile valido.".into());
    }
    let canonical = executable.canonicalize().map_err(|e| e.to_string())?;
    let install_dir = canonical.parent().map(Path::to_path_buf);
    let disk_size_path = install_dir.clone();
    let disk_size = tokio::task::spawn_blocking(move || {
        disk_size_path.as_deref().and_then(calculate_directory_size)
    })
    .await
    .map_err(|error| format!("Calcolo dimensione non riuscito: {error}"))?;
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.execute(
        "INSERT INTO games(title,platform,executable,cover_path,hero_path,install_path,install_dir,disk_size_bytes) VALUES(?1,?2,?3,?4,?5,?6,?6,?7)",
        rusqlite::params![
            title,
            if platform.trim().is_empty() {
                "Manual"
            } else {
                platform.trim()
            },
            canonical.to_string_lossy(),
            cover_path,
            hero_path,
            install_dir.as_deref().map(|p| p.to_string_lossy().into_owned()),
            disk_size.map(|v| v.min(i64::MAX as u64) as i64)
        ],
    )
    .map_err(|e| format!("Impossibile aggiungere il gioco: {e}"))?;
    db::list(&db).map_err(|e| e.to_string())
}

#[tauri::command]
fn add_scan_folder(path: String, state: State<'_, AppDatabase>) -> Result<Vec<String>, String> {
    let folder = PathBuf::from(path.trim());
    if !folder.is_dir() {
        return Err("La cartella selezionata non esiste.".into());
    }
    let db = state.0.lock().map_err(|e| e.to_string())?;
    let mut folders: Vec<String> =
        serde_json::from_str(&db::setting(&db, "scan_folders").unwrap_or_else(|_| "[]".into()))
            .unwrap_or_default();
    let canonical = folder
        .canonicalize()
        .unwrap_or(folder)
        .to_string_lossy()
        .into_owned();
    if !folders.iter().any(|f| f.eq_ignore_ascii_case(&canonical)) {
        folders.push(canonical);
    }
    db::set_setting(
        &db,
        "scan_folders",
        &serde_json::to_string(&folders).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    Ok(folders)
}

#[tauri::command]
fn remove_scan_folder(path: String, state: State<'_, AppDatabase>) -> Result<Vec<String>, String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    let mut folders: Vec<String> =
        serde_json::from_str(&db::setting(&db, "scan_folders").unwrap_or_else(|_| "[]".into()))
            .unwrap_or_default();
    folders.retain(|f| !f.eq_ignore_ascii_case(&path));
    db::set_setting(
        &db,
        "scan_folders",
        &serde_json::to_string(&folders).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    Ok(folders)
}

fn custom_game_group(root: &Path, executable: &Path) -> PathBuf {
    let Ok(relative) = executable.strip_prefix(root) else {
        return root.to_path_buf();
    };
    let components: Vec<_> = relative.components().collect();
    if components.len() <= 1 {
        return root.to_path_buf();
    }
    let mut group = root.join(components[0].as_os_str());
    while group != root {
        let generic = group
            .file_name()
            .and_then(|name| name.to_str())
            .is_some_and(scanner::is_generic_game_directory);
        if !generic {
            break;
        }
        match group.parent() {
            Some(parent) if parent.starts_with(root) => group = parent.to_path_buf(),
            _ => break,
        }
    }
    group
}

fn custom_game_title(group: &Path, executable: &Path, root: &Path) -> String {
    let executable_title = executable
        .file_stem()
        .and_then(|value| value.to_str())
        .map(scanner::clean_game_title)
        .unwrap_or_default();
    if let Some(name) = group.file_name().and_then(|name| name.to_str()) {
        let lower = name.trim().to_ascii_lowercase();
        let broad_root = group == root
            && (scanner::is_generic_game_directory(name)
                || lower == "programs"
                || lower == "steamlibrary"
                || lower.len() <= 2);
        let cleaned = scanner::clean_game_title(name);
        if !broad_root && !cleaned.is_empty() && !scanner::is_generic_game_directory(&cleaned) {
            return cleaned;
        }
    }
    executable_title
}

/// Scans custom folders for games only. Installers, helpers and store clients are ignored,
/// and each game folder contributes at most one executable (the most likely main one).
fn scan_custom_folders(folders: Vec<String>) -> Vec<scanner::DiscoveredGame> {
    let mut discovered = Vec::new();
    let mut seen_executables = std::collections::HashSet::<String>::new();
    for folder in folders {
        let root = PathBuf::from(folder);
        if !root.is_dir() {
            continue;
        }
        let mut candidates = std::collections::HashMap::<
            PathBuf,
            (PathBuf, String, u64),
        >::new();
        let mut stack = vec![(root.clone(), 0usize)];
        let mut count = 0usize;
        while let Some((dir, depth)) = stack.pop() {
            if depth > 4 || count > 20000 {
                continue;
            }
            let Ok(entries) = std::fs::read_dir(&dir) else {
                continue;
            };
            for entry in entries.flatten() {
                let path = entry.path();
                if path.is_dir() {
                    let name = entry.file_name().to_string_lossy().into_owned();
                    let generic_game_folder = matches!(
                        name.to_ascii_lowercase().as_str(),
                        "bin" | "binaries" | "x64" | "x86" | "win64" | "win32" | "bin64"
                    );
                    if scanner::is_skipped_scan_directory(&name)
                        && !(depth > 0 && generic_game_folder)
                    {
                        continue;
                    }
                    stack.push((path, depth + 1));
                    continue;
                }
                if !path
                    .extension()
                    .is_some_and(|extension| extension.eq_ignore_ascii_case("exe"))
                {
                    continue;
                }
                count += 1;
                let Some(stem) = path.file_stem().and_then(|value| value.to_str()) else {
                    continue;
                };
                if scanner::is_non_game_executable(stem) {
                    continue;
                }
                let size = path
                    .metadata()
                    .map(|metadata| metadata.len())
                    .unwrap_or(0);
                if size < 16 * 1024 {
                    continue;
                }
                let group = custom_game_group(&root, &path);
                let title = custom_game_title(&group, &path, &root);
                if title.is_empty() || scanner::is_non_game_title(&title) {
                    continue;
                }
                let score = scanner::executable_priority(&path, &title);
                let replace = candidates
                    .get(&group)
                    .is_none_or(|(_, _, current)| score > *current);
                if replace {
                    candidates.insert(group, (path, title, score));
                }
            }
        }
        let mut games: Vec<_> = candidates
            .into_values()
            .filter_map(|(path, title, _)| {
                let target = path.to_string_lossy().into_owned();
                if !seen_executables.insert(target.to_ascii_lowercase()) {
                    return None;
                }
                let install_path = path
                    .parent()
                    .map(|parent| parent.to_string_lossy().into_owned());
                Some(scanner::DiscoveredGame {
                    title,
                    platform: "Custom".into(),
                    launch_target: target.clone(),
                    launch_kind: "exe".into(),
                    launch_args: String::new(),
                    source_id: format!("custom:{target}"),
                    install_path,
                    disk_size_bytes: None,
                })
            })
            .collect();
        games.sort_by(|left, right| left.title.to_lowercase().cmp(&right.title.to_lowercase()));
        discovered.extend(games);
    }
    discovered
}

const NON_GAME_STEAM_APP_IDS: &[&str] = &[
    "431960", // Wallpaper Engine
    "228980", // Steamworks Common Redistributables
    "993090", // Lossless Scaling
    "1009850", // OVR Advanced Settings
];

fn steam_app_type_is_game(kind: &str) -> bool {
    !matches!(
        kind,
        "software" | "video" | "music" | "hardware" | "advertising" | "series" | "episode"
    )
}

/// Drops Steam apps that the store marks as software, video or hardware instead of games.
/// If the store check fails, the app is kept so a network problem never hides games.
async fn drop_steam_non_games(
    discovered: Vec<scanner::DiscoveredGame>,
) -> Vec<scanner::DiscoveredGame> {
    let Ok(client) = shared_http_client() else {
        return discovered;
    };
    let mut checks = tokio::task::JoinSet::new();
    for (index, game) in discovered.iter().enumerate() {
        let Some(app_id) = game.source_id.strip_prefix("steam:") else {
            checks.spawn(async move { (index, true) });
            continue;
        };
        if !app_id.chars().all(|character| character.is_ascii_digit()) {
            checks.spawn(async move { (index, true) });
            continue;
        }
        if NON_GAME_STEAM_APP_IDS.contains(&app_id) {
            checks.spawn(async move { (index, false) });
            continue;
        }
        let client = client.clone();
        let app_id = app_id.to_owned();
        checks.spawn(async move {
            let url = format!(
                "https://store.steampowered.com/api/appdetails?appids={app_id}&filters=basic&l=italian"
            );
            let keep = match client.get(url).timeout(Duration::from_secs(4)).send().await {
                Ok(response) => match bounded_response_json(response).await {
                    Ok(json) => json[&app_id]["data"]["type"]
                        .as_str()
                        .is_none_or(steam_app_type_is_game),
                    Err(_) => true,
                },
                Err(_) => true,
            };
            (index, keep)
        });
    }
    let mut keep = vec![true; discovered.len()];
    while let Some(result) = checks.join_next().await {
        if let Ok((index, is_game)) = result {
            keep[index] = is_game;
        }
    }
    discovered
        .into_iter()
        .enumerate()
        .filter_map(|(index, game)| keep[index].then_some(game))
        .collect()
}

async fn sync_artwork_internal(app: &AppHandle, state: &AppDatabase) -> Result<Vec<Game>, String> {
    let (games, api_key) = {
        let db = state.0.lock().map_err(|e| e.to_string())?;
        (
            db::list(&db).map_err(|e| e.to_string())?,
            "555088da92e43ec02113e540ab09e3e2".to_string(),
        )
    };
    let artwork_dir = artwork_dir();
    let updates = steamgriddb::sync_all(games, &artwork_dir, api_key, app).await?;
    let games = {
        let db = state.0.lock().map_err(|e| e.to_string())?;
        for (id, media) in updates {
            db::update_media(
                &db,
                id,
                media.cover.as_deref(),
                media.hero.as_deref(),
                &media.heroes,
                &media.screenshots,
                media.description.as_deref(),
            )
            .map_err(|e| e.to_string())?;
            db::update_logo(&db, id, media.logo.as_deref()).map_err(|e| e.to_string())?;
        }
        db::list(&db).map_err(|e| e.to_string())?
    };
    let detail_updates = metadata::sync_details_missing(games).await;
    let db = state.0.lock().map_err(|e| e.to_string())?;
    for (id, details) in detail_updates {
        db::update_steam_details(&db, id, &details).map_err(|e| e.to_string())?;
    }
    db::list(&db).map_err(|e| e.to_string())
}

#[tauri::command]
async fn fetch_game_requirements(
    game_id: i64,
    state: State<'_, AppDatabase>,
) -> Result<GameRequirements, String> {
    let game = {
        let db = state.0.lock().map_err(|e| e.to_string())?;
        db::get(&db, game_id).map_err(|e| e.to_string())?
    };
    if !game.requirements_min.is_empty() || !game.requirements_rec.is_empty() {
        return Ok(GameRequirements {
            minimum: game.requirements_min,
            recommended: game.requirements_rec,
        });
    }
    let requirements = metadata::fetch_game(&game).await?;
    if !requirements.minimum.is_empty() || !requirements.recommended.is_empty() {
        let db = state.0.lock().map_err(|e| e.to_string())?;
        db::update_requirements(
            &db,
            game_id,
            &requirements.minimum,
            &requirements.recommended,
        )
        .map_err(|e| e.to_string())?;
    }
    Ok(requirements)
}

#[tauri::command]
async fn fetch_game_details(
    game_id: i64,
    state: State<'_, AppDatabase>,
    http_client: State<'_, AppHttpClient>,
) -> Result<SteamDetails, String> {
    let game = {
        let db = state.0.lock().map_err(|e| e.to_string())?;
        db::get(&db, game_id).map_err(|e| e.to_string())?
    };
    if !game.source_id.starts_with("steam:") {
        return Err(
            "I dettagli ufficiali Steam non sono disponibili per questa piattaforma.".into(),
        );
    }
    let details = metadata::SteamMetadata::with_client(http_client.0.clone())
        .fetch_details(&game)
        .await?;
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db::update_steam_details(&db, game_id, &details).map_err(|e| e.to_string())?;
    Ok(details)
}

#[tauri::command]
async fn get_game_localized_metadata(
    game_id: i64,
    lang: String,
    state: State<'_, AppDatabase>,
) -> Result<LocalizedGameMetadata, String> {
    if !matches!(lang.as_str(), "en" | "it" | "es" | "fr") {
        return Err("Lingua non supportata. Usa en, it, es o fr.".into());
    }
    let (app_id, cached, cached_trailers) = {
        let db = state.0.lock().map_err(|error| error.to_string())?;
        let game = db::get(&db, game_id).map_err(|error| error.to_string())?;
        let app_id = game
            .source_id
            .strip_prefix("steam:")
            .and_then(|value| value.parse::<u64>().ok())
            .or_else(|| {
                game.executable
                    .strip_prefix("steam://rungameid/")
                    .and_then(|value| value.parse::<u64>().ok())
            })
            .ok_or_else(|| "Questo gioco non dispone di un AppID Steam valido.".to_owned())?;
        let cached =
            db::get_localized_metadata(&db, game_id, &lang).map_err(|error| error.to_string())?;
        (app_id, cached, game.trailers)
    };
    let trailers_are_valid = !cached_trailers.is_empty()
        && cached_trailers.iter().all(|trailer| {
            trailer.video_url.starts_with("https://")
                && trailer.thumbnail.starts_with("https://")
                && (trailer.video_url.contains(".m3u8")
                    || trailer.video_url.contains(".mp4")
                    || trailer.video_url.contains(".webm"))
        });
    let trailers = if trailers_are_valid {
        cached_trailers
    } else {
        match metadata::fetch_trailers_for_app(app_id, &lang).await {
            Ok(trailers) => {
                let db = state.0.lock().map_err(|error| error.to_string())?;
                db::update_trailers(&db, game_id, &trailers).map_err(|error| error.to_string())?;
                trailers
            }
            Err(error) => {
                crate::debug_log!("Trailer Steam non recuperabili per {game_id}: {error}");
                cached_trailers
            }
        }
    };
    let mut metadata = if let Some(metadata) = cached {
        metadata
    } else {
        let metadata = steamgriddb::fetch_localized_metadata(app_id, &lang).await?;
        let db = state.0.lock().map_err(|error| error.to_string())?;
        db::save_localized_metadata(&db, game_id, &lang, &metadata)
            .map_err(|error| error.to_string())?;
        metadata
    };
    metadata.trailers = trailers;
    Ok(metadata)
}

#[tauri::command]
async fn sync_steamgriddb_artwork(
    app: AppHandle,
    state: State<'_, AppDatabase>,
) -> Result<Vec<Game>, String> {
    sync_artwork_internal(&app, &state).await
}

#[derive(serde::Serialize)]
struct StoreImport {
    store: String,
    found: i64,
    installed: i64,
}

const IMPORT_STORES: [&str; 3] = ["Steam", "Epic", "GOG"];

#[tauri::command]
async fn import_store_libraries(state: State<'_, AppDatabase>) -> Result<Vec<StoreImport>, String> {
    let discovered = tokio::task::spawn_blocking(scanner::scan_installed_games)
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())?;
    let discovered = drop_steam_non_games(discovered).await;

    let mut found = std::collections::HashMap::<&str, i64>::new();
    for game in &discovered {
        if let Some(store) = IMPORT_STORES.iter().find(|store| **store == game.platform) {
            *found.entry(store).or_insert(0) += 1;
        }
    }

    {
        let db = state.0.lock().map_err(|error| error.to_string())?;
        for game in &discovered {
            if !IMPORT_STORES.contains(&game.platform.as_str()) {
                continue;
            }
            db::upsert_discovered(
                &db,
                &game.title,
                &game.platform,
                &game.launch_target,
                &game.launch_kind,
                &game.launch_args,
                &game.source_id,
                game.install_path.as_deref(),
                scanner::steam_install_dir_from_scan(game).or(game.install_path.as_deref()),
                game.disk_size_bytes,
            )
            .map_err(|error| error.to_string())?;
        }
    }

    let db = state.0.lock().map_err(|error| error.to_string())?;
    let mut result = Vec::new();
    for store in IMPORT_STORES {
        let installed = db
            .query_row(
                "SELECT COUNT(*) FROM games WHERE lower(platform) = lower(?1)",
                [store],
                |row| row.get(0),
            )
            .unwrap_or(0);
        result.push(StoreImport {
            store: store.to_string(),
            found: *found.get(store).unwrap_or(&0),
            installed,
        });
    }
    Ok(result)
}

#[tauri::command]
async fn scan_pc(app: AppHandle, state: State<'_, AppDatabase>) -> Result<Vec<Game>, String> {
    let discovered = tokio::task::spawn_blocking(scanner::scan_installed_games)
        .await
        .map_err(|error| error.to_string())?
        .map_err(|error| error.to_string())?;
    let discovered = drop_steam_non_games(discovered).await;
    let custom_folders = {
        let db = state.0.lock().map_err(|error| error.to_string())?;
        serde_json::from_str::<Vec<String>>(
            &db::setting(&db, "scan_folders").unwrap_or_else(|_| "[]".into()),
        )
        .unwrap_or_default()
    };
    let custom_games = tokio::task::spawn_blocking(move || scan_custom_folders(custom_folders))
        .await
        .map_err(|error| error.to_string())?;
    let mut discovered = discovered;
    discovered.extend(custom_games);
    {
        let db = state.0.lock().map_err(|e| e.to_string())?;
        for game in discovered {
            db::upsert_discovered(
                &db,
                &game.title,
                &game.platform,
                &game.launch_target,
                &game.launch_kind,
                &game.launch_args,
                &game.source_id,
                game.install_path.as_deref(),
                scanner::steam_install_dir_from_scan(&game).or(game.install_path.as_deref()),
                game.disk_size_bytes,
            )
            .map_err(|e| e.to_string())?;
        }
        import_custom_covers(&db)?;
    }
    sync_artwork_internal(&app, &state).await?;
    calculate_missing_disk_sizes_internal(&state).await
}

fn steam_language_code(lang: &str) -> Result<&'static str, String> {
    match lang {
        "en" => Ok("english"),
        "it" => Ok("italian"),
        "es" => Ok("spanish"),
        "fr" => Ok("french"),
        _ => Err("Lingua non supportata.".into()),
    }
}

fn steam_app_id_from_query(query: &str) -> Option<i64> {
    let value = query.trim();
    if let Ok(id) = value.parse::<i64>() {
        return (id > 0).then_some(id);
    }
    let url = reqwest::Url::parse(value).ok()?;
    if !matches!(
        url.host_str(),
        Some("store.steampowered.com" | "www.steampowered.com")
    ) {
        return None;
    }
    let segments = url.path_segments()?.collect::<Vec<_>>();
    if segments.first() != Some(&"app") {
        return None;
    }
    segments.get(1)?.parse::<i64>().ok().filter(|id| *id > 0)
}

fn parse_steam_release_date(value: &str) -> Option<String> {
    let valid_date = |year: i32, month: u32, day: u32| {
        let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
        let days = match month {
            1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
            4 | 6 | 9 | 11 => 30,
            2 if leap => 29,
            2 => 28,
            _ => 0,
        };
        day > 0 && day <= days
    };
    let text = value.trim().trim_matches(',');
    if let Some((year, month, day)) = text
        .split_once('-')
        .and_then(|(y, rest)| rest.split_once('-').map(|(m, d)| (y, m, d)))
    {
        let year = year.parse::<i32>().ok()?;
        let month = month.parse::<u32>().ok()?;
        let day = day.parse::<u32>().ok()?;
        if valid_date(year, month, day) {
            return Some(format!("{year:04}-{month:02}-{day:02}"));
        }
    }
    let normalized_text = text.replace(',', " ");
    let normalized = normalized_text.split_whitespace().collect::<Vec<_>>();
    if normalized.len() != 3 {
        return None;
    }
    let month_number = |month: &str| -> Option<u32> {
        let month = month.to_lowercase().trim_end_matches('.').to_owned();
        let names = [
            (
                1,
                &[
                    "jan", "january", "gen", "gennaio", "ene", "enero", "janv", "janvier",
                ][..],
            ),
            (
                2,
                &[
                    "feb", "february", "febbraio", "febrero", "févr", "fevr", "février", "fevrier",
                ][..],
            ),
            (3, &["mar", "march", "marzo", "mars"][..]),
            (
                4,
                &["apr", "april", "aprile", "abr", "abril", "avr", "avril"][..],
            ),
            (5, &["may", "maggio", "mayo", "mai"][..]),
            (6, &["jun", "june", "giu", "giugno", "junio", "juin"][..]),
            (
                7,
                &["jul", "july", "lug", "luglio", "julio", "juil", "juillet"][..],
            ),
            (8, &["aug", "august", "ago", "agosto", "août", "aout"][..]),
            (
                9,
                &[
                    "sep",
                    "sept",
                    "september",
                    "set",
                    "settembre",
                    "septiembre",
                    "septembre",
                ][..],
            ),
            (
                10,
                &["oct", "october", "ott", "ottobre", "octubre", "octobre"][..],
            ),
            (11, &["nov", "november", "novembre"][..]),
            (
                12,
                &[
                    "dec",
                    "december",
                    "dic",
                    "dicembre",
                    "diciembre",
                    "décembre",
                    "decembre",
                ][..],
            ),
        ];
        names
            .iter()
            .find_map(|(number, aliases)| aliases.contains(&month.as_str()).then_some(*number))
    };
    let (day, month, year) = if normalized[0].chars().all(|c| c.is_ascii_digit()) {
        (normalized[0], normalized[1], normalized[2])
    } else {
        (normalized[1], normalized[0], normalized[2])
    };
    let day = day.parse::<u32>().ok()?;
    let year = year.parse::<i32>().ok()?;
    let month = month_number(month)?;
    if !valid_date(year, month, day) {
        return None;
    }
    Some(format!("{year:04}-{month:02}-{day:02}"))
}

async fn fetch_steam_wishlist_metadata(
    app_id: i64,
    lang: &str,
) -> Result<SteamWishlistMetadata, String> {
    if app_id <= 0 {
        return Err("AppID Steam non valido.".into());
    }
    let steam_lang = steam_language_code(lang)?;
    let client = shared_http_client()?;
    let data = fetch_steam_appdetails(&client, app_id, steam_lang).await?;
    let title = data["name"]
        .as_str()
        .filter(|value| !value.trim().is_empty())
        .ok_or("Steam non ha restituito il nome del gioco.")?
        .to_owned();
    let release_text = data["release_date"]["date"]
        .as_str()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_owned);
    let mut release_iso = release_text.as_deref().and_then(parse_steam_release_date);
    if release_iso.is_none()
        && lang != "en"
        && let Ok(english) = fetch_steam_appdetails(&client, app_id, "english").await
    {
        release_iso = english["release_date"]["date"]
            .as_str()
            .and_then(parse_steam_release_date);
    }
    let is_free = data["is_free"].as_bool().unwrap_or(false);
    let price = &data["price_overview"];
    let price_cents = if is_free {
        Some(0)
    } else {
        price["final"].as_i64()
    };
    let initial_price_cents = if is_free {
        Some(0)
    } else {
        price["initial"].as_i64()
    };
    let discount_percent = if is_free {
        0
    } else {
        price["discount_percent"].as_i64().unwrap_or(0)
    };
    let price_formatted = if is_free {
        Some("Free".to_owned())
    } else {
        price["final_formatted"].as_str().map(str::to_owned)
    };
    Ok(SteamWishlistMetadata {
        app_id,
        title,
        description: data["short_description"].as_str().map(str::to_owned),
        genres: data["genres"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|genre| genre["description"].as_str().map(str::to_owned))
            .collect(),
        release_text,
        release_iso,
        coming_soon: data["release_date"]["coming_soon"]
            .as_bool()
            .unwrap_or(false),
        price_cents,
        initial_price_cents,
        discount_percent,
        price_formatted,
        currency: price["currency"].as_str().unwrap_or("EUR").to_owned(),
        header_image: data["header_image"].as_str().map(str::to_owned),
        background_image: data["background"].as_str().map(str::to_owned),
    })
}

async fn fetch_steam_appdetails(
    client: &reqwest::Client,
    app_id: i64,
    language: &str,
) -> Result<Value, String> {
    let mut url = reqwest::Url::parse("https://store.steampowered.com/api/appdetails")
        .map_err(|error| error.to_string())?;
    url.query_pairs_mut()
        .append_pair("appids", &app_id.to_string())
        .append_pair("l", language)
        .append_pair("cc", "IT");
    let response = client
        .get(url)
        .timeout(Duration::from_secs(18))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?;
    let value = bounded_response_json(response).await?;
    let entry = &value[app_id.to_string()];
    if !entry["success"].as_bool().unwrap_or(false) {
        return Err("Steam non ha trovato un'applicazione pubblica con questo AppID.".to_owned());
    }
    Ok(entry["data"].clone())
}

#[tauri::command]
async fn search_steam_store(
    query: String,
    lang: String,
    state: State<'_, AppDatabase>,
) -> Result<Vec<SteamSearchResult>, String> {
    let steam_lang = steam_language_code(&lang)?;
    let client = shared_http_client()?;
    let mut results = Vec::new();
    if let Some(app_id) = steam_app_id_from_query(&query) {
        let metadata = fetch_steam_wishlist_metadata(app_id, &lang).await?;
        let db = state.0.lock().map_err(|error| error.to_string())?;
        let already_added = db
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM wishlist_games WHERE steam_app_id=?1)",
                [app_id],
                |row| row.get::<_, bool>(0),
            )
            .map_err(|error| error.to_string())?;
        results.push(SteamSearchResult {
            steam_app_id: app_id,
            name: metadata.title,
            tiny_image: metadata.header_image.unwrap_or_default(),
            price_formatted: metadata.price_formatted,
            discount_percent: metadata.discount_percent,
            already_added,
        });
        return Ok(results);
    }
    let mut url = reqwest::Url::parse("https://store.steampowered.com/api/storesearch/")
        .map_err(|error| error.to_string())?;
    url.query_pairs_mut()
        .append_pair("term", query.trim())
        .append_pair("l", steam_lang)
        .append_pair("cc", "IT");
    let response = client
        .get(url)
        .timeout(Duration::from_secs(12))
        .send()
        .await
        .map_err(|error| error.to_string())?
        .error_for_status()
        .map_err(|error| error.to_string())?;
    let response = bounded_response_json(response).await?;
    let db = state.0.lock().map_err(|error| error.to_string())?;
    for item in response["items"].as_array().into_iter().flatten().take(10) {
        let Some(app_id) = item["id"].as_i64() else {
            continue;
        };
        let name = item["name"].as_str().unwrap_or_default().to_owned();
        if name.is_empty() {
            continue;
        }
        let already_added = db
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM wishlist_games WHERE steam_app_id=?1)",
                [app_id],
                |row| row.get::<_, bool>(0),
            )
            .unwrap_or(false);
        results.push(SteamSearchResult {
            steam_app_id: app_id,
            name,
            tiny_image: item["tiny_image"].as_str().unwrap_or_default().to_owned(),
            price_formatted: item["price"]["final_formatted"].as_str().map(str::to_owned),
            discount_percent: item["price"]["discount_percent"].as_i64().unwrap_or(0),
            already_added,
        });
    }
    Ok(results)
}

async fn fetch_wishlist_hltb(title: &str) -> Option<HltbTimes> {
    let client = shared_http_client().ok()?;
    let timestamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .ok()?
        .as_millis();
    let token_response = client
        .get(format!(
            "https://howlongtobeat.com/api/search/site/init?t={timestamp}"
        ))
        .timeout(Duration::from_secs(12))
        .header("referer", "https://howlongtobeat.com/")
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?;
    let token = bounded_response_json(token_response).await.ok()?;
    let token = token["token"].as_str()?;
    let body = serde_json::json!({
        "searchType":"games", "searchTerms":title.split_whitespace().collect::<Vec<_>>(), "searchPage":1, "size":20,
        "searchOptions":{"games":{"userId":0,"platform":"","sortCategory":"popular","rangeCategory":"main","rangeTime":{"min":null,"max":null},"gameplay":{"perspective":"","flow":"","genre":""},"year":"","modifier":""},"users":{"sortCategory":"postcount"},"lists":{"sortCategory":"follows"},"filter":"","sort":0,"randomizer":0},"useCache":true
    });
    let response = client
        .post("https://howlongtobeat.com/api/search/site")
        .header("origin", "https://howlongtobeat.com")
        .header("referer", "https://howlongtobeat.com/")
        .header("content-type", "application/json")
        .header("x-auth-token", token)
        .json(&body)
        .timeout(Duration::from_secs(12))
        .send()
        .await
        .ok()?
        .error_for_status()
        .ok()?;
    let response = bounded_response_json(response).await.ok()?;
    let wanted = normalize_game_title(title);
    let item = response["data"].as_array()?.iter().find(|item| {
        item["game_name"]
            .as_str()
            .is_some_and(|name| normalize_game_title(name) == wanted)
    })?;
    let times = HltbTimes {
        main: seconds_to_hours(&item["comp_main"]),
        extra: seconds_to_hours(&item["comp_plus"]),
        completionist: seconds_to_hours(&item["comp_100"]),
    };
    (times.main.is_some() || times.extra.is_some() || times.completionist.is_some())
        .then_some(times)
}

#[tauri::command]
async fn add_wishlist_game(
    steam_app_id: i64,
    lang: String,
    state: State<'_, AppDatabase>,
) -> Result<WishlistGame, String> {
    let metadata = fetch_steam_wishlist_metadata(steam_app_id, &lang).await?;
    let (cover, hero) = steamgriddb::download_wishlist_artwork(
        metadata.app_id as u64,
        &artwork_dir(),
        "555088da92e43ec02113e540ab09e3e2",
        metadata.header_image.as_deref(),
        metadata.background_image.as_deref(),
    )
    .await;
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::upsert_wishlist_game(
        &db,
        metadata.app_id,
        &metadata.title,
        cover.as_deref(),
        hero.as_deref(),
        metadata.description.as_deref(),
        &metadata.genres,
        metadata.release_text.as_deref(),
        metadata.release_iso.as_deref(),
        metadata.coming_soon,
        metadata.price_cents,
        metadata.initial_price_cents,
        metadata.discount_percent,
        metadata.price_formatted.as_deref(),
        &metadata.currency,
    )
    .map_err(|error| error.to_string())?;
    db::list_wishlist(&db)
        .map_err(|error| error.to_string())?
        .into_iter()
        .find(|game| game.steam_app_id == steam_app_id)
        .ok_or_else(|| "Gioco salvato ma non recuperabile dalla wishlist.".to_owned())
}

#[tauri::command]
async fn get_wishlist_game_full_details(
    wishlist_id: i64,
    lang: String,
    state: State<'_, AppDatabase>,
) -> Result<WishlistGameFullDetails, String> {
    let steam_lang = steam_language_code(&lang)?;
    let (game, cached) = {
        let db = state.0.lock().map_err(|error| error.to_string())?;
        let game = db::list_wishlist(&db)
            .map_err(|error| error.to_string())?
            .into_iter()
            .find(|item| item.id == wishlist_id)
            .ok_or_else(|| "Gioco wishlist non trovato.".to_owned())?;
        let cached = db::get_wishlist_full_details(&db, wishlist_id, &lang)
            .map_err(|error| error.to_string())?;
        (game, cached)
    };
    if let Some(mut details) = cached {
        if details.hero_path.is_some() && details.hero_path == game.hero_path {
            let (hero, _) = steamgriddb::download_wishlist_detail_artwork(
                game.steam_app_id as u64,
                &artwork_dir(),
                "555088da92e43ec02113e540ab09e3e2",
            )
            .await;
            details.hero_path = hero;
            let db = state.0.lock().map_err(|error| error.to_string())?;
            db::save_wishlist_full_details(&db, wishlist_id, &lang, &details)
                .map_err(|error| error.to_string())?;
        }
        return Ok(details);
    }

    let app_id = game.steam_app_id as u64;
    let client = shared_http_client()?;
    let artwork_directory = artwork_dir();
    let (app_data, metadata, trailers, artwork, hltb) = tokio::join!(
        fetch_steam_appdetails(&client, game.steam_app_id, steam_lang),
        steamgriddb::fetch_localized_metadata(app_id, &lang),
        metadata::fetch_trailers_for_app(app_id, &lang),
        steamgriddb::download_wishlist_detail_artwork(
            app_id,
            &artwork_directory,
            "555088da92e43ec02113e540ab09e3e2"
        ),
        fetch_wishlist_hltb(&game.title)
    );
    let app_data = app_data?;
    let mut localized = metadata?;
    localized.trailers = trailers.unwrap_or_default();
    let screenshot_urls = app_data["screenshots"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| {
            item["path_full"]
                .as_str()
                .map(|url| url.replacen("http://", "https://", 1))
        })
        .take(12)
        .collect::<Vec<_>>();
    let screenshot_dir = artwork_dir();
    let mut screenshots = Vec::new();
    for (index, url) in screenshot_urls.iter().enumerate() {
        let parsed = match reqwest::Url::parse(url) {
            Ok(parsed)
                if parsed.scheme() == "https"
                    && parsed.host_str().is_some_and(|host| {
                        host == "steamstatic.com" || host.ends_with(".steamstatic.com")
                    }) =>
            {
                parsed
            }
            _ => continue,
        };
        let stem = screenshot_dir.join(format!("wishlist_{app_id}_screenshot_{index}"));
        if validate_artwork_stem(&stem).is_err() {
            continue;
        }
        let target = stem.with_extension("jpg");
        let saved = if validate_artwork_file(&target).is_ok() {
            true
        } else if let Ok(response) = client
            .get(parsed)
            .timeout(Duration::from_secs(18))
            .send()
            .await
        {
            if let Ok(response) = response.error_for_status() {
                let is_jpeg = response
                    .headers()
                    .get(reqwest::header::CONTENT_TYPE)
                    .and_then(|value| value.to_str().ok())
                    .is_some_and(|value| value.to_ascii_lowercase().starts_with("image/jpeg"));
                if is_jpeg {
                    if let Ok(bytes) = bounded_response_bytes(response, MAX_ARTWORK_BYTES).await {
                        write_artwork_bytes(&target, &bytes).await.is_ok()
                    } else {
                        false
                    }
                } else {
                    false
                }
            } else {
                false
            }
        } else {
            false
        };
        if saved && let Ok(path) = validate_artwork_file(&target) {
            screenshots.push(normalized_display_path(&path));
        }
    }
    let details = WishlistGameFullDetails {
        metadata: localized,
        developer: app_data["developers"]
            .as_array()
            .and_then(|items| items.first())
            .and_then(Value::as_str)
            .map(str::to_owned),
        publisher: app_data["publishers"]
            .as_array()
            .and_then(|items| items.first())
            .and_then(Value::as_str)
            .map(str::to_owned),
        screenshots,
        hero_path: artwork.0,
        logo_path: artwork.1,
        hltb_main: hltb.as_ref().and_then(|times| times.main),
        hltb_extra: hltb.as_ref().and_then(|times| times.extra),
        hltb_completionist: hltb.as_ref().and_then(|times| times.completionist),
    };
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::save_wishlist_full_details(&db, wishlist_id, &lang, &details)
        .map_err(|error| error.to_string())?;
    Ok(details)
}

#[tauri::command]
fn set_wishlist_hero_image(
    wishlist_id: i64,
    hero_url_or_path: String,
    state: State<'_, AppDatabase>,
) -> Result<WishlistGame, String> {
    let path = validate_artwork_file(Path::new(&hero_url_or_path))?;
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::set_wishlist_hero(&db, wishlist_id, &normalized_display_path(&path))
        .map_err(|error| error.to_string())?;
    db::list_wishlist(&db)
        .map_err(|error| error.to_string())?
        .into_iter()
        .find(|game| game.id == wishlist_id)
        .ok_or_else(|| "Gioco wishlist non trovato.".to_owned())
}

#[tauri::command]
fn get_wishlist_games(state: State<'_, AppDatabase>) -> Result<Vec<WishlistGame>, String> {
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::list_wishlist(&db).map_err(|error| error.to_string())
}

#[tauri::command]
async fn refresh_wishlist_metadata(
    lang: String,
    state: State<'_, AppDatabase>,
) -> Result<Vec<WishlistGame>, String> {
    steam_language_code(&lang)?;
    let ids = {
        let db = state.0.lock().map_err(|error| error.to_string())?;
        let mut statement = db
            .prepare("SELECT steam_app_id FROM wishlist_games ORDER BY id")
            .map_err(|error| error.to_string())?;
        statement
            .query_map([], |row| row.get::<_, i64>(0))
            .map_err(|error| error.to_string())?
            .collect::<rusqlite::Result<Vec<_>>>()
            .map_err(|error| error.to_string())?
    };
    for app_id in ids {
        let Ok(metadata) = fetch_steam_wishlist_metadata(app_id, &lang).await else {
            continue;
        };
        let (cover, hero) = steamgriddb::download_wishlist_artwork(
            metadata.app_id as u64,
            &artwork_dir(),
            "555088da92e43ec02113e540ab09e3e2",
            metadata.header_image.as_deref(),
            metadata.background_image.as_deref(),
        )
        .await;
        let db = state.0.lock().map_err(|error| error.to_string())?;
        db::refresh_wishlist_price(
            &db,
            app_id,
            metadata.release_text.as_deref(),
            metadata.release_iso.as_deref(),
            metadata.coming_soon,
            metadata.price_cents,
            metadata.initial_price_cents,
            metadata.discount_percent,
            metadata.price_formatted.as_deref(),
            &metadata.currency,
        )
        .map_err(|error| error.to_string())?;
        db::refresh_wishlist_artwork(&db, app_id, cover.as_deref(), hero.as_deref())
            .map_err(|error| error.to_string())?;
    }
    get_wishlist_games(state)
}

#[tauri::command]
fn update_wishlist_game(
    id: i64,
    priority: String,
    target_price_cents: Option<i64>,
    notes: String,
    release_date_iso: Option<String>,
    state: State<'_, AppDatabase>,
) -> Result<WishlistGame, String> {
    let priority = priority.trim().to_lowercase();
    if !matches!(priority.as_str(), "high" | "medium" | "low") {
        return Err("Priorità non valida.".into());
    }
    if target_price_cents.is_some_and(|price| price < 0) {
        return Err("Il prezzo obiettivo non può essere negativo.".into());
    }
    if release_date_iso
        .as_deref()
        .is_some_and(|date| parse_steam_release_date(date).as_deref() != Some(date))
    {
        return Err("La data deve essere nel formato YYYY-MM-DD.".into());
    }
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::update_wishlist_game(
        &db,
        id,
        &priority,
        target_price_cents,
        &notes,
        release_date_iso.as_deref(),
    )
    .map_err(|error| error.to_string())
}

#[tauri::command]
fn delete_wishlist_game(id: i64, state: State<'_, AppDatabase>) -> Result<(), String> {
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::delete_wishlist_game(&db, id).map_err(|error| error.to_string())
}

#[tauri::command]
fn get_calendar_events(state: State<'_, AppDatabase>) -> Result<Vec<CalendarEvent>, String> {
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::list_calendar_events(&db).map_err(|error| error.to_string())
}

#[tauri::command]
fn add_calendar_event(
    title: String,
    event_date: String,
    category: String,
    url: String,
    notes: String,
    state: State<'_, AppDatabase>,
) -> Result<CalendarEvent, String> {
    if title.trim().is_empty()
        || parse_steam_release_date(&event_date).as_deref() != Some(event_date.as_str())
    {
        return Err("Titolo e data valida sono obbligatori.".into());
    }
    if !url.trim().is_empty() {
        validate_http_url(url.trim())?;
    }
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::add_calendar_event(&db, title.trim(), &event_date, &category, &url, &notes)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn update_calendar_event(
    id: i64,
    title: String,
    event_date: String,
    category: String,
    url: String,
    notes: String,
    state: State<'_, AppDatabase>,
) -> Result<CalendarEvent, String> {
    if title.trim().is_empty()
        || parse_steam_release_date(&event_date).as_deref() != Some(event_date.as_str())
    {
        return Err("Titolo e data valida sono obbligatori.".into());
    }
    if !url.trim().is_empty() {
        validate_http_url(url.trim())?;
    }
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::update_calendar_event(&db, id, title.trim(), &event_date, &category, &url, &notes)
        .map_err(|error| error.to_string())
}

#[tauri::command]
fn delete_calendar_event(id: i64, state: State<'_, AppDatabase>) -> Result<(), String> {
    let db = state.0.lock().map_err(|error| error.to_string())?;
    db::delete_calendar_event(&db, id).map_err(|error| error.to_string())
}

#[tauri::command]
async fn clear_artwork_cache(state: State<'_, AppDatabase>) -> Result<(), String> {
    tokio::task::spawn_blocking(|| {
        validate_artwork_stem(&artwork_dir().join("_validation"))?;
        let dir = artwork_dir()
            .canonicalize()
            .map_err(|error| error.to_string())?;
        if dir.exists() {
            for entry in std::fs::read_dir(&dir).map_err(|error| error.to_string())? {
                let entry = entry.map_err(|error| error.to_string())?;
                let file_name = entry.file_name();
                let file_name = file_name.to_string_lossy();
                let custom_asset = file_name.starts_with("game_") && file_name.contains("_custom_");
                if custom_asset || file_name.starts_with("wishlist_") {
                    continue;
                }
                let path = entry.path();
                if entry
                    .file_type()
                    .map_err(|error| error.to_string())?
                    .is_dir()
                {
                    std::fs::remove_dir_all(path).map_err(|error| error.to_string())?;
                } else {
                    std::fs::remove_file(path).map_err(|error| error.to_string())?;
                }
            }
        }
        std::fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
        Ok::<(), String>(())
    })
    .await
    .map_err(|error| error.to_string())??;
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.execute("UPDATE games SET cover_path=CASE WHEN custom_cover=1 THEN cover_path ELSE NULL END,hero_path=CASE WHEN custom_hero=1 THEN hero_path ELSE NULL END,logo_path=CASE WHEN logo_path LIKE '%_custom_logo.%' THEN logo_path ELSE NULL END,icon_path=CASE WHEN icon_path LIKE '%_custom_icon.%' THEN icon_path ELSE NULL END,hero_gallery='[]',screenshots='[]',updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now')", []).map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn reset_library(state: State<'_, AppDatabase>) -> Result<(), String> {
    let db = state.0.lock().map_err(|e| e.to_string())?;
    db.execute("DELETE FROM games", [])
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            get_games,
            get_settings,
            tray_open_view,
            tray_quit_app,
            open_external_url,
            check_update,
            run_update_setup,
            open_install_folder,
            save_settings,
            launch_game,
            update_game_status,
            update_game_notes,
            calculate_game_disk_size,
            calculate_missing_disk_sizes,
            get_collections,
            create_collection,
            rename_collection,
            delete_collection,
            toggle_game_in_collection,
            set_game_collections,
            update_game_details,
            set_game_custom_asset,
            delete_game,
            pick_executable_file,
            pick_image_file,
            get_game_hltb,
            toggle_favorite,
            update_hero_image,
            scan_pc,
            import_store_libraries,
            add_game,
            add_scan_folder,
            remove_scan_folder,
            sync_steamgriddb_artwork,
            fetch_game_requirements,
            fetch_game_details,
            get_game_localized_metadata,
            epic_webview_show,
            epic_webview_hide,
            epic_webview_resize,
            epic_webview_navigate,
            epic_webview_action,
            search_steam_store,
            add_wishlist_game,
            get_wishlist_game_full_details,
            set_wishlist_hero_image,
            get_wishlist_games,
            refresh_wishlist_metadata,
            update_wishlist_game,
            delete_wishlist_game,
            get_calendar_events,
            add_calendar_event,
            update_calendar_event,
            delete_calendar_event,
            clear_artwork_cache,
            reset_library
        ])
        .setup(|app| {
            let migrated_from = initialize_data_dir(app.handle()).map_err(std::io::Error::other)?;
            let database =
                db::open(&data_dir().join("library.sqlite3")).map_err(std::io::Error::other)?;
            if let Some(legacy) = migrated_from {
                db::relocate_artwork_paths(&database, &legacy.join("artwork"), &artwork_dir())
                    .map_err(std::io::Error::other)?;
                std::fs::write(data_dir().join(".legacy-local-data-migrated-v1"), b"1")?;
            }
            if let Err(error) = import_custom_covers(&database) {
                crate::debug_log!("{error}");
            }
            let http_client = shared_http_client().map_err(std::io::Error::other)?;
            app.manage(AppHttpClient(http_client));
            app.manage(AppDatabase(Mutex::new(database)));
            app.manage(EpicWebviewState::default());
            if let Some(main_webview) = app.get_webview("main") {
                harden_webview(&main_webview);
            }
            if let Some(main_window) = app.get_webview_window("main") {
                let _ = main_window.maximize();
                let _ = main_window.show();
                let _ = main_window.set_focus();
            }
            if let Some(tray_menu_webview) = app.get_webview("tray-menu") {
                harden_webview(&tray_menu_webview);
            }
            if let Some(icon) = app.default_window_icon() {
                TrayIconBuilder::new()
                    .icon(icon.clone())
                    .show_menu_on_left_click(false)
                    .on_tray_icon_event(|tray, event| {
                        if let TrayIconEvent::Click {
                            button: MouseButton::Left,
                            button_state: MouseButtonState::Up,
                            ..
                        } = event
                        {
                            let app = tray.app_handle();
                            if let Some(main) = app.get_webview_window("main") {
                                let _ = main.unminimize();
                                let _ = main.maximize();
                                let _ = main.show();
                                let _ = main.set_focus();
                                restore_epic_webview(app);
                            }
                        }
                    })
                    .build(app)?;
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                match event {
                    WindowEvent::Focused(false) => {
                        hide_epic_webview_for_minimize(window.app_handle());
                        let _ = window.emit("epic-main-focus", false);
                    }
                    WindowEvent::Focused(true) => {
                        restore_epic_webview(window.app_handle());
                        let _ = window.emit("epic-main-focus", true);
                    }
                    WindowEvent::Resized(size) if size.width == 0 || size.height == 0 => {
                        hide_epic_webview_for_minimize(window.app_handle());
                    }
                    WindowEvent::Resized(size)
                        if size.width > 0
                            && size.height > 0
                            && !window.is_minimized().unwrap_or(false) =>
                    {
                        restore_epic_webview(window.app_handle());
                    }
                    _ => {}
                }
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                if window.label() == "main"
                    && let Some(epic) = window.app_handle().get_webview("epic-store")
                {
                    let _ = epic.hide();
                }
                let state = window.state::<AppDatabase>();
                let hide = state
                    .0
                    .lock()
                    .ok()
                    .and_then(|db| db::setting(&db, "close_to_tray").ok())
                    .is_some_and(|v| v == "true");
                if hide {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running Game Launcher");
}

#[cfg(test)]
mod core_regression_tests {
    use super::{
        copy_missing_data, has_unsafe_launch_characters, import_custom_covers_from,
        parse_steam_release_date, scan_custom_folders, steam_app_type_is_game,
        validate_apps_folder_uri, validate_epic_launch_uri, validate_http_url,
        validate_steam_launch_uri,
    };
    use std::path::Path;

    #[test]
    fn custom_folder_scan_keeps_only_games_and_uses_readable_titles() {
        let root = std::env::temp_dir().join(format!(
            "game-launcher-custom-scan-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&root);
        let write_exe = |relative: &str, size: usize| {
            let path = root.join(relative);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, vec![0u8; size]).unwrap();
        };
        write_exe(
            "Forza Horizon 6/Binaries/Win64/ForzaHorizon6-Win64-Shipping.exe",
            200_000,
        );
        write_exe(
            "Forza Horizon 6/EasyAntiCheat/EasyAntiCheat_EOS_Setup.exe",
            100_000,
        );
        write_exe("Forza Horizon 6/unins000.exe", 100_000);
        write_exe("_CommonRedist/vcredist_x64.exe", 200_000);
        write_exe("Some Program/setup.exe", 200_000);
        write_exe(
            "Wallpaper Engine Launcher/launcher.exe",
            200_000,
        );
        write_exe("ItTakesTwo/ItTakesTwo.exe", 100_000);
        write_exe("ItTakesTwo/UnityCrashHandler64.exe", 100_000);

        let games = scan_custom_folders(vec![root.to_string_lossy().into_owned()]);
        let titles: Vec<_> = games.iter().map(|game| game.title.as_str()).collect();
        assert_eq!(titles, vec!["Forza Horizon 6", "It Takes Two"]);
        assert!(games
            .iter()
            .all(|game| !game.launch_target.to_ascii_lowercase().contains("vcredist")));
        assert!(games
            .iter()
            .all(|game| !game.launch_target.to_ascii_lowercase().contains("setup")));
        assert!(games
            .iter()
            .all(|game| !game.launch_target.to_ascii_lowercase().contains("crashhandler")));
        assert_eq!(
            games
                .iter()
                .find(|game| game.title == "Forza Horizon 6")
                .unwrap()
                .launch_target,
            root.join("Forza Horizon 6")
                .join("Binaries")
                .join("Win64")
                .join("ForzaHorizon6-Win64-Shipping.exe")
                .to_string_lossy()
        );
        let _ = std::fs::remove_dir_all(&root);

        assert!(steam_app_type_is_game("game"));
        assert!(!steam_app_type_is_game("software"));
        assert!(!steam_app_type_is_game("video"));
    }

    #[test]
    fn disk_size_walks_nested_directories_and_resolves_executable_parent() {
        let root =
            std::env::temp_dir().join(format!("game-launcher-disk-size-{}", std::process::id()));
        let install = root.join("Game Folder");
        let nested = install.join("data").join("levels");
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&nested).unwrap();
        std::fs::write(install.join("game.exe"), [0u8; 11]).unwrap();
        std::fs::write(nested.join("level.bin"), [0u8; 37]).unwrap();

        let db = super::db::open(Path::new(":memory:")).unwrap();
        let executable = install.join("game.exe").to_string_lossy().into_owned();
        db.execute(
            "INSERT INTO games(title,platform,executable) VALUES('Disk test','Manual',?1)",
            [&executable],
        )
        .unwrap();
        let game = super::db::get(&db, 1).unwrap();
        let resolved = super::resolve_game_install_directory(&game, None).unwrap();

        assert_eq!(resolved, install);
        assert_eq!(super::calculate_directory_size(&resolved), Some(48));
        assert_eq!(super::calculate_directory_size(&root.join("missing")), None);
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn missing_disk_sizes_are_persisted_for_the_whole_library() {
        let root =
            std::env::temp_dir().join(format!("game-launcher-disk-batch-{}", std::process::id()));
        let install = root.join("Installed Game");
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&install).unwrap();
        std::fs::write(install.join("content.dat"), [0u8; 73]).unwrap();

        let db = super::db::open(Path::new(":memory:")).unwrap();
        let install_text = install.to_string_lossy().into_owned();
        db.execute(
            "INSERT INTO games(title,platform,executable,install_path,install_dir,disk_size_bytes) VALUES('Batch test','GOG','missing.exe',?1,?1,0)",
            [&install_text],
        ).unwrap();
        let state = super::AppDatabase(std::sync::Mutex::new(db));
        let runtime = tokio::runtime::Builder::new_multi_thread()
            .enable_all()
            .build()
            .unwrap();
        let games = runtime
            .block_on(super::calculate_missing_disk_sizes_internal(&state))
            .unwrap();

        assert_eq!(games[0].disk_size_bytes, Some(73));
        let _ = std::fs::remove_dir_all(root);
    }

    #[test]
    fn hltb_times_are_rounded_to_half_hours() {
        assert_eq!(super::seconds_to_hours(&serde_json::json!(3600)), Some(1.0));
        assert_eq!(super::seconds_to_hours(&serde_json::json!(5400)), Some(1.5));
        assert_eq!(super::seconds_to_hours(&serde_json::json!(7199)), Some(2.0));
        assert_eq!(super::seconds_to_hours(&serde_json::json!(0)), None);
    }

    #[test]
    fn windows_argument_parser_preserves_quoted_paths_and_empty_arguments() {
        assert_eq!(
            super::parse_windows_arguments(
                r#"--profile "D:\Games Library\save" --flag "two words""#
            ),
            vec!["--profile", r"D:\Games Library\save", "--flag", "two words"]
        );
        assert_eq!(super::parse_windows_arguments(r#""#), Vec::<String>::new());
    }

    #[test]
    fn imports_all_available_custom_covers_and_updates_matching_games() {
        let root = std::env::temp_dir().join(format!(
            "game-launcher-custom-cover-import-{}",
            std::process::id()
        ));
        let downloads = root.join("Downloads");
        let artwork = root.join("artwork");
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&downloads).unwrap();
        let db = super::db::open(Path::new(":memory:")).unwrap();
        for (title, executable) in [
            ("Professor Layton and the New World of Steam", "layton.exe"),
            ("FINAL FANTASY RESONANCE", "resonance.exe"),
            ("Potato Please", "potato.exe"),
        ] {
            db.execute(
                "INSERT INTO games(title,platform,executable) VALUES(?1,'Steam',?2)",
                rusqlite::params![title, executable],
            )
            .unwrap();
        }
        for name in [
            "Professor_Layton_and_the_New_World_of_Steam_cover.jpg",
            "Final_Fantasy_Resonance_cover.jpg",
            "Potato_Please_cover.jpg",
        ] {
            std::fs::write(downloads.join(name), name.as_bytes()).unwrap();
        }

        import_custom_covers_from(&db, &downloads, &artwork).unwrap();
        let rows: Vec<(String, String, i64)> = {
            let mut statement = db
                .prepare("SELECT title,cover_path,custom_cover FROM games ORDER BY id")
                .unwrap();
            statement
                .query_map([], |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)))
                .unwrap()
                .collect::<rusqlite::Result<_>>()
                .unwrap()
        };
        assert_eq!(rows.len(), 3);
        assert_eq!(rows[0].2, 1);
        assert!(rows[0].1.ends_with("professor_layton_custom_cover.jpg"));
        assert_eq!(rows[1].2, 1);
        assert!(
            rows[1]
                .1
                .ends_with("final_fantasy_resonance_custom_cover.jpg")
        );
        assert_eq!(rows[2].2, 1);
        assert!(rows[2].1.ends_with("potato_please_custom_cover.jpg"));
        for name in [
            "professor_layton_custom_cover.jpg",
            "final_fantasy_resonance_custom_cover.jpg",
            "potato_please_custom_cover.jpg",
        ] {
            assert!(artwork.join(name).is_file());
        }
        drop(db);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn steam_release_dates_parse_localized_exact_dates_and_ignore_tba_ranges() {
        assert_eq!(
            parse_steam_release_date("22 Oct, 2026").as_deref(),
            Some("2026-10-22")
        );
        assert_eq!(
            parse_steam_release_date("Oct 22, 2026").as_deref(),
            Some("2026-10-22")
        );
        assert_eq!(
            parse_steam_release_date("22 ott 2026").as_deref(),
            Some("2026-10-22")
        );
        assert_eq!(
            parse_steam_release_date("22 févr 2027").as_deref(),
            Some("2027-02-22")
        );
        assert_eq!(parse_steam_release_date("Q4 2026"), None);
        assert_eq!(parse_steam_release_date("Coming soon"), None);
        assert_eq!(parse_steam_release_date("To be announced"), None);
        assert_eq!(parse_steam_release_date("31 Feb, 2027"), None);
    }

    #[test]
    fn external_urls_and_platform_launch_targets_reject_unexpected_schemes_and_injection() {
        assert!(validate_http_url("https://store.steampowered.com").is_ok());
        assert!(validate_http_url("http://example.test/path").is_ok());
        for value in [
            "javascript:alert(1)",
            "file:///C:/Windows/win.ini",
            "data:text/html,test",
            "vbscript:msgbox(1)",
            "ms-msdt:/id",
            "https://user:pass@example.test",
        ] {
            assert!(
                validate_http_url(value).is_err(),
                "accepted unsafe URL: {value}"
            );
        }
        assert!(validate_steam_launch_uri("steam://rungameid/440").is_ok());
        assert!(validate_steam_launch_uri("steam://rungameid/440?x=1").is_err());
        assert!(
            validate_epic_launch_uri(
                "com.epicgames.launcher://apps/sample-game?action=launch&silent=true"
            )
            .is_ok()
        );
        assert!(validate_epic_launch_uri("https://example.test/apps/sample-game").is_err());
        assert!(
            validate_apps_folder_uri("shell:AppsFolder\\Microsoft.GamingApp_8wekyb3d8bbwe!Game")
                .is_ok()
        );
        assert!(validate_apps_folder_uri("shell:AppsFolder\\Game&bad").is_err());
        assert!(has_unsafe_launch_characters("--name test;calc.exe"));
        assert!(has_unsafe_launch_characters("--name test\r\ncalc.exe"));
        assert!(!has_unsafe_launch_characters("-windowed -novid"));
    }

    #[test]
    fn data_directory_migration_copies_missing_files_without_overwriting_or_deleting_source() {
        let root =
            std::env::temp_dir().join(format!("game-launcher-data-copy-{}", std::process::id()));
        let source = root.join("legacy");
        let destination = root.join("app-data");
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(source.join("epic-webview-data")).unwrap();
        std::fs::create_dir_all(source.join("artwork")).unwrap();
        std::fs::create_dir_all(&destination).unwrap();
        std::fs::write(source.join("library.sqlite3"), b"database").unwrap();
        std::fs::write(
            source.join("epic-webview-data").join("session.dat"),
            b"login-session",
        )
        .unwrap();
        std::fs::write(
            source.join("artwork").join("custom-cover.jpg"),
            b"custom-art",
        )
        .unwrap();
        std::fs::write(source.join("settings.ini"), b"legacy").unwrap();
        std::fs::write(source.join("empty-target.ini"), b"fill-empty-file").unwrap();
        std::fs::write(destination.join("settings.ini"), b"existing").unwrap();
        std::fs::write(destination.join("empty-target.ini"), b"").unwrap();

        copy_missing_data(&source, &destination).unwrap();
        assert_eq!(
            std::fs::read(destination.join("library.sqlite3")).unwrap(),
            b"database"
        );
        assert_eq!(
            std::fs::read(destination.join("epic-webview-data").join("session.dat")).unwrap(),
            b"login-session"
        );
        assert_eq!(
            std::fs::read(destination.join("artwork").join("custom-cover.jpg")).unwrap(),
            b"custom-art"
        );
        assert_eq!(
            std::fs::read(destination.join("settings.ini")).unwrap(),
            b"existing"
        );
        assert_eq!(
            std::fs::read(destination.join("empty-target.ini")).unwrap(),
            b"fill-empty-file"
        );
        assert!(source.join("library.sqlite3").is_file());
        assert!(
            source
                .join("epic-webview-data")
                .join("session.dat")
                .is_file()
        );

        let protected_source = root.join("legacy-existing-db");
        let protected_destination = root.join("app-data-existing-db");
        std::fs::create_dir_all(protected_source.join("epic-webview-data")).unwrap();
        std::fs::create_dir_all(&protected_destination).unwrap();
        std::fs::write(protected_source.join("library.sqlite3"), b"legacy-db").unwrap();
        std::fs::write(protected_source.join("library.sqlite3-wal"), b"legacy-wal").unwrap();
        std::fs::write(
            protected_source
                .join("epic-webview-data")
                .join("session.dat"),
            b"legacy-session",
        )
        .unwrap();
        std::fs::write(protected_destination.join("library.sqlite3"), b"current-db").unwrap();
        copy_missing_data(&protected_source, &protected_destination).unwrap();
        assert_eq!(
            std::fs::read(protected_destination.join("library.sqlite3")).unwrap(),
            b"current-db"
        );
        assert!(!protected_destination.join("library.sqlite3-wal").exists());
        assert_eq!(
            std::fs::read(
                protected_destination
                    .join("epic-webview-data")
                    .join("session.dat")
            )
            .unwrap(),
            b"legacy-session"
        );

        std::fs::remove_dir_all(root).unwrap();
    }
}

#[cfg(test)]
mod playtime_tests {
    use super::*;

    #[test]
    fn folder_match_ignores_case_and_shared_prefixes() {
        let root = PathBuf::from(r"C:\Games\Coloring Game 5");
        assert!(path_is_inside(
            Path::new(r"C:\Games\Coloring Game 5\game.exe"),
            &root
        ));
        assert!(path_is_inside(
            Path::new(r"c:\games\coloring game 5\bin\game.exe"),
            &root
        ));
        assert!(!path_is_inside(
            Path::new(r"C:\Games\Coloring Game 5 Extra\game.exe"),
            &root
        ));
        assert!(!path_is_inside(Path::new(r"C:\Games\other\game.exe"), &root));
        assert!(!path_is_inside(Path::new(r"C:\Games\game.exe"), &root));
        assert!(!path_is_inside(Path::new("game.exe"), &PathBuf::new()));
    }

    #[test]
    fn one_monitor_for_each_game() {
        let game_id = 987_654_321;
        let first = SessionGuard::acquire(game_id).expect("first monitor");
        assert!(SessionGuard::acquire(game_id).is_none());
        drop(first);
        let second = SessionGuard::acquire(game_id).expect("monitor after the first ends");
        drop(second);
    }

    #[cfg(windows)]
    #[test]
    fn finds_a_running_process_inside_a_folder() {
        let system32 = PathBuf::from(
            std::env::var("SystemRoot").unwrap_or_else(|_| "C:\\Windows".to_string()),
        )
        .join("System32");
        let mut command = Command::new(system32.join("ping.exe"));
        command.args(["-n", "8", "127.0.0.1"]);
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        let Ok(mut child) = command.spawn() else {
            return;
        };
        thread::sleep(Duration::from_millis(700));
        let inside = process_running_in(std::slice::from_ref(&system32));
        let _ = child.kill();
        let _ = child.wait();
        assert!(inside, "ping.exe should be found inside System32");
        assert!(!process_running_in(&[system32.join("__ludex_missing_folder__")]));
    }
}

#[cfg(test)]
mod update_tests {
    use super::*;

    #[test]
    fn newer_versions_are_detected() {
        assert!(is_newer_version("0.3.2", "0.3.1"));
        assert!(is_newer_version("v0.4.0", "0.3.9"));
        assert!(is_newer_version("1.0", "0.9.9"));
        assert!(!is_newer_version("0.3.1", "0.3.1"));
        assert!(!is_newer_version("0.3.0", "0.3.1"));
        assert!(!is_newer_version("", "0.3.1"));
        assert!(!is_newer_version("beta", "0.3.1"));
    }
}
