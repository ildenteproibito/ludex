#[path = "../../src/discovery.rs"]
mod discovery;

#[cfg(windows)]
use std::os::windows::process::CommandExt;
use std::{collections::HashSet, fs, path::PathBuf, process::Command};

pub use discovery::DiscoveredGame;

pub fn scan_installed_games() -> anyhow::Result<Vec<DiscoveredGame>> {
    let mut games = discovery::scan_installed_games()?;
    games.extend(scan_gog()?);
    games.extend(scan_xbox()?);
    let mut seen = HashSet::new();
    games.retain(|game| seen.insert(game.source_id.to_ascii_lowercase()));
    Ok(games)
}

fn run_hidden(command: &mut Command) -> std::io::Result<std::process::Output> {
    #[cfg(windows)]
    command.creation_flags(0x08000000);
    command.output()
}

fn scan_gog() -> anyhow::Result<Vec<DiscoveredGame>> {
    #[cfg(not(windows))]
    return Ok(Vec::new());
    #[cfg(windows)]
    {
        let keys = [
            r"HKLM\SOFTWARE\WOW6432Node\GOG.com\Games",
            r"HKLM\SOFTWARE\GOG.com\Games",
            r"HKCU\SOFTWARE\GOG.com\Games",
        ];
        let mut games = Vec::new();
        for key in keys {
            let mut command = Command::new("reg.exe");
            command.args(["query", key, "/s"]);
            let Ok(output) = run_hidden(&mut command) else {
                continue;
            };
            if !output.status.success() {
                continue;
            }
            let text = String::from_utf8_lossy(&output.stdout);
            let mut current_id = None::<String>;
            let mut values = std::collections::HashMap::<String, String>::new();
            let flush = |id: Option<String>,
                         values: &mut std::collections::HashMap<String, String>,
                         games: &mut Vec<DiscoveredGame>| {
                let Some(id) = id else {
                    values.clear();
                    return;
                };
                let name = values
                    .get("gamename")
                    .or_else(|| values.get("name"))
                    .cloned();
                let install = values
                    .get("path")
                    .or_else(|| values.get("installpath"))
                    .cloned();
                let working_dir = values.get("workingdir").cloned();
                let executable = values
                    .get("exe")
                    .or_else(|| values.get("launchcommand"))
                    .cloned();
                if let (Some(name), Some(install), Some(executable)) = (name, install, executable) {
                    let root = normalize_windows_path(&install);
                    let working = working_dir
                        .as_deref()
                        .map(normalize_windows_path)
                        .unwrap_or_else(|| root.clone());
                    let executable = executable.trim().trim_matches('"');
                    let full = if PathBuf::from(executable).is_absolute() {
                        PathBuf::from(executable)
                    } else {
                        working.join(executable)
                    };
                    if full.is_file() {
                        games.push(DiscoveredGame {
                            title: name,
                            platform: "GOG".into(),
                            launch_target: full.to_string_lossy().into_owned(),
                            launch_kind: "gog".into(),
                            launch_args: values
                                .get("launchparameters")
                                .cloned()
                                .unwrap_or_default(),
                            source_id: format!("gog:{id}"),
                            install_path: Some(working.to_string_lossy().into_owned()),
                            disk_size_bytes: None,
                        });
                    }
                }
                values.clear();
            };
            for line in text.lines() {
                let trimmed = line.trim();
                if trimmed.starts_with("HKEY_") {
                    flush(current_id.take(), &mut values, &mut games);
                    current_id = trimmed
                        .rsplit('\\')
                        .next()
                        .filter(|part| part.chars().all(|c| c.is_ascii_digit()))
                        .map(str::to_owned);
                    continue;
                }
                let mut parts = trimmed.split_whitespace();
                let Some(name) = parts.next() else { continue };
                let Some(kind) = parts.next() else { continue };
                if kind.starts_with("REG_") {
                    let value = trimmed
                        .find(kind)
                        .map(|offset| trimmed[offset + kind.len()..].trim())
                        .unwrap_or_default();
                    values.insert(name.to_ascii_lowercase(), value.to_owned());
                }
            }
            flush(current_id, &mut values, &mut games);
        }
        Ok(games)
    }
}

