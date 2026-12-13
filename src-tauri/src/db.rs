use crate::models::{
    CalendarEvent, Game, LocalizedGameMetadata, WishlistGame, WishlistGameFullDetails,
};
use anyhow::{Context, Result};
use rusqlite::{Connection, OptionalExtension, params};
use serde_json::Value;
use std::path::Path;

pub fn open(path: &Path) -> Result<Connection> {
    if let Some(parent) = path.parent().filter(|p| !p.as_os_str().is_empty()) {
        std::fs::create_dir_all(parent)?;
    }
    let db = Connection::open(path).context("Impossibile aprire il database")?;
    db.pragma_update(None, "foreign_keys", "ON")?;
    db.pragma_update(None, "journal_mode", "WAL")?;
    db.pragma_update(None, "synchronous", "NORMAL")?;
    db.pragma_update(None, "temp_store", "MEMORY")?;
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS games (
        id INTEGER PRIMARY KEY, title TEXT NOT NULL, platform TEXT NOT NULL DEFAULT 'Manual',
        executable TEXT NOT NULL UNIQUE, cover_path TEXT, hero_path TEXT,
        launch_kind TEXT NOT NULL DEFAULT 'exe', launch_args TEXT NOT NULL DEFAULT '',
        source_id TEXT UNIQUE, launches INTEGER NOT NULL DEFAULT 0, last_played TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS idx_games_title ON games(title COLLATE NOCASE);
    CREATE INDEX IF NOT EXISTS idx_games_platform ON games(platform COLLATE NOCASE);
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS game_localized_metadata (
        game_id INTEGER NOT NULL,
        lang TEXT NOT NULL,
        description TEXT,
        release_date TEXT,
        genres_json TEXT,
        categories_json TEXT,
        requirements_min_json TEXT,
        requirements_rec_json TEXT,
        supports_lang INTEGER,
        review_summary TEXT,
        news_json TEXT,
        updated_at INTEGER NOT NULL,
        PRIMARY KEY (game_id, lang)
    );
    CREATE TABLE IF NOT EXISTS collections (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE,
        created_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE TABLE IF NOT EXISTS game_collections (
        game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
        collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
        PRIMARY KEY (game_id, collection_id)
    );
    CREATE TABLE IF NOT EXISTS collection_games (
        collection_id INTEGER NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
        game_id INTEGER NOT NULL REFERENCES games(id) ON DELETE CASCADE,
        PRIMARY KEY (collection_id, game_id)
    );
    INSERT OR IGNORE INTO collection_games(collection_id,game_id) SELECT collection_id,game_id FROM game_collections;
    CREATE INDEX IF NOT EXISTS idx_collection_games_game ON collection_games(game_id);",
    )?;
    db.execute_batch(
        "CREATE TABLE IF NOT EXISTS wishlist_games (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            steam_app_id INTEGER NOT NULL UNIQUE,
            title TEXT NOT NULL,
            cover_path TEXT,
            hero_path TEXT,
            short_description TEXT,
            genres_json TEXT,
            release_date_text TEXT,
            release_date_iso TEXT,
            coming_soon INTEGER NOT NULL DEFAULT 0,
            price_cents INTEGER,
            initial_price_cents INTEGER,
            discount_percent INTEGER NOT NULL DEFAULT 0,
            price_formatted TEXT,
            currency TEXT DEFAULT 'EUR',
            priority TEXT NOT NULL DEFAULT 'medium',
            target_price_cents INTEGER,
            notes TEXT NOT NULL DEFAULT '',
            added_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_wishlist_release ON wishlist_games(release_date_iso);
        CREATE TABLE IF NOT EXISTS wishlist_localized_metadata (
            wishlist_id INTEGER NOT NULL,
            lang TEXT NOT NULL,
            details_json TEXT NOT NULL,
            updated_at INTEGER NOT NULL,
            PRIMARY KEY (wishlist_id, lang)
        );
        CREATE TABLE IF NOT EXISTS calendar_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            event_date TEXT NOT NULL,
            category TEXT NOT NULL DEFAULT 'event',
            url TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            created_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_calendar_event_date ON calendar_events(event_date);",
    )?;
    ensure_columns(
        &db,
        &[
            ("hero_path", "TEXT"),
            ("custom_cover", "INTEGER NOT NULL DEFAULT 0"),
            ("icon_path", "TEXT"),
            ("launch_kind", "TEXT NOT NULL DEFAULT 'exe'"),
            ("launch_args", "TEXT NOT NULL DEFAULT ''"),
            ("source_id", "TEXT"),
            ("favorite", "INTEGER NOT NULL DEFAULT 0"),
            ("description", "TEXT"),
            ("hero_gallery", "TEXT NOT NULL DEFAULT '[]'"),
            ("screenshots", "TEXT NOT NULL DEFAULT '[]'"),
            ("updated_at", "TEXT NOT NULL DEFAULT ''"),
            ("requirements_min", "TEXT NOT NULL DEFAULT '[]'"),
            ("requirements_rec", "TEXT NOT NULL DEFAULT '[]'"),
            ("logo_path", "TEXT"),
            ("trailers", "TEXT NOT NULL DEFAULT '[]'"),
            ("news", "TEXT NOT NULL DEFAULT '[]'"),
            ("genres", "TEXT NOT NULL DEFAULT '[]'"),
            ("features", "TEXT NOT NULL DEFAULT '[]'"),
            ("developer", "TEXT"),
            ("publisher", "TEXT"),
            ("release_date", "TEXT"),
            ("supports_italian", "INTEGER NOT NULL DEFAULT 0"),
            ("review_summary", "TEXT"),
            ("disk_size_bytes", "INTEGER"),
            ("install_path", "TEXT"),
            ("install_dir", "TEXT"),
            ("completion_status", "TEXT NOT NULL DEFAULT 'da_iniziare'"),
            ("personal_notes", "TEXT NOT NULL DEFAULT ''"),
            ("playtime_minutes", "INTEGER NOT NULL DEFAULT 0"),
            ("session_count", "INTEGER NOT NULL DEFAULT 0"),
            ("custom_hero", "INTEGER NOT NULL DEFAULT 0"),
            ("pinned_hero", "INTEGER NOT NULL DEFAULT 0"),
            ("is_pinned_hero", "INTEGER NOT NULL DEFAULT 0"),
            ("hltb_main", "REAL"),
            ("hltb_extra", "REAL"),
            ("hltb_completionist", "REAL"),
            ("hltb_updated_at", "INTEGER NOT NULL DEFAULT 0"),
        ],
    )?;
    db.execute(
        "UPDATE games SET is_pinned_hero=1 WHERE pinned_hero=1 AND is_pinned_hero=0",
        [],
    )?;
    db.execute(
        "UPDATE games SET install_dir=install_path WHERE (install_dir IS NULL OR trim(install_dir)='') AND install_path IS NOT NULL AND trim(install_path)!=''",
        [],
    )?;
    db.execute(
        "UPDATE games SET session_count=launches WHERE session_count=0 AND launches>0",
        [],
    )?;
    db.execute(
        "UPDATE games SET updated_at=CURRENT_TIMESTAMP WHERE updated_at=''",
        [],
    )?;
    db.execute_batch("CREATE UNIQUE INDEX IF NOT EXISTS idx_games_source_id ON games(source_id);")?;
    restore_legacy_artwork(&db, path)?;
    for (key, value) in [
        ("theme", "pure-black"),
        ("minimize_on_launch", "true"),
        ("close_to_tray", "false"),
        ("scan_folders", "[]"),
    ] {
        db.execute(
            "INSERT OR IGNORE INTO settings(key,value) VALUES(?1,?2)",
            params![key, value],
        )?;
    }
    if setting(&db, "steam_official_news_cache_v2")? != "1" {
        clean_legacy_news_cache(&db)?;
        set_setting(&db, "steam_official_news_cache_v2", "1")?;
    }
    db.execute(
        "UPDATE settings SET value='pure-black' WHERE key='theme' AND value NOT IN ('pure-black','lime','crimson-obsidian','emerald-abyss','amethyst-dusk','arctic-light')",
        [],
    )?;
    db.execute("DELETE FROM games WHERE launch_kind='demo'", [])?;
    Ok(db)
}

fn media_file_exists(path: &str) -> bool {
    ["https://", "http://", "asset:", "data:", "blob:"]
        .iter()
        .any(|scheme| path.starts_with(scheme))
        || Path::new(path).is_file()
}

fn legacy_artwork_path(dir: &Path, app_id: u64, kind: &str) -> Option<String> {
    ["jpg", "png", "webp", "avif"].iter().find_map(|extension| {
        let path = dir.join(format!("{app_id}_{kind}.{extension}"));
        path.is_file()
            .then(|| path.to_string_lossy().into_owned())
            .filter(|_| path.metadata().is_ok_and(|metadata| metadata.len() > 0))
    })
}

fn restore_legacy_artwork(db: &Connection, database_path: &Path) -> Result<()> {
    let artwork_dir = database_path
        .parent()
        .unwrap_or_else(|| Path::new("."))
        .join("artwork");
    if !artwork_dir.is_dir() {
        return Ok(());
    }

    let mut statement = db.prepare(
        "SELECT id,source_id,cover_path,hero_path,COALESCE(custom_cover,0) FROM games WHERE source_id LIKE 'steam:%'",
    )?;
    let games = statement
        .query_map([], |row| {
            Ok((
                row.get::<_, i64>(0)?,
                row.get::<_, String>(1)?,
                row.get::<_, Option<String>>(2)?,
                row.get::<_, Option<String>>(3)?,
                row.get::<_, i64>(4)?,
            ))
        })?
        .collect::<rusqlite::Result<Vec<_>>>()?;
    drop(statement);

    for (id, source_id, cover_path, hero_path, custom_cover) in games {
        let Some(app_id) = source_id
            .strip_prefix("steam:")
            .and_then(|value| value.parse::<u64>().ok())
        else {
            continue;
        };
        let cover = (custom_cover == 0
            && cover_path
                .as_deref()
                .is_none_or(|path| !media_file_exists(path)))
        .then(|| legacy_artwork_path(&artwork_dir, app_id, "cover"))
        .flatten();
        let hero = hero_path
            .as_deref()
            .is_none_or(|path| !media_file_exists(path))
            .then(|| legacy_artwork_path(&artwork_dir, app_id, "hero"))
            .flatten();
        if cover.is_some() || hero.is_some() {
            db.execute(
                "UPDATE games SET cover_path=CASE WHEN ?1 IS NOT NULL THEN ?1 ELSE cover_path END,hero_path=CASE WHEN ?2 IS NOT NULL THEN ?2 ELSE hero_path END,updated_at=CURRENT_TIMESTAMP WHERE id=?3",
                rusqlite::params![cover, hero, id],
            )?;
        }
    }
    Ok(())
}

fn rewrite_artwork_path(value: &str, old_root: &str, new_root: &str) -> Option<String> {
    let normalized = value.replace('/', "\\");
    let normalized = normalized.strip_prefix(r"\\?\").unwrap_or(&normalized);
    let old = old_root
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_owned();
    let new = new_root
        .replace('/', "\\")
        .trim_end_matches('\\')
        .to_owned();
    let normalized_lower = normalized.to_ascii_lowercase();
    let old_lower = old.to_ascii_lowercase();
    if !normalized_lower.starts_with(&old_lower) {
        return None;
    }
    let suffix = &normalized[old.len()..];
    if !suffix.is_empty() && !suffix.starts_with('\\') {
        return None;
    }
    Some(format!("{new}{suffix}"))
}

fn rewrite_json_artwork_paths(value: &mut Value, old_root: &str, new_root: &str) -> bool {
    match value {
        Value::String(text) => {
            if let Some(rewritten) = rewrite_artwork_path(text, old_root, new_root) {
                *text = rewritten;
                true
            } else {
                false
            }
        }
        Value::Array(items) => {
            let mut changed = false;
            for item in items {
                changed |= rewrite_json_artwork_paths(item, old_root, new_root);
            }
            changed
        }
        Value::Object(items) => {
            let mut changed = false;
            for item in items.values_mut() {
                changed |= rewrite_json_artwork_paths(item, old_root, new_root);
            }
            changed
        }
        _ => false,
    }
}

pub fn relocate_artwork_paths(db: &Connection, old_root: &Path, new_root: &Path) -> Result<()> {
    if !old_root.is_dir() || !new_root.is_dir() {
        return Ok(());
    }
    let old = old_root.to_string_lossy().into_owned();
    let new = new_root.to_string_lossy().into_owned();

    let games = {
        let mut statement = db.prepare("SELECT id,cover_path,hero_path,icon_path,logo_path,hero_gallery,screenshots,trailers FROM games")?;
        statement
            .query_map([], |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<String>>(2)?,
                    row.get::<_, Option<String>>(3)?,
                    row.get::<_, Option<String>>(4)?,
                    row.get::<_, String>(5)?,
                    row.get::<_, String>(6)?,
                    row.get::<_, String>(7)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    for (id, cover, hero, icon, logo, gallery, screenshots, trailers) in games {
        let cover = cover
            .as_deref()
            .and_then(|path| rewrite_artwork_path(path, &old, &new))
            .or(cover);
        let hero = hero
            .as_deref()
            .and_then(|path| rewrite_artwork_path(path, &old, &new))
            .or(hero);
        let icon = icon
            .as_deref()
            .and_then(|path| rewrite_artwork_path(path, &old, &new))
            .or(icon);
        let logo = logo
            .as_deref()
            .and_then(|path| rewrite_artwork_path(path, &old, &new))
            .or(logo);
        let rewrite_json = |raw: String| {
            let Ok(mut value) = serde_json::from_str::<Value>(&raw) else {
                return raw;
            };
            if rewrite_json_artwork_paths(&mut value, &old, &new) {
                serde_json::to_string(&value).unwrap_or(raw)
            } else {
                raw
            }
        };
        let gallery = rewrite_json(gallery);
        let screenshots = rewrite_json(screenshots);
        let trailers = rewrite_json(trailers);
        db.execute(
            "UPDATE games SET cover_path=?1,hero_path=?2,icon_path=?3,logo_path=?4,hero_gallery=?5,screenshots=?6,trailers=?7 WHERE id=?8",
            params![cover, hero, icon, logo, gallery, screenshots, trailers, id],
        )?;
    }

    let wishlist = {
        let mut statement = db.prepare("SELECT id,cover_path,hero_path FROM wishlist_games")?;
        statement
            .query_map([], |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, Option<String>>(1)?,
                    row.get::<_, Option<String>>(2)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    for (id, cover, hero) in wishlist {
        let cover = cover
            .as_deref()
            .and_then(|path| rewrite_artwork_path(path, &old, &new))
            .or(cover);
        let hero = hero
            .as_deref()
            .and_then(|path| rewrite_artwork_path(path, &old, &new))
            .or(hero);
        db.execute(
            "UPDATE wishlist_games SET cover_path=?1,hero_path=?2 WHERE id=?3",
            params![cover, hero, id],
        )?;
    }

    let localized = {
        let mut statement =
            db.prepare("SELECT wishlist_id,lang,details_json FROM wishlist_localized_metadata")?;
        statement
            .query_map([], |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    for (wishlist_id, lang, raw) in localized {
        let Ok(mut value) = serde_json::from_str::<Value>(&raw) else {
            continue;
        };
        if rewrite_json_artwork_paths(&mut value, &old, &new) {
            let rewritten = serde_json::to_string(&value)?;
            db.execute("UPDATE wishlist_localized_metadata SET details_json=?1 WHERE wishlist_id=?2 AND lang=?3", params![rewritten, wishlist_id, lang])?;
        }
    }
    Ok(())
}

fn news_cache_is_official(json: &str) -> bool {
    let Ok(items) = serde_json::from_str::<Vec<serde_json::Value>>(json) else {
        return false;
    };
    items.iter().all(|item| {
        let text = [
            item.get("title")
                .and_then(serde_json::Value::as_str)
                .unwrap_or_default(),
            item.get("contents")
                .and_then(serde_json::Value::as_str)
                .unwrap_or_default(),
        ]
        .join(" ");
        let has_cyrillic = text
            .chars()
            .any(|character| ('\u{0400}'..='\u{04FF}').contains(&character));
        let url = item
            .get("url")
            .and_then(serde_json::Value::as_str)
            .unwrap_or_default();
        !has_cyrillic
            && url.starts_with("https://steamcommunity.com/games/")
            && url.contains("/announcements/detail/")
    })
}

fn normalize_news_text(value: &str) -> String {
    let normalized = value
        .replace("\\r\\n", " ")
        .replace("\\n", " ")
        .replace("\\r", " ");
    let mut plain = String::with_capacity(normalized.len());
    let mut in_tag = false;
    let mut in_bbcode = false;
    for character in normalized.chars() {
        match character {
            '<' => in_tag = true,
            '>' if in_tag => {
                in_tag = false;
                plain.push(' ');
            }
            '[' if !in_tag => in_bbcode = true,
            ']' if in_bbcode => {
                in_bbcode = false;
                plain.push(' ');
            }
            _ if in_tag || in_bbcode => {}
            '■' | '●' | '•' | '*' | '\\' => plain.push(' '),
            other => plain.push(other),
        }
    }
    let mut output = String::with_capacity(plain.len());
    for character in plain.chars() {
        if let Some(previous) = output.chars().last()
            && ((character.is_uppercase()
                && (previous.is_lowercase() || previous.is_ascii_digit()))
                || (character.is_alphanumeric() && matches!(previous, '.' | '!' | '?' | ':' | ';')))
        {
            output.push(' ');
        }
        output.push(character);
    }
    output.split_whitespace().collect::<Vec<_>>().join(" ")
}

fn normalized_news_json(json: &str) -> Option<String> {
    if !news_cache_is_official(json) {
        return None;
    }
    let items = serde_json::from_str::<Vec<serde_json::Value>>(json).ok()?;
    let mut normalized = Vec::new();
    for item in items {
        let url = item.get("url")?.as_str()?.to_owned();
        if !url.starts_with("https://steamcommunity.com/games/")
            || !url.contains("/announcements/detail/")
        {
            return None;
        }
        let title = normalize_news_text(
            item.get("title")
                .and_then(serde_json::Value::as_str)
                .unwrap_or_default(),
        );
        let contents = normalize_news_text(
            item.get("contents")
                .and_then(serde_json::Value::as_str)
                .unwrap_or_default(),
        );
        if title.is_empty()
            || [title.as_str(), contents.as_str()]
                .join(" ")
                .chars()
                .any(|c| ('\u{0400}'..='\u{04FF}').contains(&c))
        {
            return None;
        }
        normalized.push(serde_json::json!({
            "title": title,
            "url": url,
            "date": item.get("date").and_then(serde_json::Value::as_i64).unwrap_or_default(),
            "contents": contents,
        }));
    }
    serde_json::to_string(&normalized).ok()
}

fn clean_legacy_news_cache(db: &Connection) -> Result<()> {
    let localized_rows = {
        let mut statement = db.prepare("SELECT game_id,lang,news_json FROM game_localized_metadata WHERE news_json IS NOT NULL")?;
        statement
            .query_map([], |row| {
                Ok((
                    row.get::<_, i64>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                ))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    for (game_id, lang, news_json) in localized_rows {
        if let Some(normalized) = normalized_news_json(&news_json) {
            if normalized != news_json {
                db.execute(
                    "UPDATE game_localized_metadata SET news_json=?1 WHERE game_id=?2 AND lang=?3",
                    params![normalized, game_id, lang],
                )?;
            }
        } else {
            db.execute("UPDATE game_localized_metadata SET news_json=NULL,updated_at=0 WHERE game_id=?1 AND lang=?2", params![game_id, lang])?;
        }
    }
    let game_rows = {
        let mut statement =
            db.prepare("SELECT id,news FROM games WHERE news IS NOT NULL AND news!='[]'")?;
        statement
            .query_map([], |row| {
                Ok((row.get::<_, i64>(0)?, row.get::<_, String>(1)?))
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?
    };
    for (game_id, news_json) in game_rows {
        if let Some(normalized) = normalized_news_json(&news_json) {
            if normalized != news_json {
                db.execute(
                    "UPDATE games SET news=?1 WHERE id=?2",
                    params![normalized, game_id],
                )?;
            }
        } else {
            db.execute("UPDATE games SET news='[]' WHERE id=?1", [game_id])?;
        }
    }
    Ok(())
}

fn ensure_columns(db: &Connection, declarations: &[(&str, &str)]) -> Result<()> {
    let existing = {
        let mut statement = db.prepare("PRAGMA table_info(games)")?;
        statement
            .query_map([], |row| row.get::<_, String>(1))?
            .collect::<rusqlite::Result<std::collections::HashSet<_>>>()?
    };
    for (name, declaration) in declarations {
        if !existing.contains(*name) {
            db.execute(
                &format!("ALTER TABLE games ADD COLUMN {name} {declaration}"),
                [],
            )?;
        }
    }
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn upsert_wishlist_game(
    db: &Connection,
    app_id: i64,
    title: &str,
    cover_path: Option<&str>,
    hero_path: Option<&str>,
    description: Option<&str>,
    genres: &[String],
    release_text: Option<&str>,
    release_iso: Option<&str>,
    coming_soon: bool,
    price_cents: Option<i64>,
    initial_price_cents: Option<i64>,
    discount: i64,
    price_formatted: Option<&str>,
    currency: &str,
) -> Result<i64> {
    let now = chrono_unix_now();
    let genres_json = serde_json::to_string(genres)?;
    db.execute(
        "INSERT INTO wishlist_games(steam_app_id,title,cover_path,hero_path,short_description,genres_json,release_date_text,release_date_iso,coming_soon,price_cents,initial_price_cents,discount_percent,price_formatted,currency,added_at,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?15) ON CONFLICT(steam_app_id) DO UPDATE SET title=excluded.title,cover_path=COALESCE(excluded.cover_path,wishlist_games.cover_path),hero_path=COALESCE(excluded.hero_path,wishlist_games.hero_path),short_description=excluded.short_description,genres_json=excluded.genres_json,release_date_text=excluded.release_date_text,release_date_iso=COALESCE(wishlist_games.release_date_iso,excluded.release_date_iso),coming_soon=excluded.coming_soon,price_cents=excluded.price_cents,initial_price_cents=excluded.initial_price_cents,discount_percent=excluded.discount_percent,price_formatted=excluded.price_formatted,currency=excluded.currency,updated_at=excluded.updated_at",
        params![app_id,title,cover_path,hero_path,description,genres_json,release_text,release_iso,i64::from(coming_soon),price_cents,initial_price_cents,discount,price_formatted,currency,now],
    )?;
    Ok(db.query_row(
        "SELECT id FROM wishlist_games WHERE steam_app_id=?1",
        [app_id],
        |row| row.get(0),
    )?)
}

fn chrono_unix_now() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_secs() as i64)
        .unwrap_or_default()
}

pub fn list_wishlist(db: &Connection) -> Result<Vec<WishlistGame>> {
    let mut statement = db.prepare("SELECT w.id,w.steam_app_id,w.title,w.cover_path,w.hero_path,w.short_description,COALESCE(w.genres_json,'[]'),w.release_date_text,w.release_date_iso,w.coming_soon,w.price_cents,w.initial_price_cents,w.discount_percent,w.price_formatted,COALESCE(w.currency,'EUR'),w.priority,w.target_price_cents,w.notes,w.added_at,w.updated_at,EXISTS(SELECT 1 FROM games g WHERE g.source_id='steam:'||w.steam_app_id OR g.executable LIKE '%/app/'||w.steam_app_id||'%' OR g.executable LIKE '%\\\\app\\\\'||w.steam_app_id||'%') FROM wishlist_games w ORDER BY CASE w.priority WHEN 'high' THEN 0 WHEN 'medium' THEN 1 ELSE 2 END,w.title COLLATE NOCASE")?;
    let rows = statement.query_map([], |row| {
        let genres_json: String = row.get(6)?;
        Ok(WishlistGame {
            id: row.get(0)?,
            steam_app_id: row.get(1)?,
            title: row.get(2)?,
            cover_path: row.get(3)?,
            hero_path: row.get(4)?,
            short_description: row.get(5)?,
            genres: serde_json::from_str(&genres_json).unwrap_or_default(),
            release_date_text: row.get(7)?,
            release_date_iso: row.get(8)?,
            coming_soon: row.get::<_, i64>(9)? != 0,
            price_cents: row.get(10)?,
            initial_price_cents: row.get(11)?,
            discount_percent: row.get(12)?,
            price_formatted: row.get(13)?,
            currency: row.get(14)?,
            priority: row.get(15)?,
            target_price_cents: row.get(16)?,
            notes: row.get(17)?,
            added_at: row.get(18)?,
            updated_at: row.get(19)?,
            is_installed: row.get::<_, i64>(20)? != 0,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn update_wishlist_game(
    db: &Connection,
    id: i64,
    priority: &str,
    target_price: Option<i64>,
    notes: &str,
    release_iso: Option<&str>,
) -> Result<WishlistGame> {
    let priority = priority.trim().to_lowercase();
    if !matches!(priority.as_str(), "high" | "medium" | "low") {
        return Err(anyhow::anyhow!("Priorità non valida."));
    }
    let rows_affected = db.execute("UPDATE wishlist_games SET priority=?1,target_price_cents=?2,notes=?3,release_date_iso=COALESCE(?4,release_date_iso),updated_at=?5 WHERE id=?6", params![priority,target_price,notes,release_iso,chrono_unix_now(),id])?;
    if rows_affected == 0 {
        return Err(anyhow::anyhow!("Gioco wishlist non trovato."));
    }
    list_wishlist(db)?
        .into_iter()
        .find(|game| game.id == id)
        .ok_or_else(|| anyhow::anyhow!("Gioco wishlist aggiornato non recuperabile dal database."))
}

pub fn delete_wishlist_game(db: &Connection, id: i64) -> Result<()> {
    db.execute(
        "DELETE FROM wishlist_localized_metadata WHERE wishlist_id=?1",
        [id],
    )?;
    db.execute("DELETE FROM wishlist_games WHERE id=?1", [id])?;
    Ok(())
}

pub fn refresh_wishlist_artwork(
    db: &Connection,
    app_id: i64,
    cover: Option<&str>,
    hero: Option<&str>,
) -> Result<()> {
    db.execute("UPDATE wishlist_games SET cover_path=COALESCE(?1,cover_path),hero_path=COALESCE(hero_path,?2),updated_at=?3 WHERE steam_app_id=?4", params![cover, hero, chrono_unix_now(), app_id])?;
    Ok(())
}

pub fn get_wishlist_full_details(
    db: &Connection,
    id: i64,
    lang: &str,
) -> Result<Option<WishlistGameFullDetails>> {
    let json = db
        .query_row(
            "SELECT details_json FROM wishlist_localized_metadata WHERE wishlist_id=?1 AND lang=?2",
            params![id, lang],
            |row| row.get::<_, String>(0),
        )
        .optional()?;
    Ok(json.and_then(|value| serde_json::from_str(&value).ok()))
}

pub fn save_wishlist_full_details(
    db: &Connection,
    id: i64,
    lang: &str,
    details: &WishlistGameFullDetails,
) -> Result<()> {
    let now = chrono_unix_now();
    db.execute("INSERT INTO wishlist_localized_metadata(wishlist_id,lang,details_json,updated_at) VALUES(?1,?2,?3,?4) ON CONFLICT(wishlist_id,lang) DO UPDATE SET details_json=excluded.details_json,updated_at=excluded.updated_at", params![id, lang, serde_json::to_string(details)?, now])?;
    Ok(())
}

pub fn set_wishlist_hero(db: &Connection, id: i64, path: &str) -> Result<()> {
    db.execute(
        "UPDATE wishlist_games SET hero_path=?1,updated_at=?2 WHERE id=?3",
        params![path, chrono_unix_now(), id],
    )?;
    db.execute("UPDATE wishlist_localized_metadata SET details_json=json_set(details_json,'$.heroPath',?1),updated_at=?2 WHERE wishlist_id=?3", params![path, chrono_unix_now(), id])?;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn refresh_wishlist_price(
    db: &Connection,
    app_id: i64,
    release_text: Option<&str>,
    release_iso: Option<&str>,
    coming_soon: bool,
    price_cents: Option<i64>,
    initial_price_cents: Option<i64>,
    discount: i64,
    formatted: Option<&str>,
    currency: &str,
) -> Result<()> {
    db.execute("UPDATE wishlist_games SET release_date_text=COALESCE(?1,release_date_text),release_date_iso=COALESCE(release_date_iso,?2),coming_soon=?3,price_cents=?4,initial_price_cents=?5,discount_percent=?6,price_formatted=?7,currency=?8,updated_at=?9 WHERE steam_app_id=?10", params![release_text,release_iso,i64::from(coming_soon),price_cents,initial_price_cents,discount,formatted,currency,chrono_unix_now(),app_id])?;
    Ok(())
}

pub fn list_calendar_events(db: &Connection) -> Result<Vec<CalendarEvent>> {
    let mut statement = db.prepare("SELECT id,title,event_date,category,url,notes,created_at FROM calendar_events ORDER BY event_date,title COLLATE NOCASE")?;
    let rows = statement.query_map([], |row| {
        Ok(CalendarEvent {
            id: row.get(0)?,
            title: row.get(1)?,
            event_date: row.get(2)?,
            category: row.get(3)?,
            url: row.get(4)?,
            notes: row.get(5)?,
            created_at: row.get(6)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn add_calendar_event(
    db: &Connection,
    title: &str,
    event_date: &str,
    category: &str,
    url: &str,
    notes: &str,
) -> Result<CalendarEvent> {
    db.execute("INSERT INTO calendar_events(title,event_date,category,url,notes,created_at) VALUES(?1,?2,?3,?4,?5,?6)", params![title,event_date,category,url,notes,chrono_unix_now()])?;
    let id = db.last_insert_rowid();
    get_calendar_event(db, id)
}

pub fn update_calendar_event(
    db: &Connection,
    id: i64,
    title: &str,
    event_date: &str,
    category: &str,
    url: &str,
    notes: &str,
) -> Result<CalendarEvent> {
    db.execute(
        "UPDATE calendar_events SET title=?1,event_date=?2,category=?3,url=?4,notes=?5 WHERE id=?6",
        params![title, event_date, category, url, notes, id],
    )?;
    get_calendar_event(db, id)
}

fn get_calendar_event(db: &Connection, id: i64) -> Result<CalendarEvent> {
    Ok(db.query_row(
        "SELECT id,title,event_date,category,url,notes,created_at FROM calendar_events WHERE id=?1",
        [id],
        |row| {
            Ok(CalendarEvent {
                id: row.get(0)?,
                title: row.get(1)?,
                event_date: row.get(2)?,
                category: row.get(3)?,
                url: row.get(4)?,
                notes: row.get(5)?,
                created_at: row.get(6)?,
            })
        },
    )?)
}

pub fn delete_calendar_event(db: &Connection, id: i64) -> Result<()> {
    db.execute("DELETE FROM calendar_events WHERE id=?1", [id])?;
    Ok(())
}

pub fn list(db: &Connection) -> Result<Vec<Game>> {
    let mut statement = db.prepare("SELECT id,title,platform,executable,launch_kind,launch_args,cover_path,COALESCE(custom_cover,0),icon_path,hero_path,launches,last_played,COALESCE(favorite,0),description,COALESCE(hero_gallery,'[]'),COALESCE(screenshots,'[]'),COALESCE(source_id,''),COALESCE(updated_at,CURRENT_TIMESTAMP),COALESCE(requirements_min,'[]'),COALESCE(requirements_rec,'[]'),logo_path,COALESCE(trailers,'[]'),COALESCE(news,'[]'),COALESCE(genres,'[]'),COALESCE(features,'[]'),developer,publisher,release_date,COALESCE(supports_italian,0),review_summary,disk_size_bytes,install_path,COALESCE(completion_status,'da_iniziare'),COALESCE(personal_notes,''),COALESCE(playtime_minutes,0),COALESCE(session_count,launches,0),COALESCE((SELECT json_group_array(collection_id) FROM collection_games WHERE game_id=games.id),'[]'),COALESCE(is_pinned_hero,0),hltb_main,hltb_extra,hltb_completionist FROM games ORDER BY CASE WHEN last_played IS NULL THEN 1 ELSE 0 END,last_played DESC,favorite DESC,title COLLATE NOCASE")?;
    let rows = statement.query_map([], |r| {
        Ok(Game {
            id: r.get(0)?,
            title: r.get(1)?,
            platform: r.get(2)?,
            executable: r.get(3)?,
            launch_kind: r.get(4)?,
            launch_args: r.get(5)?,
            cover_path: r.get(6)?,
            custom_cover: r.get::<_, i64>(7)? != 0,
            is_pinned_hero: r.get::<_, i64>(37)? != 0,
            hltb_main: r.get(38)?,
            hltb_extra: r.get(39)?,
            hltb_completionist: r.get(40)?,
            icon_path: r.get(8)?,
            hero_path: r.get(9)?,
            launches: r.get(10)?,
            last_played: r.get(11)?,
            favorite: r.get::<_, i64>(12)? != 0,
            description: r.get(13)?,
            hero_gallery: serde_json::from_str(&r.get::<_, String>(14)?).unwrap_or_default(),
            screenshots: serde_json::from_str(&r.get::<_, String>(15)?).unwrap_or_default(),
            source_id: r.get(16)?,
            updated_at: r.get(17)?,
            requirements_min: serde_json::from_str(&r.get::<_, String>(18)?).unwrap_or_default(),
            requirements_rec: serde_json::from_str(&r.get::<_, String>(19)?).unwrap_or_default(),
            logo_path: r.get(20)?,
            trailers: serde_json::from_str(&r.get::<_, String>(21)?).unwrap_or_default(),
            news: serde_json::from_str(&r.get::<_, String>(22)?).unwrap_or_default(),
            genres: serde_json::from_str(&r.get::<_, String>(23)?).unwrap_or_default(),
            features: serde_json::from_str(&r.get::<_, String>(24)?).unwrap_or_default(),
            developer: r.get(25)?,
            publisher: r.get(26)?,
            release_date: r.get(27)?,
            supports_italian: r.get::<_, i64>(28)? != 0,
            review_summary: r
                .get::<_, Option<String>>(29)?
                .and_then(|v| serde_json::from_str(&v).ok()),
            disk_size_bytes: r.get::<_, Option<i64>>(30)?.map(|v| v.max(0) as u64),
            install_path: r.get(31)?,
            completion_status: r.get(32)?,
            personal_notes: r.get(33)?,
            playtime_minutes: r.get(34)?,
            session_count: r.get(35)?,
            collection_ids: serde_json::from_str(&r.get::<_, String>(36)?).unwrap_or_default(),
        })
    })?;
    let mut games = rows.collect::<rusqlite::Result<Vec<_>>>()?;
    for game in &mut games {
        game.cover_path = game
            .cover_path
            .take()
            .filter(|path| media_file_exists(path));
        game.icon_path = game.icon_path.take().filter(|path| media_file_exists(path));
        game.hero_path = game.hero_path.take().filter(|path| media_file_exists(path));
        game.hero_gallery.retain(|path| media_file_exists(path));
        game.screenshots.retain(|path| media_file_exists(path));
    }
    Ok(games)
}

pub fn list_collections(db: &Connection) -> Result<Vec<crate::models::GameCollection>> {
    let mut statement = db.prepare("SELECT c.id,c.name,CASE WHEN typeof(c.created_at)='integer' THEN c.created_at ELSE COALESCE(CAST(strftime('%s',c.created_at) AS INTEGER),unixepoch()) END,COUNT(gc.game_id) FROM collections c LEFT JOIN collection_games gc ON gc.collection_id=c.id GROUP BY c.id,c.name,c.created_at ORDER BY c.name COLLATE NOCASE")?;
    let rows = statement.query_map([], |row| {
        Ok(crate::models::GameCollection {
            id: row.get(0)?,
            name: row.get(1)?,
            created_at: row.get(2)?,
            game_count: row.get(3)?,
        })
    })?;
    Ok(rows.collect::<rusqlite::Result<Vec<_>>>()?)
}

pub fn create_collection(db: &Connection, name: &str) -> Result<i64> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 48 {
        anyhow::bail!("Il nome della raccolta deve contenere da 1 a 48 caratteri");
    }
    db.execute("INSERT INTO collections(name) VALUES(?1)", [name])
        .context("Esiste già una raccolta con questo nome")?;
    Ok(db.last_insert_rowid())
}

pub fn rename_collection(db: &Connection, id: i64, name: &str) -> Result<()> {
    let name = name.trim();
    if name.is_empty() || name.chars().count() > 48 {
        anyhow::bail!("Il nome della raccolta deve contenere da 1 a 48 caratteri");
    }
    let changed = db
        .execute(
            "UPDATE collections SET name=?1 WHERE id=?2",
            params![name, id],
        )
        .context("Esiste già una raccolta con questo nome")?;
    if changed == 0 {
        anyhow::bail!("Raccolta non trovata");
    }
    Ok(())
}

pub fn delete_collection(db: &Connection, id: i64) -> Result<()> {
    let changed = db.execute("DELETE FROM collections WHERE id=?1", [id])?;
    if changed == 0 {
        anyhow::bail!("Raccolta non trovata");
    }
    Ok(())
}

pub fn set_game_collections(db: &Connection, game_id: i64, collection_ids: &[i64]) -> Result<()> {
    let tx = db.unchecked_transaction()?;
    let exists: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM games WHERE id=?1)",
        [game_id],
        |row| row.get(0),
    )?;
    if !exists {
        anyhow::bail!("Gioco non trovato");
    }
    for collection_id in collection_ids {
        let valid: bool = tx.query_row(
            "SELECT EXISTS(SELECT 1 FROM collections WHERE id=?1)",
            [collection_id],
            |row| row.get(0),
        )?;
        if !valid {
            anyhow::bail!("Una delle raccolte selezionate non esiste");
        }
    }
    tx.execute("DELETE FROM collection_games WHERE game_id=?1", [game_id])?;
    for collection_id in collection_ids {
        tx.execute(
            "INSERT INTO collection_games(collection_id,game_id) VALUES(?1,?2)",
            params![collection_id, game_id],
        )?;
    }
    tx.commit()?;
    Ok(())
}

pub fn toggle_game_in_collection(
    db: &Connection,
    collection_id: i64,
    game_id: i64,
) -> Result<bool> {
    let exists: bool = db.query_row(
        "SELECT EXISTS(SELECT 1 FROM games WHERE id=?1) AND EXISTS(SELECT 1 FROM collections WHERE id=?2)",
        params![game_id, collection_id], |row| row.get(0),
    )?;
    if !exists {
        anyhow::bail!("Gioco o raccolta non trovati");
    }
    let changed = db.execute(
        "DELETE FROM collection_games WHERE collection_id=?1 AND game_id=?2",
        params![collection_id, game_id],
    )?;
    if changed == 0 {
        db.execute(
            "INSERT INTO collection_games(collection_id,game_id) VALUES(?1,?2)",
            params![collection_id, game_id],
        )?;
        Ok(true)
    } else {
        Ok(false)
    }
}

pub fn update_game_details(
    db: &Connection,
    id: i64,
    title: &str,
    executable: &str,
    launch_args: &str,
    is_pinned_hero: bool,
) -> Result<()> {
    let title = title.trim();
    let executable = executable.trim();
    if title.is_empty() || executable.is_empty() {
        anyhow::bail!("Titolo e percorso di avvio sono obbligatori");
    }
    let tx = db.unchecked_transaction()?;
    let exists: bool = tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM games WHERE id=?1)",
        [id],
        |row| row.get(0),
    )?;
    if !exists {
        anyhow::bail!("Gioco non trovato");
    }
    if is_pinned_hero {
        tx.execute("UPDATE games SET is_pinned_hero=0", [])?;
    }
    tx.execute(
        "UPDATE games SET title=?1,executable=?2,launch_kind=CASE WHEN executable=?2 THEN launch_kind WHEN ?2 LIKE 'steam://%' THEN 'steam' WHEN ?2 LIKE 'com.epicgames.launcher://%' THEN 'epic' WHEN ?2 LIKE 'shell:AppsFolder%' THEN 'xbox' ELSE 'exe' END,launch_args=?3,is_pinned_hero=?4,updated_at=CURRENT_TIMESTAMP WHERE id=?5",
        params![title, executable, launch_args, is_pinned_hero as i64, id],
    )?;
    tx.commit()?;
    Ok(())
}

pub fn set_game_custom_asset(
    db: &Connection,
    id: i64,
    asset_type: &str,
    path: Option<&str>,
) -> Result<()> {
    let column = match asset_type {
        "cover" => "cover_path",
        "hero" => "hero_path",
        "logo" => "logo_path",
        "icon" => "icon_path",
        _ => anyhow::bail!("Tipo di immagine non supportato"),
    };
    let sql = if asset_type == "cover" {
        "UPDATE games SET cover_path=?1,custom_cover=CASE WHEN ?1 IS NULL THEN 0 ELSE 1 END,updated_at=CURRENT_TIMESTAMP WHERE id=?2".to_owned()
    } else if asset_type == "hero" {
        "UPDATE games SET hero_path=?1,custom_hero=CASE WHEN ?1 IS NULL THEN 0 ELSE 1 END,updated_at=CURRENT_TIMESTAMP WHERE id=?2".to_owned()
    } else {
        format!("UPDATE games SET {column}=?1,updated_at=CURRENT_TIMESTAMP WHERE id=?2")
    };
    let changed = db.execute(&sql, params![path, id])?;
    if changed == 0 {
        anyhow::bail!("Gioco non trovato");
    }
    Ok(())
}

pub fn delete_game(db: &Connection, id: i64) -> Result<()> {
    let tx = db.unchecked_transaction()?;
    tx.execute("DELETE FROM game_localized_metadata WHERE game_id=?1", [id])?;
    tx.execute("DELETE FROM collection_games WHERE game_id=?1", [id])?;
    let changed = tx.execute("DELETE FROM games WHERE id=?1", [id])?;
    if changed == 0 {
        anyhow::bail!("Gioco non trovato");
    }
    tx.commit()?;
    Ok(())
}

pub fn update_requirements(
    db: &Connection,
    id: i64,
    minimum: &[crate::models::RequirementSpec],
    recommended: &[crate::models::RequirementSpec],
) -> Result<()> {
    db.execute(
        "UPDATE games SET requirements_min=?1,requirements_rec=?2,updated_at=CURRENT_TIMESTAMP WHERE id=?3",
        params![serde_json::to_string(minimum)?, serde_json::to_string(recommended)?, id],
    )?;
    Ok(())
}

pub fn get(db: &Connection, id: i64) -> Result<Game> {
    list(db)?
        .into_iter()
        .find(|game| game.id == id)
        .context("Gioco non trovato")
}

pub fn install_dir(db: &Connection, id: i64) -> Result<Option<String>> {
    db.query_row("SELECT install_dir FROM games WHERE id=?1", [id], |row| {
        row.get(0)
    })
    .optional()?
    .context("Gioco non trovato")
}

pub fn update_install_dir(db: &Connection, id: i64, path: &str) -> Result<()> {
    db.execute(
        "UPDATE games SET install_dir=?1,install_path=COALESCE(install_path,?1),updated_at=CURRENT_TIMESTAMP WHERE id=?2",
        params![path, id],
    )?;
    Ok(())
}

#[allow(clippy::too_many_arguments)]
pub fn upsert_discovered(
    db: &Connection,
    title: &str,
    platform: &str,
    executable: &str,
    launch_kind: &str,
    launch_args: &str,
    source_id: &str,
    install_path: Option<&str>,
    install_dir: Option<&str>,
    disk_size_bytes: Option<u64>,
) -> Result<()> {
    db.execute("INSERT INTO games(title,platform,executable,launch_kind,launch_args,source_id,install_path,install_dir,disk_size_bytes) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9) ON CONFLICT(executable) DO UPDATE SET title=excluded.title,platform=excluded.platform,launch_kind=excluded.launch_kind,source_id=COALESCE(games.source_id,excluded.source_id),install_path=COALESCE(NULLIF(trim(games.install_path),''),excluded.install_path),install_dir=COALESCE(NULLIF(trim(games.install_dir),''),excluded.install_dir),disk_size_bytes=COALESCE(games.disk_size_bytes,excluded.disk_size_bytes) ON CONFLICT(source_id) DO UPDATE SET title=excluded.title,platform=excluded.platform,executable=excluded.executable,launch_kind=excluded.launch_kind,install_path=COALESCE(excluded.install_path,games.install_path),install_dir=COALESCE(excluded.install_dir,games.install_dir),disk_size_bytes=COALESCE(excluded.disk_size_bytes,games.disk_size_bytes)", params![title,platform,executable,launch_kind,launch_args,source_id,install_path,install_dir,disk_size_bytes.map(|v| v.min(i64::MAX as u64) as i64)])?;
    Ok(())
}

pub fn update_steam_details(
    db: &Connection,
    id: i64,
    details: &crate::models::SteamDetails,
) -> Result<()> {
    db.execute("UPDATE games SET requirements_min=CASE WHEN ?1='[]' THEN requirements_min ELSE ?1 END,requirements_rec=CASE WHEN ?2='[]' THEN requirements_rec ELSE ?2 END,trailers=CASE WHEN ?3='[]' THEN trailers ELSE ?3 END,news=CASE WHEN ?4='[]' THEN news ELSE ?4 END,genres=CASE WHEN ?5='[]' THEN genres ELSE ?5 END,features=CASE WHEN ?6='[]' THEN features ELSE ?6 END,developer=COALESCE(?7,developer),publisher=COALESCE(?8,publisher),release_date=COALESCE(?9,release_date),supports_italian=?10,review_summary=COALESCE(?11,review_summary),updated_at=CURRENT_TIMESTAMP WHERE id=?12",
        params![serde_json::to_string(&details.requirements.minimum)?,serde_json::to_string(&details.requirements.recommended)?,serde_json::to_string(&details.trailers)?,serde_json::to_string(&details.news)?,serde_json::to_string(&details.genres)?,serde_json::to_string(&details.features)?,details.developer,details.publisher,details.release_date,details.supports_italian as i64,details.review_summary.as_ref().map(serde_json::to_string).transpose()?,id])?;
    Ok(())
}

pub fn update_trailers(
    db: &Connection,
    id: i64,
    trailers: &[crate::models::Trailer],
) -> Result<()> {
    db.execute(
        "UPDATE games SET trailers=?1,updated_at=CURRENT_TIMESTAMP WHERE id=?2",
        params![serde_json::to_string(trailers)?, id],
    )?;
    Ok(())
}

pub fn get_localized_metadata(
    db: &Connection,
    game_id: i64,
    lang: &str,
) -> Result<Option<LocalizedGameMetadata>> {
    let cached = db
        .query_row(
            "SELECT description,release_date,genres_json,categories_json,requirements_min_json,requirements_rec_json,supports_lang,review_summary,news_json,updated_at FROM game_localized_metadata WHERE game_id=?1 AND lang=?2",
            params![game_id, lang],
            |row| {
                let genres: String = row.get::<_, Option<String>>(2)?.unwrap_or_else(|| "[]".into());
                let categories: String = row.get::<_, Option<String>>(3)?.unwrap_or_else(|| "[]".into());
                let minimum: String = row.get::<_, Option<String>>(4)?.unwrap_or_else(|| "[]".into());
                let recommended: String = row.get::<_, Option<String>>(5)?.unwrap_or_else(|| "[]".into());
                let review: Option<String> = row.get(7)?;
                let news: String = row.get::<_, Option<String>>(8)?.unwrap_or_else(|| "[]".into());
                Ok(LocalizedGameMetadata {
                    description: row.get(0)?,
                    release_date: row.get(1)?,
                    genres: serde_json::from_str(&genres).unwrap_or_default(),
                    categories: serde_json::from_str(&categories).unwrap_or_default(),
                    requirements_min: serde_json::from_str(&minimum).unwrap_or_default(),
                    requirements_rec: serde_json::from_str(&recommended).unwrap_or_default(),
                    supports_lang: row.get::<_, Option<i64>>(6)?.unwrap_or(0) != 0,
                    review_summary: review.and_then(|value| serde_json::from_str(&value).ok()),
                    news: serde_json::from_str(&news).unwrap_or_default(),
                    trailers: Vec::new(),
                    updated_at: row.get(9)?,
                })
            },
        )
        .optional()?;
    Ok(cached.filter(|metadata| metadata.updated_at > 0))
}

pub fn save_localized_metadata(
    db: &Connection,
    game_id: i64,
    lang: &str,
    metadata: &LocalizedGameMetadata,
) -> Result<()> {
    db.execute(
        "INSERT INTO game_localized_metadata(game_id,lang,description,release_date,genres_json,categories_json,requirements_min_json,requirements_rec_json,supports_lang,review_summary,news_json,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12) ON CONFLICT(game_id,lang) DO UPDATE SET description=excluded.description,release_date=excluded.release_date,genres_json=excluded.genres_json,categories_json=excluded.categories_json,requirements_min_json=excluded.requirements_min_json,requirements_rec_json=excluded.requirements_rec_json,supports_lang=excluded.supports_lang,review_summary=excluded.review_summary,news_json=excluded.news_json,updated_at=excluded.updated_at",
        params![
            game_id,
            lang,
            metadata.description,
            metadata.release_date,
            serde_json::to_string(&metadata.genres)?,
            serde_json::to_string(&metadata.categories)?,
            serde_json::to_string(&metadata.requirements_min)?,
            serde_json::to_string(&metadata.requirements_rec)?,
            metadata.supports_lang as i64,
            metadata.review_summary.as_ref().map(serde_json::to_string).transpose()?,
            serde_json::to_string(&metadata.news)?,
            metadata.updated_at,
        ],
    )?;
    Ok(())
}

pub fn update_logo(db: &Connection, id: i64, path: Option<&str>) -> Result<()> {
    if let Some(path) = path {
        db.execute(
            "UPDATE games SET logo_path=COALESCE(logo_path,?1),updated_at=CURRENT_TIMESTAMP WHERE id=?2",
            params![path, id],
        )?;
    }
    Ok(())
}

pub fn update_completion_status(db: &Connection, id: i64, status: &str) -> Result<()> {
    const VALID: &[&str] = &[
        "da_iniziare",
        "in_corso",
        "completato",
        "100_percento",
        "in_pausa",
    ];
    if !VALID.contains(&status) {
        anyhow::bail!("Stato di completamento non valido");
    }
    db.execute(
        "UPDATE games SET completion_status=?1 WHERE id=?2",
        params![status, id],
    )?;
    Ok(())
}

pub fn update_personal_notes(db: &Connection, id: i64, notes: &str) -> Result<()> {
    db.execute(
        "UPDATE games SET personal_notes=?1 WHERE id=?2",
        params![notes, id],
    )?;
    Ok(())
}

pub fn add_playtime(db: &Connection, id: i64, minutes: i64) -> Result<()> {
    db.execute(
        "UPDATE games SET playtime_minutes=playtime_minutes+?1 WHERE id=?2",
        params![minutes.max(0), id],
    )?;
    Ok(())
}

pub fn update_media(
    db: &Connection,
    id: i64,
    cover: Option<&str>,
    hero: Option<&str>,
    heroes: &[String],
    screenshots: &[String],
    description: Option<&str>,
) -> Result<()> {
    db.execute("UPDATE games SET cover_path=CASE WHEN custom_cover=1 THEN cover_path ELSE COALESCE(cover_path,?1) END,hero_path=COALESCE(hero_path,?2),hero_gallery=CASE WHEN ?3='[]' THEN hero_gallery ELSE ?3 END,screenshots=CASE WHEN ?4='[]' THEN screenshots ELSE ?4 END,description=COALESCE(?5,description),updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=?6",
        params![cover, hero, serde_json::to_string(heroes)?, serde_json::to_string(screenshots)?, description, id])?;
    Ok(())
}

pub fn set_custom_cover(db: &Connection, title_fragment: &str, cover_path: &str) -> Result<usize> {
    Ok(db.execute(
        "UPDATE games SET cover_path=?1,custom_cover=1,updated_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE instr(lower(title),lower(?2))>0",
        params![cover_path, title_fragment],
    )?)
}

pub fn setting(db: &Connection, key: &str) -> Result<String> {
    Ok(db
        .query_row("SELECT value FROM settings WHERE key=?1", [key], |r| {
            r.get(0)
        })
        .optional()?
        .unwrap_or_default())
}

pub fn set_setting(db: &Connection, key: &str, value: &str) -> Result<()> {
    db.execute("INSERT INTO settings(key,value) VALUES(?1,?2) ON CONFLICT(key) DO UPDATE SET value=excluded.value", params![key, value])?;
    Ok(())
}

pub fn settings(db: &Connection) -> Result<serde_json::Value> {
    let mut statement =
        db.prepare("SELECT key,value FROM settings WHERE key != 'steamgriddb_api_key'")?;
    let rows = statement.query_map([], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?)))?;
    let mut map = serde_json::Map::new();
    for row in rows {
        let (key, value) = row?;
        map.insert(key, serde_json::Value::String(value));
    }
    Ok(serde_json::Value::Object(map))
}

#[cfg(test)]
mod tests {
    use super::*;

    type ExistingGameState = (
        Option<String>,
        String,
        String,
        String,
        Option<String>,
        Option<String>,
        Option<String>,
        Option<String>,
        i64,
        String,
        String,
        i64,
        i64,
        String,
        String,
    );

    #[test]
    fn new_database_has_real_defaults_and_no_fake_games() {
        let db = open(Path::new(":memory:")).unwrap();
        assert!(list(&db).unwrap().is_empty());
        assert_eq!(setting(&db, "theme").unwrap(), "pure-black");
    }

    #[test]
    fn legacy_theme_values_fall_back_to_pure_black_without_resetting_valid_themes() {
        let path = std::env::temp_dir().join(format!(
            "game-launcher-theme-migration-{}.sqlite",
            std::process::id()
        ));
        let _ = std::fs::remove_file(&path);
        let legacy = Connection::open(&path).unwrap();
        legacy
            .execute_batch(
                "CREATE TABLE settings (key TEXT PRIMARY KEY,value TEXT NOT NULL); INSERT INTO settings(key,value) VALUES('theme','charcoal');",
            )
            .unwrap();
        drop(legacy);

        let migrated = open(&path).unwrap();
        assert_eq!(setting(&migrated, "theme").unwrap(), "pure-black");
        set_setting(&migrated, "theme", "arctic-light").unwrap();
        drop(migrated);

        let reopened = open(&path).unwrap();
        assert_eq!(setting(&reopened, "theme").unwrap(), "arctic-light");
        drop(reopened);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn localized_metadata_is_cached_independently_for_each_language() {
        let db = open(Path::new(":memory:")).unwrap();
        db.execute(
            "INSERT INTO games(title,platform,executable,source_id) VALUES('Existing game','Steam','steam://rungameid/440','steam:440')",
            [],
        )
        .unwrap();

        for (lang, description) in [
            ("en", "English description"),
            ("it", "Descrizione italiana"),
            ("es", "Descripción española"),
            ("fr", "Description française"),
        ] {
            let metadata = LocalizedGameMetadata {
                description: Some(description.into()),
                release_date: Some(format!("Release {lang}")),
                genres: vec![format!("Genre {lang}")],
                categories: vec![format!("Category {lang}")],
                requirements_min: vec![crate::models::RequirementSpec {
                    label: format!("OS {lang}"),
                    value: "Windows 11".into(),
                }],
                requirements_rec: Vec::new(),
                supports_lang: lang == "it",
                review_summary: None,
                news: Vec::new(),
                trailers: Vec::new(),
                updated_at: 1_800_000_000,
            };
            save_localized_metadata(&db, 1, lang, &metadata).unwrap();
            let cached = get_localized_metadata(&db, 1, lang).unwrap().unwrap();
            assert_eq!(cached.description.as_deref(), Some(description));
            assert_eq!(cached.genres, vec![format!("Genre {lang}")]);
            assert_eq!(cached.categories, vec![format!("Category {lang}")]);
            assert_eq!(cached.supports_lang, lang == "it");
        }

        let count: i64 = db
            .query_row("SELECT COUNT(*) FROM game_localized_metadata", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(count, 4);
        assert_eq!(list(&db).unwrap().len(), 1);
    }

    #[test]
    fn legacy_russian_and_external_news_cache_is_invalidated_once() {
        let db = open(Path::new(":memory:")).unwrap();
        db.execute("INSERT INTO games(title,platform,executable,news) VALUES('News game','Steam','steam://rungameid/999',?1)", [
            serde_json::json!([{"title":"Новости","url":"https://example.ru/post","contents":"Обновление"}]).to_string()
        ]).unwrap();
        db.execute("INSERT INTO game_localized_metadata(game_id,lang,news_json,updated_at) VALUES(1,'en',?1,123)", [
            serde_json::json!([{"title":"External article","url":"https://example.com/post","contents":"Press"}]).to_string()
        ]).unwrap();

        clean_legacy_news_cache(&db).unwrap();
        let game_news: String = db
            .query_row("SELECT news FROM games WHERE id=1", [], |row| row.get(0))
            .unwrap();
        let (localized_news, updated_at): (Option<String>, i64) = db.query_row("SELECT news_json,updated_at FROM game_localized_metadata WHERE game_id=1 AND lang='en'", [], |row| Ok((row.get(0)?, row.get(1)?))).unwrap();
        assert_eq!(game_news, "[]");
        assert!(localized_news.is_none());
        assert_eq!(updated_at, 0);

        let official = serde_json::json!([{"title":"Patch notes","url":"https://steamcommunity.com/games/999/announcements/detail/123","contents":"Official"}]).to_string();
        assert!(news_cache_is_official(&official));
    }

    #[test]
    fn epic_source_id_upsert_updates_launcher_uri_without_overwriting_user_state() {
        let db = open(Path::new(":memory:")).unwrap();
        db.execute("INSERT INTO games(title,platform,executable,source_id,cover_path,custom_cover,favorite,personal_notes,completion_status,playtime_minutes,session_count) VALUES('Epic Game','Epic','D:/Games/Epic.exe','epic:EpicApp','custom-cover.png',1,1,'Keep this note','completato',85,7)", []).unwrap();
        upsert_discovered(
            &db,
            "Epic Game",
            "Epic",
            "com.epicgames.launcher://apps/ns%3Aid%3AEpicApp?action=launch&silent=true",
            "epic",
            "",
            "epic:EpicApp",
            Some(r"D:\Games\Epic"),
            Some(r"D:\Games\Epic"),
            Some(4096),
        )
        .unwrap();
        let (executable, cover, custom, favorite, notes, status, playtime, sessions): (String, String, i64, i64, String, String, i64, i64) = db.query_row("SELECT executable,cover_path,custom_cover,favorite,personal_notes,completion_status,playtime_minutes,session_count FROM games WHERE source_id='epic:EpicApp'", [], |row| Ok((row.get(0)?,row.get(1)?,row.get(2)?,row.get(3)?,row.get(4)?,row.get(5)?,row.get(6)?,row.get(7)?))).unwrap();
        assert!(executable.starts_with("com.epicgames.launcher://"));
        assert_eq!(cover, "custom-cover.png");
        assert_eq!((custom, favorite, playtime, sessions), (1, 1, 85, 7));
        assert_eq!(notes, "Keep this note");
        assert_eq!(status, "completato");
    }

    #[test]
    fn existing_database_migrates_without_dropping_games() {
        let path = std::env::temp_dir().join(format!(
            "game-launcher-migration-{}.sqlite",
            std::process::id()
        ));
        let _ = std::fs::remove_file(&path);
        let db = Connection::open(&path).unwrap();
        db.execute_batch("CREATE TABLE games (id INTEGER PRIMARY KEY,title TEXT NOT NULL,platform TEXT NOT NULL,executable TEXT NOT NULL UNIQUE,cover_path TEXT,launches INTEGER NOT NULL DEFAULT 0,last_played TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP); INSERT INTO games(title,platform,executable) VALUES('Existing','Steam','steam://rungameid/440');").unwrap();
        drop(db);
        let migrated = open(&path).unwrap();
        let games = list(&migrated).unwrap();
        assert_eq!(games.len(), 1);
        assert_eq!(games[0].title, "Existing");
        assert!(!games[0].updated_at.is_empty());
        assert!(games[0].requirements_min.is_empty());
        assert!(games[0].requirements_rec.is_empty());
        assert_eq!(install_dir(&migrated, games[0].id).unwrap(), None);
        drop(migrated);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn migration_recovers_install_dir_from_legacy_install_path() {
        let path = std::env::temp_dir().join(format!(
            "game-launcher-install-dir-migration-{}.sqlite",
            std::process::id()
        ));
        let _ = std::fs::remove_file(&path);
        let legacy = Connection::open(&path).unwrap();
        legacy.execute_batch("CREATE TABLE games (id INTEGER PRIMARY KEY,title TEXT NOT NULL,platform TEXT NOT NULL,executable TEXT NOT NULL UNIQUE,install_path TEXT,launches INTEGER NOT NULL DEFAULT 0,last_played TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP); INSERT INTO games(title,platform,executable,install_path) VALUES('Steam Game','Steam','steam://rungameid/440','D:/SteamLibrary/steamapps/common/Game');").unwrap();
        drop(legacy);

        let migrated = open(&path).unwrap();
        assert_eq!(
            install_dir(&migrated, 1).unwrap().as_deref(),
            Some("D:/SteamLibrary/steamapps/common/Game")
        );
        drop(migrated);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn scan_upsert_preserves_existing_artwork_and_user_state() {
        let db = open(Path::new(":memory:")).unwrap();
        db.execute(r#"INSERT INTO games(title,platform,executable,launch_args,cover_path,hero_path,icon_path,screenshots,description,favorite,launches,last_played,source_id,requirements_min,requirements_rec,hltb_main,is_pinned_hero) VALUES('Old title','Old platform','steam://rungameid/440','--custom','cover.webp','hero.webp','icon.ico','["screen.webp"]','Saved description',1,12,'2026-12-01','steam:440','[{"label":"Memoria","value":"8 GB RAM"}]','[{"label":"Memoria","value":"16 GB RAM"}]',12.5,1)"#, []).unwrap();
        db.execute(
            "UPDATE games SET install_dir='D:/SteamLibrary/steamapps/common/Original'",
            [],
        )
        .unwrap();
        upsert_discovered(
            &db,
            "Updated title",
            "Steam",
            "steam://rungameid/440",
            "steam",
            "",
            "steam:440",
            None,
            None,
            None,
        )
        .unwrap();
        let row = db.query_row("SELECT title,platform,launch_args,cover_path,hero_path,icon_path,screenshots,description,favorite,launches,last_played,source_id,hltb_main,is_pinned_hero FROM games", [], |r| Ok((r.get::<_,String>(0)?,r.get::<_,String>(1)?,r.get::<_,String>(2)?,r.get::<_,Option<String>>(3)?,r.get::<_,Option<String>>(4)?,r.get::<_,Option<String>>(5)?,r.get::<_,String>(6)?,r.get::<_,Option<String>>(7)?,r.get::<_,i64>(8)?,r.get::<_,i64>(9)?,r.get::<_,Option<String>>(10)?,r.get::<_,Option<String>>(11)?,r.get::<_,Option<f64>>(12)?,r.get::<_,i64>(13)?))).unwrap();
        assert_eq!(row.0, "Updated title");
        assert_eq!(row.1, "Steam");
        assert_eq!(row.2, "--custom");
        assert_eq!(row.3.as_deref(), Some("cover.webp"));
        assert_eq!(row.4.as_deref(), Some("hero.webp"));
        assert_eq!(row.5.as_deref(), Some("icon.ico"));
        assert_eq!(row.6, r#"["screen.webp"]"#);
        assert_eq!(row.7.as_deref(), Some("Saved description"));
        assert_eq!(row.8, 1);
        assert_eq!(row.9, 12);
        assert_eq!(row.10.as_deref(), Some("2026-12-01"));
        assert_eq!(row.11.as_deref(), Some("steam:440"));
        assert_eq!(row.12, Some(12.5));
        assert_eq!(row.13, 1);
        assert_eq!(
            install_dir(&db, 1).unwrap().as_deref(),
            Some("D:/SteamLibrary/steamapps/common/Original")
        );
        let requirements: (String, String) = db
            .query_row(
                "SELECT requirements_min,requirements_rec FROM games",
                [],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .unwrap();
        assert!(requirements.0.contains("8 GB RAM"));
        assert!(requirements.1.contains("16 GB RAM"));
    }

    #[test]
    fn scan_upsert_preserves_new_metadata_and_personal_progress() {
        let db = open(Path::new(":memory:")).unwrap();
        db.execute("INSERT INTO games(title,platform,executable,source_id,logo_path,trailers,news,genres,developer,publisher,release_date,review_summary,disk_size_bytes,completion_status,personal_notes,playtime_minutes,session_count,requirements_min,requirements_rec) VALUES('Game','Steam','steam://rungameid/440','steam:440','logo.png','[{\"name\":\"Trailer\"}]','[{\"title\":\"Patch\"}]','[\"Action\"]','Studio','Publisher','10 dic 2026','{\"total_reviews\":10}',12345,'completato','Nota privata',321,7,'[{\"label\":\"CPU\",\"value\":\"CPU\"}]','[{\"label\":\"RAM\",\"value\":\"16 GB\"}]')", []).unwrap();
        upsert_discovered(
            &db,
            "Game Updated",
            "Steam",
            "steam://rungameid/440",
            "steam",
            "",
            "steam:440",
            Some("D:/Games/Game"),
            Some("D:/Games/Game"),
            Some(999),
        )
        .unwrap();
        let row: ExistingGameState = db.query_row("SELECT logo_path,trailers,news,genres,developer,publisher,release_date,review_summary,disk_size_bytes,completion_status,personal_notes,playtime_minutes,session_count,requirements_min,requirements_rec FROM games", [], |r| Ok((r.get(0)?,r.get(1)?,r.get(2)?,r.get(3)?,r.get(4)?,r.get(5)?,r.get(6)?,r.get(7)?,r.get(8)?,r.get(9)?,r.get(10)?,r.get(11)?,r.get(12)?,r.get(13)?,r.get(14)?))).unwrap();
        assert_eq!(row.0.as_deref(), Some("logo.png"));
        assert!(row.1.contains("Trailer"));
        assert!(row.2.contains("Patch"));
        assert!(row.3.contains("Action"));
        assert_eq!(row.4.as_deref(), Some("Studio"));
        assert_eq!(row.5.as_deref(), Some("Publisher"));
        assert_eq!(row.6.as_deref(), Some("10 dic 2026"));
        assert_eq!(row.7.as_deref(), Some("{\"total_reviews\":10}"));
        assert_eq!(row.8, 12345);
        assert_eq!(row.9, "completato");
        assert_eq!(row.10, "Nota privata");
        assert_eq!(row.11, 321);
        assert_eq!(row.12, 7);
        assert!(row.13.contains("CPU"));
        assert!(row.14.contains("16 GB"));
        assert_eq!(
            install_dir(&db, 1).unwrap().as_deref(),
            Some("D:/Games/Game")
        );
    }

    #[test]
    fn opening_existing_library_restores_legacy_cover_and_hero_files() {
        let root = std::env::temp_dir().join(format!(
            "game-launcher-artwork-migration-{}",
            std::process::id()
        ));
        let artwork = root.join("artwork");
        std::fs::create_dir_all(&artwork).unwrap();
        let cover = artwork.join("3240220_cover.jpg");
        let hero = artwork.join("3240220_hero.jpg");
        std::fs::write(&cover, b"cover").unwrap();
        std::fs::write(&hero, b"hero").unwrap();
        let path = root.join("library.sqlite3");
        let old = Connection::open(&path).unwrap();
        old.execute_batch("CREATE TABLE games (id INTEGER PRIMARY KEY,title TEXT NOT NULL,platform TEXT NOT NULL,executable TEXT NOT NULL UNIQUE,cover_path TEXT,hero_path TEXT,launches INTEGER NOT NULL DEFAULT 0,last_played TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,source_id TEXT); INSERT INTO games(title,platform,executable,source_id) VALUES('Grand Theft Auto V Enhanced','Steam','steam://rungameid/3240220','steam:3240220');").unwrap();
        drop(old);

        let migrated = open(&path).unwrap();
        let game = list(&migrated).unwrap().remove(0);
        assert_eq!(
            game.cover_path.as_deref(),
            Some(cover.to_string_lossy().as_ref())
        );
        assert_eq!(
            game.hero_path.as_deref(),
            Some(hero.to_string_lossy().as_ref())
        );

        drop(migrated);
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn list_hides_missing_media_without_deleting_saved_paths() {
        let db = open(Path::new(":memory:")).unwrap();
        let existing = std::env::temp_dir().join(format!(
            "game-launcher-existing-media-{}.jpg",
            std::process::id()
        ));
        std::fs::write(&existing, b"image").unwrap();
        let screenshots = serde_json::to_string(&[
            "C:\\missing\\screen.jpg".to_owned(),
            existing.to_string_lossy().into_owned(),
        ])
        .unwrap();
        db.execute(
            "INSERT INTO games(title,platform,executable,cover_path,screenshots) VALUES('Game','Steam','game.exe','C:\\missing\\cover.jpg',?1)",
            [screenshots],
        )
        .unwrap();

        let game = list(&db).unwrap().remove(0);
        assert_eq!(game.cover_path, None);
        assert_eq!(
            game.screenshots,
            vec![existing.to_string_lossy().into_owned()]
        );
        let stored: (Option<String>, String) = db
            .query_row("SELECT cover_path,screenshots FROM games", [], |row| {
                Ok((row.get(0)?, row.get(1)?))
            })
            .unwrap();
        assert_eq!(stored.0.as_deref(), Some("C:\\missing\\cover.jpg"));
        assert!(stored.1.contains("C:\\\\missing\\\\screen.jpg"));

        let _ = std::fs::remove_file(existing);
    }

    #[test]
    fn custom_cover_migration_defaults_to_zero_and_artwork_sync_preserves_it() {
        let db = open(Path::new(":memory:")).unwrap();
        db.execute(
            "INSERT INTO games(title,platform,executable,cover_path,custom_cover) VALUES('Professor Layton and the New World of Steam','Steam','steam://rungameid/999','custom.jpg',1)",
            [],
        )
        .unwrap();
        db.execute(
            "INSERT INTO games(title,platform,executable,cover_path) VALUES('Other Game','Steam','steam://rungameid/1000','old-cover.jpg')",
            [],
        )
        .unwrap();
        let games = list(&db).unwrap();
        assert!(
            games
                .iter()
                .find(|game| game.title == "Professor Layton and the New World of Steam")
                .unwrap()
                .custom_cover
        );
        assert!(
            !games
                .iter()
                .find(|game| game.title == "Other Game")
                .unwrap()
                .custom_cover
        );

        update_media(&db, 1, Some("downloaded-cover.jpg"), None, &[], &[], None).unwrap();
        let saved: String = db
            .query_row("SELECT cover_path FROM games WHERE id=1", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(saved, "custom.jpg");
    }

    #[test]
    fn custom_cover_assignment_updates_path_flag_and_cache_version() {
        let db = open(Path::new(":memory:")).unwrap();
        db.execute(
            "INSERT INTO games(title,platform,executable,cover_path) VALUES('Final Fantasy Resonance','Steam','game.exe','old.jpg')",
            [],
        )
        .unwrap();

        assert_eq!(
            set_custom_cover(
                &db,
                "final fantasy resonance",
                "D:/GameLauncher/artwork/final_fantasy_resonance_custom_cover.jpg"
            )
            .unwrap(),
            1
        );
        let (path, custom, version): (String, i64, String) = db
            .query_row(
                "SELECT cover_path,custom_cover,updated_at FROM games WHERE id=1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(
            path,
            "D:/GameLauncher/artwork/final_fantasy_resonance_custom_cover.jpg"
        );
        assert_eq!(custom, 1);
        assert!(!version.is_empty());

        update_media(&db, 1, Some("downloaded-cover.jpg"), None, &[], &[], None).unwrap();
        let preserved: String = db
            .query_row("SELECT cover_path FROM games WHERE id=1", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!(preserved, path);
    }

    #[test]
    fn collections_are_persistent_deduplicated_and_cascade_on_delete() {
        let db = open(Path::new(":memory:")).unwrap();
        db.execute(
            "INSERT INTO games(title,platform,executable) VALUES('Game','Manual','game.exe')",
            [],
        )
        .unwrap();
        let collection_id = create_collection(&db, "Backlog").unwrap();
        assert!(create_collection(&db, "backlog").is_err());
        assert!(toggle_game_in_collection(&db, collection_id, 1).unwrap());
        assert_eq!(list(&db).unwrap()[0].collection_ids, vec![collection_id]);
        assert_eq!(list_collections(&db).unwrap()[0].game_count, 1);
        assert!(!toggle_game_in_collection(&db, collection_id, 1).unwrap());
        set_game_collections(&db, 1, &[collection_id]).unwrap();
        delete_collection(&db, collection_id).unwrap();
        assert!(list(&db).unwrap()[0].collection_ids.is_empty());
        assert!(list_collections(&db).unwrap().is_empty());
    }

    #[test]
    fn deleting_a_game_removes_localized_metadata_and_collection_links() {
        let db = open(Path::new(":memory:")).unwrap();
        db.execute(
            "INSERT INTO games(title,platform,executable) VALUES('Game','Manual','game.exe')",
            [],
        )
        .unwrap();
        let collection_id = create_collection(&db, "Favorites").unwrap();
        set_game_collections(&db, 1, &[collection_id]).unwrap();
        db.execute(
            "INSERT INTO game_localized_metadata(game_id,lang,updated_at) VALUES(1,'en',1)",
            [],
        )
        .unwrap();
        delete_game(&db, 1).unwrap();
        let localized_count: i64 = db
            .query_row("SELECT COUNT(*) FROM game_localized_metadata", [], |row| {
                row.get(0)
            })
            .unwrap();
        let links_count: i64 = db
            .query_row("SELECT COUNT(*) FROM collection_games", [], |row| {
                row.get(0)
            })
            .unwrap();
        assert_eq!((localized_count, links_count), (0, 0));
    }

    #[test]
    fn cached_steam_news_is_normalized_with_sentence_and_camel_case_spacing() {
        let json = serde_json::json!([{
            "title": "Friends!Set newFeature:Update",
            "url": "https://steamcommunity.com/games/440/announcements/detail/123",
            "date": 123,
            "contents": "AddedNew options:FixedIssues"
        }])
        .to_string();
        let normalized = normalized_news_json(&json).unwrap();
        let items: Vec<serde_json::Value> = serde_json::from_str(&normalized).unwrap();
        assert_eq!(items[0]["title"], "Friends! Set new Feature: Update");
        assert_eq!(items[0]["contents"], "Added New options: Fixed Issues");
    }

    #[test]
    fn legacy_text_collection_timestamps_are_read_without_rebuilding_tables() {
        let path = std::env::temp_dir().join(format!(
            "game-launcher-collections-migration-{}.sqlite",
            std::process::id()
        ));
        let _ = std::fs::remove_file(&path);
        let old = Connection::open(&path).unwrap();
        old.execute_batch("CREATE TABLE games (id INTEGER PRIMARY KEY,title TEXT NOT NULL,platform TEXT NOT NULL,executable TEXT NOT NULL UNIQUE,cover_path TEXT,launches INTEGER NOT NULL DEFAULT 0,last_played TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP); INSERT INTO games(title,platform,executable) VALUES('Game','Manual','game.exe'); CREATE TABLE collections (id INTEGER PRIMARY KEY,name TEXT NOT NULL COLLATE NOCASE UNIQUE,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP); INSERT INTO collections(id,name,created_at) VALUES(7,'Backlog','2026-12-10 10:00:00'); CREATE TABLE game_collections (game_id INTEGER NOT NULL,collection_id INTEGER NOT NULL,PRIMARY KEY(game_id,collection_id)); INSERT INTO game_collections(game_id,collection_id) VALUES(1,7);").unwrap();
        drop(old);
        let migrated = open(&path).unwrap();
        let created_at_type: String = migrated
            .query_row(
                "SELECT type FROM pragma_table_info('collections') WHERE name='created_at'",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert_eq!(created_at_type, "TEXT");
        assert!(list_collections(&migrated).unwrap()[0].created_at > 1_700_000_000);
        assert_eq!(list(&migrated).unwrap()[0].collection_ids, vec![7]);
        drop(migrated);
        let _ = std::fs::remove_file(path);
    }

    #[test]
    fn pinning_a_game_clears_the_previous_pin_atomically() {
        let db = open(Path::new(":memory:")).unwrap();
        db.execute("INSERT INTO games(title,platform,executable) VALUES('One','Manual','one.exe'),('Two','Manual','two.exe')", []).unwrap();
        update_game_details(&db, 1, "One", "one.exe", "", true).unwrap();
        update_game_details(&db, 2, "Two", "two.exe", "", true).unwrap();
        let pins: Vec<i64> = {
            let mut statement = db
                .prepare("SELECT id FROM games WHERE is_pinned_hero=1")
                .unwrap();
            statement
                .query_map([], |row| row.get(0))
                .unwrap()
                .collect::<rusqlite::Result<_>>()
                .unwrap()
        };
        assert_eq!(pins, vec![2]);
    }

    #[test]
    fn artwork_sync_fills_missing_assets_without_replacing_existing_user_paths() {
        let db = open(Path::new(":memory:")).unwrap();
        db.execute("INSERT INTO games(title,platform,executable,cover_path,hero_path,logo_path) VALUES('Game','Manual','game.exe','user-cover.png','user-hero.png','user-logo.png')", []).unwrap();
        update_media(
            &db,
            1,
            Some("download-cover.png"),
            Some("download-hero.png"),
            &["new-gallery.png".into()],
            &[],
            None,
        )
        .unwrap();
        update_logo(&db, 1, Some("download-logo.png")).unwrap();
        let paths: (String, String, String) = db
            .query_row(
                "SELECT cover_path,hero_path,logo_path FROM games WHERE id=1",
                [],
                |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?)),
            )
            .unwrap();
        assert_eq!(
            paths,
            (
                "user-cover.png".into(),
                "user-hero.png".into(),
                "user-logo.png".into()
            )
        );
    }

    #[test]
    fn wishlist_and_calendar_are_persistent_and_independent_from_library() {
        let db = open(Path::new(":memory:")).unwrap();
        db.execute("INSERT INTO games(title,platform,executable,source_id) VALUES('Installed','Steam','steam://rungameid/123','steam:123')", []).unwrap();
        let app_id = upsert_wishlist_game(
            &db,
            123,
            "Installed",
            None,
            None,
            Some("Description"),
            &["Action".into()],
            Some("22 Oct, 2026"),
            Some("2026-10-22"),
            false,
            Some(1999),
            Some(3999),
            50,
            Some("19,99 €"),
            "EUR",
        )
        .unwrap();
        let wishlist = list_wishlist(&db).unwrap();
        assert_eq!(wishlist.len(), 1);
        assert!(wishlist[0].is_installed);
        assert_eq!(wishlist[0].steam_app_id, 123);
        refresh_wishlist_artwork(&db, 123, Some("cover.jpg"), Some("downloaded-hero.jpg")).unwrap();
        let cached = WishlistGameFullDetails {
            metadata: LocalizedGameMetadata::default(),
            developer: None,
            publisher: None,
            screenshots: Vec::new(),
            hero_path: Some("downloaded-hero.jpg".into()),
            logo_path: None,
            hltb_main: None,
            hltb_extra: None,
            hltb_completionist: None,
        };
        save_wishlist_full_details(&db, app_id, "en", &cached).unwrap();
        set_wishlist_hero(&db, app_id, "user-selected-shot.jpg").unwrap();
        refresh_wishlist_artwork(
            &db,
            123,
            Some("updated-cover.jpg"),
            Some("new-downloaded-hero.jpg"),
        )
        .unwrap();
        let cached = get_wishlist_full_details(&db, app_id, "en")
            .unwrap()
            .unwrap();
        assert_eq!(cached.hero_path.as_deref(), Some("user-selected-shot.jpg"));
        let artwork: (String, String) = db
            .query_row(
                "SELECT cover_path,hero_path FROM wishlist_games WHERE id=?1",
                [app_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(
            artwork,
            ("updated-cover.jpg".into(), "user-selected-shot.jpg".into())
        );
        let updated =
            update_wishlist_game(&db, app_id, " HIGH ", Some(1500), "Track discount", None)
                .unwrap();
        assert_eq!(updated.priority, "high");
        assert_eq!(updated.target_price_cents, Some(1500));
        assert_eq!(updated.notes, "Track discount");
        assert_eq!(list_wishlist(&db).unwrap()[0].priority, "high");
        assert!(update_wishlist_game(&db, app_id + 999, "medium", None, "", None).is_err());
        assert!(update_wishlist_game(&db, app_id, "urgent", None, "", None).is_err());
        let event = add_calendar_event(
            &db,
            "Steam Sale",
            "2026-12-20",
            "steam-sale",
            "https://store.steampowered.com",
            "Winter sale",
        )
        .unwrap();
        assert_eq!(list_calendar_events(&db).unwrap().len(), 1);
        update_calendar_event(
            &db,
            event.id,
            "Winter Sale",
            "2026-12-21",
            "steam-sale",
            "",
            "Updated",
        )
        .unwrap();
        assert_eq!(
            list_calendar_events(&db).unwrap()[0].event_date,
            "2026-12-21"
        );
        delete_calendar_event(&db, event.id).unwrap();
        delete_wishlist_game(&db, app_id).unwrap();
        assert!(
            get_wishlist_full_details(&db, app_id, "en")
                .unwrap()
                .is_none()
        );
        assert!(list_calendar_events(&db).unwrap().is_empty());
        assert!(list_wishlist(&db).unwrap().is_empty());
        assert_eq!(list(&db).unwrap().len(), 1);
    }

    #[test]
    fn app_data_migration_rewrites_all_persisted_artwork_paths_without_touching_external_urls() {
        let root = std::env::temp_dir().join(format!(
            "game-launcher-artwork-relocation-{}",
            std::process::id()
        ));
        let old_art = root.join("old").join("artwork");
        let new_art = root.join("new").join("artwork");
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&old_art).unwrap();
        std::fs::create_dir_all(&new_art).unwrap();
        let old_cover = old_art.join("cover.jpg").to_string_lossy().into_owned();
        let old_hero = old_art.join("hero.jpg").to_string_lossy().into_owned();
        let external_url = "https://cdn.example.test/trailer.jpg";
        let db = open(Path::new(":memory:")).unwrap();
        let gallery = serde_json::json!([old_hero.clone(), external_url]).to_string();
        let screenshots = serde_json::json!([old_cover.clone()]).to_string();
        let trailers = serde_json::json!([{"thumbnail": old_hero.clone(), "video_url": "https://cdn.example.test/video.mp4"}]).to_string();
        db.execute(
            "INSERT INTO games(title,platform,executable,cover_path,hero_path,hero_gallery,screenshots,trailers) VALUES('Game','Manual','game.exe',?1,?2,?3,?4,?5)",
            params![old_cover, old_hero, gallery, screenshots, trailers],
        ).unwrap();
        let wishlist_id = upsert_wishlist_game(
            &db,
            440,
            "Wishlist game",
            Some(&old_cover),
            Some(&old_hero),
            None,
            &[],
            None,
            None,
            false,
            None,
            None,
            0,
            None,
            "EUR",
        )
        .unwrap();
        let details = WishlistGameFullDetails {
            metadata: LocalizedGameMetadata::default(),
            developer: None,
            publisher: None,
            screenshots: vec![old_cover.clone()],
            hero_path: Some(old_hero.clone()),
            logo_path: Some(old_cover.clone()),
            hltb_main: None,
            hltb_extra: None,
            hltb_completionist: None,
        };
        save_wishlist_full_details(&db, wishlist_id, "en", &details).unwrap();

        relocate_artwork_paths(&db, &old_art, &new_art).unwrap();
        let new_cover = new_art.join("cover.jpg").to_string_lossy().into_owned();
        let new_hero = new_art.join("hero.jpg").to_string_lossy().into_owned();
        assert_eq!(
            rewrite_artwork_path(
                &old_hero,
                &old_art.to_string_lossy(),
                &new_art.to_string_lossy()
            ),
            Some(new_hero.clone())
        );
        let game: (String, String, String, String, String) = db.query_row(
            "SELECT cover_path,hero_path,hero_gallery,screenshots,trailers FROM games WHERE id=1", [],
            |row| Ok((row.get(0)?,row.get(1)?,row.get(2)?,row.get(3)?,row.get(4)?)),
        ).unwrap();
        assert_eq!(game.0, new_cover);
        assert_eq!(game.1, new_hero);
        let gallery: Vec<String> = serde_json::from_str(&game.2).unwrap();
        let screenshots: Vec<String> = serde_json::from_str(&game.3).unwrap();
        let trailers: Vec<Value> = serde_json::from_str(&game.4).unwrap();
        assert_eq!(gallery, vec![new_hero.clone(), external_url.to_owned()]);
        assert_eq!(screenshots, vec![new_cover.clone()]);
        assert_eq!(trailers[0]["thumbnail"].as_str(), Some(new_hero.as_str()));
        let wishlist: (String, String) = db
            .query_row(
                "SELECT cover_path,hero_path FROM wishlist_games WHERE id=?1",
                [wishlist_id],
                |row| Ok((row.get(0)?, row.get(1)?)),
            )
            .unwrap();
        assert_eq!(wishlist, (new_cover.clone(), new_hero.clone()));
        let details = get_wishlist_full_details(&db, wishlist_id, "en")
            .unwrap()
            .unwrap();
        assert_eq!(details.hero_path.as_deref(), Some(new_hero.as_str()));
        assert_eq!(details.screenshots, vec![new_cover]);

        drop(db);
        std::fs::remove_dir_all(root).unwrap();
    }
}
