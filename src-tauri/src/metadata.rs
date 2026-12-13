use crate::models::{
    Game, GameNews, GameRequirements, RequirementSpec, ReviewSummary, SteamDetails, Trailer,
};
use reqwest::{Client, Url};
use serde_json::Value;
use std::time::Duration;

pub struct SteamMetadata {
    client: Client,
}

impl SteamMetadata {
    pub fn new() -> Result<Self, String> {
        let client = crate::shared_http_client()?;
        Ok(Self { client })
    }

    pub fn with_client(client: Client) -> Self {
        Self { client }
    }

    fn normalize(value: &str) -> String {
        value
            .chars()
            .flat_map(char::to_lowercase)
            .filter(|character| character.is_alphanumeric())
            .collect()
    }

    async fn resolve_app_id(&self, game: &Game) -> Result<Option<u64>, String> {
        if let Some(id) = game
            .source_id
            .strip_prefix("steam:")
            .and_then(|value| value.parse::<u64>().ok())
        {
            return Ok(Some(id));
        }

        let mut url = Url::parse("https://store.steampowered.com/api/storesearch/")
            .map_err(|error| error.to_string())?;
        url.query_pairs_mut()
            .append_pair("term", &game.title)
            .append_pair("l", "italian")
            .append_pair("cc", "IT");
        let response = self
            .client
            .get(url)
            .timeout(Duration::from_secs(20))
            .send()
            .await
            .map_err(|error| error.to_string())?
            .error_for_status()
            .map_err(|error| error.to_string())?;
        let response = crate::bounded_response_json(response).await?;
        Ok(resolve_first_exact_result(&response, &game.title))
    }

    async fn app_details(&self, app_id: u64, language: &str) -> Result<Value, String> {
        let mut url = Url::parse("https://store.steampowered.com/api/appdetails/")
            .map_err(|error| error.to_string())?;
        url.query_pairs_mut()
            .append_pair("appids", &app_id.to_string())
            .append_pair("l", language);
        let response = self
            .client
            .get(url)
            .timeout(Duration::from_secs(20))
            .send()
            .await
            .map_err(|error| error.to_string())?
            .error_for_status()
            .map_err(|error| error.to_string())?;
        let response = crate::bounded_response_json(response).await?;
        let entry = response
            .get(app_id.to_string())
            .ok_or_else(|| "Risposta Steam priva dei dettagli del gioco".to_owned())?;
        if !entry
            .get("success")
            .and_then(Value::as_bool)
            .unwrap_or(false)
        {
            return Err("Steam non ha restituito i dettagli del gioco".into());
        }
        Ok(entry.get("data").cloned().unwrap_or(Value::Null))
    }

    pub async fn fetch(&self, game: &Game) -> Result<GameRequirements, String> {
        let Some(app_id) = self.resolve_app_id(game).await? else {
            return Ok(GameRequirements::default());
        };
        let italian = self.app_details(app_id, "italian").await?;
        let mut requirements = parse_pc_requirements(&italian["pc_requirements"]);
        if requirements.minimum.is_empty() && requirements.recommended.is_empty() {
            let english = self.app_details(app_id, "english").await?;
            requirements = parse_pc_requirements(&english["pc_requirements"]);
        }
        Ok(requirements)
    }

    pub async fn fetch_details(&self, game: &Game) -> Result<SteamDetails, String> {
        let Some(app_id) = self.resolve_app_id(game).await? else {
            return Err("Nessuna corrispondenza Steam esatta per questo gioco".into());
        };
        let mut data = self.app_details(app_id, "italian").await?;
        let mut requirements = parse_pc_requirements(&data["pc_requirements"]);
        if requirements.minimum.is_empty() && requirements.recommended.is_empty() {
            let english = self.app_details(app_id, "english").await?;
            if !english.is_null() {
                requirements = parse_pc_requirements(&english["pc_requirements"]);
                data = english;
            }
        }
        let trailers = parse_trailers(&data);
        let genres = data["genres"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|item| item["description"].as_str().map(str::to_owned))
            .collect();
        let features = data["categories"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|item| item["description"].as_str().map(str::to_owned))
            .collect();
        let supported = data["supported_languages"].as_str().unwrap_or_default();
        let normalized_languages = strip_html(supported).to_lowercase();
        let supports_italian =
            normalized_languages.contains("italian") || normalized_languages.contains("italiano");
        let mut details = SteamDetails {
            requirements,
            trailers,
            news: Vec::new(),
            genres,
            features,
            developer: first_string(&data["developers"]),
            publisher: first_string(&data["publishers"]),
            release_date: data["release_date"]["date"]
                .as_str()
                .filter(|v| !v.trim().is_empty())
                .map(str::to_owned),
            supports_italian,
            review_summary: None,
        };
        details.news = self.fetch_news(app_id, "it").await.unwrap_or_default();
        details.review_summary = self.fetch_reviews(app_id).await.ok().flatten();
        Ok(details)
    }