fn scan_xbox() -> anyhow::Result<Vec<DiscoveredGame>> {
    #[cfg(not(windows))]
    return Ok(Vec::new());
    #[cfg(windows)]
    {
        let script = "Get-AppxPackage | Select-Object Name,PackageFamilyName,InstallLocation | ConvertTo-Json -Compress";
        let mut command = Command::new("powershell.exe");
        command.args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            script,
        ]);
        let output = run_hidden(&mut command)?;
        if !output.status.success() {
            return Ok(Vec::new());
        }
        let value: serde_json::Value =
            serde_json::from_slice(&output.stdout).unwrap_or(serde_json::Value::Null);
        let packages = match value {
            serde_json::Value::Array(items) => items,
            object @ serde_json::Value::Object(_) => vec![object],
            _ => Vec::new(),
        };
        let mut roots = Vec::new();
        for letter in b'A'..=b'Z' {
            let root = PathBuf::from(format!("{}:\\XboxGames", letter as char));
            if root.is_dir() {
                roots.push(root);
            }
        }
        let mut games = Vec::new();
        for root in roots {
            let Ok(entries) = fs::read_dir(&root) else {
                continue;
            };
            for entry in entries.flatten().filter(|entry| entry.path().is_dir()) {
                let game_root = entry.path();
                let Some(config_path) = find_named_file(&game_root, "MicrosoftGame.config", 4)
                else {
                    continue;
                };
                let Some(manifest_path) = find_named_file(&game_root, "AppxManifest.xml", 5) else {
                    continue;
                };
                let config = fs::read_to_string(&config_path).unwrap_or_default();
                let manifest = fs::read_to_string(&manifest_path).unwrap_or_default();
                let Some(identity_name) = xml_attribute(&manifest, "Identity", "Name") else {
                    continue;
                };
                let game_path = game_root.to_string_lossy().to_ascii_lowercase();
                let package = packages.iter().find(|package| {
                    let install = package
                        .get("InstallLocation")
                        .and_then(serde_json::Value::as_str)
                        .unwrap_or_default()
                        .to_ascii_lowercase();
                    let name = package
                        .get("Name")
                        .and_then(serde_json::Value::as_str)
                        .unwrap_or_default();
                    install.starts_with(&game_path) || name.eq_ignore_ascii_case(&identity_name)
                });
                let title = ["DisplayName", "Title", "Name"]
                    .iter()
                    .find_map(|tag| xml_element_text(&config, tag))
                    .or_else(|| {
                        game_root
                            .file_name()
                            .and_then(|value| value.to_str())
                            .map(str::to_owned)
                    })
                    .unwrap_or_else(|| identity_name.clone());
                let application_id = xml_attribute(&manifest, "Application", "Id");
                let family = package
                    .and_then(|package| package.get("PackageFamilyName"))
                    .and_then(serde_json::Value::as_str)
                    .filter(|value| !value.is_empty());
                let (launch_target, launch_kind, source_key) =
                    if let (Some(family), Some(application_id)) =
                        (family, application_id.as_deref())
                    {
                        let app_id = format!("{family}!{application_id}");
                        let key = app_id
                            .to_ascii_lowercase()
                            .replace(['\\', '/', ':', '!'], "_");
                        (format!("shell:AppsFolder\\{app_id}"), "xbox", key)
                    } else {
                        let executable = xml_attribute(&manifest, "Application", "Executable")
                            .map(|value| manifest_path.parent().unwrap_or(&game_root).join(value))
                            .filter(|path| path.is_file())
                            .or_else(|| find_first_executable(&game_root, 5));
                        let Some(executable) = executable else {
                            continue;
                        };
                        let key = executable
                            .to_string_lossy()
                            .to_ascii_lowercase()
                            .replace(['\\', '/', ':', ' '], "_");
                        (executable.to_string_lossy().into_owned(), "exe", key)
                    };
                games.push(DiscoveredGame {
                    title,
                    platform: "Xbox".into(),
                    launch_target,
                    launch_kind: launch_kind.into(),
                    launch_args: String::new(),
                    source_id: format!("xbox:{source_key}"),
                    install_path: Some(game_root.to_string_lossy().into_owned()),
                    disk_size_bytes: None,
                });
            }
        }
        Ok(games)
    }
}

#[cfg(windows)]
fn find_named_file(root: &std::path::Path, name: &str, max_depth: usize) -> Option<PathBuf> {
    let mut stack = vec![(root.to_path_buf(), 0usize)];
    while let Some((folder, depth)) = stack.pop() {
        let Ok(entries) = fs::read_dir(folder) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file()
                && path
                    .file_name()
                    .is_some_and(|file| file.eq_ignore_ascii_case(name))
            {
                return Some(path);
            }
            if depth < max_depth && path.is_dir() {
                stack.push((path, depth + 1));
            }
        }
    }
    None
}

