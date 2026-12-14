---
name: recap-maker
description: 여행 및 교회 행사 사진/동영상/BGM과 브리프를 네이티브 Rust 엔진(recap-core)과 Remotion으로 초고속 분석·기획·렌더링·수정합니다.
---

# Recap Maker 워크플로우

이 스킬이 호출되면 아래 7단계를 순서대로 실행하여 `input/`의 소재를 완성도 높은 감성 회고 영상으로 제작합니다.
외부 LLM/비전 API 키는 전혀 필요하지 않으며, 오디오/미디어 전처리는 **네이티브 멀티스레드 Rust 엔진(`bin/recap-core`)**, 장면 시각 분석은 에이전트 본인의 이미지 읽기 도구로 수행합니다.

*(OS에 따라 Windows에서는 `.\bin\recap-core.exe`, Linux/macOS에서는 `./bin/recap-core` 를 실행하세요.)*

---

## Step 1: 입력 소재 확인 (`input/`)

1. `input/brief.md` 를 읽어 주제, 타이틀, 날짜/장소, 선택된 템플릿/테마 프리셋(12종: `blue-postcard`, `warm-worship`, `sunny-travel`, `autumn-memory`, `cinema-teal`, `super8-film`, `reels-beat-drop`, `editorial-magazine`, `city-vlogger`, `minimal-diary`, `pastel-wes`, `outdoor-adventure` + 구 프리셋 `blue-letter`/`warm-retreat` 호환), 화면 비율(`16:9` / `9:16` / `4:5` / `1:1`), 특별 문구, 강조 장면을 파악합니다. (`templateId`나 `aspectRatio`가 자동 추천이면 `recap-core auto-timeline` AI 분석 추천을 활용하세요.)
2. `input/media/` 와 `input/bgm/` 폴더에 실제 파일이 들어 있는지 확인합니다.
3. **반드시 필요한 정보(예: 미디어 파일 0개, BGM 0개, 영상 주제가 아예 비어 있음)가 없는 경우에만** 사용자에게 짧게 질문해 확인한 뒤 진행합니다.

---

## Step 2: BGM 초고속 음악 분석 (`recap-core analyze-audio`)

```bash
./bin/recap-core analyze-audio --sync-public
# Windows: .\bin\recap-core.exe analyze-audio --sync-public
```

- MP3/WAV/M4A/FLAC/OGG 디코딩과 STFT FFT 비트/구간 분석을 밀리초 단위로 완료하고 `work/audio_map.json` 및 `video-engine/public/bgm/` 을 생성합니다.
- `.lrc` 파일이 없고 보컬/내레이션 가사 타이밍까지 추출하려면 `--transcribe` 플래그를 추가합니다(로컬 `faster-whisper` GPU 실행).

---

## Step 3: 병렬 SIMD 사진·영상 인덱싱 (`recap-core index-media`)

```bash
./bin/recap-core index-media
# Windows: .\bin\recap-core.exe index-media
```

- EXIF 촬영 시각순 정렬(`Day 1`, `Day 2`...), SIMD Lanczos3 리사이징, 초점 좌표(`focusX`, `focusY`), 동영상 키프레임 추출 및 4×3 Contact Sheet(`work/sheets/sheet_*.jpg`) 생성을 병렬 처리합니다.

---

## Step 4: Contact Sheet 및 분석 데이터 직접 시각 확인

- **`work/sheets/sheet_*.jpg` 파일을 전부 이미지 읽기 도구(`Read` / `view_file`)로 직접 열어 시각적으로 확인**합니다.
- `work/audio_map.json` 과 `work/media_manifest.json` 을 함께 읽어 음악 구간과 미디어 시간 흐름을 매칭합니다.

---

## Step 5: 포인트 컷 인물 누끼 추출 (선택, 1~2컷 권장)

- 강렬한 포인트 씬(`cutout-hero`)을 넣고 싶은 인물/단체 사진이 있고 Python `.venv`가 설치되어 있다면:
  ```bash
  python scripts/cutout.py --id P05
  ```
- 생성된 `video-engine/public/cutouts/P05_cutout.png` 를 이미지 읽기 도구로 확인합니다.

---

## Step 6: 스토리보드 설계 & `timeline.json` (및 선택적 레벨 3 커스텀 TSX) 작성

