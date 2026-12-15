# Recap Studio — Agent Project Rules (Claude Code & Antigravity)

이 워크스페이스는 **여행 및 교회 행사 감성 회고 영상(Recap Video)** 자동화 스튜디오입니다.
에이전트(Claude Code / Antigravity)는 초고속 네이티브 Rust 엔진(`bin/recap-core` / `bin/recap-core.exe`)과 Remotion 모션 그래픽 엔진(`video-engine/`)을 조합해 영상을 설계·수정·렌더링합니다.

---

## 사용자 설정 보호

길이, 비율, 템플릿, 현장음 등 사용자가 고른 설정은 명시적인 조작이 있을 때만 바꿉니다. 다른 값을 제안할 때에는 안내 배너와 선택 버튼을 표시하고 응답 전까지 원래 값을 유지합니다. 세로 1분 요약은 새 프로젝트 창에서만 초기 선택으로 제안합니다.

## 1. 핵심 실행 엔진 (`recap-core` & Desktop Studio `recap-studio`) v2.6.0

Windows 11에서는 `.\bin\recap-studio.exe` (Craft Anything 스타일 데스크톱 GUI 런처) 및 `.\bin\recap-core.exe`, Linux/macOS에서는 `./bin/recap-core` 를 기본 사용합니다. (Python 스크립트 `scripts/*.py` 역시 `bin/recap-core` 가 있으면 자동으로 Rust 바이너리에 위임합니다.)

- `recap-core gui [--port 3456]`: 로컬 Rust HTTP + Byte-Range 스트리밍 스튜디오 웹 UI (`gui/` 내장) 실행 — **회전 링/물결 진행률 + 남은 예상 시간(ETA)**, **세로 9:16/4:5 풀높이 캔버스**, **AI 영역 생성 바운딩 박스 (`imageOverlays`) & 사진 AI 스타일 변환 (`sourceImage`)**, **AI 프롬프트 맞춤 장면 레이아웃 (`/api/scenes/ai-layout`, `customConfig.slots`)**, **클립 현장음 증폭 (`volume` `0..4`, `bgmDuckLevel` `0..1`)**, **Base64 UTF-8 Windows 저장 경로 선택**
- `recap-core verify [--typecheck] [--stills 3] [--auto-quarantine] [--json]`: **원스텝 Rust 고속 검증** (Rayon 병렬 TSX 정적 린트 + `registry.generated.ts` 동기화 + 스키마/파일 검증 + 증분 `tsc` & 깨진 TSX 자동 격리 + FNV-1a 캐시 `work/remotion-bundle/` + 병렬 스틸 3장 렌더링 + Rust 픽셀 휘도 검사)
- `recap-core lint-custom [--sync] [--json]`: `video-engine/src/components/custom/*.tsx` 정적 Remotion 규칙 린트 및 `registry.generated.ts` 자동 생성
- `recap-core generate-image --provider auto|antigravity|apikey|openai --prompt "..." --out ...`: AI 에이전트가 커스텀 템플릿용 투명 PNG 아트워크·스티커를 직접 생성할 때 호출
- `recap-core auto-timeline [--force] [--target-sec SEC] [--template ID|auto] [--aspect 16:9|9:16|4:5|1:1]`: `work/media_manifest.json`, `work/audio_map.json`, `input/brief.md` 를 분석해 선택한(또는 AI 자동 추천된) 템플릿과 화면 비율에 맞는 `timeline.json` 생성
- `recap-core analyze-audio --sync-public`: 다중 BGM 플레이리스트 지원 MP3/WAV/M4A/FLAC/OGG 디코딩 + STFT FFT 비트·에너지·구간 분석 + `timeline.bgmTracks` 자동 동기화
- `recap-core index-media`: 멀티스레드(Rayon) + SIMD(Lanczos3) 이미지 리사이즈, EXIF 정렬, 동영상 키프레임 추출, 색감·밝기·채도·따뜻함 시각 무드(`brightness`/`saturation`/`warmth`) 분석, 4×3 Contact Sheet 생성
- `recap-core validate`: `<2ms` 만에 `timeline.json` 스키마(UTF-8 BOM 허용, `volume` `0..4`, `bgmDuckLevel` `0..1`, `imageOverlays`, `customConfig.slots`, 12종 테마 + `customPalette`, 11종 씬 타입, 7종 액자 프레임, 9종 기본 서체 + `custom-font:<파일명>`, `lookPreset`, `aspectRatio`, `bgmTracks`, `photoLayout`)와 모든 에셋 파일 존재 여부 검증
- `recap-core render --mode draft|final|still|studio`: 캐시된 `work/remotion-bundle/` + `<5ms` `public/` 증분 동기화 기반 고속 렌더링(Windows `node` 직접 실행, `--scale=0.6666666666666666` 720p 드래프트, `--nvenc` 지원)