#[cfg(windows)]
fn find_first_executable(root: &std::path::Path, max_depth: usize) -> Option<PathBuf> {
    let mut stack = vec![(root.to_path_buf(), 0usize)];
    while let Some((folder, depth)) = stack.pop() {
        let Ok(entries) = fs::read_dir(folder) else {
            continue;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file()
                && path
                    .extension()
                    .is_some_and(|extension| extension.eq_ignore_ascii_case("exe"))
            {
                return Some(path);
            }
            if depth < max_depth && path.is_dir() {
                stack.push((path, depth + 1));
            }
        }
    }
    None
}

fn xml_attribute(xml: &str, element: &str, attribute: &str) -> Option<String> {
    let marker = format!("<{element} ");
    let start = xml
        .find(&marker)
        .or_else(|| xml.find(&format!("<{element}>")))?;
    let end = xml[start..].find('>')? + start;
    let opening = &xml[start..=end];
    let marker = format!("{attribute}=");
    let offset = opening.find(&marker)? + marker.len();
    let quote = opening[offset..].chars().next()?;
    if quote != '"' && quote != '\'' {
        return None;
    }
    let value_start = offset + 1;
    let value_end = opening[value_start..].find(quote)? + value_start;
    Some(opening[value_start..value_end].to_owned())
}

fn xml_element_text(xml: &str, element: &str) -> Option<String> {
    let start_tag = format!("<{element}>");
    let end_tag = format!("</{element}>");
    let start = xml.find(&start_tag)? + start_tag.len();
    let end = xml[start..].find(&end_tag)? + start;
    let value = xml[start..end].trim();
    (!value.is_empty()).then(|| value.to_owned())
}

pub fn steam_install_dir_from_scan(game: &DiscoveredGame) -> Option<&str> {
    game.source_id
        .strip_prefix("steam:")
        .and(game.install_path.as_deref())
}

pub fn resolve_steam_install_dir(app_id: &str) -> Result<Option<PathBuf>, String> {
    if app_id.is_empty() || !app_id.chars().all(|character| character.is_ascii_digit()) {
        return Ok(None);
    }

    resolve_steam_install_dir_in_roots(app_id, &steam_roots())
}

fn steam_roots() -> Vec<PathBuf> {
    let mut roots = Vec::new();
    for key in [
        r"HKCU\Software\Valve\Steam",
        r"HKLM\Software\WOW6432Node\Valve\Steam",
        r"HKLM\Software\Valve\Steam",
    ] {
        let mut command = Command::new("reg.exe");
        command.args(["query", key, "/v", "SteamPath"]);
        #[cfg(windows)]
        command.creation_flags(0x08000000);
        if let Ok(output) = command.output()
            && output.status.success()
        {
            let text = String::from_utf8_lossy(&output.stdout);
            if let Some(line) = text.lines().find(|line| line.contains("SteamPath"))
                && let Some((_, value)) = line.split_once("REG_SZ")
            {
                roots.push(normalize_path(value));
            }
        }
    }
    for variable in ["ProgramFiles(x86)", "ProgramFiles"] {
        if let Some(base) = std::env::var_os(variable) {
            roots.push(PathBuf::from(base).join("Steam"));
        }
    }

    let mut seen = HashSet::new();
    roots.retain(|root| root.join("steamapps").is_dir());
    roots
        .into_iter()
        .filter(|root| seen.insert(root.to_string_lossy().to_lowercase()))
        .collect()
}

fn resolve_steam_install_dir_in_roots(
    app_id: &str,
    roots: &[PathBuf],
) -> Result<Option<PathBuf>, String> {
    for root in roots {
        let mut libraries = vec![root.clone()];
        let library_file = root.join("steamapps").join("libraryfolders.vdf");
        if let Ok(contents) = fs::read_to_string(library_file) {
            libraries.extend(library_paths_from_vdf(&contents));
        }

        for library in libraries {
            let manifest = library
                .join("steamapps")
                .join(format!("appmanifest_{app_id}.acf"));
            let Ok(contents) = fs::read_to_string(manifest) else {
                continue;
            };
            let Some(manifest_app_id) = vdf_value(&contents, "appid") else {
                continue;
            };
            if manifest_app_id != app_id {
                continue;
            }
            let Some(install_name) = vdf_value(&contents, "installdir") else {
                continue;
            };
            let folder = library
                .join("steamapps")
                .join("common")
                .join(install_name.trim());
            if folder.is_dir() {
                return Ok(Some(folder));
            }
        }
    }
    Ok(None)
}

