use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct RequirementSpec {
    pub label: String,
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct GameRequirements {
    pub minimum: Vec<RequirementSpec>,
    pub recommended: Vec<RequirementSpec>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Trailer {
    pub name: String,
    pub thumbnail: String,
    pub video_url: String,
    #[serde(default)]
    pub is_hls: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameNews {
    pub title: String,
    pub url: String,
    pub date: i64,
    pub contents: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ReviewSummary {
    pub review_score_desc: String,
    pub total_positive: u64,
    pub total_reviews: u64,
    pub positive_percent: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamDetails {
    pub requirements: GameRequirements,
    pub trailers: Vec<Trailer>,
    pub news: Vec<GameNews>,
    pub genres: Vec<String>,
    pub features: Vec<String>,
    pub developer: Option<String>,
    pub publisher: Option<String>,
    pub release_date: Option<String>,
    pub supports_italian: bool,
    pub review_summary: Option<ReviewSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LocalizedGameMetadata {
    pub description: Option<String>,
    pub release_date: Option<String>,
    pub genres: Vec<String>,
    pub categories: Vec<String>,
    pub requirements_min: Vec<RequirementSpec>,
    pub requirements_rec: Vec<RequirementSpec>,
    pub supports_lang: bool,
    pub review_summary: Option<ReviewSummary>,
    pub news: Vec<GameNews>,
    #[serde(default)]
    pub trailers: Vec<Trailer>,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Game {
    pub id: i64,
    pub title: String,
    pub platform: String,
    pub executable: String,
    pub launch_kind: String,
    pub launch_args: String,
    pub cover_path: Option<String>,
    pub custom_cover: bool,
    pub is_pinned_hero: bool,
    pub icon_path: Option<String>,
    pub hero_path: Option<String>,
    pub logo_path: Option<String>,
    pub hero_gallery: Vec<String>,
    pub screenshots: Vec<String>,
    pub source_id: String,
    pub updated_at: String,
    pub launches: i64,
    pub last_played: Option<String>,
    pub playtime_minutes: i64,
    pub session_count: i64,
    pub favorite: bool,
    pub description: Option<String>,
    pub requirements_min: Vec<RequirementSpec>,
    pub requirements_rec: Vec<RequirementSpec>,
    pub trailers: Vec<Trailer>,
    pub news: Vec<GameNews>,
    pub genres: Vec<String>,
    pub features: Vec<String>,
    pub developer: Option<String>,
    pub publisher: Option<String>,
    pub release_date: Option<String>,
    pub supports_italian: bool,
    pub review_summary: Option<ReviewSummary>,
    pub disk_size_bytes: Option<u64>,
    pub install_path: Option<String>,
    pub completion_status: String,
    pub personal_notes: String,
    pub hltb_main: Option<f64>,
    pub hltb_extra: Option<f64>,
    pub hltb_completionist: Option<f64>,
    #[serde(default)]
    pub collection_ids: Vec<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameCollection {
    pub id: i64,
    pub name: String,
    pub created_at: i64,
    pub game_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SteamSearchResult {
    pub steam_app_id: i64,
    pub name: String,
    pub tiny_image: String,
    pub price_formatted: Option<String>,
    pub discount_percent: i64,
    pub already_added: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WishlistGame {
    pub id: i64,
    pub steam_app_id: i64,
    pub title: String,
    pub cover_path: Option<String>,
    pub hero_path: Option<String>,
    pub short_description: Option<String>,
    pub genres: Vec<String>,
    pub release_date_text: Option<String>,
    pub release_date_iso: Option<String>,
    pub coming_soon: bool,
    pub price_cents: Option<i64>,
    pub initial_price_cents: Option<i64>,
    pub discount_percent: i64,
    pub price_formatted: Option<String>,
    pub currency: String,
    pub priority: String,
    pub target_price_cents: Option<i64>,
    pub notes: String,
    pub added_at: i64,
    pub updated_at: i64,
    pub is_installed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WishlistGameFullDetails {
    pub metadata: LocalizedGameMetadata,
    pub developer: Option<String>,
    pub publisher: Option<String>,
    pub screenshots: Vec<String>,
    pub hero_path: Option<String>,
    pub logo_path: Option<String>,
    pub hltb_main: Option<f64>,
    pub hltb_extra: Option<f64>,
    pub hltb_completionist: Option<f64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarEvent {
    pub id: i64,
    pub title: String,
    pub event_date: String,
    pub category: String,
    pub url: String,
    pub notes: String,
    pub created_at: i64,
}
