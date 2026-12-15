# Recap Studio — Codex 인수인계 (v2.8.0)

ChatGPT 앱의 Codex에서 이어서 개발하기 위한 문서입니다. 먼저 이 문서를 읽고, 그다음 `AGENTS.md`(에이전트 규칙)와 `README.md`를 읽으세요.
작업 규칙은 `AGENTS.md`가 기준입니다. 이 문서는 구조, 빌드, 검증, 주의점을 정리합니다.

## 1. 한눈에 보기
- 제품: 여행·교회 행사 회고 영상을 자동으로 만드는 Windows 11 데스크톱 도구. 사용자 UI는 한국어.
- 구성 3개:
  1. **Rust 엔진/GUI 서버** (`rust-core/`): 미디어 분석, 타임라인 생성, 검증, 렌더 호출, 로컬 HTTP 서버(GUI 제공).
  2. **웹 GUI** (`gui/`): 바닐라 HTML/CSS/JS. Rust 바이너리에 `include_str!`로 내장됩니다. GUI를 고치면 **반드시 Rust를 다시 빌드**해야 반영됩니다.
  3. **영상 엔진** (`video-engine/`): Remotion(React/TypeScript). `timeline.json`을 받아 MP4로 렌더합니다.
- 배포 산출물: `RecapStudio-Setup-<ver>.exe`(NSIS 설치 마법사), `RecapStudio-<ver>-win64-portable.zip`. 완성본 v2.8.0은 구글 드라이브 `RecapStudio-v2.8.0` 폴더에 있습니다.

## 2. 폴더 지도
| 경로 | 역할 |
|---|---|
| `rust-core/src/main.rs` | CLI(clap). 서브명령: `gui`, `verify`, `validate`, `render`, `auto-timeline`, `index-media`, `analyze-audio`, `lint-custom`, `generate-image` 등 |
| `rust-core/src/server.rs` (약 7100줄) | HTTP 서버와 `/api/*` 라우트 전체, 작업(job) 실행, 에이전트 감지 |
| `rust-core/src/auto_timeline.rs` | 자동 타임라인(장면 배치, 템포, 반복 제한, 하드 컷) |
| `rust-core/src/validate.rs` | `timeline.json` 스키마·에셋 검증 |
| `rust-core/src/verify.rs` | 스틸 렌더 + 픽셀 휘도 검사 |
| `rust-core/src/render.rs` | Remotion 호출, 2-pass loudnorm + alimiter 후처리 |
| `rust-core/src/audio.rs`, `media.rs`, `contact_sheet.rs` | 비트 분석, EXIF·무드 분석, 콘택트 시트 |
| `rust-core/src/templates.rs`, `custom_templates.rs` | 내장 템플릿 12종, 사용자 커스텀 템플릿 |
| `rust-core/src/win_dialog.rs` | Win32 IFileOpenDialog 폴더 선택 |
| `rust-core/src/bin/recap_studio.rs` | 데스크톱 런처(`recap-studio.exe`) |
| `gui/index.html`, `styles.css`, `app.js` | 화면. 디자인 규칙은 `docs`/UI 지시서 참고(아래 §8) |
| `gui/help/` | 오프라인 도움말: `catalog.json`(버튼 ID), `content/*.md`(13개), `glossary.md`, `compiled.json`(생성물), `img/*.webp`(17장) |
| `video-engine/src/` | `RecapComposition.tsx`, `components/`, `schema/timeline.ts`(Zod), `themes/` |
| `scripts/` | 보조 스크립트. `build_help_bundle.py`, `help_lint.py`, `help_capture/`(Playwright 캡처), `setup_windows.ps1` |
| `installer/recap_studio.nsi` | NSIS 설치 스크립트 |
| `.claude/`, `.agents/` | recap-maker 스킬 |

데이터 계약(`input/`, `work/`, `projects/`, `out/`, `timeline.json` 필드)은 `AGENTS.md` 2장에 있습니다.

## 3. 개발 환경
- Rust (stable), Node.js 22, Python 3.12, ffmpeg/ffprobe.
- Windows exe를 Linux에서 만들 때: `rustup target add x86_64-pc-windows-gnu`, `mingw-w64`. 링커 설정은 `rust-core/.cargo/config.toml`에 이미 있습니다(정적 링크).
- 설치 파일: `makensis`.
- 영상 엔진 의존성: `cd video-engine && npm ci`.
- 도움말 캡처: `cd scripts/help_capture && npm ci` (Playwright).
- 소스 번들에는 `node_modules`, `target`, 빌드 산출물이 **들어 있지 않습니다**. 위 명령으로 다시 설치하세요.

## 4. 빌드·테스트 명령
```bash
# 테스트 (33개)
cd rust-core && cargo test

# Linux 개발 빌드 / 로컬 GUI 실행
cargo build --release
./target/release/recap-core gui --port 3456

# Windows exe 교차 빌드
cargo build --release --target x86_64-pc-windows-gnu --bin recap-core --bin recap-studio

# 타임라인 검증 / 전체 검증
recap-core validate
recap-core verify --typecheck --stills 3

# 도움말 번들 + 문장 검사
python3 scripts/build_help_bundle.py
python3 scripts/help_lint.py --check-images    # STE100 기준 통과해야 함

# 도움말 캡처 재현성
node scripts/help_capture/run.mjs --verify-determinism

# 설치 파일 (저장소 루트에서 실행해야 상대 경로가 맞음)
makensis installer/recap_studio.nsi
```