    async fn fetch_news(&self, app_id: u64, lang: &str) -> Result<Vec<GameNews>, String> {
        let endpoint = format!(
            "https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/?appid={app_id}&count=10&maxlength=260&feeds=steam_community_announcements"
        );
        let value = self
            .client
            .get(endpoint)
            .timeout(Duration::from_secs(20))
            .send()
            .await
            .map_err(|error| error.to_string())?
            .error_for_status()
            .map_err(|error| error.to_string())?;
        let value = crate::bounded_response_json(value).await?;
        let mut news = Vec::new();
        for item in value["appnews"]["newsitems"]
            .as_array()
            .into_iter()
            .flatten()
        {
            if !is_official_announcement(item, lang) {
                continue;
            }
            let title = strip_markup(item["title"].as_str().unwrap_or_default());
            let contents = strip_markup(item["contents"].as_str().unwrap_or_default());
            if title.is_empty() {
                continue;
            }
            let Some(url) = item["url"].as_str().map(str::to_owned) else {
                continue;
            };
            if !url.starts_with("https://") {
                continue;
            }
            news.push(GameNews {
                title,
                url,
                date: item["date"].as_i64().unwrap_or_default(),
                contents,
            });
            if news.len() == 3 {
                break;
            }
        }
        Ok(news)
    }

    async fn fetch_reviews(&self, app_id: u64) -> Result<Option<ReviewSummary>, String> {
        let response = self.client.get(format!("https://store.steampowered.com/appreviews/{app_id}?json=1&language=all&purchase_type=all&num_per_page=0"))
            .timeout(Duration::from_secs(20)).send().await.map_err(|e| e.to_string())?.error_for_status().map_err(|e| e.to_string())?;
        let value = crate::bounded_response_json(response).await?;
        let query = &value["query_summary"];
        let total_reviews = query["total_reviews"].as_u64().unwrap_or(0);
        let total_positive = query["total_positive"].as_u64().unwrap_or(0);
        if total_reviews == 0 {
            return Ok(None);
        }
        Ok(Some(ReviewSummary {
            review_score_desc: query["review_score_desc"]
                .as_str()
                .unwrap_or_default()
                .to_owned(),
            total_positive,
            total_reviews,
            positive_percent: (total_positive as f64 / total_reviews as f64 * 100.0).round(),
        }))
    }
}

fn first_string(value: &Value) -> Option<String> {
    value
        .as_array()?
        .iter()
        .find_map(Value::as_str)
        .map(str::to_owned)
}

