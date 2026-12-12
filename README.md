# Recap Studio (`recap-studio`) v2.1.1

사진·동영상·BGM과 브리프를 넣으면 **ArtCraft "Craft Anything" 스타일의 데스크톱 워크벤치 GUI**에서 설치된 코딩 에이전트(**Claude Code**, **Antigravity**, **Codex CLI**, **Gemini CLI**, 커스텀 CLI)를 선택해 감성 회고 영상을 자동 제작·시각 편집·렌더링할 수 있는 개인용 스튜디오입니다.

> **핵심 기능 100% 무료(외부 AI 비전/음성 API 키 불필요) + 네이티브 Rust & Remotion 4 유지**  
> 오디오 디코딩/STFT 비트 분석, EXIF·SIMD 리사이징·Contact Sheet, 스키마 검증, 로컬 데스크톱 GUI HTTP/Range 스트리밍 서버까지 **네이티브 Rust 바이너리(`bin/recap-core.exe`, `bin/recap-studio.exe`)** 로 통합되었습니다.  
> *(탭 3 **나노 바나나 3 스튜디오**에서는 Antigravity Pro 이상 Google 로그인 연동 또는 Gemini API 키로 공식 `gemini-nano-banana-3` 투명 PNG/2K·4K 이미지 생성을 지원합니다.)*

---

## v2.1.1 안정화 패치 및 v2.1 주요 기능

- **Windows 에이전트(`Claude Code` · `Antigravity agy`) 실행 안정화 & 자동 복구 (`v2.1.1`)**:
  - Windows `cmd.exe /C`의 줄바꿈·한글 인자 잘림을 방지하기 위해 편집 지침을 UTF-8 `work/.agent_prompt.md` 파일로 저장하고 단일 ASCII 트리거만 전달하며, `claude.cmd`는 가능 시 `node.exe + cli.js`로 직접 실행하고 `agy`는 Electron 창 런처(`antigravity`)와 분리해 헤드리스 CLI(`agy -p`)로 정확히 호출합니다.
  - AI 에이전트가 유효한 `timeline.json`을 저장하지 못하고 종료하더라도 내장 **Rust `auto-timeline` 생성 엔진**이 사진·BGM 분석 결과로 기본 스토리보드를 자동 구성해 `4/5 검증`·`5/5 720p 미리보기`가 중단되지 않습니다.
- **다중 소스·다중 트랙 BGM & 유튜브(`yt-dlp`) 연동**:
  - 직접 음악 파일 업로드, 유튜브 링크 붙여넣기 추출, 앱 내 유튜브 검색·클릭 선택, 1클릭 `yt-dlp` 설치 배너 제공
  - 다중 트랙 체크박스 선택 및 재생 순서(`▲`/`▼`) 지정 → Remotion `bgmTracks` 크로스페이드 자동 연결
- **WYSIWYG 단일 씬 스토리보드 & 겹침 해소(`spread`) 배치**:
  - 전체 씬 스크롤 대신 **16:9 단일 씬 화면 미리보기 + 클릭 자막/제목 직접 수정 팝오버 + 화살표(`◀`/`▶`)·번호 점프 + 우측 속성 인스펙터** 제공
  - 엽서(`postcard`), 폴라로이드(`polaroid-stack`), 엔딩 노트(`notebook-outro`)에서 여러 장 사진이 겹쳐 잘리지 않도록 기본 **`spread` 배치**와 사진별 위치/크기/기울기/교체·추가·삭제 슬라이더 제공
- **Premiere Pro 스타일 프로젝트 관리 & 일괄 삭제**:
  - 상단 프로젝트 전환 모달(`projects/`)로 행사/여행별 독립 작업공간 생성·전환·이름 변경·삭제, 사진/BGM 체크박스 선택 삭제 및 **모두 비우기** 지원
- **커스텀 목표 영상 길이 & 저장 위치 설정**:
  - BGM보다 짧은 원하는 영상 길이(`30초`, `1분`, `1분 30초`, `2분`, `3분` 등) 지정 및 비례 리스케일(`목표 길이 맞춤`), 출력 폴더 직접 선택(`FolderBrowserDialog`)·파일명 지정 지원
- **쉬운 일반인용 한글 UI & Windows 720p 드래프트 수정**:
  - 전문 개발 용어 대신 직관적인 체크박스·선택 메뉴로 전면 개선하고, Windows `npx.cmd` quoting/ANGLE 오류를 제거해 `node.exe` + `remotion-cli.js` 직접 실행으로 720p/1080p 렌더링 안정화
- **Antigravity Pro+ Google 로그인 & 공식 나노 바나나 3 (`gemini-nano-banana-3`)**:
  - `agy login` 연동으로 API 키 없이 공식 나노 바나나 3 / 네온 바나나 3 사용 가능 (및 BYOK `2K/4K`, 투명 배경 PNG 지원)

---

## 1. Windows 11 + RTX 3060 설치 및 업그레이드 방법

### 방법 A: 설치 마법사(`.exe`) 실행 *(v1.0/v2.0/v2.1.0 위 덮어쓰기 업그레이드 안전 지원)*
1. Google Drive에서 **`RecapStudio-Setup-2.1.1.exe`** 를 내려받아 실행합니다. (관리자 권한 불필요)
2. 기존 버전이 `C:\Users\<사용자>\AppData\Local\RecapStudio` 에 설치되어 있더라도 **기존 `node_modules`, `.venv`, `projects`, `input/brief.md`, `input/media`, `input/bgm` 은 그대로 보존**되며 v2.1.1 엔진과 GUI 런처만 업데이트됩니다.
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