## 5. 패키징 규칙 (v2.8.0과 동일하게 맞추기)
1. `work/stage-win64/`에 다음을 모읍니다: `bin/`(exe 2개), `assets/`, `launch_recap_shell.bat`, `gui/` 전체, `video-engine/`(package.json, package-lock.json, tsconfig.json, remotion.config.ts, src/, 빈 `public/{media,bgm,cutouts,custom_assets,fonts}`), `scripts/`(`__pycache__`·`help_capture` 제외), `.claude/`, `.agents/`, `AGENTS.md`, `CLAUDE.md`, `README.md`, `input/brief.md`, 빈 폴더 `input/media`, `input/bgm`, `out`, `projects`, `custom_templates`.
2. `makensis installer/recap_studio.nsi` → `dist/RecapStudio-Setup-<ver>.exe`.
3. `cd work/stage-win64 && zip -qr ../../dist/RecapStudio-<ver>-win64-portable.zip .`
4. 버전은 `rust-core/Cargo.toml`, `Cargo.lock`, NSIS 스크립트, README, GUI에 있습니다. 올린 뒤 `rg '<이전버전>'`으로 남은 곳이 없는지 확인하세요.

## 6. 반드시 지킬 점
- **GUI 수정 후 Rust 재빌드 필수** (`include_str!`).
- 도움말: 버튼을 추가·삭제하면 `gui/help/catalog.json`과 `content/*.md`를 같이 고치고 `build_help_bundle.py` → `help_lint.py`를 통과시킵니다. 모든 버튼에 `help-id`, `title`, `aria-label`이 있어야 합니다.
- CSS 규칙: `linear-gradient` 금지, 글자 크기·둥근 모서리는 토큰(rem/변수) 사용, JS 인라인 style 금지. 감사 기준은 v2.8.0에서 모두 0건이었습니다.
- 도움말 캡처는 `RECAP_HELP_CAPTURE=1`일 때 경로를 `C:\RecapDemo`로 가립니다. 스크린샷에 Linux 홈 경로가 나오면 안 됩니다.
- README에 "완벽", "100%" 같은 과장 표현을 쓰지 않습니다.
- 숫자는 실제 출력에서 확인한 값만 보고합니다. Linux에서 확인한 것과 Windows 11에서만 확인되는 것을 구분해 적습니다.
- 환경 변수(테스트용): `RECAP_MOCK_AGENTS=demo`(에이전트 목록 모의), `RECAP_HELP_CAPTURE=1`(캡처 모드), `RECAP_INIT_DIR_B`(폴더 선택 초기 경로).
- 셸 명령은 약 10분 제한이 있으므로, 영상 렌더 여러 개는 나눠서 실행합니다.

## 7. v2.8.0에서 한 일 (현재 상태)
- 영상 품질: 2-pass loudnorm(약 -14 LUFS)과 alimiter, 반응형 자막(세로 360px에서도 읽힘), 사진·카드 반복 최대 2회, 세로 60초 기본 템포(비트에 맞춘 하드 컷), 밝은 효과 약화, 영상 구간 겹침 방지, 브리프 샘플 문구 누수 제거, EXIF 계절 경고.
- 폴더 선택: Win32 IFileOpenDialog(소유 창 HWND, 포커스 복구).
- 에이전트: Claude Code, Codex, Gemini, Antigravity의 설치·로그인 상태 감지와 설치 안내(`11-agents.md`).
- 오프라인 도움말: 도움말 서랍, 버튼 설명 모드(Inspector), 첫 안내 카드, 도움말 17장 이미지.
- 검증 결과(Linux): `cargo test` 33 통과, `help_lint` 2915/2915 문장 통과, 경고문 8/8, 캡처 재현성 차이 0.0717%.

## 8. 알려진 한계와 다음 후보
- **Windows 11 실기 미확인**: 폴더 선택 창 포커스, 에이전트 실제 설치·로그인, 설치 마법사. Linux VM에서는 확인할 수 없었습니다.
- 도움말 키 6개는 조건부 화면(커스텀 템플릿, 나노바나나 갤러리, 프로젝트 2개 이상, 유튜브 검색 결과, 코드 블록)에서만 나타나 자동 확인에서 빠졌습니다.
- Git 원격(`origin`)이 설정되어 있지 않습니다. 이 번들은 `git bundle`로 전체 이력을 포함합니다.
- 이전 UI 지시서와 수정 문서는 `docs/specs/`에 있습니다(`UI_REDESIGN_TASK.md`, `UI_FIX_2.7.1.md`, `HELP_GUIDE_AND_FOLDER_FIX.md`, `VIDEO_QUALITY_FIX.md`). 디자인 규칙과 보고 형식의 근거입니다.
- 후보 작업: `server.rs`(7100줄)와 `app.js`(6300줄) 모듈 분리, Windows CI(GitHub Actions) 추가, 렌더 시간 단축(번들 캐시·NVENC 경로 점검).

## 9. Codex에서 시작하는 방법
1. 번들을 풀고 `git clone recap-studio.bundle recap-studio` 로 이력을 복원하거나, 소스 zip을 풀어 사용합니다.
2. 프로젝트 루트를 Codex에 열면 `AGENTS.md`를 자동으로 읽습니다.
3. 첫 확인: `cd rust-core && cargo test` 가 33개 통과하는지 봅니다.
4. 작업 단위마다 커밋하고, 변경 후 §4의 해당 검증 명령을 실행하세요.
