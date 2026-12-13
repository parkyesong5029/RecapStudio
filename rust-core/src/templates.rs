use crate::audio::AudioMap;
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
pub struct TemplateSpec {
    pub id: &'static str,
    pub name_ko: &'static str,
    pub name_en: &'static str,
    pub category: &'static str,
    pub subtitle_ko: &'static str,
    pub description_ko: &'static str,
    pub reference_tags: &'static [&'static str],
    pub theme: &'static str,
    pub look_preset: &'static str,
    pub outer_frame: &'static str,
    pub hero_scene_type: &'static str,
    pub body_sequence: &'static [&'static str],
    pub outro_scene_type: &'static str,
    pub min_sec: f64,
    pub max_sec: f64,
    pub default_transition: &'static str,
    pub accent_hex: &'static str,
    pub bg_hex: &'static str,
    pub recommended_aspect: &'static str,
    pub preview_image: &'static str,
}

#[derive(Debug, Clone, Serialize)]
pub struct TemplateRecommendation {
    pub template_id: String,
    pub name_ko: String,
    pub score: i32,
    pub reasons: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct MediaMoodSignals {
    pub total_assets: usize,
    pub photo_count: usize,
    pub video_count: usize,
    pub portrait_ratio: f64,
    pub multi_day: bool,
    pub avg_brightness: f64,
    pub avg_saturation: f64,
    pub avg_warmth: f64,
    pub bpm: f64,
    pub audio_duration_sec: f64,
    pub detected_context: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct TemplateAnalysis {
    pub recommended_template_id: String,
    pub recommended_aspect: String,
    pub top_recommendations: Vec<TemplateRecommendation>,
    pub all_scores: Vec<TemplateRecommendation>,
    pub signals: MediaMoodSignals,
}

pub static TEMPLATE_CATALOG: &[TemplateSpec] = &[
    TemplateSpec {
        id: "blue-postcard",
        name_ko: "감성 엽서 편지",
        name_en: "Blue Air-Mail Postcard",
        category: "travel",
        subtitle_ko: "여행 엽서와 손글씨로 남기는 기록",
        description_ko: "에어메일 엽서 프레임과 노트 아웃트로, 서정적인 세리프 타이틀로 여행의 여운을 전하는 기본 시그니처 스타일입니다.",
        reference_tags: &["국내/해외 여행", "우표·손글씨", "감성 브이로그"],
        theme: "blue-letter",
        look_preset: "clean",
        outer_frame: "cream",
        hero_scene_type: "postcard",
        body_sequence: &["single", "split", "polaroid-stack", "collage-grid"],
        outro_scene_type: "notebook-outro",
        min_sec: 2.6,
        max_sec: 3.8,
        default_transition: "diagonal",
        accent_hex: "#1B49C8",
        bg_hex: "#FAF7F0",
        recommended_aspect: "16:9",
        preview_image: "/assets/tpl_blue_postcard.jpg",
    },
    TemplateSpec {
        id: "cinematic-letterbox",
        name_ko: "시네마틱 여행 필름",
        name_en: "Cinematic Teal & Orange",
        category: "cinema",
        subtitle_ko: "유튜브 4K 여행 영화 스타일 레터박스",
        description_ko: "깊은 틸·앰버 영화 색보정과 상하 시네마 레터박스, 웅장한 키네틱 오프닝으로 한 편의 다큐멘터리처럼 연출합니다.",
        reference_tags: &["Teal & Orange", "레터박스 2.39:1", "여행 다큐"],
        theme: "cinema-teal",
        look_preset: "cinema-grade",
        outer_frame: "cinema",
        hero_scene_type: "kinetic-title",
        body_sequence: &["single", "film-strip", "split", "single"],
        outro_scene_type: "notebook-outro",
        min_sec: 3.0,
        max_sec: 4.4,
        default_transition: "fade",
        accent_hex: "#E09F5A",
        bg_hex: "#121820",
        recommended_aspect: "16:9",
        preview_image: "/assets/tpl_cinematic_letterbox.jpg",
    },
    TemplateSpec {
        id: "super8-film",
        name_ko: "빈티지 35mm · 슈퍼8 필름",
        name_en: "Vintage 35mm Filmburn",
        category: "cinema",
        subtitle_ko: "아날로그 필름 스프로킷 & 따뜻한 코닥 색감",
        description_ko: "실제 필름 스프로킷 레일과 REC 타임스탬프, 아날로그 그레인과 폴라로이드 컷이 조화로운 레트로 스타일입니다.",
        reference_tags: &["코닥 포트라", "35mm 필름 레일", "레트로 그레인"],
        theme: "film-kodak",
        look_preset: "vintage-35mm",
        outer_frame: "filmstrip",
        hero_scene_type: "film-strip",
        body_sequence: &["film-strip", "polaroid-stack", "single", "collage-grid"],
        outro_scene_type: "notebook-outro",
        min_sec: 2.4,
        max_sec: 3.5,
        default_transition: "fade",
        accent_hex: "#E6B24A",
        bg_hex: "#F4ECDD",
        recommended_aspect: "16:9",
        preview_image: "/assets/tpl_super8_film.jpg",
    },
    TemplateSpec {
        id: "reels-beat-drop",
        name_ko: "릴스 · 쇼츠 비트 컷",
        name_en: "Reels / Shorts Beat Drop",
        category: "reels",
        subtitle_ko: "BGM 비트에 딱 떨어지는 고속 숏폼 몽타주",
        description_ko: "강렬한 키네틱 타이포 오프닝과 빠른 BPM 전환, 4컷 콜라주와 분할 화면으로 시선을 사로잡는 숏폼 특화 템플릿입니다.",
        reference_tags: &["비트 싱크", "고속 전환", "인스타 릴스·쇼츠"],
        theme: "neon-pulse",
        look_preset: "clean",
        outer_frame: "none",
        hero_scene_type: "kinetic-title",
        body_sequence: &["single", "kinetic-title", "collage-grid", "split"],
        outro_scene_type: "kinetic-title",
        min_sec: 1.4,
        max_sec: 2.3,
        default_transition: "diagonal",
        accent_hex: "#EC4899",
        bg_hex: "#0D0B18",
        recommended_aspect: "9:16",
        preview_image: "/assets/tpl_reels_beat_drop.jpg",
    },
    TemplateSpec {
        id: "editorial-magazine",
        name_ko: "트래블 매거진 화보",
        name_en: "Editorial Magazine Issue",
        category: "minimal",
        subtitle_ko: "킨포크·매거진 커버 감성의 다중 사진 레이아웃",
        description_ko: "깔끔한 화이트 여백과 잡지 제호 스타일 헤더, 비대칭 멀티 사진 그리드로 고급스러운 여행 화보집을 만듭니다.",
        reference_tags: &["킨포크 화보", "매거진 레이아웃", "화이트 프레임"],
        theme: "editorial-mono",
        look_preset: "bright-airy",
        outer_frame: "minimal-white",
        hero_scene_type: "magazine-grid",
        body_sequence: &["magazine-grid", "single", "split", "magazine-grid"],
        outro_scene_type: "notebook-outro",
        min_sec: 2.8,
        max_sec: 4.0,
        default_transition: "fade",
        accent_hex: "#B8432F",
        bg_hex: "#F7F5F0",
        recommended_aspect: "4:5",
        preview_image: "/assets/tpl_editorial_magazine.jpg",
    },
    TemplateSpec {
        id: "diary-scrapbook",
        name_ko: "손글씨 여행 다이어리",
        name_en: "Scrapbook Travel Diary",
        category: "travel",
        subtitle_ko: "마스킹 테이프 & 겹치지 않는 벤토 스크랩북",
        description_ko: "기울어진 크림 다이어리 프레임에 마스킹 테이프 콜라주와 폴라로이드를 엮어 아기자기한 일기장처럼 기록합니다.",
        reference_tags: &["다이어리 꾸미기", "벤토 콜라주", "따뜻한 일기"],
        theme: "warm-retreat",
        look_preset: "clean",
        outer_frame: "tilted-cream",
        hero_scene_type: "polaroid-stack",
        body_sequence: &["collage-grid", "postcard", "polaroid-stack", "single"],
        outro_scene_type: "notebook-outro",
        min_sec: 2.6,
        max_sec: 3.6,
        default_transition: "wave",
        accent_hex: "#D9822B",
        bg_hex: "#FBF6EE",
        recommended_aspect: "16:9",
        preview_image: "/assets/tpl_diary_scrapbook.jpg",
    },
    TemplateSpec {
        id: "warm-worship",
        name_ko: "수련회 · 찬양 은혜 회고",
        name_en: "Warm Retreat & Worship",
        category: "worship",
        subtitle_ko: "공동체 찬양·묵상·현장음에 어울리는 따뜻한 톤",
        description_ko: "밝고 온화한 색보정과 공동체 사진을 넓게 담는 콜라주·폴라로이드, 진솔한 편지형 아웃트로를 제공합니다.",
        reference_tags: &["교회 수련회", "찬양·기도", "공동체 기록"],
        theme: "warm-retreat",
        look_preset: "bright-airy",
        outer_frame: "cream",
        hero_scene_type: "cutout-hero",
        body_sequence: &["single", "collage-grid", "polaroid-stack", "split"],
        outro_scene_type: "notebook-outro",
        min_sec: 3.2,
        max_sec: 4.5,
        default_transition: "fade",
        accent_hex: "#5C8D76",
        bg_hex: "#FBF6EE",
        recommended_aspect: "16:9",
        preview_image: "/assets/tpl_warm_worship.jpg",
    },
    TemplateSpec {
        id: "summer-coastal",
        name_ko: "청량 여름 바다 브이로그",
        name_en: "Sunny Coastal Summer",
        category: "travel",
        subtitle_ko: "제주·휴양지·햇살 가득한 야외 여행에 최적화",
        description_ko: "청량한 오션 블루와 민트 팔레트, 시원한 대각선 분할 화면과 화사한 데이라이트 색보정이 돋보이는 스타일입니다.",
        reference_tags: &["바다·제주도", "여름 브이로그", "청량 햇살"],
        theme: "sunny-travel",
        look_preset: "bright-airy",
        outer_frame: "none",
        hero_scene_type: "split",
        body_sequence: &["single", "split", "collage-grid", "polaroid-stack"],
        outro_scene_type: "notebook-outro",
        min_sec: 2.2,
        max_sec: 3.3,
        default_transition: "diagonal",
        accent_hex: "#1C7ED6",
        bg_hex: "#FAF9F5",
        recommended_aspect: "16:9",
        preview_image: "/assets/tpl_summer_coastal.jpg",
    },
    TemplateSpec {
        id: "city-night-neon",
        name_ko: "시티 팝 & 야경 몽타주",
        name_en: "City Night Neon Drift",
        category: "reels",
        subtitle_ko: "야간 도심 드라이브·카페·네온사인 감성",
        description_ko: "깊은 미드나잇 네이비와 네온 블루 포인트, 35mm 야간 필름 컷과 키네틱 자막으로 도심의 밤을 감각적으로 담습니다.",
        reference_tags: &["야경·도심", "시티팝 감성", "무디 색보정"],
        theme: "city-night",
        look_preset: "moody-night",
        outer_frame: "none",
        hero_scene_type: "kinetic-title",
        body_sequence: &["single", "film-strip", "kinetic-title", "split"],
        outro_scene_type: "kinetic-title",
        min_sec: 1.8,
        max_sec: 2.8,
        default_transition: "diagonal",
        accent_hex: "#38BDF8",
        bg_hex: "#0B1120",
        recommended_aspect: "9:16",
        preview_image: "/assets/tpl_city_night_neon.jpg",
    },
    TemplateSpec {
        id: "minimal-lookbook",
        name_ko: "미니멀 갤러리 룩북",
        name_en: "Minimal Sand Gallery",
        category: "minimal",
        subtitle_ko: "전시회·건축·차분한 감성 브이로그용 클린 룩",
        description_ko: "샌드 베이지와 차분한 갤러리 프레임, 절제된 페이드 전환으로 사진 본연의 구도와 색감을 가장 아름답게 보여줍니다.",
        reference_tags: &["갤러리 여백", "차분한 톤", "고품격 브이로그"],
        theme: "minimal-sand",
        look_preset: "bright-airy",
        outer_frame: "minimal-white",
        hero_scene_type: "single",
        body_sequence: &["magazine-grid", "single", "collage-grid", "single"],
        outro_scene_type: "notebook-outro",
        min_sec: 3.0,
        max_sec: 4.2,
        default_transition: "fade",
        accent_hex: "#7D6A58",
        bg_hex: "#FAF8F5",
        recommended_aspect: "4:5",
        preview_image: "/assets/tpl_minimal_lookbook.jpg",
    },
    TemplateSpec {
        id: "pastel-wes",
        name_ko: "파스텔 대칭 동화 여행",
        name_en: "Pastel Storybook",
        category: "travel",
        subtitle_ko: "웨스 앤더슨풍 파스텔 색감과 대칭 구도",
        description_ko: "부드러운 로즈 핑크·스카이 블루 팔레트와 파스텔 필름 필터, 엽서·매거진 구도로 동화 같은 여행기를 연출합니다.",
        reference_tags: &["파스텔 필터", "유럽·카페 여행", "동화풍 엽서"],
        theme: "pastel-wes",
        look_preset: "pastel-film",
        outer_frame: "cream",
        hero_scene_type: "postcard",
        body_sequence: &["collage-grid", "magazine-grid", "postcard", "single"],
        outro_scene_type: "notebook-outro",
        min_sec: 2.5,
        max_sec: 3.6,
        default_transition: "wave",
        accent_hex: "#D97B8C",
        bg_hex: "#FBF2EB",
        recommended_aspect: "4:5",
        preview_image: "/assets/tpl_pastel_wes.jpg",
    },
    TemplateSpec {
        id: "dynamic-highlights",
        name_ko: "다이나믹 하이라이트 릴",
        name_en: "Dynamic Adventure Reel",
        category: "reels",
        subtitle_ko: "액티비티·페스티벌·고에너지 하이라이트",
        description_ko: "선명한 코랄 오렌지 포인트와 속도감 있는 콜라주, 키네틱 타이틀을 결합해 경쾌하고 활기찬 하이라이트 영상을 제작합니다.",
        reference_tags: &["페스티벌·액티비티", "선명한 비비드", "하이라이트 릴"],
        theme: "vivid-adventure",
        look_preset: "clean",
        outer_frame: "none",
        hero_scene_type: "kinetic-title",
        body_sequence: &["collage-grid", "single", "kinetic-title", "split"],
        outro_scene_type: "kinetic-title",
        min_sec: 1.6,
        max_sec: 2.5,
        default_transition: "diagonal",
        accent_hex: "#FF5A36",
        bg_hex: "#F8FAFC",
        recommended_aspect: "9:16",
        preview_image: "/assets/tpl_dynamic_highlights.jpg",
    },
];

pub fn find_template(id: &str) -> &'static TemplateSpec {
    let trimmed = id.trim();
    TEMPLATE_CATALOG
        .iter()
        .find(|t| t.id == trimmed)
        .unwrap_or(&TEMPLATE_CATALOG[0])
}

pub fn aspect_dimensions(aspect: &str) -> (&'static str, u32, u32) {
    match aspect.trim() {
        "9:16" => ("9:16", 1080, 1920),
        "4:5" => ("4:5", 1080, 1350),
        "1:1" => ("1:1", 1080, 1080),
        _ => ("16:9", 1920, 1080),
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestPeek {
    #[serde(default)]
    items: Vec<ManifestPeekItem>,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct ManifestPeekItem {
    #[serde(default)]
    kind: String,
    #[serde(default)]
    date: String,
    #[serde(default)]
    day_index: usize,
    #[serde(default)]
    is_portrait: bool,
    #[serde(default)]
    brightness: Option<f64>,
    #[serde(default)]
    saturation: Option<f64>,
    #[serde(default)]
    warmth: Option<f64>,
}

pub fn recommend_templates(root: &Path) -> TemplateAnalysis {
    let manifest_raw = fs::read_to_string(root.join("work/media_manifest.json")).unwrap_or_default();
    let manifest: ManifestPeek =
        serde_json::from_str(&manifest_raw).unwrap_or(ManifestPeek { items: Vec::new() });

    let audio_raw = fs::read_to_string(root.join("work/audio_map.json")).unwrap_or_default();
    let audio: Option<AudioMap> = serde_json::from_str(&audio_raw).ok();

    let brief_raw = fs::read_to_string(root.join("input/brief.md")).unwrap_or_default();
    let brief_filtered: String = brief_raw
        .lines()
        .filter(|line| {
            let t = line.trim();
            !t.starts_with('>')
                && !t.contains("**화면 비율**")
                && !t.contains("**영상 템플릿**")
                && !t.contains("**원하는 분위기**")
        })
        .map(|line| line.split('(').next().unwrap_or(line))
        .collect::<Vec<_>>()
        .join("\n");
    let brief_lo = brief_filtered.to_lowercase();

    let total_assets = manifest.items.len();
    let mut photo_count = 0usize;
    let mut video_count = 0usize;
    let mut portrait_count = 0usize;
    let mut max_day = 1usize;
    let mut unique_dates = std::collections::HashSet::new();
    let mut sum_bright = 0.0f64;
    let mut sum_sat = 0.0f64;
    let mut sum_warm = 0.0f64;
    let mut mood_n = 0usize;

    for it in &manifest.items {
        if it.kind == "video" {
            video_count += 1;
        } else {
            photo_count += 1;
        }
        if it.is_portrait {
            portrait_count += 1;
        }
        if it.day_index > max_day {
            max_day = it.day_index;
        }
        if !it.date.is_empty() {
            unique_dates.insert(it.date.clone());
        }
        if let (Some(b), Some(s), Some(w)) = (it.brightness, it.saturation, it.warmth) {
            sum_bright += b;
            sum_sat += s;
            sum_warm += w;
            mood_n += 1;
        }
    }

    let multi_day = max_day >= 2 || unique_dates.len() >= 2;
    let portrait_ratio = if total_assets > 0 {
        ((portrait_count as f64 / total_assets as f64) * 100.0).round() / 100.0
    } else {
        0.0
    };
    let avg_brightness = if mood_n > 0 {
        ((sum_bright / mood_n as f64) * 1000.0).round() / 1000.0
    } else {
        0.56
    };
    let avg_saturation = if mood_n > 0 {
        ((sum_sat / mood_n as f64) * 1000.0).round() / 1000.0
    } else {
        0.38
    };
    let avg_warmth = if mood_n > 0 {
        ((sum_warm / mood_n as f64) * 1000.0).round() / 1000.0
    } else {
        0.04
    };

    let bpm = audio.as_ref().map(|a| a.bpm).unwrap_or(108.0);
    let audio_duration_sec = audio.as_ref().map(|a| a.duration_sec).unwrap_or(35.0);

    let has_any = |keys: &[&str]| keys.iter().any(|k| brief_lo.contains(k));
    let is_worship = has_any(&["수련회", "교회", "찬양", "예배", "은혜", "선교", "말씀", "기도", "retreat", "church", "worship"]);
    let is_coastal = !is_worship && has_any(&["바다", "해변", "제주", "오션", "서핑", "beach", "ocean", "sea", "island"])
        || (!is_worship && has_any(&["여름", "summer"]));
    let is_night = has_any(&["야경", "밤", "네온", "시티", "서울", "도쿄", "night", "neon", "city", "drive"]);
    let is_film = has_any(&["필름", "빈티지", "레트로", "코닥", "옛날", "추억", "film", "vintage", "retro", "35mm"]);
    let is_cinema = has_any(&["시네마", "영화", "드론", "풍경", "다큐", "cinema", "cinematic", "4k"]);
    let is_magazine = has_any(&["매거진", "잡지", "화보", "미니멀", "전시", "카페", "editorial", "magazine", "minimal", "lookbook"]);
    let is_reels = has_any(&["릴스", "쇼츠", "틱톡", "하이라이트", "숏폼", "reels", "shorts", "tiktok"]);
    let is_pastel = has_any(&["파스텔", "동화", "유럽", "웨스", "꽃", "봄", "pastel", "europe", "wes", "spring"]);
    let is_travel = has_any(&["여행", "일기", "기록", "기록집", "trip", "travel", "vlog", "diary"]);

    let recommended_aspect = if has_any(&["4:5", "인스타 피드", "피드"]) {
        "4:5".to_string()
    } else if has_any(&["1:1", "정방형"]) {
        "1:1".to_string()
    } else if is_reels || portrait_ratio >= 0.58 {
        "9:16".to_string()
    } else {
        "16:9".to_string()
    };

    let detected_context = if is_worship {
        "수련회·공동체 은혜 기록".to_string()
    } else if is_night {
        "도심 야경·무디 감성".to_string()
    } else if is_coastal {
        "청량 여름·바다 여행".to_string()
    } else if is_film {
        "빈티지 필름 감성 기록".to_string()
    } else if is_reels || bpm >= 122.0 {
        "고속 비트 · 숏폼 하이라이트".to_string()
    } else if is_magazine {
        "에디토리얼 화보 · 미니멀".to_string()
    } else if is_travel || multi_day {
        "멀티데이 여행 스토리".to_string()
    } else {
        "감성 여행 · 일상 리캡".to_string()
    };

    let mut ranked: Vec<TemplateRecommendation> = Vec::with_capacity(TEMPLATE_CATALOG.len());

    for spec in TEMPLATE_CATALOG {
        let mut score: f64 = 52.0;
        let mut reasons: Vec<String> = Vec::new();

        match spec.id {
            "blue-postcard" => {
                if is_travel || multi_day {
                    score += 22.0;
                    reasons.push("여행 브리프/멀티데이 일정을 엽서형 챕터로 정리".to_string());
                }
                if photo_count >= 5 {
                    score += 10.0;
                    reasons.push(format!("사진 {}장 구성을 가장 안정적으로 소화", photo_count));
                }
                if bpm <= 116.0 {
                    score += 7.0;
                    reasons.push(format!("중간 템포(BPM {:.0}) BGM과 자연스러운 호흡", bpm));
                }
            }
            "cinematic-letterbox" => {
                if is_cinema {
                    score += 26.0;
                    reasons.push("시네마틱/풍경 키워드에 맞춘 레터박스 연출".to_string());
                }
                if video_count >= 2 || portrait_ratio < 0.35 {
                    score += 16.0;
                    reasons.push(format!("영상 클립 {}개·가로 구도를 영화 비율로 극대화", video_count));
                }
                if bpm <= 112.0 {
                    score += 7.0;
                    reasons.push("서사적 흐름과 틸&오렌지 색보정 조화".to_string());
                }
            }
            "super8-film" => {
                if is_film {
                    score += 27.0;
                    reasons.push("빈티지·필름 감성에 특화된 35mm 스프로킷 프레임".to_string());
                }
                if avg_warmth >= 0.03 {
                    score += 14.0;
                    reasons.push("따뜻한 색감의 사진들과 코닥 포트라 룩 시너지".to_string());
                }
                if total_assets >= 6 {
                    score += 6.0;
                }
            }
            "reels-beat-drop" => {
                if is_reels {
                    score += 28.0;
                    reasons.push("릴스/쇼츠용 키네틱 자막 & 빠른 비트 전환 최적화".to_string());
                }
                if bpm >= 118.0 {
                    score += 22.0;
                    reasons.push(format!("빠른 음악 템포(BPM {:.0})에 맞춘 컷 리듬", bpm));
                }
                if portrait_ratio >= 0.5 {
                    score += 16.0;
                    reasons.push(format!("세로형 미디어 비중 {:.0}%에 자연스럽게 매칭", portrait_ratio * 100.0));
                }
            }
            "editorial-magazine" => {
                if is_magazine {
                    score += 26.0;
                    reasons.push("매거진·화보 키워드에 맞춘 세리프 타이포 & 그리드".to_string());
                }
                if photo_count >= 6 && video_count <= 2 {
                    score += 15.0;
                    reasons.push("다수 사진 자산을 2~3컷 화보 스프레드로 깔끔하게 배치".to_string());
                }
                if avg_brightness >= 0.48 {
                    score += 8.0;
                    reasons.push("밝고 선명한 촬영 톤과 화이트 매거진 프레임 어울림".to_string());
                }
            }
            "diary-scrapbook" => {
                if is_travel || multi_day {
                    score += 20.0;
                    reasons.push("여행 날짜별 사진들을 마스킹 테이프 콜라주로 연결".to_string());
                }
                if total_assets >= 8 {
                    score += 14.0;
                    reasons.push(format!("풍부한 미디어({}개)를 겹침 없는 벤토 카드로 정리", total_assets));
                }
                if avg_warmth >= 0.02 {
                    score += 7.0;
                }
            }
            "warm-worship" => {
                if is_worship {
                    score += 34.0;
                    reasons.push("수련회·찬양 키워드 감지에 따른 은혜로운 따뜻함 연출".to_string());
                }
                if bpm <= 112.0 && audio_duration_sec >= 25.0 {
                    score += 10.0;
                    reasons.push("차분한 음악 호흡과 현장음 보존 편집에 적합".to_string());
                }
            }
            "summer-coastal" => {
                if is_coastal {
                    score += 30.0;
                    reasons.push("여름·바다 키워드 맞춤 오션 블루 & 민트 팔레트".to_string());
                }
                if avg_brightness >= 0.52 && avg_saturation >= 0.34 {
                    score += 16.0;
                    reasons.push("밝고 생동감 있는 야외 촬영 톤 감지".to_string());
                }
                if video_count >= 1 {
                    score += 8.0;
                }
            }
            "city-night-neon" => {
                if is_night {
                    score += 30.0;
                    reasons.push("야경·도심 네온 브리프와 무디 나이트 색보정 매칭".to_string());
                }
                if avg_brightness < 0.45 {
                    score += 22.0;
                    reasons.push("저조도/야간 촬영 분위기가 감지되어 네온 템플릿 강력 추천".to_string());
                }
                if bpm >= 106.0 {
                    score += 8.0;
                }
            }
            "minimal-lookbook" => {
                if is_magazine {
                    score += 22.0;
                    reasons.push("미니멀/전시 분위기 맞춤 여백 중심 룩북 구성".to_string());
                }
                if avg_saturation < 0.36 {
                    score += 16.0;
                    reasons.push("차분하고 절제된 색감의 미디어와 완벽한 조화".to_string());
                }
                if bpm <= 105.0 {
                    score += 10.0;
                }
            }
            "pastel-wes" => {
                if is_pastel {
                    score += 30.0;
                    reasons.push("파스텔/동화 키워드와 대칭 엽서·필름 컬러 조화".to_string());
                }
                if avg_brightness >= 0.5 && avg_saturation >= 0.28 {
                    score += 12.0;
                    reasons.push("화사한 파스텔 톤 보정이 잘 살아나는 조명 환경".to_string());
                }
            }
            "dynamic-highlights" => {
                if bpm >= 115.0 {
                    score += 22.0;
                    reasons.push(format!("활기찬 BGM 템포(BPM {:.0}) 기반 하이라이트 컷", bpm));
                }
                if avg_saturation >= 0.42 || video_count >= 2 {
                    score += 15.0;
                    reasons.push("다채로운 색감·동영상 클립의 에너지를 선명하게 부각".to_string());
                }
            }
            _ => {}
        }

        if reasons.is_empty() {
            reasons.push(spec.subtitle_ko.to_string());
        }

        ranked.push(TemplateRecommendation {
            template_id: spec.id.to_string(),
            name_ko: spec.name_ko.to_string(),
            score: (score.round() as i32).clamp(40, 99),
            reasons,
        });
    }

    ranked.sort_by(|a, b| b.score.cmp(&a.score).then_with(|| a.template_id.cmp(&b.template_id)));

    let recommended_template_id = ranked
        .first()
        .map(|r| r.template_id.clone())
        .unwrap_or_else(|| "blue-postcard".to_string());
    let top_recommendations = ranked.iter().take(3).cloned().collect();

    TemplateAnalysis {
        recommended_template_id,
        recommended_aspect,
        top_recommendations,
        all_scores: ranked,
        signals: MediaMoodSignals {
            total_assets,
            photo_count,
            video_count,
            portrait_ratio,
            multi_day,
            avg_brightness,
            avg_saturation,
            avg_warmth,
            bpm,
            audio_duration_sec,
            detected_context,
        },
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn catalog_has_12_unique_templates() {
        assert_eq!(TEMPLATE_CATALOG.len(), 12);
        let mut ids = std::collections::HashSet::new();
        for t in TEMPLATE_CATALOG {
            assert!(ids.insert(t.id), "duplicate template id {}", t.id);
        }
    }

    #[test]
    fn aspect_dimensions_map_cleanly() {
        assert_eq!(aspect_dimensions("16:9"), ("16:9", 1920, 1080));
        assert_eq!(aspect_dimensions("9:16"), ("9:16", 1080, 1920));
        assert_eq!(aspect_dimensions("4:5"), ("4:5", 1080, 1350));
        assert_eq!(aspect_dimensions("1:1"), ("1:1", 1080, 1080));
    }

    #[test]
    fn recommend_templates_detects_portrait_and_brief() {
        let tmp = std::env::temp_dir().join(format!("recap_tpl_rec_{}", std::process::id()));
        let _ = fs::remove_dir_all(&tmp);
        fs::create_dir_all(tmp.join("work")).unwrap();
        fs::create_dir_all(tmp.join("input")).unwrap();

        fs::write(
            tmp.join("work/media_manifest.json"),
            serde_json::json!({
                "items": [
                    { "kind": "image", "isPortrait": true, "dayIndex": 1, "brightness": 0.52, "saturation": 0.44, "warmth": 0.02 },
                    { "kind": "image", "isPortrait": true, "dayIndex": 1, "brightness": 0.55, "saturation": 0.45, "warmth": 0.03 },
                    { "kind": "video", "isPortrait": true, "dayIndex": 1, "brightness": 0.50, "saturation": 0.41, "warmth": 0.01 }
                ]
            }).to_string(),
        ).unwrap();
        fs::write(
            tmp.join("work/audio_map.json"),
            serde_json::json!({
                "sourceFile": "bgm/song.mp3",
                "fileName": "song.mp3",
                "publicSrc": "bgm/song.mp3",
                "engine": "rust",
                "elapsedMs": 10.0,
                "durationSec": 28.0,
                "bpm": 128.0,
                "beatsSec": [0.5, 1.0, 1.5],
                "downbeatsSec": [0.5],
                "energyCurve": []
            }).to_string(),
        ).unwrap();
        fs::write(tmp.join("input/brief.md"), "- **주제**: 릴스 하이라이트 쇼츠\n").unwrap();

        let analysis = recommend_templates(&tmp);
        assert_eq!(analysis.recommended_aspect, "9:16");
        assert_eq!(analysis.recommended_template_id, "reels-beat-drop");

        fs::write(
            tmp.join("work/media_manifest.json"),
            serde_json::json!({
                "items": [
                    { "kind": "image", "isPortrait": false, "dayIndex": 1 },
                    { "kind": "image", "isPortrait": false, "dayIndex": 2 }
                ]
            }).to_string(),
        ).unwrap();
        fs::write(
            tmp.join("work/audio_map.json"),
            serde_json::json!({
                "sourceFile": "bgm/song.mp3",
                "fileName": "song.mp3",
                "publicSrc": "bgm/song.mp3",
                "engine": "rust",
                "elapsedMs": 10.0,
                "durationSec": 35.0,
                "bpm": 88.0,
                "beatsSec": [],
                "downbeatsSec": [],
                "energyCurve": []
            }).to_string(),
        ).unwrap();
        fs::write(
            tmp.join("input/brief.md"),
            "- **주제**: 2026 여름 교회 수련회 찬양 회고\n- **화면 비율**: `16:9` (선택: `16:9` | `9:16` | `4:5` | `1:1`)\n",
        ).unwrap();

        let analysis2 = recommend_templates(&tmp);
        assert_eq!(analysis2.recommended_aspect, "16:9");
        assert_eq!(analysis2.recommended_template_id, "warm-worship");

        let _ = fs::remove_dir_all(&tmp);
    }
}
