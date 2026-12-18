use crate::models::{Game, GameNews, LocalizedGameMetadata, ReviewSummary};
use reqwest::{Client, Url};
use serde_json::Value;
use std::{path::Path, time::Duration};
use tauri::Emitter;

const API_BASE: &str = "https://www.steamgriddb.com/api/v2/";
const MAX_IMAGE_BYTES: usize = crate::MAX_ARTWORK_BYTES;

fn steam_language(lang: &str) -> Result<(&'static str, &'static str), String> {
    match lang {
        "en" => Ok(("english", "US")),
        "it" => Ok(("italian", "IT")),
        "es" => Ok(("spanish", "ES")),
        "fr" => Ok(("french", "FR")),
        _ => Err("Lingua non supportata. Usa en, it, es o fr.".into()),
    }
}

fn strip_steam_markup(value: &str) -> String {
    let normalized = value
        .replace("\\r\\n", " ")
        .replace("\\n", " ")
        .replace("\\r", " ")
        .replace("\\*", " ")
        .replace(['\r', '\n', '\t'], " ")
        .replace("<br>", " ")
        .replace("<br/>", " ")
        .replace("<br />", " ");
    let mut output = String::with_capacity(normalized.len());
    let mut chars = normalized.chars().peekable();
    while let Some(character) = chars.next() {
        if character == '<' {
            for next in chars.by_ref() {
                if next == '>' {
                    break;
                }
            }
            output.push(' ');
            continue;
        }
        if character == '[' {
            for next in chars.by_ref() {
                if next == ']' {
                    break;
                }
            }
            if chars.peek().is_some_and(|next| next.is_alphanumeric())
                && output.chars().last().is_some_and(|previous| {
                    !previous.is_whitespace()
                        && !matches!(previous, '.' | '!' | '?' | ':' | ',' | ';')
                })
            {
                output.push(' ');
            }
            continue;
        }
        if character == '\\' && chars.peek() == Some(&'*') {
            chars.next();
            output.push(' ');
            continue;
        }
        if matches!(character, '■' | '●' | '•' | '*' | '_' | '`' | '~' | '#') {
            output.push(' ');
            continue;
        }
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

fn contains_cyrillic(value: &str) -> bool {
    value
        .chars()
        .any(|character| ('\u{0400}'..='\u{04FF}').contains(&character))
}

fn is_official_announcement(item: &Value, lang: &str) -> bool {
    if item["feedname"].as_str() != Some("steam_community_announcements")
        || item["feed_type"].as_i64() != Some(1)
    {
        return false;
    }
    !matches!(lang, "en" | "it" | "es" | "fr") || {
        let title = strip_steam_markup(item["title"].as_str().unwrap_or_default());
        let contents = strip_steam_markup(item["contents"].as_str().unwrap_or_default());
        !contains_cyrillic(&title) && !contains_cyrillic(&contents)
    }
}

pub async fn translate_text_if_needed(text: &str, target_lang: &str) -> String {
    let original = text.trim();
    if original.is_empty() || target_lang == "en" {
        return original.to_owned();
    }
    let Ok(client) = crate::shared_http_client() else {
        return original.to_owned();
    };
    let Ok(mut url) = Url::parse("https://translate.googleapis.com/translate_a/single") else {
        return original.to_owned();
    };
    url.query_pairs_mut()
        .append_pair("client", "gtx")
        .append_pair("sl", "auto")
        .append_pair("tl", target_lang)
        .append_pair("dt", "t")
        .append_pair("q", original);
    let Ok(response) = client.get(url).timeout(Duration::from_secs(4)).send().await else {
        return original.to_owned();
    };
    let Ok(response) = response.error_for_status() else {
        return original.to_owned();
    };
    let Ok(value) = crate::bounded_response_json(response).await else {
        return original.to_owned();
    };
    let translated = value
        .get(0)
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(|segment| segment.get(0).and_then(Value::as_str))
        .collect::<String>();
    if translated.trim().is_empty() {
        original.to_owned()
    } else {
        translated.trim().to_owned()
    }
}

pub async fn fetch_localized_metadata(
    app_id: u64,
    lang: &str,
) -> Result<LocalizedGameMetadata, String> {
    let (steam_lang, country) = steam_language(lang)?;
    let client = crate::shared_http_client()?;

    let mut app_url = Url::parse("https://store.steampowered.com/api/appdetails/")
        .map_err(|error| error.to_string())?;
    app_url
        .query_pairs_mut()
        .append_pair("appids", &app_id.to_string())
        .append_pair("l", steam_lang)
        .append_pair("cc", country);
    let app_response = client
        .get(app_url)
        .timeout(Duration::from_secs(14))
        .send()
        .await
        .map_err(|error| format!("Steam AppDetails: {error}"))?
        .error_for_status()
        .map_err(|error| format!("Steam AppDetails: {error}"))?;
    let app_response = crate::bounded_response_json(app_response)
        .await
        .map_err(|error| format!("Risposta AppDetails non valida: {error}"))?;
    let entry = &app_response[app_id.to_string()];
    if !entry["success"].as_bool().unwrap_or(false) {
        return Err("Steam non ha restituito i dettagli per questo AppID.".into());
    }
    let data = entry.get("data").cloned().unwrap_or(Value::Null);

    let mut requirements = crate::metadata::parse_pc_requirements(&data["pc_requirements"]);
    if requirements.minimum.is_empty() && requirements.recommended.is_empty() {
        let mut english_url = Url::parse("https://store.steampowered.com/api/appdetails/")
            .map_err(|error| error.to_string())?;
        english_url
            .query_pairs_mut()
            .append_pair("appids", &app_id.to_string())
            .append_pair("l", "english")
            .append_pair("cc", "US");
        if let Ok(response) = client
            .get(english_url)
            .timeout(Duration::from_secs(14))
            .send()
            .await
            && let Ok(response) = response.error_for_status()
            && let Ok(value) = crate::bounded_response_json(response).await
        {
            let english_data = &value[app_id.to_string()]["data"];
            let english_requirements =
                crate::metadata::parse_pc_requirements(&english_data["pc_requirements"]);
            if !english_requirements.minimum.is_empty()
                || !english_requirements.recommended.is_empty()
            {
                requirements = english_requirements;
            }
        }
    }

    let mut description = data["short_description"]
        .as_str()
        .map(strip_steam_markup)
        .filter(|value| !value.is_empty());
    if lang != "en" {
        let mut english_description = None;
        if description.is_none() {
            let mut english_url = Url::parse("https://store.steampowered.com/api/appdetails/")
                .map_err(|error| error.to_string())?;
            english_url
                .query_pairs_mut()
                .append_pair("appids", &app_id.to_string())
                .append_pair("l", "english")
                .append_pair("cc", "US");
            if let Ok(response) = client
                .get(english_url)
                .timeout(Duration::from_secs(14))
                .send()
                .await
                && let Ok(response) = response.error_for_status()
                && let Ok(value) = crate::bounded_response_json(response).await
            {
                english_description = value[app_id.to_string()]["data"]["short_description"]
                    .as_str()
                    .map(strip_steam_markup)
                    .filter(|value| !value.is_empty());
            }
            description = english_description.clone();
        } else {
            let localized = description.clone().unwrap_or_default();
            let mut english_url = Url::parse("https://store.steampowered.com/api/appdetails/")
                .map_err(|error| error.to_string())?;
            english_url
                .query_pairs_mut()
                .append_pair("appids", &app_id.to_string())
                .append_pair("l", "english")
                .append_pair("cc", "US");
            if let Ok(response) = client
                .get(english_url)
                .timeout(Duration::from_secs(14))
                .send()
                .await
                && let Ok(response) = response.error_for_status()
                && let Ok(value) = crate::bounded_response_json(response).await
            {
                english_description = value[app_id.to_string()]["data"]["short_description"]
                    .as_str()
                    .map(strip_steam_markup)
                    .filter(|value| !value.is_empty());
            }
            if english_description.as_deref() == Some(localized.as_str()) {
                description = english_description;
            }
        }
        if let Some(text) = description.as_deref() {
            description = Some(translate_text_if_needed(text, lang).await);
        }
    }

    let genres = data["genres"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| item["description"].as_str().map(str::to_owned))
        .collect::<Vec<_>>();
    let categories = data["categories"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|item| item["description"].as_str().map(str::to_owned))
        .collect::<Vec<_>>();
    let supported =
        strip_steam_markup(data["supported_languages"].as_str().unwrap_or_default()).to_lowercase();
    let supports_lang = match lang {
        "it" => supported.contains("italian") || supported.contains("italiano"),
        "es" => {
            supported.contains("spanish")
                || supported.contains("español")
                || supported.contains("espanol")
        }
        "fr" => {
            supported.contains("french")
                || supported.contains("français")
                || supported.contains("francais")
        }
        _ => supported.contains("english"),
    };
    let release_date = data["release_date"]["date"]
        .as_str()
        .filter(|value| !value.trim().is_empty())
        .map(str::to_owned);

    let review_summary = async {
        let mut url = Url::parse(&format!(
            "https://store.steampowered.com/appreviews/{app_id}"
        ))
        .map_err(|error| error.to_string())?;
        url.query_pairs_mut()
            .append_pair("json", "1")
            .append_pair("language", "all")
            .append_pair("purchase_type", "all")
            .append_pair("num_per_page", "0")
            .append_pair("l", steam_lang);
        let response = client
            .get(url)
            .timeout(Duration::from_secs(14))
            .send()
            .await
            .map_err(|error| error.to_string())?
            .error_for_status()
            .map_err(|error| error.to_string())?;
        let value = crate::bounded_response_json(response).await?;
        let summary = &value["query_summary"];
        let total_reviews = summary["total_reviews"].as_u64().unwrap_or(0);
        let total_positive = summary["total_positive"].as_u64().unwrap_or(0);
        if total_reviews == 0 {
            return Ok::<Option<ReviewSummary>, String>(None);
        }
        Ok(Some(ReviewSummary {
            review_score_desc: summary["review_score_desc"]
                .as_str()
                .unwrap_or_default()
                .to_owned(),
            total_positive,
            total_reviews,
            positive_percent: (total_positive as f64 / total_reviews as f64 * 100.0).round(),
        }))
    }
    .await
    .unwrap_or_else(|error| {
        crate::debug_log!("Riepilogo recensioni Steam non disponibile per {app_id}: {error}");
        None
    });

    let news_value = client
        .get(format!("https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid={app_id}&count=10&maxlength=260&feeds=steam_community_announcements"))
        .send()
        .await
        .and_then(|response| response.error_for_status())
        .ok();
    let news_value = if let Some(response) = news_value {
        crate::bounded_response_json(response)
            .await
            .unwrap_or(Value::Null)
    } else {
        Value::Null
    };
    let mut news = Vec::new();
    for item in news_value["appnews"]["newsitems"]
        .as_array()
        .into_iter()
        .flatten()
    {
        if !is_official_announcement(item, lang) {
            continue;
        }
        let title = strip_steam_markup(item["title"].as_str().unwrap_or_default());
        let url = item["url"].as_str().unwrap_or_default();
        let contents = strip_steam_markup(item["contents"].as_str().unwrap_or_default());
        if title.is_empty() || !url.starts_with("https://") {
            continue;
        }
        let (title, contents) = if lang == "en" {
            (title, contents)
        } else {
            let title_for_task = title.clone();
            let contents_for_task = contents.clone();
            let title_lang = lang.to_owned();
            let contents_lang = lang.to_owned();
            let title_task = tokio::spawn(async move {
                translate_text_if_needed(&title_for_task, &title_lang).await
            });
            let contents_task = tokio::spawn(async move {
                translate_text_if_needed(&contents_for_task, &contents_lang).await
            });
            let translated_title = title_task.await.unwrap_or(title);
            let translated_contents = contents_task.await.unwrap_or(contents);
            (translated_title, translated_contents)
        };
        news.push(GameNews {
            title,
            url: url.to_owned(),
            date: item["date"].as_i64().unwrap_or_default(),
            contents,
        });
        if news.len() == 3 {
            break;
        }
    }

    Ok(LocalizedGameMetadata {
        description,
        release_date,
        genres,
        categories,
        requirements_min: requirements.minimum,
        requirements_rec: requirements.recommended,
        supports_lang,
        review_summary,
        news,
        trailers: Vec::new(),
        updated_at: std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|duration| duration.as_secs() as i64)
            .unwrap_or(1),
    })
}

fn display_path(path: &Path) -> String {
    let value = path.to_string_lossy();
    value.strip_prefix(r"\\?\").unwrap_or(&value).to_owned()
}

fn is_vertical_image(path: &str) -> bool {
    image::image_dimensions(path).is_ok_and(|(width, height)| height >= width)
}

fn legacy_artwork_path(dir: &Path, app_id: u64, kind: &str) -> Option<String> {
    ["jpg", "png", "webp", "avif"].iter().find_map(|extension| {
        let path = dir.join(format!("{app_id}_{kind}.{extension}"));
        path.is_file()
            .then(|| display_path(&path))
            .filter(|_| path.metadata().is_ok_and(|metadata| metadata.len() > 0))
    })
}

pub struct ArtworkResult {
    pub cover: Option<String>,
    pub hero: Option<String>,
    pub heroes: Vec<String>,
    pub screenshots: Vec<String>,
    pub description: Option<String>,
    pub logo: Option<String>,
}

pub struct SteamGridDb {
    client: Client,
    api_key: String,
}

impl SteamGridDb {
    pub fn new(api_key: String) -> Result<Self, String> {
        let client = crate::shared_http_client()?;
        Ok(Self { client, api_key })
    }

    fn endpoint(&self, segments: &[&str]) -> Result<Url, String> {
        let mut url = Url::parse(API_BASE).map_err(|e| e.to_string())?;
        {
            let mut path = url
                .path_segments_mut()
                .map_err(|_| "URL SteamGridDB non valido")?;
            for part in segments {
                path.push(part);
            }
        }
        Ok(url)
    }

    async fn sgdb_json(&self, segments: &[&str], dimensions: bool) -> Result<Value, String> {
        let mut request = self
            .client
            .get(self.endpoint(segments)?)
            .bearer_auth(&self.api_key);
        if dimensions {
            request = request.query(&[("dimensions", "600x900,342x482,660x930")]);
        }
        let response = request
            .send()
            .await
            .map_err(|e| format!("SteamGridDB: {e}"))?
            .error_for_status()
            .map_err(|e| format!("SteamGridDB: {e}"))?;
        crate::bounded_response_json(response)
            .await
            .map_err(|e| format!("JSON SteamGridDB non valido: {e}"))
    }

    fn normalize(value: &str) -> String {
        value
            .chars()
            .flat_map(char::to_lowercase)
            .filter(|character| character.is_alphanumeric())
            .collect()
    }

    /// Chooses the best SteamGridDB result for a title. It accepts an exact normalized
    /// match first, then a close prefix match (for example an edition suffix).
    fn pick_search_result(items: &[Value], title: &str) -> Option<i64> {
        let cleaned = crate::scanner::clean_game_title(title);
        let mut wanted = Self::normalize(&cleaned);
        if wanted.is_empty() {
            wanted = Self::normalize(title);
        }
        if wanted.is_empty() {
            return None;
        }
        let candidates: Vec<(&str, i64, String)> = items
            .iter()
            .filter_map(|item| {
                let name = item
                    .get("name")
                    .or_else(|| item.get("title"))
                    .and_then(Value::as_str)?;
                let id = item.get("id").and_then(Value::as_i64)?;
                Some((name, id, Self::normalize(name)))
            })
            .collect();
        if let Some((_, id, _)) = candidates
            .iter()
            .find(|(_, _, normalized)| *normalized == wanted)
        {
            return Some(*id);
        }
        let mut variants = vec![wanted.clone()];
        for edition in [
            "digitaldeluxeedition",
            "deluxeedition",
            "ultimateedition",
            "premiumedition",
            "goldedition",
            "completeedition",
            "standardedition",
            "gameoftheyearedition",
            "gotyedition",
            "definitiveedition",
            "dayoneedition",
            "specialedition",
            "collectorsedition",
        ] {
            if let Some(stripped) = wanted.strip_suffix(edition)
                && stripped.len() >= 3
                && !variants.iter().any(|variant| variant == stripped)
            {
                variants.push(stripped.to_owned());
            }
        }
        let mut best: Option<(&str, i64, String)> = None;
        for (name, id, normalized) in candidates {
            if normalized.len() < 6 {
                continue;
            }
            for variant in &variants {
                if *variant == normalized {
                    return Some(id);
                }
                if !(variant.starts_with(&normalized) || normalized.starts_with(variant)) {
                    continue;
                }
                let (shorter, longer) = if variant.len() <= normalized.len() {
                    (variant.len(), normalized.len())
                } else {
                    (normalized.len(), variant.len())
                };
                if longer - shorter > 12 || (shorter * 100) / longer < 70 {
                    continue;
                }
                if best
                    .as_ref()
                    .is_none_or(|(_, _, current)| normalized.len() > current.len())
                {
                    best = Some((name, id, normalized.clone()));
                }
                break;
            }
        }
        best.map(|(_, id, _)| id)
    }

    async fn resolve_game_id(&self, game: &Game) -> Result<Option<i64>, String> {
        if let Some(app_id) = game
            .source_id
            .strip_prefix("steam:")
            .and_then(|v| v.parse::<u64>().ok())
        {
            if let Ok(result) = self
                .sgdb_json(&["games", "steam", &app_id.to_string()], false)
                .await
                && let Some(id) = result
                    .get("data")
                    .and_then(|data| data.get("id"))
                    .and_then(Value::as_i64)
                    .or_else(|| {
                        result
                            .get("data")
                            .and_then(Value::as_array)
                            .and_then(|items| items.first())
                            .and_then(|item| item.get("id"))
                            .and_then(Value::as_i64)
                    })
            {
                return Ok(Some(id));
            }
        }
        if let Some(gog_id) = game
            .source_id
            .strip_prefix("gog:")
            .filter(|value| value.chars().all(|c| c.is_ascii_digit()))
        {
            if let Ok(result) = self.sgdb_json(&["games", "gog", gog_id], false).await
                && let Some(id) = result
                    .get("data")
                    .and_then(|data| data.get("id"))
                    .and_then(Value::as_i64)
                    .or_else(|| {
                        result
                            .get("data")
                            .and_then(Value::as_array)
                            .and_then(|items| items.first())
                            .and_then(|item| item.get("id"))
                            .and_then(Value::as_i64)
                    })
            {
                return Ok(Some(id));
            }
        }
        let mut queries = vec![game.title.trim().to_owned()];
        let cleaned = crate::scanner::clean_game_title(&game.title);
        if !cleaned.is_empty()
            && !queries
                .iter()
                .any(|query| query.eq_ignore_ascii_case(&cleaned))
        {
            queries.push(cleaned);
        }
        for query in queries {
            if query.is_empty() {
                continue;
            }
            let result = match self
                .sgdb_json(&["search", "autocomplete", &query], false)
                .await
            {
                Ok(value) => value,
                Err(error) => {
                    crate::debug_log!(
                        "Ricerca SteamGridDB non riuscita per {}: {error}",
                        game.title
                    );
                    continue;
                }
            };
            if let Some(items) = result.get("data").and_then(Value::as_array)
                && let Some(id) = Self::pick_search_result(items, &game.title)
            {
                return Ok(Some(id));
            }
        }
        Ok(None)
    }

    async fn download(&self, url: &str, stem: &Path) -> Result<String, String> {
        let parsed = Url::parse(url).map_err(|error| error.to_string())?;
        if parsed.scheme() != "https" || parsed.host_str().is_none() {
            return Err("URL immagine non HTTPS".into());
        }
        crate::validate_artwork_stem(stem)?;
        let response = self
            .client
            .get(parsed)
            .timeout(Duration::from_secs(30))
            .send()
            .await
            .map_err(|e| e.to_string())?
            .error_for_status()
            .map_err(|e| e.to_string())?;
        let content_type = response
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("image/jpeg")
            .to_ascii_lowercase();
        let ext = if content_type.starts_with("image/png") {
            "png"
        } else if content_type.starts_with("image/webp") {
            "webp"
        } else if content_type.starts_with("image/jpeg") {
            "jpg"
        } else {
            return Err("Formato artwork non supportato: usa PNG, JPG o WebP.".into());
        };
        let bytes = crate::bounded_response_bytes(response, MAX_IMAGE_BYTES).await?;
        let path = stem.with_extension(ext);
        crate::write_artwork_bytes(&path, &bytes).await
    }

    async fn download_first(&self, urls: &[String], target: &Path) -> Option<String> {
        for url in urls {
            if let Ok(path) = self.download(url, target).await {
                return Some(path);
            }
        }
        None
    }

    async fn download_first_vertical(&self, urls: &[String], target: &Path) -> Option<String> {
        let candidate_stem = target.with_file_name(format!(
            "{}_candidate",
            target.file_name()?.to_string_lossy()
        ));
        for url in urls {
            if let Ok(path) = self.download(url, &candidate_stem).await {
                if is_vertical_image(&path) {
                    let extension = Path::new(&path).extension()?;
                    let final_path = target.with_extension(extension);
                    if final_path.exists() {
                        let _ = tokio::fs::remove_file(&final_path).await;
                    }
                    if tokio::fs::rename(&path, &final_path).await.is_ok() {
                        return Some(display_path(&final_path));
                    }
                }
                let _ = tokio::fs::remove_file(&path).await;
            }
        }
        None
    }

    async fn steam_details(&self, app_id: u64) -> Result<(Vec<String>, Option<String>), String> {
        let url =
            format!("https://store.steampowered.com/api/appdetails?appids={app_id}&l=italian");
        let response = self
            .client
            .get(url)
            .timeout(Duration::from_secs(6))
            .send()
            .await
            .map_err(|e| e.to_string())?
            .error_for_status()
            .map_err(|e| e.to_string())?;
        let json = crate::bounded_response_json(response).await?;
        let data = &json[app_id.to_string()]["data"];
        let shots = data["screenshots"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|s| s["path_full"].as_str().map(str::to_owned))
            .collect();
        let description = data["short_description"]
            .as_str()
            .filter(|s| !s.trim().is_empty())
            .map(str::to_owned);
        Ok((shots, description))
    }

    pub async fn sync_game(
        &self,
        game: &Game,
        dir: &Path,
    ) -> Result<Option<ArtworkResult>, String> {
        let app_id = game
            .source_id
            .strip_prefix("steam:")
            .and_then(|v| v.parse::<u64>().ok());
        let game_dir = dir.join(format!("game_{}", game.id));
        tokio::fs::create_dir_all(&game_dir)
            .await
            .map_err(|e| e.to_string())?;
        let (steam_urls, description) = if let Some(id) = app_id {
            self.steam_details(id).await.unwrap_or_default()
        } else {
            (Vec::new(), None)
        };
        let legacy_cover = app_id.and_then(|id| legacy_artwork_path(dir, id, "cover"));
        let legacy_hero = app_id.and_then(|id| legacy_artwork_path(dir, id, "hero"));
        let existing_cover = game
            .cover_path
            .as_deref()
            .filter(|path| Path::new(path).is_file());
        let existing_cover_is_vertical = existing_cover.is_some_and(is_vertical_image);
        let legacy_cover_is_vertical = legacy_cover.as_deref().is_some_and(is_vertical_image);
        let cover_is_current = game.custom_cover
            || (existing_cover_is_vertical
                && game.cover_path.as_deref().is_some_and(|p| {
                    let path = Path::new(p);
                    path.is_file()
                        && path.parent() == Some(game_dir.as_path())
                        && path.file_stem().is_some_and(|name| name == "cover")
                }))
            || legacy_cover_is_vertical;
        let heroes_are_current = !game.hero_gallery.is_empty()
            && game.hero_gallery.iter().all(|p| {
                let path = Path::new(p);
                path.is_file()
                    && path.parent() == Some(game_dir.as_path())
                    && path
                        .file_stem()
                        .is_some_and(|name| name.to_string_lossy().starts_with("hero_"))
            });
        let needs_sgdb = (!game.custom_cover && !cover_is_current)
            || !heroes_are_current
            || game
                .logo_path
                .as_deref()
                .is_none_or(|p| !Path::new(p).is_file());
        let mut cover = if game.custom_cover {
            existing_cover.map(str::to_owned)
        } else {
            existing_cover
                .filter(|_| existing_cover_is_vertical)
                .map(str::to_owned)
                .or_else(|| {
                    legacy_cover
                        .as_deref()
                        .filter(|_| legacy_cover_is_vertical)
                        .map(str::to_owned)
                })
                .or_else(|| existing_cover.map(str::to_owned))
                .or_else(|| legacy_cover.clone())
        };
        let mut hero = game
            .hero_path
            .clone()
            .filter(|path| Path::new(path).is_file())
            .or_else(|| legacy_hero.clone());
        let mut heroes = Vec::new();
        let mut logo = game
            .logo_path
            .clone()
            .filter(|path| Path::new(path).is_file());
        if let Some(id) = app_id {
            if !game.custom_cover && !cover_is_current
                && let Some(vertical_cover) = self.download_first_vertical(&[
                    format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/library_600x900_2x.jpg"),
                    format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/library_600x900.jpg"),
                ], &game_dir.join("cover")).await
            {
                cover = Some(vertical_cover);
            }
            if hero.is_none() {
                hero = self.download_first(&[
                    format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{id}/library_hero.jpg"),
                ], &game_dir.join("hero")).await;
            }
        }
        if needs_sgdb {
            let resolved = match self.resolve_game_id(game).await {
                Ok(value) => value,
                Err(error) => {
                    crate::debug_log!(
                        "Risoluzione SteamGridDB non riuscita per {}: {error}",
                        game.title
                    );
                    None
                }
            };
            if let Some(sgdb_id) = resolved {
                if logo.is_none() {
                    match self
                        .sgdb_json(&["logos", "game", &sgdb_id.to_string()], false)
                        .await
                    {
                        Ok(json) => {
                            if let Some(url) = json["data"]
                                .as_array()
                                .into_iter()
                                .flatten()
                                .find_map(|item| item["url"].as_str())
                            {
                                match self
                                    .download(url, &dir.join(format!("game_{}_logo", game.id)))
                                    .await
                                {
                                    Ok(path) => logo = Some(path),
                                    Err(error) => crate::debug_log!(
                                        "Logo SteamGridDB non scaricato per {}: {error}",
                                        game.title
                                    ),
                                }
                            }
                        }
                        Err(error) => crate::debug_log!(
                            "Logo SteamGridDB non disponibile per {}: {error}",
                            game.title
                        ),
                    }
                }
                if !game.custom_cover && !cover_is_current {
                    match self
                        .sgdb_json(&["grids", "game", &sgdb_id.to_string()], true)
                        .await
                    {
                        Ok(json) => {
                            let grid_items = json["data"].as_array();
                            let preferred_grid = grid_items.and_then(|items| {
                                items
                                    .iter()
                                    .find(|item| {
                                        item["width"].as_u64() == Some(600)
                                            && item["height"].as_u64() == Some(900)
                                    })
                                    .or_else(|| {
                                        items.iter().find(|item| {
                                            match (item["width"].as_u64(), item["height"].as_u64())
                                            {
                                                (Some(width), Some(height)) => height >= width,
                                                _ => true,
                                            }
                                        })
                                    })
                            });
                            if let Some(url) = preferred_grid.and_then(|item| item["url"].as_str())
                                && let Some(path) = self
                                    .download_first_vertical(
                                        &[url.to_owned()],
                                        &game_dir.join("cover"),
                                    )
                                    .await
                            {
                                cover = Some(path);
                            }
                        }
                        Err(error) => crate::debug_log!(
                            "Copertina SteamGridDB non disponibile per {}: {error}",
                            game.title
                        ),
                    }
                }
                match self
                    .sgdb_json(&["heroes", "game", &sgdb_id.to_string()], false)
                    .await
                {
                    Ok(json) => {
                        for (i, item) in json["data"]
                            .as_array()
                            .into_iter()
                            .flatten()
                            .take(12)
                            .enumerate()
                        {
                            if let Some(url) = item["url"].as_str() {
                                match self
                                    .download(url, &game_dir.join(format!("hero_{i}")))
                                    .await
                                {
                                    Ok(saved) => {
                                        if hero.is_none() {
                                            hero = Some(saved.clone());
                                        }
                                        heroes.push(saved);
                                    }
                                    Err(error) => crate::debug_log!(
                                        "Hero SteamGridDB non scaricato per {}: {error}",
                                        game.title
                                    ),
                                }
                            }
                        }
                    }
                    Err(error) => crate::debug_log!(
                        "Galleria SteamGridDB non disponibile per {}: {error}",
                        game.title
                    ),
                }
            }
        }
        let mut screenshots = Vec::new();
        for (i, url) in steam_urls.iter().enumerate() {
            let file = game_dir.join(format!("screen_{i}"));
            let expected = ["jpg", "png", "webp", "avif"]
                .iter()
                .map(|ext| file.with_extension(ext))
                .find(|p| p.is_file());
            if let Some(path) = expected {
                screenshots.push(display_path(&path));
            } else if let Ok(path) = self.download(url, &file).await {
                screenshots.push(path);
            }
        }
        if heroes.is_empty() && heroes_are_current {
            heroes = game.hero_gallery.clone();
        }
        if screenshots.is_empty() {
            screenshots = game.screenshots.clone();
        }
        if hero.is_none() && heroes_are_current {
            hero = game.hero_path.clone().filter(|p| Path::new(p).is_file());
        }
        if cover.is_none() && cover_is_current {
            cover = game
                .cover_path
                .clone()
                .filter(|p| Path::new(p).is_file())
                .or(legacy_cover);
        }
        if cover.is_some()
            || hero.is_some()
            || !heroes.is_empty()
            || !screenshots.is_empty()
            || description.is_some()
            || logo.is_some()
        {
            Ok(Some(ArtworkResult {
                cover,
                hero,
                heroes,
                screenshots,
                description,
                logo,
            }))
        } else {
            Ok(None)
        }
    }
}

pub async fn download_wishlist_detail_artwork(
    app_id: u64,
    artwork_dir: &Path,
    api_key: &str,
) -> (Option<String>, Option<String>) {
    let Ok(api) = SteamGridDb::new(api_key.to_owned()) else {
        return (None, None);
    };
    if tokio::fs::create_dir_all(artwork_dir).await.is_err() {
        return (None, None);
    }
    let game = match api
        .sgdb_json(&["games", "steam", &app_id.to_string()], false)
        .await
    {
        Ok(value) => value["data"]["id"].as_i64().or_else(|| {
            value["data"]
                .as_array()
                .and_then(|items| items.first())
                .and_then(|item| item["id"].as_i64())
        }),
        Err(_) => None,
    };
    let hero = if let Some(game_id) = game {
        match api
            .sgdb_json(&["heroes", "game", &game_id.to_string()], false)
            .await
        {
            Ok(value) => {
                api.download_first(
                    &value["data"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter_map(|item| item["url"].as_str().map(str::to_owned))
                        .collect::<Vec<_>>(),
                    &artwork_dir.join(format!("wishlist_{app_id}_hero_sgdb")),
                )
                .await
            }
            Err(_) => None,
        }
    } else {
        None
    };
    let hero = match hero {
        Some(path) => Some(path),
        None => api.download_first(&[
            format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{app_id}/library_hero.jpg"),
        ], &artwork_dir.join(format!("wishlist_{app_id}_hero_steam"))).await,
    };
    let logo = if let Some(game_id) = game {
        match api
            .sgdb_json(&["logos", "game", &game_id.to_string()], false)
            .await
        {
            Ok(value) => {
                api.download_first(
                    &value["data"]
                        .as_array()
                        .into_iter()
                        .flatten()
                        .filter_map(|item| item["url"].as_str().map(str::to_owned))
                        .collect::<Vec<_>>(),
                    &artwork_dir.join(format!("wishlist_{app_id}_logo")),
                )
                .await
            }
            Err(_) => None,
        }
    } else {
        None
    };
    (hero, logo)
}

pub async fn download_wishlist_artwork(
    app_id: u64,
    artwork_dir: &Path,
    api_key: &str,
    header_image: Option<&str>,
    background_image: Option<&str>,
) -> (Option<String>, Option<String>) {
    let Ok(api) = SteamGridDb::new(api_key.to_owned()) else {
        return (None, None);
    };
    if tokio::fs::create_dir_all(artwork_dir).await.is_err() {
        return (None, None);
    }
    let cover_stem = artwork_dir.join(format!("wishlist_{app_id}_cover"));
    let hero_stem = artwork_dir.join(format!("wishlist_{app_id}_hero"));
    let mut cover_urls = Vec::new();
    if let Some(url) = header_image.filter(|url| url.starts_with("https://")) {
        cover_urls.push(url.to_owned());
    }
    cover_urls.push(format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{app_id}/capsule_616x353.jpg"));
    let mut cover = api.download_first(&cover_urls, &cover_stem).await;
    if let Ok(game) = api
        .sgdb_json(&["games", "steam", &app_id.to_string()], false)
        .await
    {
        let sgdb_id = game["data"]["id"].as_i64().or_else(|| {
            game["data"]
                .as_array()
                .and_then(|items| items.first())
                .and_then(|item| item["id"].as_i64())
        });
        if let Some(sgdb_id) = sgdb_id
            && let Ok(grids) = api
                .sgdb_json(&["grids", "game", &sgdb_id.to_string()], true)
                .await
        {
            let urls = grids["data"]
                .as_array()
                .into_iter()
                .flatten()
                .filter(|item| {
                    item["width"].as_u64().unwrap_or(0)
                        > item["height"].as_u64().unwrap_or(u64::MAX)
                })
                .filter_map(|item| item["url"].as_str().map(str::to_owned))
                .collect::<Vec<_>>();
            if cover.is_none() {
                cover = api.download_first(&urls, &cover_stem).await;
            }
        }
    }
    let hero = api.download_first(&[
        format!("https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/{app_id}/library_hero.jpg"),
    ], &hero_stem).await;
    let hero = match hero {
        Some(path) => Some(path),
        None => match background_image.filter(|url| url.starts_with("https://")) {
            Some(url) => api.download(url, &hero_stem).await.ok(),
            None => None,
        },
    };
    (cover, hero)
}

pub async fn sync_all(
    games: Vec<Game>,
    artwork_dir: &Path,
    api_key: String,
    app: &tauri::AppHandle,
) -> Result<Vec<(i64, ArtworkResult)>, String> {
    tokio::fs::create_dir_all(artwork_dir)
        .await
        .map_err(|e| e.to_string())?;
    let api = SteamGridDb::new(api_key)?;
    let mut updates = Vec::new();
    let total = games.len();
    for (index, game) in games.into_iter().enumerate() {
        let _ = app.emit(
            "artwork-progress",
            serde_json::json!({"completed": index, "total": total, "title": game.title.clone()}),
        );
        match api.sync_game(&game, artwork_dir).await {
            Ok(Some(media)) => updates.push((game.id, media)),
            Ok(None) => {}
            Err(error) => crate::debug_log!("Media non aggiornati per {}: {error}", game.title),
        }
        let _ = app.emit("artwork-progress", serde_json::json!({"completed": index + 1, "total": total, "title": game.title.clone()}));
    }
    Ok(updates)
}

#[cfg(test)]
mod tests {
    use super::{
        SteamGridDb, is_official_announcement, legacy_artwork_path, steam_language,
        strip_steam_markup,
    };

    #[test]
    fn search_results_accept_forza_horizon_6_and_executable_variants() {
        let items = vec![
            serde_json::json!({"id": 19719, "name": "Forza Horizon"}),
            serde_json::json!({"id": 5287648, "name": "Forza Horizon 5"}),
            serde_json::json!({"id": 5503911, "name": "Forza Horizon 6"}),
            serde_json::json!({"id": 35413, "name": "Forza Horizon 4"}),
        ];
        assert_eq!(
            SteamGridDb::pick_search_result(&items, "Forza Horizon 6"),
            Some(5503911)
        );
        assert_eq!(
            SteamGridDb::pick_search_result(&items, "ForzaHorizon6-Win64-Shipping"),
            Some(5503911)
        );
        assert_eq!(
            SteamGridDb::pick_search_result(&items, "Forza Horizon 6 - Deluxe Edition"),
            Some(5503911)
        );
        assert_eq!(
            SteamGridDb::pick_search_result(&items, "Coloring Game 5"),
            None
        );
    }

    #[test]
    fn legacy_steam_artwork_is_reused_from_the_existing_data_folder() {
        let dir = std::env::temp_dir().join(format!(
            "game-launcher-legacy-artwork-{}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let cover = dir.join("3240220_cover.jpg");
        std::fs::write(&cover, b"image").unwrap();

        assert_eq!(
            legacy_artwork_path(&dir, 3240220, "cover"),
            Some(cover.to_string_lossy().into_owned())
        );
        assert_eq!(legacy_artwork_path(&dir, 3240220, "hero"), None);

        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn title_matching_normalizes_case_and_punctuation_without_partial_matches() {
        assert_eq!(
            SteamGridDb::normalize("Final Fantasy: Resonance"),
            "finalfantasyresonance"
        );
        assert_eq!(SteamGridDb::normalize("COLORING GAME 5"), "coloringgame5");
        assert_ne!(
            SteamGridDb::normalize("Coloring Game 5"),
            SteamGridDb::normalize("Final Fantasy Resonance")
        );
    }

    #[test]
    fn cover_orientation_detection_distinguishes_portrait_and_landscape() {
        let dir = std::env::temp_dir().join(format!(
            "game-launcher-cover-orientation-{}",
            std::process::id()
        ));
        std::fs::create_dir_all(&dir).unwrap();
        let portrait = dir.join("portrait.png");
        let landscape = dir.join("landscape.png");
        image::RgbImage::new(600, 900).save(&portrait).unwrap();
        image::RgbImage::new(460, 215).save(&landscape).unwrap();

        assert!(super::is_vertical_image(portrait.to_str().unwrap()));
        assert!(!super::is_vertical_image(landscape.to_str().unwrap()));

        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn steam_language_mapping_uses_the_expected_locale_and_country() {
        assert_eq!(steam_language("en").unwrap(), ("english", "US"));
        assert_eq!(steam_language("it").unwrap(), ("italian", "IT"));
        assert_eq!(steam_language("es").unwrap(), ("spanish", "ES"));
        assert_eq!(steam_language("fr").unwrap(), ("french", "FR"));
        assert!(steam_language("de").is_err());
    }

    #[test]
    fn steam_news_markup_is_removed_without_joining_adjacent_words() {
        let cleaned =
            strip_steam_markup("Updates\\n[b]Added[/b]:\\*New content<br><br>[i]Fixed[/i] issues");
        assert_eq!(cleaned, "Updates Added: New content Fixed issues");
        assert!(!cleaned.contains(":\\*"));
    }

    #[test]
    fn steam_news_accepts_only_official_developer_announcements() {
        let official = serde_json::json!({"feedname":"steam_community_announcements","feed_type":1,"title":"Patch notes","contents":"Friends!Set new features"});
        let external =
            serde_json::json!({"feedname":"external_press","feed_type":1,"title":"Patch notes"});
        let russian = serde_json::json!({"feedname":"steam_community_announcements","feed_type":1,"title":"Новости"});
        assert!(is_official_announcement(&official, "en"));
        assert!(!is_official_announcement(&external, "en"));
        assert!(!is_official_announcement(&russian, "fr"));
        assert_eq!(
            strip_steam_markup("Friends!Set ■ ● • [b]updates[/b]"),
            "Friends! Set updates"
        );
    }
}
