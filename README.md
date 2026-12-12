# Recap Studio (`recap-studio`) v2.0

사진·동영상·BGM과 브리프를 넣으면 **ArtCraft "Craft Anything" 스타일의 데스크톱 워크벤치 GUI**에서 설치된 코딩 에이전트(**Claude Code**, **Antigravity**, **Codex CLI**, **Gemini CLI**, 커스텀 CLI)를 선택해 감성 회고 영상을 자동 제작·수정·렌더링할 수 있는 개인용 스튜디오입니다.

> **핵심 기능 100% 무료(외부 AI 비전/음성 API 키 불필요) + 네이티브 Rust & Remotion 4 유지**  
> 오디오 디코딩/STFT 비트 분석, EXIF·SIMD 리사이징·Contact Sheet, 스키마 검증, 로컬 데스크톱 GUI HTTP/Range 스트리밍 서버까지 **네이티브 Rust 바이너리(`bin/recap-core.exe`, `bin/recap-studio.exe`)** 로 통합되었습니다.  
> *(선택 기능으로 탭 3에서 **나노 바나나 3 이미지 스튜디오**를 통한 BYOK Gemini 이미지 생성도 지원합니다.)*

---

## v2.0.0 주요 업그레이드

- **Craft Anything 스타일 데스크톱 GUI (`recap-studio.exe`)**:
  - 검은 콘솔 창 없이 Microsoft Edge/Chrome standalone 앱 모드로 실행되며, 전용 커스텀 앱 아이콘(`assets/recap_studio.ico`) 적용
  - **상단 에이전트 선택기**: `Claude Code (claude)`, `Antigravity (agy)`, `Codex CLI (codex)`, `Gemini CLI (gemini)`, `Custom CLI` 설치 자동 감지 및 원클릭 전환
  - **좌측 입력 레일**: 4종 테마 프리셋 카드(`Blue Letter`, `Warm Retreat`, `Sunny Travel`, `Autumn Memory`)와 함께 `input/brief.md` 편집, 대용량 사진/동영상/BGM 드래그-앤-드롭 업로드, BGM 플레이어 & BPM/구간 시각화
  - **중앙 스테이지**: HTTP `206` 바이트 레인지 탐색을 지원하는 MP4 프리뷰 플레이어, `timeline.json` 씬 편집기 + `<1ms` Rust 검증, 컨택트 시트 라이트박스, 선택적 **나노 바나나 3 이미지 스튜디오**
  - **우측 에이전트 워크벤치**: 실시간 스트리밍 콘솔, 원클릭 전체 자동 제작, 감성 자막/비트 템포 퀵 칩, `중지(Stop)` 및 `외부 터미널` 열기

---

## 1. Windows 11 + RTX 3060 설치 및 업그레이드 방법

### 방법 A: 설치 마법사(`.exe`) 실행 *(v1.0.0 위 덮어쓰기 업그레이드 안전 지원)*
1. Google Drive에서 **`RecapStudio-Setup-2.0.0.exe`** 를 내려받아 실행합니다. (관리자 권한 불필요)
2. 기존 v1.0.0이 `C:\Users\<사용자>\AppData\Local\RecapStudio` 에 이미 설치되어 있더라도 **기존 `node_modules`, `.venv`, `input/brief.md`, `input/media`, `input/bgm` 은 그대로 보존**되며 v2.0.0 엔진과 GUI 런처만 깔끔하게 업데이트됩니다.
3. 최초 설치 시 사전 필수 프로그램:
   - **Node.js 20+** ([nodejs.org](https://nodejs.org/))
   - **FFmpeg** (`winget install Gyan.FFmpeg` — 동영상/HEIC 및 RTX NVENC용)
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
2. 상단 바에서 사용할 에이전트(`Claude Code`, `Antigravity` 등)를 선택합니다.
3. 좌측 **브리프 · 미디어 · BGM** 탭에 여행/교회 행사 자료를 입력·업로드합니다.
4. 우측 워크벤치에서 **✨ 원클릭 전체 자동 제작** 또는 프롬프트를 입력해 실행하면 분석 → AI 연출 → 검증 → 프리뷰가 자동 완료됩니다.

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
├── installer/                       # Windows NSIS v2.0.0 설치 마법사 스크립트
├── CLAUDE.md / AGENTS.md            # 에이전트 자동 로드 규칙
├── .claude/skills/ & .agents/skills/# /recap-maker 스킬
├── input/                           # brief.md, media/, bgm/
├── scripts/                         # setup_windows.ps1, GPU cutout.py, Python 폴백
├── video-engine/                    # Remotion 4.0 모션 그래픽 엔진
├── work/                            # audio_map.json, media_manifest.json, sheets/
└── out/                             # 렌더링된 MP4 출력
```
