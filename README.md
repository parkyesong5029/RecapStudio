# Recap Studio (`recap-studio`) v2.2.0

사진·동영상·BGM과 브리프를 넣으면 **ArtCraft "Craft Anything" 스타일의 데스크톱 워크벤치 GUI**에서 설치된 코딩 에이전트(**Claude Code**, **Antigravity**, **Codex CLI**, **Gemini CLI**, 커스텀 CLI)를 선택해 감성 회고 영상을 자동 제작·시각 편집·렌더링할 수 있는 개인용 스튜디오입니다.

> **핵심 기능 100% 무료(외부 AI 비전/음성 API 키 불필요) + 네이티브 Rust & Remotion 4 유지**  
> 오디오 디코딩/STFT 비트 분석, EXIF·SIMD 리사이징·색감 무드 분석, 12종 템플릿 추천, 스키마 검증, 로컬 데스크톱 GUI HTTP/Range 스트리밍 서버까지 **네이티브 Rust 바이너리(`bin/recap-core.exe`, `bin/recap-studio.exe`)** 로 통합되었습니다.  
> *(탭 4 **나노 바나나 3 스튜디오**에서는 Antigravity Pro 이상 Google 로그인 연동 또는 Gemini API 키로 공식 `gemini-nano-banana-3` 투명 PNG/2K·4K 이미지 생성을 지원합니다.)*

---

## v2.2.0 신규 기능: 12가지 유튜브 스타일 템플릿 + AI 추천 + 4종 화면 비율

- **유튜브 레퍼런스 기반 12종 감성 템플릿 & AI 자동 분석 추천 (`템플릿 12종` 탭)**:
  - `감성 엽서 편지`, `시네마틱 여행 필름(레터박스)`, `빈티지 35mm·슈퍼8 필름`, `릴스·쇼츠 비트 컷`, `트래블 매거진 화보`, `손글씨 여행 다이어리`, `수련회·찬양 은혜`, `청량 여름 바다`, `시티 팝 & 야경`, `미니멀 갤러리 룩북`, `파스텔 대칭 동화`, `다이나믹 하이라이트 릴` 등 **12가지 템플릿** 지원
  - **AI 자동 분석 추천**: 올린 사진/동영상의 가로·세로 비율, 밝기·채도·따뜻함 색감, BGM BPM 속도, `input/brief.md` 키워드를 자동 분석해 **Top 3 추천 순위와 이유**를 제시하고 **AI 자동 선택** 또는 **1클릭 수동 적용** 지원
  - **4종 신규 모션 씬 & 7종 액자 & 6종 색보정 룩**: `film-strip`(35mm 스프로킷), `magazine-grid`(화보 그리드), `kinetic-title`(쇼츠/릴스 키네틱 타이틀), `collage-grid`(최대 4장 벤토 콜라주) 및 `cinema`/`filmstrip`/`minimal-white` 프레임·`LookGradeLayer` 색보정 추가
- **PC 가로 & 유튜브 쇼츠·인스타 릴스 다중 화면 비율 선택**:
  - **`16:9`** (PC·유튜브 가로 `1920×1080`), **`9:16`** (유튜브 쇼츠·인스타 릴스 세로 `1080×1920`), **`4:5`** (인스타 피드 `1080×1350`), **`1:1`** (정방형 `1080×1080`) 선택 및 WYSIWYG 실시간 비율 전환 지원
- **v2.1.1 안정화 기반 유지**: Windows `claude`/`agy` 직통 호출 & `auto-timeline` 폴백, 유튜브(`yt-dlp`) 다중 BGM 순서 지정, Premiere 스타일 프로젝트 전환, 720p 초고속 드래프트·RTX NVENC 지원

---

## 1. Windows 11 + RTX 3060 설치 및 업그레이드 방법