fn library_paths_from_vdf(contents: &str) -> Vec<PathBuf> {
    contents
        .lines()
        .filter_map(|line| {
            let values = quoted_values(line);
            let key = values.first()?;
            let value = values.get(1)?;
            let is_library_path = key.eq_ignore_ascii_case("path") || key.parse::<usize>().is_ok();
            is_library_path.then(|| normalize_path(value))
        })
        .collect()
}

pub fn normalize_windows_path(value: &str) -> PathBuf {
    let value = value.trim().trim_matches('"');
    let looks_like_windows_path = value.starts_with(r"\\")
        || value.starts_with(r"\\?\")
        || value.as_bytes().get(1) == Some(&b':');
    if !looks_like_windows_path {
        return PathBuf::from(value);
    }
    let value = value.replace('/', "\\");
    if let Some(unc) = value.strip_prefix(r"\\?\UNC\") {
        return PathBuf::from(format!(r"\\{unc}"));
    }
    let value = value.strip_prefix(r"\\?\").unwrap_or(&value);
    PathBuf::from(value.replace("\\\\", "\\"))
}

fn normalize_path(value: &str) -> PathBuf {
    normalize_windows_path(value)
}

fn vdf_value(contents: &str, key: &str) -> Option<String> {
    contents.lines().find_map(|line| {
        let values = quoted_values(line);
        (values
            .first()
            .is_some_and(|value| value.eq_ignore_ascii_case(key)))
        .then(|| values.get(1).map(|value| (*value).to_owned()))
        .flatten()
    })
}

fn quoted_values(line: &str) -> Vec<&str> {
    let mut values = Vec::new();
    let mut start = None;
    let mut escaped = false;
    for (index, byte) in line.as_bytes().iter().enumerate() {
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
    fn resolves_steam_game_from_secondary_library_manifest() {
        let root = std::env::temp_dir().join(format!(
            "game-launcher-steam-resolver-{}",
            std::process::id()
        ));
        let steam = root.join("Steam");
        let library = root.join("SteamLibrary");
        let common = library.join("steamapps/common/Example Game");
        fs::create_dir_all(steam.join("steamapps")).unwrap();
        fs::create_dir_all(&common).unwrap();
        fs::write(
            steam.join("steamapps/libraryfolders.vdf"),
            format!(
                "\"libraryfolders\"\n{{\n\t\"0\" {{\n\t\t\"path\" \"{}\"\n\t}}\n}}",
                library.to_string_lossy().replace('\\', "\\\\")
            ),
        )
        .unwrap();
        fs::write(
            library.join("steamapps/appmanifest_440.acf"),
            "\"AppState\"\n{\n\t\"appid\" \"440\"\n\t\"installdir\" \"Example Game\"\n}",
        )
        .unwrap();

        let result = resolve_steam_install_dir_in_roots("440", &[steam]).unwrap();
        assert_eq!(result, Some(common));
        let _ = fs::remove_dir_all(root);
    }

    #[test]
    fn supports_legacy_and_current_library_folder_entries() {
        let vdf = "\"libraryfolders\"\n{\n\t\"0\" \"C:\\\\Steam\"\n\t\"1\"\n\t{\n\t\t\"path\" \"D:\\\\SteamLibrary\"\n\t}\n}";
        let paths = library_paths_from_vdf(vdf);
        assert_eq!(paths.len(), 2);
        assert_eq!(paths[0], PathBuf::from(r"C:\Steam"));
        assert_eq!(paths[1], PathBuf::from(r"D:\SteamLibrary"));
    }

    #[test]
    fn normalizes_extended_drive_and_unc_paths() {
        assert_eq!(
            normalize_windows_path(r"\\?\C:\Games\Example"),
            PathBuf::from(r"C:\Games\Example")
        );
        assert_eq!(
            normalize_windows_path(r"\\?\UNC\server\share\Game"),
            PathBuf::from(r"\\server\share\Game")
        );
    }

    #[test]
    fn reads_package_family_and_application_id_from_appx_manifest() {
        let manifest = r#"<Package><Identity Name="Studio.Game" Publisher="CN=Studio"/><Applications><Application Id="GameApp" Executable="Game.exe"/></Applications></Package>"#;
        assert_eq!(
            xml_attribute(manifest, "Identity", "Name").as_deref(),
            Some("Studio.Game")
        );
        assert_eq!(
            xml_attribute(manifest, "Application", "Id").as_deref(),
            Some("GameApp")
        );
    }
}
