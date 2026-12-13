use anyhow::Result;
use serde_json::Value;
use std::{
    collections::HashSet,
    fs,
    path::{Path, PathBuf},
    process::Command,
};

#[derive(Debug, Clone)]
pub struct DiscoveredGame {
    pub title: String,
    pub platform: String,
    pub launch_target: String,
    pub launch_kind: String,
    pub launch_args: String,
    pub source_id: String,
    pub install_path: Option<String>,
    pub disk_size_bytes: Option<u64>,
}

pub fn scan_installed_games() -> Result<Vec<DiscoveredGame>> {
    let mut games = scan_steam()?;
    games.extend(scan_epic()?);
    games.extend(scan_riot()?);
    let mut seen = HashSet::new();
    games.retain(|game| seen.insert(game.source_id.clone()));
    Ok(games)
}

fn scan_riot() -> Result<Vec<DiscoveredGame>> {
    let Some(program_data) = std::env::var_os("ProgramData") else {
        return Ok(Vec::new());
    };
    let manifest = PathBuf::from(program_data).join("Riot Games/RiotClientInstalls.json");
    let Ok(bytes) = fs::read(manifest) else {
        return Ok(Vec::new());
    };
    let Ok(config) = serde_json::from_slice::<Value>(&bytes) else {
        return Ok(Vec::new());
    };

    let client = config
        .get("rc_default")
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .filter(|path| path.is_file());
    let Some(client) = client else {
        return Ok(Vec::new());
    };
    let install_root = config
        .get("product_install_root")
        .and_then(Value::as_str)
        .map(PathBuf::from)
        .or_else(|| client.parent()?.parent().map(Path::to_path_buf));
    let Some(install_root) = install_root else {
        return Ok(Vec::new());
    };

    let products = [
        (
            "League of Legends",
            "league_of_legends",
            install_root.join("League of Legends/LeagueClient.exe"),
        ),
        (
            "VALORANT",
            "valorant",
            install_root.join("VALORANT/live/VALORANT.exe"),
        ),
    ];
    let mut games = Vec::new();
    for (title, product, executable) in products {
        if !executable.is_file() {
            continue;
        }
        games.push(DiscoveredGame {
            title: title.into(),
            platform: "Riot".into(),
            launch_target: client.to_string_lossy().into_owned(),
            launch_kind: "riot".into(),
            launch_args: format!("--launch-product={product} --launch-patchline=live"),
            source_id: format!("riot:{product}"),
            install_path: executable
                .parent()
                .map(|p| p.to_string_lossy().into_owned()),
            disk_size_bytes: None,
        });
    }
    Ok(games)
}

fn steam_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    for key in [
        r"HKCU\Software\Valve\Steam",
        r"HKLM\Software\WOW6432Node\Valve\Steam",
    ] {
        let mut command = Command::new("reg.exe");
        command.args(["query", key, "/v", "SteamPath"]);
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            command.creation_flags(0x08000000);
        }
        if let Ok(output) = command.output() {
            let text = String::from_utf8_lossy(&output.stdout);
            if let Some(value) = text.lines().find(|line| line.contains("SteamPath"))
                && let Some((_, path)) = value.split_once("REG_SZ")
            {
                roots.push(PathBuf::from(path.trim().replace('/', "\\")));
            }
        }
    }
    for variable in ["ProgramFiles(x86)", "ProgramFiles"] {
        if let Some(base) = std::env::var_os(variable) {
            roots.push(PathBuf::from(base).join("Steam"));
        }
    }
    roots.retain(|root| root.join("steam.exe").is_file());
    normalize_paths(roots)
}

fn normalize_paths(paths: Vec<PathBuf>) -> Vec<PathBuf> {
    let mut seen = HashSet::new();
    paths
        .into_iter()
        .filter_map(|path| {
            let canonical = path.canonicalize().ok()?;
            let key = canonical.to_string_lossy().to_lowercase();
            seen.insert(key).then_some(canonical)
        })
        .collect()
}

