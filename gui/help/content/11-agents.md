# 에이전트 설치 안내 {#agents}

Recap Studio는 내 PC에 설치한 코딩 에이전트를 불러와 영상을 구성해요.

## 첫 실행에서 도구 고르기 {#setup}

1. **[AI 설정]** 버튼을 누르세요.
2. 사용할 도구를 모두 고르세요.
3. **[선택한 도구 설치]** 버튼을 누르세요.
4. 각 도구의 공식 창에서 직접 로그인하세요.
5. **[다시 감지]** 버튼을 누르세요.

기본 편집에 필요한 Node.js와 FFmpeg는 설치 파일에 들어 있어요.

## 수동 설치에 필요한 도구 {#prereq}

에이전트를 설치하기 전에 아래 도구를 먼저 준비하세요.

| 준비물 | 설치 명령 (PowerShell) | 확인 명령 |
|---|---|---|
| Node.js 20 이상 | `winget install OpenJS.NodeJS.LTS` | `node -v` |
| FFmpeg | `winget install Gyan.FFmpeg` | `ffmpeg -version` |
| Git for Windows (선택) | `winget install Git.Git` | `git --version` |

도구를 설치한 뒤에는 PowerShell 창을 닫으세요.
PowerShell 창을 다시 여세요.

---

## Claude Code {#claude}

### 1. 이 에이전트로 할 수 있는 일

Claude Code는 사진 목록과 기본 정보를 읽어 전체 장면 구성을 만들어요. 감성적인 한국어 자막을 다듬고 새 커스텀 템플릿 코드도 작성해요.

### 2. 준비물

Node.js 20 이상 또는 Windows PowerShell과 Anthropic 계정이 필요해요.

### 3. 설치

1. Windows 시작 메뉴에서 PowerShell을 여세요.
2. 아래 명령을 입력해 설치를 실행하세요.

```powershell
irm https://claude.ai/install.ps1 | iex
```

3. 설치가 끝나면 PowerShell 창을 닫으세요.
4. PowerShell 창을 다시 여세요.

### 4. 설치 확인

1. 새 PowerShell 창에 확인 명령을 입력하세요.

```powershell
claude --version
```

2. 정상 설치 시 `2.x.x (Claude Code)` 같은 버전 줄이 나와요.
3. 환경 점검이 필요하면 진단 명령을 입력하세요.

```powershell
claude doctor
```

### 5. 로그인

1. PowerShell에서 `claude` 명령을 입력하세요.
2. 안내가 나오면 열리는 브라우저 창에서 Anthropic 계정에 로그인하세요.
   결과: 터미널에 로그인 완료 메시지가 나와요.

### 6. Recap Studio에서 선택하기

![에이전트 선택](../img/11-agents-01.webp)

1. 상단 바의 **[에이전트 선택]** 버튼을 누르세요.
2. 목록에서 **Claude Code** 항목을 누르세요.
   결과: 상태 표시줄에 Claude Code 연결 상태가 나와요.

### 7. 자동 적용을 켰을 때와 껐을 때의 차이

> **경고:** 자동 적용을 켜기 전에 작업 폴더를 백업하세요. 자동 적용이 켜져 있으면 에이전트가 확인을 받지 않고 PC에서 명령을 실행하고 파일을 바꿔요.

- **자동 적용** 켜짐: Recap Studio는 `--dangerously-skip-permissions` 옵션으로 실행해요. 에이전트가 확인 질문 없이 `timeline.json`과 커스텀 TSX 파일을 바로 수정해요.
- **자동 적용** 꺼짐: Recap Studio는 `--permission-mode acceptEdits --allowedTools Read,Write,Edit,Glob,Grep` 옵션으로 실행해요. 파일 읽기·편집 도구 외 위험한 명령 실행을 제한해요.

### 8. 자주 생기는 문제 3가지와 해결 방법