> **로컬 GPU AI 옵션 (Python)**: 인물 누끼(`scripts/cutout.py`) 또는 Whisper 가사 추출(`--transcribe`)이 필요할 때만 Python `.venv` 를 사용합니다.

---

## 2. 폴더 구조 및 데이터 계약 (Folder Contract)

1. `input/brief.md`: 주제, 타이틀, 날짜/장소, 테마 프리셋, 영상 템플릿(`auto`, 12종 ID, 또는 커스텀 슬러그), 화면 비율(`16:9` | `9:16` | `4:5` | `1:1`), 목표 영상 길이(`targetDurationSec` — BGM보다 짧게 설정 가능), 현장음 처리(`audioMode`), 자막 문구, 필수 포함 장면.
2. `input/media/`: 사용자가 넣은 원본 사진(`.jpg`, `.png`, `.webp`, `.heic`) 및 동영상(`.mp4`, `.mov`, `.mkv`, `.webm`).
3. `input/bgm/`: 배경음악(`.mp3`, `.wav`, `.m4a`, `.flac`, `.ogg`, 유튜브 `yt-dlp` 추출곡 포함) 및 선택적 가사 파일(`.lrc`).
4. `projects/` & `custom_templates/`: Premiere 스타일 프로젝트 저장소 및 레벨 3 AI 커스텀 템플릿 보관함(`preview.jpg`, `manifest.json`, `components/*.tsx`, `timeline.template.json`).
5. `work/` *(자동 생성)*:
   - `work/audio_map.json`: BPM, 비트 타임스탬프(`beatsSec`), 4비트 마디(`downbeatsSec`), `tracks` 목록, 곡 구간(`intro`/`verse`/`pre-chorus`/`chorus`/`bridge`/`outro`).
   - `work/media_manifest.json`: EXIF 시간순 정렬, `dayIndex`(`Day 1`, `Day 2`...), 초점(`focusX`, `focusY`), 시각 무드(`brightness`, `saturation`, `warmth`), 해상도/길이 정보.
   - `work/sheets/sheet_*.jpg`, `work/remotion-bundle/`, `work/verify/`: Contact Sheet, FNV-1a Remotion 번들 캐시, 스틸 검증 프레임.
6. `video-engine/public/`: Remotion `staticFile()`이 직접 접근하는 정규화된 에셋 (`media/`, `cutouts/`, `bgm/`, `custom_assets/`, `fonts/`).
7. `video-engine/src/data/timeline.json` & `video-engine/src/components/custom/<slug>.tsx`: **최종 영상 설계도 및 레벨 3 AI 커스텀 TSX 컴포넌트** (`customPalette`, `customComponent`, `customAssets`, `customConfig` 지원). 다중 사진 씬은 반드시 `"photoLayout": "spread"` 를 사용하며 `recap-core validate` / `verify` 를 통과해야 합니다.
8. `out/`: 기본 렌더링 MP4 출력 폴더 (GUI 저장 바에서 변경 가능).

---

## 3. 12가지 유튜브 스타일 템플릿 (`templateId`) + 레벨 3 커스텀 & 4가지 화면 비율 (`aspectRatio`)

- **화면 비율**: `16:9` (`1920×1080` PC·유튜브 가로), `9:16` (`1080×1920` 유튜브 쇼츠·인스타 릴스 세로), `4:5` (`1080×1350` 인스타 피드), `1:1` (`1080×1080` 정방형)
- **씬 타입 (11종)**: `single`, `split`, `postcard`, `polaroid-stack`, `cutout-hero`, `notebook-outro`, `film-strip`, `magazine-grid`, `kinetic-title`, `collage-grid`, `custom`
- **액자 프레임 (7종)**: `none`, `cream`, `navy`, `tilted-cream`, `cinema`, `filmstrip`, `minimal-white`
- **색보정 룩 (`lookPreset`)**: `clean`, `cinema-grade`, `vintage-35mm`, `bright-airy`, `moody-night`, `pastel-film`
- **한글/영문 서체 (`fontFamily` / `captionFontFamily`, 9종 + 업로드 폰트)**: `default`, `gowun-batang`, `gowun-dodum`, `nanum-pen`, `gaegu`, `noto-sans`, `black-han`, `jua`, `song-myung`, `custom-font:<파일명>`

