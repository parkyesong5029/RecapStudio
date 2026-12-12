# Recap Studio — Agent Project Rules (Claude Code & Antigravity)

이 워크스페이스는 **여행 및 교회 행사 감성 회고 영상(Recap Video)** 자동화 스튜디오입니다.
에이전트(Claude Code / Antigravity)는 초고속 네이티브 Rust 엔진(`bin/recap-core` / `bin/recap-core.exe`)과 Remotion 모션 그래픽 엔진(`video-engine/`)을 조합해 영상을 설계·수정·렌더링합니다.

---

## 1. 핵심 실행 엔진 (`recap-core` & Desktop Studio `recap-studio`) v2.1.1

Windows 11에서는 `.\bin\recap-studio.exe` (Craft Anything 스타일 데스크톱 GUI 런처) 및 `.\bin\recap-core.exe`, Linux/macOS에서는 `./bin/recap-core` 를 기본 사용합니다. (Python 스크립트 `scripts/*.py` 역시 `bin/recap-core` 가 있으면 자동으로 Rust 바이너리에 위임합니다.)

- `recap-core gui [--port 3456]`: 로컬 Rust HTTP + Byte-Range 스트리밍 스튜디오 웹 UI (`gui/` 내장) 실행 — 에이전트(`claude`, `agy`, `codex`, `gemini`) 직접 선택 (`work/.agent_prompt.md` + 단일 ASCII 트리거 및 `auto-timeline` 자동 폴백), Premiere 스타일 프로젝트 전환(`projects/`), 유튜브(`yt-dlp`) 다중 BGM 순서 지정, WYSIWYG 단일 씬 편집, 출력 폴더 지정, `agy login` 기반 공식 나노 바나나 3(`gemini-nano-banana-3`) 지원
- `recap-core auto-timeline [--force] [--target-sec SEC]`: `work/media_manifest.json`, `work/audio_map.json`, `input/brief.md` 를 기반으로 스키마 검증을 통과하는 초기 `timeline.json` 자동 생성
- `recap-core analyze-audio --sync-public`: 다중 BGM 플레이리스트 지원 MP3/WAV/M4A/FLAC/OGG 디코딩 + STFT FFT 비트·에너지·구간 분석 + `timeline.bgmTracks` 자동 동기화
- `recap-core index-media`: 멀티스레드(Rayon) + SIMD(Lanczos3) 이미지 리사이즈, EXIF 정렬, 동영상 키프레임 추출, 4×3 Contact Sheet 생성
- `recap-core validate`: `<2ms` 만에 `timeline.json` 스키마(`bgmTracks`, `photoLayout` 포함)와 모든 에셋 파일 존재 여부 검증
- `recap-core render --mode draft|final|still|studio`: Windows에서도 `npx.cmd` 대신 `node` + `@remotion/cli/remotion-cli.js` 직접 실행 및 ANGLE 폴백 지원, `--scale=0.6666666666666666` 기반 720p 초고속 드래프트, RTX GPU 가속(`--nvenc`)

> **로컬 GPU AI 옵션 (Python)**: 인물 누끼(`scripts/cutout.py`) 또는 Whisper 가사 추출(`--transcribe`)이 필요할 때만 Python `.venv` 를 사용합니다.

---

## 2. 폴더 구조 및 데이터 계약 (Folder Contract)

1. `input/brief.md`: 주제, 타이틀, 날짜/장소, 테마 프리셋, 목표 영상 길이(`targetDurationSec` — BGM보다 짧게 설정 가능), 현장음 처리(`audioMode`), 자막 문구, 필수 포함 장면.
2. `input/media/`: 사용자가 넣은 원본 사진(`.jpg`, `.png`, `.webp`, `.heic`) 및 동영상(`.mp4`, `.mov`, `.mkv`, `.webm`).
3. `input/bgm/`: 배경음악(`.mp3`, `.wav`, `.m4a`, `.flac`, `.ogg`, 유튜브 `yt-dlp` 추출곡 포함) 및 선택적 가사 파일(`.lrc`).
4. `projects/`: Premiere 스타일 멀티 프로젝트 작업공간 보관 폴더.
5. `work/` *(자동 생성)*:
   - `work/audio_map.json`: BPM, 비트 타임스탬프(`beatsSec`), 4비트 마디(`downbeatsSec`), `tracks` 목록, 곡 구간(`intro`/`verse`/`pre-chorus`/`chorus`/`bridge`/`outro`).
   - `work/media_manifest.json`: EXIF 시간순 정렬, `dayIndex`(`Day 1`, `Day 2`...), 초점(`focusX`, `focusY`), 해상도/길이 정보.
   - `work/sheets/sheet_*.jpg`: 4×3 라벨링된 연락처 시트(Contact Sheet). 에이전트는 이 이미지를 직접 읽어 장면을 이해합니다(외부 비전 API 키 불필요).