- `claude`를 찾을 수 없다는 오류가 나오면 `C:\Users\<사용자>\.local\bin` 폴더를 PATH에 넣고 PowerShell을 다시 여세요.
- 로그인 상태가 풀려 작업이 실패하면 PowerShell에서 `claude` 로그인 뒤 **[다시 확인]** 버튼을 누르세요.
- 설치 뒤에 버전 확인이 안 되면 PowerShell을 관리자 권한으로 실행해 백신 차단 여부를 점검하세요.

### 9. 확인 날짜와 공식 문서 링크

- 확인 날짜: 2026-12-14
- [Claude Code 공식 빠른 시작](https://code.claude.com/docs/en/quickstart)

---

## Codex CLI {#codex}

### 1. 이 에이전트로 할 수 있는 일

Codex CLI는 OpenAI 모델을 써서 `timeline.json` 장면을 짜고 자막을 다듬어요. 코드와 설정을 정밀하게 검사해 검증 오류를 줄여 줘요.

### 2. 준비물

PowerShell 또는 Node.js 20 이상과 ChatGPT 계정 또는 OpenAI API 키가 필요해요.

### 3. 설치

1. PowerShell 창을 여세요.
2. 아래 명령으로 Codex CLI를 설치하세요.

```powershell
powershell -ExecutionPolicy ByPass -c "irm https://chatgpt.com/codex/install.ps1 | iex"
```

3. npm으로 설치하려면 대신 아래 명령을 입력하세요.

```powershell
npm install -g @openai/codex
```

### 4. 설치 확인

1. 새 PowerShell 창에서 버전 확인 명령을 입력하세요.

```powershell
codex --version
```

2. 정상 설치 시 `codex-cli 0.x.x` 형태가 나와요.

### 5. 로그인

1. PowerShell에서 `codex` 명령을 입력하세요.
2. 화면 안내에 따라 ChatGPT 계정으로 로그인하거나 `OPENAI_API_KEY` 환경 변수를 설정하세요.
   결과: 인증 정보가 `~/.codex/auth.json`에 저장돼요.

### 6. Recap Studio에서 선택하기

1. 상단 바의 **[에이전트 선택]** 버튼을 누르세요.
2. 목록에서 **Codex CLI** 항목을 누르세요.

### 7. 자동 적용을 켰을 때와 껐을 때의 차이

> **경고:** 자동 적용을 켜기 전에 작업 폴더를 백업하세요. 자동 적용이 켜져 있으면 에이전트가 확인을 받지 않고 PC에서 명령을 실행하고 파일을 바꿔요.

- **자동 적용** 켜짐: Recap Studio는 `exec --full-auto` 옵션으로 실행해요. 작업 폴더 안의 파일 수정을 묻지 않고 바로 진행해요.
- **자동 적용** 꺼짐: Recap Studio는 `exec --sandbox workspace-write` 옵션으로 실행해요. 작업 폴더 바깥으로의 쓰기를 제한한 상태로 작업해요.

### 8. 자주 생기는 문제 3가지와 해결 방법

- 처음 실행할 때 Windows 샌드박스 설정 창이 나오면 안내에 따라 관리자 승인을 누르세요.
- `OPENAI_API_KEY` 인증 실패가 나오면 PowerShell에서 `codex login`으로 계정을 다시 연결하세요.
- 한글 경로가 깨져 보이면 Windows 11 지역 설정의 UTF-8 지원이나 최신 Node.js 버전을 확인하세요.

### 9. 확인 날짜와 공식 문서 링크

- 확인 날짜: 2026-12-14
- [OpenAI Codex CLI 공식 저장소](https://github.com/openai/codex)

---

## Antigravity CLI (`agy`) {#antigravity}

### 1. 이 에이전트로 할 수 있는 일

Antigravity CLI는 Google 계정이나 Gemini API 키로 영상을 구성해요. **이미지 생성** 탭의 Google 계정 로그인과 Nano Banana 3 생성도 이 도구를 써요.

### 2. 준비물

Windows 11 PowerShell과 Google 계정 또는 `GEMINI_API_KEY`가 필요해요.

### 3. 설치

1. PowerShell 창을 여세요.
2. 아래 명령으로 Antigravity CLI를 설치하세요.

```powershell
irm https://antigravity.google/cli/install.ps1 | iex
```

3. 설치 후 PowerShell 창을 닫으세요.
4. PowerShell 창을 다시 여세요.

### 4. 설치 확인

1. 새 PowerShell 창에서 버전 확인 명령을 입력하세요.

```powershell
agy --version
```

2. 정상 설치 시 버전 숫자와 `agy` 정보가 나와요.

### 5. 로그인

1. PowerShell에서 `agy`를 실행해 Google 계정으로 브라우저 로그인을 마치세요.
2. 또는 Recap Studio **이미지 생성** 탭에서 **[Google 계정 로그인]** 버튼을 누르세요.
   결과: 로그인 뒤 **[새로고침]**을 누르면 연결된 계정 주소가 나와요.

### 6. Recap Studio에서 선택하기

1. 상단 바의 **[에이전트 선택]** 버튼을 누르세요.
2. 목록에서 **Antigravity** 항목을 누르세요.

### 7. 자동 적용을 켰을 때와 껐을 때의 차이

> **경고:** 자동 적용을 켜기 전에 작업 폴더를 백업하세요. 자동 적용이 켜져 있으면 에이전트가 확인을 받지 않고 PC에서 명령을 실행하고 파일을 바꿔요.

- **자동 적용** 켜짐: Recap Studio는 `-p <지시> --dangerously-skip-permissions` 옵션으로 실행해요. 타임라인과 커스텀 파일 저장을 즉시 실행해요.
- **자동 적용** 꺼짐: Recap Studio는 `-p <지시> --mode accept-edits` 옵션으로 실행해요. 편집 승인 범위 안에서만 파일을 수정해요.

### 8. 자주 생기는 문제 3가지와 해결 방법

- `%LOCALAPPDATA%\agy\bin` 경로를 못 찾으면 PowerShell 재시작 뒤 **[다시 확인]** 버튼을 누르세요.
- 로그인 버튼을 눌러도 상태가 바뀌지 않으면 터미널에서 `agy` 로그인 뒤 **[새로고침]** 버튼을 누르세요.
- 개인 Google 요금제에 따라 무료 할당량이 제한되면 **이미지 생성** 탭에서 API 키 방식으로 전환하세요.

### 9. 확인 날짜와 공식 문서 링크

- 확인 날짜: 2026-12-14
- [Antigravity 공식 시작 문서](https://antigravity.google/docs/getting-started/)
- [Antigravity CLI 공식 저장소](https://github.com/google-antigravity/antigravity-cli)

---

## Gemini CLI {#gemini}

### 1. 이 에이전트로 할 수 있는 일

Gemini CLI는 Google Gemini 모델을 터미널에서 호출해 `timeline.json`을 구성해요. 개인 Google 계정 지원 변경 때문에 API 키 또는 Workspace 계정과 함께 쓰는 편이 안전해요.

### 2. 준비물

Node.js 20 이상과 Google AI Studio에서 발급한 `GEMINI_API_KEY`가 필요해요.

### 3. 설치

1. PowerShell 창을 여세요.
2. npm 명령으로 Gemini CLI를 설치하세요.

```powershell
npm install -g @google/gemini-cli
```

### 4. 설치 확인

1. 새 PowerShell 창에 확인 명령을 입력하세요.

```powershell
gemini --version
```

2. 정상 설치 시 버전 숫자가 출력돼요.

### 5. 로그인

1. 2026년 6월 18일부터 개인 Google 계정 로그인(무료·Google AI Pro·Ultra) 요청은 Antigravity CLI에서 처리해요.
2. 개인 사용자는 Recap Studio **이미지 생성** 탭에서 `GEMINI_API_KEY`를 저장해 쓰거나 Antigravity CLI를 고르세요.

### 6. Recap Studio에서 선택하기

1. 상단 바의 **[에이전트 선택]** 버튼을 누르세요.
2. 목록에서 **Gemini CLI** 항목을 누르세요.

### 7. 자동 적용을 켰을 때와 껐을 때의 차이

> **경고:** 자동 적용을 켜기 전에 작업 폴더를 백업하세요. 자동 적용이 켜져 있으면 에이전트가 확인을 받지 않고 PC에서 명령을 실행하고 파일을 바꿔요.

- **자동 적용** 켜짐: Recap Studio는 `-p <지시> --yolo` 옵션으로 실행해요. 모든 파일 변경을 바로 적용해요.
- **자동 적용** 꺼짐: Recap Studio는 `-p <지시> --approval-mode auto_edit` 옵션으로 실행해요. 자동 편집 승인 모드 범위에서만 수정해요.

### 8. 자주 생기는 문제 3가지와 해결 방법

- 개인 Google 계정 로그인 시 요청이 거절되면 **API 키 필요** 안내가 떠요. 이때는 `GEMINI_API_KEY`를 입력하거나 **Antigravity**로 바꾸세요.
- npm 전역 설치 경로 오류 시 PowerShell에서 `npm config get prefix` 경로를 PATH에 넣고 창을 다시 여세요.
- 버전 충돌이 나면 `npm install -g @google/gemini-cli@latest` 명령으로 최신 버전을 덮어쓰세요.

### 9. 확인 날짜와 공식 문서 링크

- 확인 날짜: 2026-12-14
- [Gemini CLI 공식 설치 문서](https://geminicli.com/docs/get-started/installation/)

---

## 커스텀 CLI {#custom}

### 1. 이 에이전트로 할 수 있는 일

커스텀 CLI는 사용자가 직접 만든 스크립트나 다른 코딩 에이전트를 Recap Studio에 연결해요. 사내 도구나 별도 래퍼 스크립트를 쓸 때 유용해요.

### 2. 준비물

Windows PowerShell(`cmd.exe /C`)에서 실행할 수 있는 CLI 명령줄이 필요해요.

### 3. 설치

1. 사용할 에이전트 도구를 먼저 PC에 설치하세요.
2. PowerShell 창에서 해당 도구가 정상 실행되는지 확인하세요.

### 4. 설치 확인

1. 에이전트를 고른 뒤 오른쪽 **커스텀 CLI 명령** 입력칸에 실행 형식을 넣으세요.
2. 예시 1: `my-agent run --prompt "{prompt}"`
3. 예시 2: `python C:\tools\recap_agent.py -q "{prompt}"`

### 5. 로그인

1. 사용자가 준비한 도구의 로그인 절차에 따라 터미널에서 먼저 인증을 마치세요.
2. Recap Studio는 `{prompt}` 위치에 작업 지시문 경로를 자동으로 넣어 실행해요.

### 6. Recap Studio에서 선택하기

1. 상단 바의 **[에이전트 선택]** 버튼을 누르세요.
2. 목록에서 **Custom CLI** 항목을 누르세요.
   결과: 오른쪽 제작 도우미 패널 위에 **커스텀 CLI 명령** 입력칸이 나타나요.

### 7. 자동 적용을 켰을 때와 껐을 때의 차이

> **경고:** 자동 적용을 켜기 전에 작업 폴더를 백업하세요. 자동 적용이 켜져 있으면 에이전트가 확인을 받지 않고 PC에서 명령을 실행하고 파일을 바꿔요.

- 커스텀 CLI는 사용자가 입력한 명령줄(`customAgentTemplate`)을 그대로 실행해요.
- 입력칸에 `{prompt}` 문자열이 있으면 지시문으로 바꾸고, `{prompt}`가 없으면 명령줄 맨 끝에 지시문을 붙여 실행해요.

### 8. 자주 생기는 문제 3가지와 해결 방법

- 명령칸을 비워 두고 요청을 보내면 오류가 나와요. 반드시 실행할 명령줄을 먼저 입력하세요.
- 공백이 들어간 실행 파일 경로는 큰따옴표로 감싸야 `cmd.exe /C` 실행 시 잘리지 않아요.
- `{prompt}` 따옴표 처리가 어긋나면 `-p "{prompt}"` 형식으로 큰따옴표를 넣어 쓰세요.

### 9. 확인 날짜와 공식 문서 링크

- 확인 날짜: 2026-12-14
- Recap Studio 내장 규격: `rust-core/src/server.rs`의 `make_agent_command()`