`video-engine/src/schema/timeline.ts` 스키마에 정확히 맞는 `video-engine/src/data/timeline.json` 을 작성(`12종 템플릿 + 레벨 3 customTemplateId/customPalette`, `4종 화면 비율: 16:9 / 9:16 / 4:5 / 1:1`, `11종 씬 타입: single / split / postcard / polaroid-stack / cutout-hero / notebook-outro / film-strip / magazine-grid / kinetic-title / collage-grid / custom`, `7종 외곽 프레임`, `9종 기본 서체 + custom-font:<파일명>`, 사진/자막/제목 `offsetX`/`offsetY` 위치 조절)합니다.
v2.6.0 확장 필드도 적극 활용하세요:
- **동영상 현장음 증폭 & 덕킹**: 각 미디어 아이템(`media`, `leftMedia`, `rightMedia`, `bgMedia`, `photos[]`, `outroPhotos[]`)에 `volume` (`0`–`4.0`, 기본 `1.0` — 조용한 영상 클립 증폭 가능) 및 `bgmDuckLevel` (`0`–`1.0`, `duckBgm: true` 일 때 배경음악 감쇠 비율) 지원
- **씬 위 AI 스티커/이미지 오버레이 (`scene.imageOverlays`)**: 각 항목에 필수 `id` (고유 문자열), `src` (`media/...`, `cutouts/...`, `custom_assets/...`), `x`, `y`, `width`, `height`, 선택적 `fit` (`contain` | `cover`), `opacity`, `rotationDeg` 지정
- **파라메트릭 AI 맞춤 레이아웃 (`scene.customConfig.slots`)**: `"type": "custom"` 씬에 `customConfig: { background, frameStyle, slots: [{ x, y, w, h, rot, frame, role }] }` 와 짝지어 `photos[]`를 넣으면 비율(16:9 / 9:16 / 4:5 / 1:1)에 맞춰 다중 슬롯으로 렌더링됩니다.
6. **제목·문구 및 계절 일관성 규칙**:
   - `input/brief.md`의 **메인 타이틀(영문)**이 비어 있으면 임의의 영문 문구로 채우지 말고 영문 제목 줄을 생략하세요.
   - GUI 입력창 placeholder 예시 문구(`blue / summer memories` 등)를 절대 타임라인에 넣지 마세요.
   - `work/media_manifest.json`의 EXIF 촬영 월(`captureTime`) 계절(겨울 12~2월, 봄 3~5월, 여름 6~8월, 가을 9~11월)과 어긋나는 계절 단어(`summer`, `여름` 등)를 쓰지 마세요.
7. **사진·카드 반복 제한 규칙**:
   | 규칙 | 기준 | 위반 시 |
   |---|---|---|
   | 같은 원본 파일 사용 횟수 | 콜라주·폴라로이드·단일 장면 합쳐 **최대 2회** | 오류 (소재 수가 필요한 슬롯/2 미만일 때만 3회까지 경고 허용) |
   | 같은 원본 파일 재등장 간격 | 최소 **4장면** 떨어뜨리기 | 오류 |
   | 같은 동영상의 다른 구간 | 구간이 겹치지 않으면 1회 추가(총 3회) 허용 | 구간이 겹치면 오류 |
   | 같은 카드 문구 | 제목·카드·자막 텍스트가 같은 장면 **2개 이상 금지** | 오류 |
   | 같은 장면 유형 연속 | 같은 `scene type` 3회 연속 금지, 카드형(`postcard`·`notebook-outro`·`kinetic-title`·`magazine-grid`) 2회 연속 금지 | 경고 |
8. **길이와 템포 규칙**:
   - `9:16` / `4:5` 세로 영상의 기본 목표 길이는 **60초** (선택: 30 / 60 / 90초 / 음악 전체)로 두고, 음악이 3분을 넘으면 하이라이트(고에너지 섹션 `startFromSec`)를 우선 사용하세요.
   - 사진 장면 **2.0~3.5초**, 동영상 클립 **최대 6초**(현장음 강조 `duckBgm: true`만 최대 10초)로 템포를 유지하세요.
   - **하드 컷(`"transitionIn": "none"`)을 기본 전환으로** 사용하고, `beatsSec` 비트에 ±1프레임 안으로 맞추세요.
   - 부드러운 전환(`fade`, `wave`, `diagonal`, `light-leak`)은 섹션 경계(오프닝→본문, 장소 변경, 엔딩 진입)에만 전체 전환의 **30% 이하**로 쓰세요.
레벨 3 맞춤 템플릿 요청 시 `video-engine/src/components/custom/<slug>.tsx` 작성 및 `./bin/recap-core generate-image --provider auto --transparent ...` 아트워크 생성을 함께 수행할 수 있습니다.

```bash
# AI 추천 템플릿·비율 자동 초안 생성도 가능:
./bin/recap-core auto-timeline --force --template auto --aspect auto

# 커스텀 TSX 린트 & registry.generated.ts 동기화:
./bin/recap-core lint-custom --sync

./bin/recap-core validate
# Windows: .\bin\recap-core.exe validate
```

---

## Step 7: 고속 Rust 검증(`verify`) → 최적화 렌더링 (`recap-core render`)

1. **원스텝 Rust 고속 검증 (Lint + 증분 TSC + 캐시 번들 + 병렬 스틸 3장 + 픽셀 검사)**:
   ```bash
   ./bin/recap-core verify --typecheck --stills 3 --json
   # Windows: .\bin\recap-core.exe verify --typecheck --stills 3 --json
   ```
   *(생성된 `work/verify/still_*.jpg` 를 `Read` / `view_file` 로 직접 확인하세요.)*
2. **초고속 720p 드래프트 또는 Studio 프리뷰**:
   - `--scale=0.6666666666666666` + 캐시 번들 + 멀티코어 `--concurrency` + `ultrafast` 프리셋으로 빠르게 확인:
     ```bash
     ./bin/recap-core render --mode draft --out out/draft_recap.mp4
     ```
   - 실시간 브라우저 탐색: `./bin/recap-core render --mode studio`
3. **최종 고화질 1080p60 렌더링 (RTX 3060 NVENC 옵션)**:
   ```bash
   ./bin/recap-core render --mode final --out out/final_recap.mp4 --nvenc
   ```

---

## 대화형 수정 (Iterative Editing) 가이드

사용자 피드백을 받으면 `video-engine/src/data/timeline.json` 의 해당 씬만 정밀 수정하고 `./bin/recap-core validate` → `--mode still` → `--mode draft`/`final` 순으로 즉시 반영합니다.
