# Recap Studio (`recap-studio`) v2.6.0

사진·동영상·BGM과 브리프를 넣으면 **ArtCraft "Craft Anything" 스타일의 데스크톱 워크벤치 GUI**에서 설치된 코딩 에이전트(**Claude Code**, **Antigravity**, **Codex CLI**, **Gemini CLI**, 커스텀 CLI)를 선택해 감성 회고 영상을 자동 제작·시각 편집·렌더링할 수 있는 개인용 스튜디오입니다.

> **핵심 기능 100% 무료(외부 AI 비전/음성 API 키 불필요) + 네이티브 Rust & Remotion 4 유지**  
> 오디오 디코딩/STFT 비트 분석, EXIF·SIMD 리사이징·색감 무드 분석, 12종 템플릿 추천, **Rust 정적 TSX 린터 · FNV-1a 번들 캐싱 · 병렬 스틸 고속 검증**, 로컬 데스크톱 GUI HTTP/Range 스트리밍 서버까지 **네이티브 Rust 바이너리(`bin/recap-core.exe`, `bin/recap-studio.exe`)** 로 통합되었습니다.  
> *(탭 4 **AI 이미지 스튜디오** 및 장면 편집 캔버스에서 Antigravity Pro Google 로그인 시 **나노 바나나 3 / 네온 바나나 3 / 프리뷰**를 잠금 없이 자유 선택하고, Gemini API 키 또는 **OpenAI GPT Image** 도 선택할 수 있습니다.)*

---

## v2.6.0 신규 기능: 직관적인 진행 링/물결 · AI 영역 생성 & 스타일 변환 · AI 장면 레이아웃 · 세로 9:16 캔버스 · 음량 증폭

- **Windows 한국어 저장 경로 깨짐 완벽 수정 & 불필요한 감성 테마 제거**:
  - Windows 한국어 바탕화면 경로(`CP949` 깨짐 현상)를 Base64 UTF-8 전송으로 원천 해결하고, 영상에 혼동을 주던 기본 정보의 색감 테마 선택을 정리했습니다.
- **회전 링 · 물결 진행바 · 남은 예상 시간(ETA) & 쉬운 한국어 상태 표시**:
  - 우측 실행 패널의 복잡한 CMD 로그 대신 **회전 진행 링 · 물결 애니메이션 바 · 예상 남은 시간 · 단계 체크리스트**를 한눈에 표시하고, 상단 검증 배너도 쉬운 한국어로 안내합니다. *(세부 로그는 접이식 서랍에 보관)*
- **세로(9:16 / 4:5) 장면 편집 캔버스 풀사이즈 지원 & 동영상 현장음 증폭 (`0%–350%+`)**:
  - 쇼츠·릴스 세로 장면이 찌그러지지 않도록 전체 세로 높이를 확보(`🔍 세로 크게 보기` 지원)하고, 소리가 작은 동영상 클립 현장음을 최대 350%까지 키우고 배경음악 덕킹 비율까지 조절할 수 있습니다.
- **장면 캔버스 바운딩 박스 AI 이미지 생성 · 스타일 변환 · AI 프롬프트 장면 레이아웃**:
  - `✨ AI 영역 생성`으로 화면에 사각형을 그려 원하는 위치·크기에 바로 나노 바나나 / GPT 이미지를 생성·배치하고, 기존 사진 AI 스타일 변환 및 AI 프롬프트 맞춤 레이아웃 + 추천 사진 첨부를 지원합니다.

---

## 1. Windows 11 + RTX 3060 설치 및 업그레이드 방법

### 방법 A: 설치 마법사(`.exe`) 실행 *(v1.0/v2.x 위 덮어쓰기 업그레이드 안전 지원)*
1. Google Drive에서 **`RecapStudio-Setup-2.6.0.exe`** 를 내려받아 실행합니다. (관리자 권한 불필요)
2. 기존 버전이 `C:\Users\<사용자>\AppData\Local\RecapStudio` 에 설치되어 있더라도 **기존 `node_modules`, `.venv`, `projects`, `custom_templates`, `fonts`, `input/brief.md`, `input/media`, `input/bgm` 은 그대로 보존**되며 v2.6.0 엔진과 GUI 런처만 업데이트됩니다.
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
4. **템플릿 12종+AI** 탭에서 프리셋/비율을 고른 뒤 우측 **`AI에게 요청 실행`** 을 누르면 **720p 미리보기와 `장면 편집 & 사진표` 씬이 자동 생성**됩니다. 이후 폰트 업로드와 마우스 드래그, `✨ AI 영역 생성`, 동영상 음량 증폭으로 세밀하게 다듬고 1080p60으로 저장하세요.

### CLI 모드 *(기존 워크플로우 완벽 호환)*
```powershell
.\bin\recap-core.exe gui                  # 로컬 GUI 서버 수동 실행
.\bin\recap-core.exe demo-assets          # 샘플 소재 생성
.\bin\recap-core.exe analyze-audio --sync-public
.\bin\recap-core.exe index-media
.\bin\recap-core.exe verify --typecheck --stills 3   # Lint+TSC+번들캐시+스틸 고속 검증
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
├── custom_templates/                # 레벨 3 AI 커스텀 템플릿 보관함 (preview.jpg, manifest, tsx)
├── gui/                             # Vanilla HTML/CSS/JS 스튜디오 UI + 12종 미리보기 (바이너리 내장)
├── rust-core/                       # Rust 소스 코드 (custom_templates, verify, render 번들 캐시 포함)
├── installer/                       # Windows NSIS v2.6.0 설치 마법사 스크립트
├── CLAUDE.md / AGENTS.md            # 에이전트 자동 로드 규칙
├── .claude/skills/ & .agents/skills/# /recap-maker 스킬
├── input/                           # brief.md, media/, bgm/
├── projects/                        # Premiere 스타일 독립 프로젝트 저장소
├── scripts/                         # setup_windows.ps1, GPU cutout.py, Python 폴백
├── video-engine/                    # Remotion 4.0 엔진 (src/components/custom/ 포함)
├── work/                            # audio_map.json, media_manifest.json, remotion-bundle/, verify/
└── out/                             # 기본 MP4 출력 폴더 (GUI에서 변경 가능)
```
