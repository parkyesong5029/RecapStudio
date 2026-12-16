Unicode True
SetCompress off
!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!define VERSION "3.0.0-rc.1"
!define APP "Recap Studio ${VERSION}"
!define REG "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio3-${VERSION}"
Name "${APP}"
OutFile "..\dist\rc1\RecapStudio-Setup-${VERSION}.exe"
InstallDir "$LOCALAPPDATA\Programs\RecapStudio\${VERSION}"
RequestExecutionLevel user
!define MUI_ICON "..\assets\recap_studio.ico"
!define MUI_UNICON "..\assets\recap_studio.ico"
!define MUI_WELCOMEPAGE_TITLE "Recap Studio 3"
!define MUI_WELCOMEPAGE_TEXT "Node.js, 한글 글꼴, FFmpeg와 영상 엔진을 함께 설치합니다.$\r$\n$\r$\nWindows 11 x64 · 여유 공간 4GB 이상 권장$\r$\n$\r$\n기존 프로젝트는 그대로 유지됩니다. 설치 후 AI 설정에서 이전 작업을 가져올 수 있습니다. AI 도구 설치에는 인터넷 연결이 필요합니다.$\r$\n$\r$\n업데이트 전 실행 중인 스튜디오를 닫으세요."
!define MUI_FINISHPAGE_RUN "$INSTDIR\bin\recap-studio.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Korean"
Section
  SetOutPath "$INSTDIR"
  InitPluginsDir
  DetailPrint "로컬 영상 엔진과 오프라인 글꼴 설치 중"
  File /oname=$PLUGINSDIR\studio.zip "..\dist\RecapStudio-${VERSION}-win64-portable.zip"
  ${DisableX64FSRedirection}
  nsExec::ExecToLog '"$SYSDIR\tar.exe" -xf "$PLUGINSDIR\studio.zip" -C "$INSTDIR"'
  Pop $0
  ${EnableX64FSRedirection}
  ${If} $0 != 0
    SetErrorLevel 3
    Abort "압축 해제 실패. 저장 공간과 Windows tar를 확인하세요."
  ${EndIf}
  DetailPrint "설치 파일 무결성과 런타임 확인 중"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\scripts\payload.cjs" verify'
  Pop $0
  ${If} $0 != 0
    SetErrorLevel 4
    Abort "설치 파일 검증 실패. 설치 파일을 다시 확인하세요."
  ${EndIf}
  FileOpen $1 "$INSTDIR\installed-v3" w
  FileWrite $1 "${VERSION}"
  FileClose $1
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  IfSilent done
  WriteRegStr HKCU "${REG}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${REG}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REG}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REG}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${REG}" "DisplayIcon" "$INSTDIR\assets\recap_studio.ico"
  CreateDirectory "$SMPROGRAMS\Recap Studio 3"
  CreateShortcut "$SMPROGRAMS\Recap Studio 3\${APP}.lnk" "$INSTDIR\bin\recap-studio.exe" "" "$INSTDIR\assets\recap_studio.ico"
  CreateShortcut "$DESKTOP\${APP}.lnk" "$INSTDIR\bin\recap-studio.exe" "" "$INSTDIR\assets\recap_studio.ico"
  done:
SectionEnd
Section "Uninstall"
  SetOutPath "$TEMP"
  nsExec::ExecToLog '"$INSTDIR\runtime\node.exe" "$INSTDIR\scripts\payload.cjs" remove'
  Pop $0
  ${If} $0 != 0
    SetErrorLevel 5
    Abort "설치 파일 목록을 확인할 수 없어 제거를 중단했습니다."
  ${EndIf}
  Delete "$INSTDIR\runtime\node.exe"
  Delete "$INSTDIR\payload-v3.json"
  Delete "$INSTDIR\installed-v3"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR\runtime"
  RMDir "$INSTDIR"
  ReadRegStr $1 HKCU "${REG}" "InstallLocation"
  StrCmp $1 "$INSTDIR" 0 leave
  Delete "$DESKTOP\${APP}.lnk"
  Delete "$SMPROGRAMS\Recap Studio 3\${APP}.lnk"
  RMDir "$SMPROGRAMS\Recap Studio 3"
  DeleteRegKey HKCU "${REG}"
  leave:
SectionEnd
