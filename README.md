# Recap Studio

## ⬇️ [Windows 설치 파일 다운로드 (.exe)](https://github.com/parkyesong5029/RecapStudio/releases/download/v3.0.0-rc.2-windows/RecapStudio-Setup-3.0.0-rc.2.exe)

**3.0.0 RC2 · Windows 64비트 · 약 370 MB · 테스트용 사전 배포판**

파일을 내려받아 실행한 뒤 시작 메뉴에서 **Recap Studio 3**을 여세요. 기존 프로젝트는 설치 전에 백업하세요.

[릴리스 상세 및 SHA-256 확인](https://github.com/parkyesong5029/RecapStudio/releases/tag/v3.0.0-rc.2-windows)

> 다운로드되는 EXE는 RC2입니다. 현재 저장소의 `3.0.0-ai.2` 소스와는 다른 빌드입니다.

---

## Recap Studio 3.0.0-rc.1 · Windows x64: 이전 설치판 안내

v3에서는 설치된 앱과 사용자 작업 공간을 분리합니다. 시작 메뉴에서 Recap Studio 3을 실행하세요. 설치 프로그램은 앱 전용 Node.js와 FFmpeg, 오프라인 한글 글꼴, 브라우저를 제공합니다. 프로젝트는 %LOCALAPPDATA%\RecapStudioData\Studio 에 저장합니다. 이전 버전의 제거 프로그램은 기존 프로젝트를 삭제할 수 있으므로 먼저 제거하지 마세요.

- 첫 실행에서 사용할 AI 도구를 고르거나 로컬 제작을 선택하세요. 설치 후 각 도구의 공식 로그인 화면을 이용하세요.
- 이전 프로젝트를 가져오려면 기존 앱을 닫고 [AI 설정]의 저장 위치 메뉴에서 [이전 작업 확인]을 누르세요. 파일을 확인한 후 복사를 승인하세요.
- 사진과 음악을 넣고 [고품질 제작]을 누르세요. [로컬 초안 생성]으로 기본 구성을 만들 수 있습니다. [고품질 제작]에서 장면을 확인하고 [12초 비교] 후 [연출 저장]을 누르세요.
- [장면 편집]에서 잠금, 복원과 구간 비교를 사용하세요. [같은 장면 편집]으로 미리보기 영상의 같은 시점으로 이동하세요. 기존 MP4는 다시 내보내야 변경이 반영됩니다.
- 포터블 ZIP은 새 빈 폴더에 풀고 bin/recap-studio.exe를 실행하세요. 포터블 데이터는 압축을 푼 폴더 안에 남습니다. 포터블 파일을 설치 폴더에 덮어쓰지 마세요.

아래의 이전 버전 기록은 개발자 참고 자료입니다.

---

# Recap Studio (`recap-studio`) v2.8.1

**여행·교회 수련회·가족 행사 사진과 영상, 배경음악만 넣으면 AI 에이전트와 네이티브 Rust 엔진이 회고영상을 만들어 주는 Windows 데스크톱 스튜디오**

> **핵심 기능 무료(외부 AI 비전/음성 API 키 불필요) · 네이티브 Rust & Remotion 4 기반**  
> Windows 11 + NVIDIA RTX 3060 (NVENC 하드웨어 가속) 및 CPU fallback 모두 지원

---

## v2.8.1 변경 내역

- 음악 전체 길이 자동 맞춤을 유지합니다. 9:16과 4:5 전환, 템플릿 적용, 저장 및 렌더가 길이를 덮어쓰던 문제를 고쳤습니다. 새 프로젝트에서만 세로 1분 요약을 제안합니다.
- 60초 하이라이트를 선택하면 구간별 에너지와 박자를 이용해 음악 시작점을 정합니다. 길이와 시작점은 프로젝트에 저장합니다. 이전 버전의 세로 1분 설정은 처음 열 때 확인할 수 있습니다.
- F1 사용 설명서를 중앙 단계별 보기로 바꿨습니다. 확대 캡처와 전체 위치, 목차, 검색, 좌우 이동, 원본 보기 및 마지막 단계 복원을 지원합니다.
- 도움말 문장 검사와 UI·그림 회귀 검사를 추가했습니다. 저장소 루트에서 `python scripts/checks/run_all.py`로 실행합니다.

## 기존 기능

### 1. 영상 품질·음향·템포 자동화 고도화
- **음량 자동 정리 (2-pass EBU R128 `loudnorm` + `alimiter`)**: BGM·현장음 믹스를 목표 음량 `-14 LUFS`, 트루 피크 `<= -1.5 dBTP`, 48kHz로 균일화해 과증폭 찌그러짐과 음량 들쭉날쭉함을 해소했습니다 (`brief.autoLoudnorm`).
- **모바일 360px 기준 반응형 자막 & 안전 영역**: 짧은 변(`Math.min(width, height)`) 비례 크기·그림자·외곽선·반투명 그라데이션 바탕막(`EmotionalCaption`)과 9:16 세로 화면 상단·하단 노치 안전 영역을 적용했습니다.
- **샘플 문구/계절 불일치 자동 점검 & 반복 상한**: 구 버전 샘플 문구(`유년부 여름 수련회` 등) 누출을 막고, EXIF 촬영 월 대비 계절 모순을 경고하며, 동일 사진 최대 2회·동영상 분할 구간 비중복 배치를 강제합니다(초과 시 1회 자동 재구성).
- **세로 편집**은 박자에 맞는 컷과 선택 가능한 음악 하이라이트를 지원합니다.

### 2. Windows 11 폴더 선택 창·에이전트 감지·오프라인 도움말
- **Windows 네이티브 `IFileOpenDialog` 폴더 선택기 개선**: 메인 GUI 창 HWND를 부모 핸들로 연결하고 `TOPMOST`·전면 포커스 회복(`창 앞으로 가져오기` 오버레이)과 UTF-8 한글 경로 무손실 검증을 적용했습니다.
- **4종 AI CLI 에이전트 상태 자동 감지**: 상단 에이전트 선택 드롭다운에서 `Claude Code`, `Antigravity`, `Codex CLI`, `Gemini CLI`의 설치 여부·버전·로그인/API 키 상태를 감지하고 설치 안내·명령 복사·**[다시 확인]**을 제공합니다.
- **오프라인 사용 설명서(`F1`) & 버튼 설명 모드**: 인터넷 없이도 동작하는 중앙 가이드 창(13개 문서, STE100 한국어 기준 검사, 17쌍의 내장 스크린샷, 즉시 검색·목차)과 모든 버튼 위 번호 배지·기능 카드를 띄우는 버튼 설명 모드를 추가했습니다.

---

## Windows 설치 및 실행

1. `RecapStudio-Setup-2.8.1.exe`를 실행하거나 포터블 `RecapStudio-2.8.1-win64-portable.zip`을 원하는 폴더에 압축 해제합니다.
2. 기존 버전이 `C:\Users\<사용자>\AppData\Local\RecapStudio`에 설치되어 있더라도 **기존 `node_modules`, `.venv`, `projects`, `custom_templates`, `fonts`, `input/brief.md`, `input/media`, `input/bgm`은 그대로 보존**되며 v2.8.1 엔진·GUI·오프라인 도움말만 안전하게 업데이트됩니다.
3. 바탕화면의 **Recap Studio** 아이콘을 실행하면 로컬 웹 스튜디오(`127.0.0.1:3456`)가 열립니다. 처음 실행한다면 상단 **[도움말] → [사용 방법 (`F1`)]** 또는 **[버튼 설명 모드]**로 각 화면을 바로 확인할 수 있습니다.

---

## CLI 모드 *(기존 워크플로우 호환)*

```powershell
# 데모 에셋 생성 및 전체 파이프라인 실행
.\bin\recap-core.exe demo-assets
.\bin\recap-core.exe index-media
.\bin\recap-core.exe analyze-audio --sync-public
.\bin\recap-core.exe auto-timeline --aspect 9:16 --template reels-beat-drop
.\bin\recap-core.exe validate
.\bin\recap-core.exe verify --stills 5 --json
.\bin\recap-core.exe render --mode draft --out .\out\preview.mp4
```

---

## 저장소 구조

```text
recap-studio/
├── rust-core/             # Rust 멀티스레드 엔진 + GUI HTTP 서버 + Windows 창 런처
├── gui/                   # HTML/CSS/JS 스튜디오 프론트엔드 & 오프라인 도움말(gui/help/)
├── video-engine/          # Remotion 4 + Zod 타임라인 스키마 + TSX 씬·전환·오버레이
├── scripts/               # Windows 셋업 스크립트, STE100 도움말 빌더/린터, 캡처 도구
├── assets/                # 앱 아이콘(.ico) 및 NSIS 설치 마법사 비트맵
└── installer/             # Windows NSIS v2.8.1 설치 마법사 스크립트
```
