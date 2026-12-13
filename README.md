# Recap Studio (`recap-studio`) v2.4.0

사진·동영상·BGM과 브리프를 넣으면 **ArtCraft "Craft Anything" 스타일의 데스크톱 워크벤치 GUI**에서 설치된 코딩 에이전트(**Claude Code**, **Antigravity**, **Codex CLI**, **Gemini CLI**, 커스텀 CLI)를 선택해 감성 회고 영상을 자동 제작·시각 편집·렌더링할 수 있는 개인용 스튜디오입니다.

> **핵심 기능 100% 무료(외부 AI 비전/음성 API 키 불필요) + 네이티브 Rust & Remotion 4 유지**  
> 오디오 디코딩/STFT 비트 분석, EXIF·SIMD 리사이징·색감 무드 분석, 12종 템플릿 추천, **Rust 정적 TSX 린터 · FNV-1a 번들 캐싱 · 병렬 스틸 고속 검증**, 로컬 데스크톱 GUI HTTP/Range 스트리밍 서버까지 **네이티브 Rust 바이너리(`bin/recap-core.exe`, `bin/recap-studio.exe`)** 로 통합되었습니다.  
> *(탭 4 **AI 이미지 스튜디오**에서는 Antigravity Pro Google 로그인 시 **나노 바나나 3 / 네온 바나나 3 / 프리뷰**를 잠금 없이 자유 선택하고, Gemini API 키 또는 **OpenAI GPT Image** 도 선택할 수 있습니다.)*

---

## v2.4.0 신규 기능: 레벨 3 AI 자율 커스텀 템플릿 + 이미지 모델 확대 + Google 로그인 수정 + Rust 고속 검증

- **레벨 3 AI 자율 커스텀 템플릿 창작 (`템플릿 12종+AI` 탭 → `✨ 내 커스텀`)**:
  - 기존 12종 프리셋만 고르는 대신, 주제·사진·BGM 분위기와 사용자 프롬프트를 AI가 분석해 **`video-engine/src/components/custom/<slug>.tsx` 전용 Remotion 씬**, **`customPalette` 색상 조색**, **맞춤 투명 아트워크 PNG**까지 자율 제작·검증하고 `custom_templates/<slug>/` 보관함에 저장(16:9 / 9:16 / 4:5 / 1:1 4종 비율 전환 지원)
- **AI 이미지 스튜디오 업그레이드 (나노 바나나 3 프리뷰 복구 · 모델 잠금 해제 · GPT Image 추가)**:
  - Antigravity Pro Google 로그인 모드에서도 모델 드롭다운(`gemini-nano-banana-3`, `gemini-neon-banana-3`, `gemini-3.1-flash-image-preview` **프리뷰**, `gemini-3-pro-image`, `gemini-nano-banana-2.1`, `gemini-2.5-flash-image`)을 제한 없이 선택 가능
  - **`GPT Image (OpenAI)`** 탭 신설 (`gpt-image-2.5-sunburst`, `gpt-image-2.5-flare`, `gpt-image-1.5`, `gpt-image-1`, `gpt-image-1-mini` + 자동 폴백 & 투명 PNG 배경)
- **Google 계정 로그인 Windows CMD 즉시 종료 버그 수정**:
  - `agy acp --login` 및 창 유지(`cmd /K` + `pause`) ASCII 배치 래퍼를 적용해 Windows에서 로그인 터미널이 뜨자마자 닫히던 현상을 해결하고 `.gemini` / `.antigravity` 인증 상태 감지를 보강
- **검증 병목 Rust 네이티브 최적화 (`⚡ 고속 Rust 검증` / `recap-core verify`)**:
  - 병렬 Rayon TSX 정적 린터 + `registry.generated.ts` 자동 동기화(오류 TSX 자동 격리), `work/remotion-bundle/` FNV-1a 소스 해시 번들 캐시 & `<5ms` `public/` 증분 동기화, 직접 증분 `tsc`, 병렬 스틸 3장 렌더링 및 Rust 픽셀 휘도/무결성 검사 구현

---

## 1. Windows 11 + RTX 3060 설치 및 업그레이드 방법

### 방법 A: 설치 마법사(`.exe`) 실행 *(v1.0/v2.x 위 덮어쓰기 업그레이드 안전 지원)*
1. Google Drive에서 **`RecapStudio-Setup-2.4.0.exe`** 를 내려받아 실행합니다. (관리자 권한 불필요)
2. 기존 버전이 `C:\Users\<사용자>\AppData\Local\RecapStudio` 에 설치되어 있더라도 **기존 `node_modules`, `.venv`, `projects`, `custom_templates`, `input/brief.md`, `input/media`, `input/bgm` 은 그대로 보존**되며 v2.4.0 엔진과 GUI 런처만 업데이트됩니다.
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
4. **템플릿 12종+AI** 탭에서 나노 바나나 3 미리보기로 프리셋과 비율을 고르거나 **레벨 3 AI 자율 창작**으로 나만의 템플릿을 만들고, **장면 편집 & 사진표**에서 **⚡ 고속 Rust 검증** 후 렌더링합니다.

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
├── installer/                       # Windows NSIS v2.4.0 설치 마법사 스크립트
├── CLAUDE.md / AGENTS.md            # 에이전트 자동 로드 규칙
├── .claude/skills/ & .agents/skills/# /recap-maker 스킬
├── input/                           # brief.md, media/, bgm/
├── projects/                        # Premiere 스타일 독립 프로젝트 저장소
├── scripts/                         # setup_windows.ps1, GPU cutout.py, Python 폴백
├── video-engine/                    # Remotion 4.0 엔진 (src/components/custom/ 포함)
├── work/                            # audio_map.json, media_manifest.json, remotion-bundle/, verify/
└── out/                             # 기본 MP4 출력 폴더 (GUI에서 변경 가능)
```