6. `video-engine/public/`: Remotion `staticFile()`이 직접 접근하는 정규화된 에셋 (`media/`, `cutouts/`, `bgm/`).
7. `video-engine/src/data/timeline.json`: **최종 영상 설계도**. 다중 사진 씬(`postcard`, `polaroid-stack`, `notebook-outro`)은 기본적으로 겹치지 않는 `photoLayout: "spread"` 로 배치하며 `recap-core validate` 를 반드시 통과해야 합니다.
8. `out/`: 기본 렌더링 MP4 출력 폴더 (GUI 저장 바에서 변경 가능).

---

## 3. 4가지 테마 프리셋 (`theme`)

| 테마 ID | 추천 장르 | 색감 및 무드 |
| :--- | :--- | :--- |
| `blue-letter` | 감성 편지·졸업·이별·청춘 매드무비 (레퍼런스 영상 스타일) | 크림(`#FAF7F0`), 로열 코발트(`#1B49C8`), 스카이블루(`#7CC8F8`), 코랄(`#FF7A5C`), 딥 네이비(`#162C5B`) |
| `warm-retreat` | 교회 수련회·예배·찬양·공동체 나눔 회고 | 웜 리넨(`#FBF6EE`), 테라코타 골드(`#D9822B`), 세이지 올리브(`#5C8D76`), 딥 에스프레소 네이비(`#2B3548`) |
| `sunny-travel` | 여름 여행·바다·캠핑·액티비티 브이로그 | 크리스프 아이보리(`#FAF9F5`), 오션 틸(`#1C7ED6`), 터콰이즈(`#4ECDC4`), 선셋 피치(`#FF8E72`), 딥 씨(`#153250`) |
| `autumn-memory` | 가을/겨울 여행·감사절·연말 회고·빈티지 필름 | 빈티지 페이퍼(`#F7F1E5`), 번트 시에나(`#C65D3B`), 앰버 골드(`#E2A84B`), 포레스트 차콜(`#2E3830`) |

---

## 4. Remotion 엄격 코딩 규칙 (Strict Coding Rules)

- **모든 애니메이션은 `useCurrentFrame()` 기반**: `interpolate()`, `spring()` 등 프레임 기반 보간만 사용합니다.
- **CSS `@keyframes`, CSS `transition`, Tailwind `animate-*` 금지**: 헤드리스 브라우저 프레임 캡처 시 프레임 싱크가 어긋나거나 깜빡임이 발생합니다.
- **`Math.random()` 금지**: Remotion의 `random(seed)` 를 사용해 결정론적으로 계산해야 합니다.
- **에셋 경로는 반드시 `staticFile()` 사용**, **동영상 태그는 `<OffthreadVideo>` 사용**.

---

## 5. 회고 영상 편집 연출 원칙 (Editorial Principles)

1. **시간순 서사 & Day 그룹핑**: `media_manifest.json`의 `dayIndex`와 촬영 시각을 따라 기승전결을 구성하세요.
2. **음악 구간과 비트에 맞춘 컷 설계**: `intro`/`verse`(느린 컷 + 감성 자막) → `chorus`(빠른 비트 컷 + `burst-lines` + `wave`/`diagonal` 전환) → `bridge`/`밤` (`constellation` / `bokeh` / `cutout-hero`) → `outro`(`notebook-outro`).
3. **인물 얼굴 보호 (`focusX`, `focusY`)**: `media_manifest.json`의 `focusX`, `focusY`를 그대로 복사하세요.
4. **세로 9:16 미디어 대응**: `portraitMode: "blur-fill"` 또는 `"polaroid"`, 혹은 `split`/`postcard`/`polaroid-stack` 씬에 배치하세요.
5. **현장음 살리기 (`duckBgm`)**: 찬양 합창/웃음 클립에는 `volume: 0.75, duckBgm: true` 를 설정하세요.
6. **한국어 자막 가독성**: 한 컷당 1~2줄(20자 내외)로 작성하고 반드시 `--mode still`로 확인하세요.
