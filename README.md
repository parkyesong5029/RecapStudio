# Recap Studio (`recap-studio`) v2.3.0

사진·동영상·BGM과 브리프를 넣으면 **ArtCraft "Craft Anything" 스타일의 데스크톱 워크벤치 GUI**에서 설치된 코딩 에이전트(**Claude Code**, **Antigravity**, **Codex CLI**, **Gemini CLI**, 커스텀 CLI)를 선택해 감성 회고 영상을 자동 제작·시각 편집·렌더링할 수 있는 개인용 스튜디오입니다.

> **핵심 기능 100% 무료(외부 AI 비전/음성 API 키 불필요) + 네이티브 Rust & Remotion 4 유지**  
> 오디오 디코딩/STFT 비트 분석, EXIF·SIMD 리사이징·색감 무드 분석, 12종 템플릿 추천, 스키마 검증, 로컬 데스크톱 GUI HTTP/Range 스트리밍 서버까지 **네이티브 Rust 바이너리(`bin/recap-core.exe`, `bin/recap-studio.exe`)** 로 통합되었습니다.  
> *(탭 4 **나노 바나나 3 스튜디오**에서는 Antigravity Pro 이상 Google 로그인 연동 또는 Gemini API 키로 공식 `gemini-nano-banana-3` 투명 PNG/2K·4K 이미지 생성을 지원합니다.)*

---

## v2.3.0 신규 기능: 나노 바나나 3 템플릿 미리보기 + 템플릿별 4종 비율 선택 + 장면 글씨체 변경

- **나노 바나나 3 고화질 템플릿 미리보기 12종 (`템플릿 12종` 탭)**:
  - 추상 컬러 바 대신 12개 템플릿의 실제 무드/프레임/색감을 한눈에 확인할 수 있는 **나노 바나나 3 미리보기 이미지(`🔍 크게` 확대 지원)** 를 카드·Top 3 AI 추천·좌측 요약에 적용
- **템플릿별 개별 비율 선택(`16:9` / `9:16` / `4:5` / `1:1`) & `9:16` 고정 버그 수정**:
  - 각 템플릿 카드 안에서 **`16:9`** (PC·유튜브 가로), **`9:16`** (쇼츠·릴스 세로), **`4:5`** (인스타 피드), **`1:1`** (정방형) 비율을 개별로 선택·적용할 수 있으며 브리프 저장 시 비율이 `9:16`으로 되돌아가지 않도록 파서 교정
- **장면 & 자막 글씨체(폰트) 선택기 (`장면 편집 & 사진표` 탭)**:
  - **9종 감성 서체 프리셋**(`기본 테마 서체`, `고운 바탕`, `고운 돋움`, `나눔 손글씨 펜`, `개구쟁이 손글씨`, `본고딕`, `검은고딕`, `주아체`, `송명체`)으로 제목·장면·자막 서체를 실시간 미리보기와 Remotion 렌더링에 동시 반영하고 **전체 장면에 적용** 1클릭 일괄 동기화 지원
- **유튜브 레퍼런스 12종 템플릿 & AI 추천 & v2.1.1 안정화 기반 유지**:
  - `감성 엽서 편지`, `시네마틱 여행 필름(레터박스)`, `빈티지 35mm·슈퍼8 필름`, `릴스·쇼츠 비트 컷`, `트래블 매거진 화보`, `손글씨 여행 다이어리`, `수련회·찬양 은혜`, `청량 여름 바다`, `시티 팝 & 야경`, `미니멀 갤러리 룩북`, `파스텔 대칭 동화`, `다이나믹 하이라이트 릴` 지원
  - Windows `claude`/`agy` 직통 호출, 유튜브(`yt-dlp`) 다중 BGM 순서 지정, Premiere 스타일 프로젝트 전환, 720p 초고속 드래프트·RTX NVENC 지원

---

## 1. Windows 11 + RTX 3060 설치 및 업그레이드 방법

### 방법 A: 설치 마법사(`.exe`) 실행 *(v1.0/v2.0/v2.1.x/v2.2.0 위 덮어쓰기 업그레이드 안전 지원)*
1. Google Drive에서 **`RecapStudio-Setup-2.3.0.exe`** 를 내려받아 실행합니다. (관리자 권한 불필요)
2. 기존 버전이 `C:\Users\<사용자>\AppData\Local\RecapStudio` 에 설치되어 있더라도 **기존 `node_modules`, `.venv`, `projects`, `input/brief.md`, `input/media`, `input/bgm` 은 그대로 보존**되며 v2.3.0 엔진과 GUI 런처만 업데이트됩니다.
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
4. **템플릿 12종** 탭에서 나노 바나나 3 미리보기로 스타일과 템플릿별 비율(`16:9` / `9:16` / `4:5` / `1:1`)을 고르고, **장면 편집 & 사진표**에서 화면을 직접 클릭해 자막·글씨체(폰트)·레이아웃을 다듬고 저장합니다.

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
├── gui/                             # Vanilla HTML/CSS/JS 스튜디오 UI + 12종 미리보기 (바이너리 내장)
├── rust-core/                       # Rust 소스 코드 (Cargo 프로젝트)
├── installer/                       # Windows NSIS v2.3.0 설치 마법사 스크립트
├── CLAUDE.md / AGENTS.md            # 에이전트 자동 로드 규칙
├── .claude/skills/ & .agents/skills/# /recap-maker 스킬
├── input/                           # brief.md, media/, bgm/
├── projects/                        # Premiere 스타일 독립 프로젝트 저장소
├── scripts/                         # setup_windows.ps1, GPU cutout.py, Python 폴백
├── video-engine/                    # Remotion 4.0 모션 그래픽 엔진
├── work/                            # audio_map.json, media_manifest.json, sheets/
└── out/                             # 기본 MP4 출력 폴더 (GUI에서 변경 가능)
```