fn strip_markup(value: &str) -> String {
    let without_bbcode = regexless_bbcode(value);
    let cleaned = strip_html(&without_bbcode);
    let mut output = String::with_capacity(cleaned.len());
    for character in cleaned.chars() {
        if matches!(character, '■' | '●' | '•' | '*' | '\\') {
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
    if !matches!(lang, "en" | "it" | "es" | "fr") {
        return true;
    }
    let title = strip_markup(item["title"].as_str().unwrap_or_default());
    let contents = strip_markup(item["contents"].as_str().unwrap_or_default());
    !contains_cyrillic(&title) && !contains_cyrillic(&contents)
}

fn parse_trailers(data: &Value) -> Vec<Trailer> {
    data["movies"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|movie| {
            let candidates = [
                movie["mp4"]["max"].as_str(),
                movie["mp4"]["480"].as_str(),
                movie["webm"]["max"].as_str(),
                movie["webm"]["480"].as_str(),
                movie["hls_h264"].as_str(),
            ];
            let raw_url = candidates
                .into_iter()
                .flatten()
                .find(|url| url.starts_with("https://") || url.starts_with("http://"))?;
            let video_url = raw_url.replacen("http://", "https://", 1);
            let thumbnail = movie["thumbnail"]
                .as_str()?
                .replacen("http://", "https://", 1);
            Some(Trailer {
                name: movie["name"]
                    .as_str()
                    .filter(|name| !name.trim().is_empty())
                    .unwrap_or("Official trailer")
                    .to_owned(),
                is_hls: video_url.contains(".m3u8"),
                thumbnail,
                video_url,
            })
        })
        .take(3)
        .collect()
}

pub async fn fetch_trailers_for_app(app_id: u64, lang: &str) -> Result<Vec<Trailer>, String> {
    let language = match lang {
        "en" => "english",
        "it" => "italian",
        "es" => "spanish",
        "fr" => "french",
        _ => return Err("Lingua non supportata.".into()),
    };
    let api = SteamMetadata::new()?;
    let data = api.app_details(app_id, language).await?;
    Ok(parse_trailers(&data))
}

fn regexless_bbcode(value: &str) -> String {
    let mut output = String::with_capacity(value.len());
    let mut chars = value.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '[' {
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
        } else {
            output.push(ch);
        }
    }
    output
}

fn resolve_first_exact_result(response: &Value, title: &str) -> Option<u64> {
    let wanted = SteamMetadata::normalize(title);
    let first = response
        .get("items")
        .or_else(|| response.get("data"))
        .and_then(Value::as_array)?
        .first()?;
    let first_title = first
        .get("name")
        .or_else(|| first.get("title"))
        .and_then(Value::as_str)?;
    if SteamMetadata::normalize(first_title) != wanted {
        return None;
    }
    first.get("id").and_then(Value::as_u64)
}

pub async fn fetch_game(game: &Game) -> Result<GameRequirements, String> {
    SteamMetadata::new()?.fetch(game).await
}

pub async fn sync_details_missing(games: Vec<Game>) -> Vec<(i64, SteamDetails)> {
    let Ok(api) = SteamMetadata::new() else {
        return Vec::new();
    };
    let mut updates = Vec::new();
    for game in games {
        if !game.source_id.starts_with("steam:") {
            continue;
        }
        if !game.trailers.is_empty()
            && !game.news.is_empty()
            && !game.genres.is_empty()
            && game.developer.is_some()
            && game.publisher.is_some()
            && game.review_summary.is_some()
            && (!game.requirements_min.is_empty() || !game.requirements_rec.is_empty())
        {
            continue;
        }
        match api.fetch_details(&game).await {
            Ok(details) => updates.push((game.id, details)),
            Err(error) => {
                crate::debug_log!("Dettagli Steam non recuperati per {}: {error}", game.title)
            }
        }
    }
    updates
}

pub fn parse_pc_requirements(value: &Value) -> GameRequirements {
    let Some(object) = value.as_object() else {
        return GameRequirements::default();
    };
    let minimum = object
        .get("minimum")
        .and_then(Value::as_str)
        .map(parse_requirement_html)
        .unwrap_or_default();
    let recommended = object
        .get("recommended")
        .and_then(Value::as_str)
        .map(parse_requirement_html)
        .unwrap_or_default();
    GameRequirements {
        minimum,
        recommended,
    }
}

fn decode_entities(value: &str) -> String {
    let mut decoded = value
        .replace("&reg;", "®")
        .replace("&trade;", "™")
        .replace("&amp;", "&")
        .replace("&quot;", "\"")
        .replace("&nbsp;", " ")
        .replace("&#39;", "'")
        .replace("&apos;", "'")
        .replace("&lt;", "<")
        .replace("&gt;", ">");
    while let Some(start) = decoded.find("&#") {
        let Some(relative_end) = decoded[start..].find(';') else {
            break;
        };
        let end = start + relative_end;
        let entity = &decoded[start + 2..end];
        let character = if let Some(hex) = entity
            .strip_prefix('x')
            .or_else(|| entity.strip_prefix('X'))
        {
            u32::from_str_radix(hex, 16).ok()
        } else {
            entity.parse::<u32>().ok()
        }
        .and_then(char::from_u32);
        if let Some(character) = character {
            decoded.replace_range(start..=end, &character.to_string());
        } else {
            decoded.replace_range(start..=end, " ");
        }
    }
    decoded
}

fn strip_html(value: &str) -> String {
    let mut output = String::with_capacity(value.len());
    let mut in_tag = false;
    for character in value.chars() {
        match character {
            '<' => {
                in_tag = true;
                output.push(' ');
            }
            '>' => in_tag = false,
            _ if !in_tag => output.push(character),
            _ => {}
        }
    }
    decode_entities(&output)
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

fn ignored_requirement(value: &str) -> bool {
    let normalized = SteamMetadata::normalize(value);
    normalized.is_empty()
        || matches!(
            normalized.as_str(),
            "minimi"
                | "minimo"
                | "consigliati"
                | "consigliato"
                | "minimum"
                | "recommended"
                | "requiresa64bitprocessorandoperatingsystem"
                | "richiedeunprocessoreeunsistemaoperativoa64bit"
        )
}

pub fn parse_requirement_html(html: &str) -> Vec<RequirementSpec> {
    let lower = html.to_ascii_lowercase();
    let mut cursor = 0;
    let mut requirements = Vec::new();
    while let Some(relative_start) = lower[cursor..].find("<li") {
        let start = cursor + relative_start;
        let Some(open_end) = lower[start..].find('>') else {
            break;
        };
        let content_start = start + open_end + 1;
        let Some(relative_end) = lower[content_start..].find("</li>") else {
            break;
        };
        let end = content_start + relative_end;
        let text = strip_html(&html[content_start..end]);
        cursor = end + 5;
        if text.is_empty() || ignored_requirement(&text) {
            continue;
        }
        let (label, value) = match text.split_once(':') {
            Some((label, value)) if !label.trim().is_empty() && !value.trim().is_empty() => {
                (label.trim().to_owned(), value.trim().to_owned())
            }
            _ => ("Nota".to_owned(), text),
        };
        if ignored_requirement(&label) || ignored_requirement(&value) {
            continue;
        }
        if !requirements.iter().any(|item: &RequirementSpec| {
            item.label.eq_ignore_ascii_case(&label) && item.value == value
        }) {
            requirements.push(RequirementSpec { label, value });
        }
    }
    requirements
}

#[cfg(test)]
mod tests {
    use super::{
        is_official_announcement, parse_pc_requirements, parse_requirement_html, parse_trailers,
        resolve_first_exact_result, strip_markup,
    };
    use serde_json::json;

    #[test]
    fn parses_requirement_rows_and_decodes_common_html_entities() {
        let html = "<strong>Minimi:</strong><br><ul class=\"bb_ul\"><li><strong>Processore:</strong> Intel Core i7-4770 &amp; AMD Ryzen™</li><li><strong>Memoria:</strong> 16&nbsp;GB RAM</li><li>Richiede un processore e un sistema operativo a 64 bit</li></ul>";
        let rows = parse_requirement_html(html);
        assert_eq!(rows.len(), 2);
        assert_eq!(rows[0].label, "Processore");
        assert_eq!(rows[0].value, "Intel Core i7-4770 & AMD Ryzen™");
        assert_eq!(rows[1].value, "16 GB RAM");
    }

    #[test]
    fn empty_array_pc_requirements_is_safe() {
        let requirements = parse_pc_requirements(&json!([]));
        assert!(requirements.minimum.is_empty());
        assert!(requirements.recommended.is_empty());
    }

    #[test]
    fn missing_requirement_sections_are_empty() {
        let requirements =
            parse_pc_requirements(&json!({"minimum":"<ul><li>OS: Windows 11</li></ul>"}));
        assert_eq!(requirements.minimum.len(), 1);
        assert!(requirements.recommended.is_empty());
    }

    #[test]
    fn non_steam_search_accepts_only_an_exact_first_result() {
        let response = json!({"items":[{"id":123,"name":"Game Deluxe"},{"id":456,"name":"Game"}]});
        assert_eq!(resolve_first_exact_result(&response, "Game"), None);
        let exact = json!({"items":[{"id":456,"name":"G.A.M.E"},{"id":123,"name":"Game Deluxe"}]});
        assert_eq!(resolve_first_exact_result(&exact, "Game"), Some(456));
    }

    #[test]
    fn official_news_requires_steam_community_feed_type_and_no_cyrillic() {
        let official = json!({"feedname":"steam_community_announcements","feed_type":1,"title":"Patch notes","contents":"New update"});
        let external = json!({"feedname":"third_party_blog","feed_type":1,"title":"Patch notes"});
        let russian =
            json!({"feedname":"steam_community_announcements","feed_type":1,"title":"Обновление"});
        assert!(is_official_announcement(&official, "en"));
        assert!(!is_official_announcement(&external, "en"));
        assert!(!is_official_announcement(&russian, "it"));
    }

    #[test]
    fn trailer_parser_prefers_mp4_and_falls_back_to_https_hls() {
        let data = json!({"movies":[
            {"name":"MP4","thumbnail":"http://cdn.test/mp4.jpg","mp4":{"max":"http://cdn.test/movie.mp4"},"hls_h264":"https://cdn.test/master.m3u8"},
            {"name":"HLS","thumbnail":"https://cdn.test/hls.jpg","hls_h264":"http://cdn.test/master.m3u8"}
        ]});
        let trailers = parse_trailers(&data);
        assert_eq!(trailers.len(), 2);
        assert_eq!(trailers[0].video_url, "https://cdn.test/movie.mp4");
        assert!(!trailers[0].is_hls);
        assert_eq!(trailers[1].video_url, "https://cdn.test/master.m3u8");
        assert!(trailers[1].is_hls);
        assert!(trailers[0].thumbnail.starts_with("https://"));
        assert_eq!(
            strip_markup("Friends!Set ■ ● • [b]new[/b]"),
            "Friends! Set new"
        );
    }
}
