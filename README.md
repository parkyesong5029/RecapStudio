# Recap Studio (`recap-studio`)

사진·동영상·BGM과 주제(브리프)를 넣으면, 로컬 PC의 **Claude Code** 또는 **Antigravity** 에이전트가 **초고속 네이티브 Rust 엔진(`recap-core`)**과 Remotion 4 모션 그래픽 엔진을 조합해 감성 회고 영상을 자동 제작·수정해 주는 개인용 스튜디오입니다.

> **외부 AI 비전/음성 API 키 불필요 + Python 없이도 핵심 파이프라인 동작**  
> 오디오 디코딩/STFT 비트 분석, EXIF·SIMD 리사이징·Contact Sheet 생성, 스키마 검증, 병렬 렌더링 오케스트레이션이 모두 **단일 네이티브 Rust 바이너리(`bin/recap-core.exe`)** 로 통합되었습니다.

---

## 주요 특징

- **네이티브 Rust 초고속 전처리 (`rust-core` → `recap-core.exe`)**:
  - `symphonia` + `rustfft`: MP3/WAV/M4A/FLAC/OGG 디코딩, STFT 스펙트럼 플럭스 기반 BPM·비트·구간 자동 추출
  - `rayon` + `fast_image_resize` SIMD: 수십~수백 장 사진 EXIF 회전·Lanczos3 리사이즈·초점 계산·4×3 Contact Sheet를 멀티코어 병렬 처리
  - `<2ms` 네이티브 `timeline.json` 검증 및 최적화 렌더 오케스트레이션 (`--scale=0.6666666666666666` 드래프트 스케일링, 자동 `--concurrency`, RTX 3060 ANGLE/NVENC)
- **감성 모션 그래픽 팩 (Remotion 4.0)**: `single`, `split`, `postcard`, `polaroid-stack`, `cutout-hero`, `notebook-outro` 6종 씬 + `wave`/`diagonal`/`color-bars`/`light-leak` 전환 + 종이비행기·별자리·집중선·파티클 오버레이
- **4가지 테마 프리셋**: `blue-letter`, `warm-retreat`, `sunny-travel`, `autumn-memory`

---

## 1. Windows 11 + RTX 3060 설치 방법

### 방법 A: 설치 마법사(`.exe`) 실행 *(가장 쉬움)*
1. Release 또는 Google Drive에서 **`RecapStudio-Setup-1.0.0.exe`** 를 내려받아 실행합니다. (관리자 권한 불필요)
2. 사전 필수 프로그램:
   - **Node.js 20+** ([nodejs.org](https://nodejs.org/))
   - **FFmpeg** (`winget install Gyan.FFmpeg` — 동영상/HEIC 및 RTX NVENC용)
3. 설치 마법사 마지막 단계에서 **`setup_windows.ps1` 실행** 을 체크하면 Remotion 의존성 설치가 자동 완료됩니다. (인물 누끼 `cutout.py` 나 Whisper 가사 추출이 필요할 때만 선택적으로 Python 설치를 물어봅니다.)

### 방법 B: Git 저장소 클론
```powershell
git clone https://github.com/parkyesong5029/recap-studio.git
cd recap-studio
Set-ExecutionPolicy -Scope Process Bypass
.\scripts\setup_windows.ps1
```

---

## 2. 사용 방법 (Claude Code / Antigravity 공통)

1. `input\media\` 에 여행·교회 행사 사진과 동영상을 넣습니다.
2. `input\bgm\` 에 BGM(MP3/WAV/M4A 등) 1곡을 넣습니다. (`.lrc` 가사 파일이 있으면 자동 인식)
3. `input\brief.md` 에 주제, 타이틀, 날짜, 테마 프리셋(`warm-retreat` 등)을 적습니다.
4. `recap-studio` 폴더에서 Claude Code(`claude`) 또는 Antigravity(`agy`) 를 열고 입력합니다:
   ```text
   /recap-maker input 폴더의 소재와 brief.md를 바탕으로 회고 영상을 만들어줘.
   ```

---

## 3. 데모 영상 바로 테스트해 보기

```powershell
.\bin\recap-core.exe demo-assets
.\bin\recap-core.exe analyze-audio --sync-public
.\bin\recap-core.exe index-media
.\bin\recap-core.exe render --mode draft --out out\demo_recap.mp4
```

- 실시간 프리뷰: `.\bin\recap-core.exe render --mode studio`
- 최종 1080p60 (RTX 3060 NVENC): `.\bin\recap-core.exe render --mode final --out out\final_recap.mp4 --nvenc`

---

## 폴더 구조

```text
recap-studio/
├── bin/recap-core.exe               # 네이티브 멀티스레드 Rust 엔진
├── rust-core/                       # Rust 소스 코드 (Cargo 프로젝트)
├── installer/                       # Windows NSIS 설치 마법사 스크립트
├── CLAUDE.md / AGENTS.md            # 에이전트 자동 로드 규칙
├── .claude/skills/ & .agents/skills/# /recap-maker 스킬
├── input/                           # brief.md, media/, bgm/
├── scripts/                         # setup_windows.ps1, GPU cutout.py, Python 폴백
├── video-engine/                    # Remotion 4.0 모션 그래픽 엔진
├── work/                            # audio_map.json, media_manifest.json, sheets/
└── out/                             # 렌더링된 MP4 출력
```