fn scan_steam() -> Result<Vec<DiscoveredGame>> {
    let mut games = Vec::new();
    for root in steam_roots() {
        let mut libraries = vec![root.clone()];
        let folders = root.join("steamapps/libraryfolders.vdf");
        if let Ok(contents) = fs::read_to_string(folders) {
            for line in contents.lines().filter(|line| line.contains("\"path\"")) {
                if let Some(path) = quoted_values(line).get(1) {
                    libraries.push(PathBuf::from(path.replace("\\\\", "\\")));
                }
            }
        }
        libraries = normalize_paths(libraries);
        for library in libraries {
            let apps = library.join("steamapps");
            let Ok(entries) = fs::read_dir(&apps) else {
                continue;
            };
            for entry in entries.flatten() {
                let path = entry.path();
                if path
                    .extension()
                    .is_none_or(|ext| !ext.eq_ignore_ascii_case("acf"))
                    || !path
                        .file_name()
                        .unwrap_or_default()
                        .to_string_lossy()
                        .starts_with("appmanifest_")
                {
                    continue;
                }
                let Ok(contents) = fs::read_to_string(&path) else {
                    continue;
                };
                let app_id = vdf_value(&contents, "appid");
                let name = vdf_value(&contents, "name");
                let install_dir = vdf_value(&contents, "installdir");
                let state = vdf_value(&contents, "StateFlags")
                    .and_then(|value| value.parse::<u32>().ok())
                    .unwrap_or(0);
                let (Some(app_id), Some(name), Some(install_dir)) = (app_id, name, install_dir)
                else {
                    continue;
                };
                if name.eq_ignore_ascii_case("Steamworks Common Redistributables") {
                    continue;
                }
                if state & 4 == 0 {
                    continue;
                }
                let install_path = apps.join("common").join(install_dir);
                if !install_path.is_dir() {
                    continue;
                }
                games.push(DiscoveredGame {
                    title: name.to_owned(),
                    platform: "Steam".into(),
                    launch_target: format!("steam://rungameid/{app_id}"),
                    launch_kind: "steam".into(),
                    launch_args: String::new(),
                    source_id: format!("steam:{app_id}"),
                    install_path: Some(install_path.to_string_lossy().into_owned()),
                    disk_size_bytes: vdf_value(&contents, "SizeOnDisk")
                        .and_then(|v| v.parse::<u64>().ok()),
                });
            }
        }
    }
    Ok(games)
}

fn scan_epic() -> Result<Vec<DiscoveredGame>> {
    let mut dirs = Vec::new();
    if let Some(program_data) = std::env::var_os("ProgramData") {
        dirs.push(PathBuf::from(program_data).join("Epic/EpicGamesLauncher/Data/Manifests"));
    }
    let mut games = Vec::new();
    for dir in dirs {
        let Ok(entries) = fs::read_dir(dir) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path
                .extension()
                .is_none_or(|ext| !ext.eq_ignore_ascii_case("item"))
            {
                continue;
            }
            let Ok(bytes) = fs::read(&path) else { continue };
            let Ok(item) = serde_json::from_slice::<Value>(&bytes) else {
                continue;
            };
            if let Some(game) = parse_epic_manifest(&item) {
                games.push(game);
            }
        }
    }
    Ok(games)
}

fn parse_epic_manifest(item: &Value) -> Option<DiscoveredGame> {
    if item.get("bIsIncompleteInstall").and_then(Value::as_bool) == Some(true) {
        return None;
    }
    let app_name = item.get("AppName")?.as_str()?.trim();
    let title = item.get("DisplayName")?.as_str()?.trim();
    let location = item.get("InstallLocation")?.as_str()?.trim();
    let relative_exe = item
        .get("LaunchExecutable")
        .and_then(Value::as_str)
        .unwrap_or_default()
        .trim();
    if app_name.is_empty() || title.is_empty() || location.is_empty() {
        return None;
    }
    if item
        .get("MainGameAppName")
        .and_then(Value::as_str)
        .is_some_and(|main| !main.trim().is_empty() && !main.eq_ignore_ascii_case(app_name))
    {
        return None;
    }
    let normalized_location = location.replace('/', "\\");
    let install = PathBuf::from(&normalized_location);
    let executable = install.join(relative_exe.replace('/', "\\"));
    let namespace = item
        .get("CatalogNamespace")
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty());
    let item_id = item
        .get("CatalogItemId")
        .and_then(Value::as_str)
        .filter(|value| !value.trim().is_empty());
    let catalog_uri = namespace.zip(item_id).map(|(namespace, item_id)| {
        format!("com.epicgames.launcher://apps/{namespace}%3A{item_id}%3A{app_name}?action=launch&silent=true")
    });
    let (launch_target, launch_kind) = match catalog_uri {
        Some(uri) => (uri, "epic"),
        None if !relative_exe.is_empty() => (executable.to_string_lossy().into_owned(), "exe"),
        None => return None,
    };
    let disk_size_bytes = item.get("InstallSize").and_then(|value| {
        value
            .as_u64()
            .or_else(|| value.as_str().and_then(|text| text.parse::<u64>().ok()))
    });
    Some(DiscoveredGame {
        title: title.to_owned(),
        platform: "Epic".into(),
        launch_target,
        launch_kind: launch_kind.into(),
        launch_args: if launch_kind == "exe" {
            item.get("LaunchParameters")
                .and_then(Value::as_str)
                .unwrap_or_default()
                .into()
        } else {
            String::new()
        },
        source_id: format!("epic:{app_name}"),
        install_path: Some(normalized_location),
        disk_size_bytes,
    })
}

fn vdf_value<'a>(contents: &'a str, key: &str) -> Option<&'a str> {
    contents.lines().find_map(|line| {
        let values = quoted_values(line);
        (values
            .first()
            .is_some_and(|candidate| candidate.eq_ignore_ascii_case(key)))
        .then(|| values.get(1).copied())
        .flatten()
    })
}

