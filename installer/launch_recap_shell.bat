@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "PATH=%~dp0bin;%PATH%"
echo ========================================================================
echo   Recap Studio v2.2.0  ^(Desktop GUI + Rust Engine + Remotion 4^)
echo ========================================================================
echo.
echo  [GUI 실행]
echo   - recap-studio.exe              : 데스크톱 스튜디오 창 바로 열기
echo   - recap-core.exe gui            : 로컬 GUI 서버 수동 실행
echo.
echo  [폴더 안내]
echo   - input\media\   : 여행/교회 행사 사진 및 동영상 넣기
echo   - input\bgm\     : 배경음악 ^(MP3/WAV/M4A 등^) 넣기
echo   - input\brief.md : 영상 제목, 테마, 문구 적기
echo.
echo  [빠른 CLI 명령어]
echo   - 에이전트 실행 : claude  또는  agy  입력 후  /recap-maker
echo   - 데모 테스트   : recap-core demo-assets ^&^& recap-core analyze-audio --sync-public
echo                     recap-core index-media ^&^& recap-core render --mode draft
echo   - 최종 1080p60  : recap-core render --mode final --nvenc
echo.
powershell -NoExit -Command "$env:PATH = '%~dp0bin;' + $env:PATH; if (Test-Path '.\.venv\Scripts\Activate.ps1') { & '.\.venv\Scripts\Activate.ps1' }"