### 방법 A: 설치 마법사(`.exe`) 실행 *(v1.0/v2.0/v2.1.x 위 덮어쓰기 업그레이드 안전 지원)*
1. Google Drive에서 **`RecapStudio-Setup-2.2.0.exe`** 를 내려받아 실행합니다. (관리자 권한 불필요)
2. 기존 버전이 `C:\Users\<사용자>\AppData\Local\RecapStudio` 에 설치되어 있더라도 **기존 `node_modules`, `.venv`, `projects`, `input/brief.md`, `input/media`, `input/bgm` 은 그대로 보존**되며 v2.2.0 엔진과 GUI 런처만 업데이트됩니다.
3. 최초 설치 시 사전 필수 프로그램:
   - **Node.js 20+** ([nodejs.org](https://nodejs.org/))
   - **FFmpeg** (`winget install Gyan.FFmpeg` — 동영상/HEIC 및 RTX NVENC용)
   - *(선택)* **yt-dlp** (앱 내 `배경음악` 탭 1클릭 설치 또는 `winget install yt-dlp.yt-dlp` — 유튜브 BGM용)
4. 설치 완료 후 바탕화면 또는 시작 메뉴의 **`Recap Studio`** 아이콘을 실행하세요!

### 방법 B: Git 저장소 직접 실행
```powershell
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\setup_windows.ps1
.\bin\recap-studio.exe
```

---

## 2. 사용 방법

### GUI 모드 *(권장)*
1. 바탕화면 **`Recap Studio`** (또는 `.\bin\recap-studio.exe`) 를 실행합니다.
2. 상단에서 프로젝트를 고르고 사용할 에이전트(`Claude Code`, `Antigravity` 등)를 선택합니다.
3. 좌측 **기본 정보 · 사진·영상 · 배경음악** 탭에서 주제/목표 길이와 사진·유튜브 BGM을 넣습니다.
4. 우측 **AI 영상 제작 도우미**에서 체크박스로 옵션을 고른 뒤 **처음부터 끝까지 자동 제작**을 누르고, **장면 편집 & 사진표**에서 화면을 직접 클릭해 자막·레이아웃을 다듬고 저장합니다.

### CLI 모드 *(기존 워크플로우 완벽 호환)*
```powershell
.\bin\recap-core.exe gui                  # 로컬 GUI 서버 수동 실행
.\bin\recap-core.exe demo-assets          # 샘플 소재 생성
.\bin\recap-core.exe analyze-audio --sync-public
.\bin\recap-core.exe index-media
.\bin\recap-core.exe render --mode draft --out out\demo_recap.mp4
.\bin\recap-core.exe render --mode final --out out\final_recap.mp4 --nvenc
```

---

## 폴더 구조

```text
recap-studio/
├── bin/
│   ├── recap-studio.exe             # Windows 데스크톱 GUI 런처 (창 모드 + 커스텀 아이콘)
│   └── recap-core.exe               # 네이티브 멀티스레드 Rust 엔진 + GUI 백엔드
├── assets/                          # 앱 .ico 아이콘 & 설치 마법사 비트맵 (Nano Banana 3 기반)
├── gui/                             # Vanilla HTML/CSS/JS 스튜디오 UI (바이너리 내장)
├── rust-core/                       # Rust 소스 코드 (Cargo 프로젝트)
├── installer/                       # Windows NSIS v2.1.0 설치 마법사 스크립트
├── CLAUDE.md / AGENTS.md            # 에이전트 자동 로드 규칙
├── .claude/skills/ & .agents/skills/# /recap-maker 스킬
├── input/                           # brief.md, media/, bgm/
├── projects/                        # Premiere 스타일 독립 프로젝트 저장소
├── scripts/                         # setup_windows.ps1, GPU cutout.py, Python 폴백
├── video-engine/                    # Remotion 4.0 모션 그래픽 엔진
├── work/                            # audio_map.json, media_manifest.json, sheets/
└── out/                             # 기본 MP4 출력 폴더 (GUI에서 변경 가능)
```