| 템플릿 ID | 스타일 이름 | 테마 / 룩 | 특징 |
| :--- | :--- | :--- | :--- |
| `blue-postcard` | 감성 엽서 편지 | `blue-letter` / `clean` | 에어메일 엽서·세리프 타이틀·노트 아웃트로 |
| `cinematic-letterbox` | 시네마틱 여행 필름 | `cinema-teal` / `cinema-grade` | Teal&Orange 색보정·시네마 레터박스·35mm 컷 |
| `super8-film` | 빈티지 35mm · 슈퍼8 | `film-kodak` / `vintage-35mm` | 코닥 포트라·스프로킷 필름 레일·아날로그 그레인 |
| `reels-beat-drop` | 릴스 · 쇼츠 비트 컷 | `neon-pulse` / `clean` | 숏폼 고속 BPM 컷·키네틱 자막·4컷 콜라주 |
| `editorial-magazine` | 트래블 매거진 화보 | `editorial-mono` / `bright-airy` | 잡지 제호·화이트 여백·비대칭 화보 그리드 |
| `diary-scrapbook` | 손글씨 여행 다이어리 | `warm-retreat` / `clean` | 마스킹 테이프 콜라주·기울어진 크림 다이어리 |
| `warm-worship` | 수련회 · 찬양 은혜 | `warm-retreat` / `bright-airy` | 교회·찬양 현장음 보존·따뜻한 공동체 기록 |
| `summer-coastal` | 청량 여름 바다 | `sunny-travel` / `bright-airy` | 오션 블루·대각선 분할·화사한 야외 햇살 |
| `city-night-neon` | 시티 팝 & 야경 | `city-night` / `moody-night` | 미드나잇 네온·야간 드라이브 35mm 몽타주 |
| `minimal-lookbook` | 미니멀 갤러리 룩북 | `minimal-sand` / `bright-airy` | 전시·건축 감성의 차분한 샌드 베이지 여백 |
| `pastel-wes` | 파스텔 대칭 동화 | `pastel-wes` / `pastel-film` | 파스텔 필름 필터·대칭 구도 여행 엽서 |
| `dynamic-highlights` | 다이나믹 하이라이트 릴 | `vivid-adventure` / `clean` | 고채도 비비드·액티비티 리듬 하이라이트 |

---

## 4. Remotion 엄격 코딩 규칙 (Strict Coding Rules)

- **모든 애니메이션은 `useCurrentFrame()` 기반**: `interpolate()`, `spring()` 등 프레임 기반 보간만 사용합니다.
- **CSS `@keyframes`, CSS `transition`, Tailwind `animate-*` 금지**: 헤드리스 브라우저 프레임 캡처 시 프레임 싱크가 어긋나거나 깜빡임이 발생합니다.
- **`Math.random()` 금지**: Remotion의 `random(seed)` 를 사용해 결정론적으로 계산해야 합니다.
- **에셋 경로는 반드시 `staticFile()` 사용**, **동영상 태그는 `<OffthreadVideo>` 사용**.

---

## 5. 회고 영상 편집 연출 원칙 (Editorial Principles)

1. **시간순 서사 & Day 그룹핑**: `media_manifest.json`의 `dayIndex`와 촬영 시각을 따라 기승전결을 구성하세요.
2. **음악 구간과 비트에 맞춘 컷 설계**: `intro`/`verse`(느린 컷 + 감성 자막) → `chorus`(빠른 비트 컷 + `burst-lines` + `wave`/`diagonal` 전환) → `bridge`/`밤` (`constellation` / `bokeh` / `cutout-hero`) → `outro`(`notebook-outro` 또는 `kinetic-title`).
3. **인물 얼굴 보호 (`focusX`, `focusY`)**: `media_manifest.json`의 `focusX`, `focusY`를 그대로 복사하세요.
4. **비율 맞춤 대응 (`16:9` vs `9:16`)**: `16:9` 가로 영상에 세로 미디어가 들어갈 때는 `portraitMode: "blur-fill"` 또는 `"polaroid"`, `9:16` 릴스/쇼츠 영상에서는 세로 풀스크린(`cover`)과 10종 반응형 씬 레이아웃을 활용하세요.
5. **현장음 살리기 (`duckBgm`)**: 찬양 합창/웃음 클립에는 `volume: 0.75, duckBgm: true` 를 설정하세요.
6. **한국어 자막 가독성**: 한 컷당 1~2줄(20자 내외)로 작성하고 반드시 `--mode still`로 확인하세요.