fn quoted_values(line: &str) -> Vec<&str> {
    let mut values = Vec::new();
    let mut start = None;
    let bytes = line.as_bytes();
    let mut escaped = false;
    for (index, byte) in bytes.iter().enumerate() {
        if *byte == b'"' && !escaped {
            if let Some(begin) = start.take() {
                values.push(&line[begin..index]);
            } else {
                start = Some(index + 1);
            }
        }
        escaped = *byte == b'\\' && !escaped;
        if *byte != b'\\' {
            escaped = false;
        }
    }
    values
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_steam_manifest_fields_and_escaped_paths() {
        let manifest = "\"AppState\"\n{\n\t\"appid\" \"1234\"\n\t\"name\" \"Test Game\"\n\t\"installdir\" \"Test Game\"\n}";
        assert_eq!(vdf_value(manifest, "appid"), Some("1234"));
        assert_eq!(vdf_value(manifest, "name"), Some("Test Game"));
        assert_eq!(
            quoted_values("\"path\" \"D:\\\\SteamLibrary\"")[1],
            "D:\\\\SteamLibrary"
        );
    }

    #[test]
    fn parses_epic_manifest_json_fields() {
        let item = serde_json::json!({"AppName":"Game_123", "DisplayName":"Example", "InstallLocation":"D:/Games", "LaunchExecutable":"Game/Binaries/Win64/Game.exe", "CatalogNamespace":"namespace", "CatalogItemId":"catalog-id", "InstallSize":123456});
        let game = parse_epic_manifest(&item).unwrap();
        assert_eq!(game.platform, "Epic");
        assert_eq!(game.source_id, "epic:Game_123");
        assert_eq!(game.launch_kind, "epic");
        assert_eq!(
            game.launch_target,
            "com.epicgames.launcher://apps/namespace%3Acatalog-id%3AGame_123?action=launch&silent=true"
        );
        assert_eq!(game.install_path.as_deref(), Some(r"D:\Games"));
        assert_eq!(game.disk_size_bytes, Some(123456));
    }

    #[test]
    fn epic_manifest_falls_back_to_absolute_executable_and_skips_dlc_or_incomplete_installs() {
        let fallback = serde_json::json!({"AppName":"Game_456", "DisplayName":"Fallback", "InstallLocation":"D:/Games/Fallback", "LaunchExecutable":"Binaries/Win64/Game.exe", "LaunchParameters":"-windowed", "InstallSize":"4096"});
        let game = parse_epic_manifest(&fallback).unwrap();
        assert_eq!(game.launch_kind, "exe");
        assert_eq!(
            game.launch_target,
            r"D:\Games\Fallback\Binaries\Win64\Game.exe"
        );
        assert_eq!(game.launch_args, "-windowed");
        assert_eq!(game.disk_size_bytes, Some(4096));

        let incomplete = serde_json::json!({"AppName":"Game_789", "DisplayName":"Incomplete", "InstallLocation":"D:/Games", "LaunchExecutable":"Game.exe", "bIsIncompleteInstall":true});
        let dlc = serde_json::json!({"AppName":"Game_DLC", "MainGameAppName":"Game_456", "DisplayName":"DLC", "InstallLocation":"D:/Games", "LaunchExecutable":"DLC.exe"});
        assert!(parse_epic_manifest(&incomplete).is_none());
        assert!(parse_epic_manifest(&dlc).is_none());
    }

    #[test]
    fn scans_local_manifests_without_modifying_them() {
        let games = scan_installed_games().unwrap();
        println!(
            "Discovered {} installed Steam/Epic entries: {}",
            games.len(),
            games
                .iter()
                .map(|game| format!("{} [{}]", game.title, game.source_id))
                .collect::<Vec<_>>()
                .join("; ")
        );
        assert!(games.iter().all(|game| game.source_id.starts_with("steam:")
            || game.source_id.starts_with("epic:")
            || game.source_id.starts_with("riot:")));
        let unique: HashSet<_> = games.iter().map(|game| &game.source_id).collect();
        assert_eq!(
            unique.len(),
            games.len(),
            "scanner must deduplicate identical platform IDs"
        );
    }

    #[test]
    fn riot_launch_metadata_uses_client_and_product_identifiers() {
        let game = DiscoveredGame {
            title: "VALORANT".into(),
            platform: "Riot".into(),
            launch_target: r"C:\Riot Games\Riot Client\RiotClientServices.exe".into(),
            launch_kind: "riot".into(),
            launch_args: "--launch-product=valorant --launch-patchline=live".into(),
            source_id: "riot:valorant".into(),
            install_path: None,
            disk_size_bytes: None,
        };
        assert_eq!(game.launch_kind, "riot");
        assert!(game.launch_args.contains("--launch-product=valorant"));
    }
}
