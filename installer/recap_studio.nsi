!include "MUI2.nsh"
!include "Sections.nsh"
!include "LogicLib.nsh"
!include "WinMessages.nsh"
!include "StrFunc.nsh"

${StrStr}

Unicode True
SetCompressor /SOLID lzma

Name "Recap Studio 2.8.1"
OutFile "../dist/RecapStudio-Setup-2.8.1.exe"
InstallDir "$LOCALAPPDATA\RecapStudio"
InstallDirRegKey HKCU "Software\RecapStudio" "InstallDir"
RequestExecutionLevel user

!define MUI_ABORTWARNING
!define MUI_ICON "../assets/recap_studio.ico"
!define MUI_UNICON "../assets/recap_studio.ico"
!define MUI_WELCOMEFINISHPAGE_BITMAP "../assets/installer_sidebar.bmp"
!define MUI_HEADERIMAGE
!define MUI_HEADERIMAGE_BITMAP "../assets/installer_header.bmp"
!define MUI_HEADERIMAGE_RIGHT

!define MUI_WELCOMEPAGE_TITLE "Recap Studio v2.8.1 Setup Wizard"
!define MUI_WELCOMEPAGE_TEXT "Full-length music sync, optional beat-aligned highlights and a larger step-by-step guide$\r$\n(Native Rust Engine + Remotion 4 + AI Custom TSX Components)$\r$\n$\r$\nInstalls cleanly into your local folder without Admin rights and safely preserves existing node_modules, .venv, projects, custom_templates, fonts, media, and brief.md when upgrading."

!define MUI_FINISHPAGE_TITLE "Recap Studio v2.8.1 Ready"
!define MUI_FINISHPAGE_TEXT "Double-click 'Recap Studio' on your Desktop anytime to edit portrait/landscape scenes on the thumbnail filmstrip, check buttons with F1 Help & Inspector Mode, and render 1080p60 videos."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Launch Recap Studio v2.8.1 GUI (auto-runs setup if needed)"
!define MUI_FINISHPAGE_RUN_FUNCTION "LaunchAfterInstall"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Korean"

Function LaunchAfterInstall
  SetOutPath "$INSTDIR"
  IfFileExists "$INSTDIR\video-engine\node_modules\remotion\package.json" LaunchGuiDirectly RunSetupThenGui
  LaunchGuiDirectly:
    Exec '"$INSTDIR\bin\recap-studio.exe"'
    Goto DoneLaunch
  RunSetupThenGui:
    ExecShell "open" "powershell.exe" `-ExecutionPolicy Bypass -NoExit -Command "Set-Location '$INSTDIR'; try { .\scripts\setup_windows.ps1 } catch { Write-Host ('[WARN] Setup error: ' + $$_.Exception.Message) -ForegroundColor Red }; if (Test-Path '.\video-engine\node_modules\remotion\package.json') { Start-Process '.\bin\recap-studio.exe' }"`
  DoneLaunch:
FunctionEnd

Section "Recap Studio v2.8.1 (GUI Launcher + Rust Engine + Remotion + Skills)" SecCore
  SectionIn RO
  SetOverwrite on
  SetOutPath "$INSTDIR"
  ; 업데이트 중에는 현재 프로젝트의 길이 설정과 편집 결과를 유지한다.
  File /r /x brief.md /x timeline.json /x registry.generated.ts "../work/stage-win64/*"
  SetOutPath "$INSTDIR\.claude"
  File /r "../work/stage-win64/.claude/*"
  SetOutPath "$INSTDIR\.agents"
  File /r "../work/stage-win64/.agents/*"
  SetOutPath "$INSTDIR\input"
  SetOverwrite off
  File "../input/brief.md"
  SetOutPath "$INSTDIR\video-engine\src\data"
  File "../video-engine/src/data/timeline.json"
  SetOutPath "$INSTDIR\video-engine\src\components\custom"
  File "../video-engine/src/components/custom/registry.generated.ts"
  SetOverwrite on
  SetOutPath "$INSTDIR"
  CreateDirectory "$INSTDIR\input\media"
  CreateDirectory "$INSTDIR\input\bgm"
  CreateDirectory "$INSTDIR\out"
  CreateDirectory "$INSTDIR\projects"
  CreateDirectory "$INSTDIR\custom_templates"
  CreateDirectory "$INSTDIR\video-engine\public\media"
  CreateDirectory "$INSTDIR\video-engine\public\cutouts"
  CreateDirectory "$INSTDIR\video-engine\public\bgm"
  CreateDirectory "$INSTDIR\video-engine\public\custom_assets"
  CreateDirectory "$INSTDIR\video-engine\public\fonts"

  WriteRegStr HKCU "Software\RecapStudio" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "DisplayName" "Recap Studio 2.8.1"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "DisplayVersion" "2.8.1"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "Publisher" "Recap Studio"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "DisplayIcon" "$INSTDIR\assets\recap_studio.ico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "NoRepair" 1
  WriteUninstaller "$INSTDIR\Uninstall.exe"
SectionEnd

Section "Add recap-core.exe & recap-studio.exe to User PATH" SecPath
  ReadRegStr $0 HKCU "Environment" "Path"
  ${If} $0 == ""
    WriteRegExpandStr HKCU "Environment" "Path" "$INSTDIR\bin"
  ${Else}
    ${StrStr} $1 "$0" "$INSTDIR\bin"
    ${If} $1 == ""
      WriteRegExpandStr HKCU "Environment" "Path" "$0;$INSTDIR\bin"
    ${EndIf}
  ${EndIf}
  SendMessage ${HWND_BROADCAST} ${WM_SETTINGCHANGE} 0 "STR:Environment" /TIMEOUT=3000
SectionEnd

Section "Desktop & Start Menu Shortcuts" SecShortcuts
  SetOutPath "$INSTDIR"
  CreateDirectory "$SMPROGRAMS\Recap Studio"
  CreateShortCut "$SMPROGRAMS\Recap Studio\Recap Studio.lnk" "$INSTDIR\bin\recap-studio.exe" "" "$INSTDIR\assets\recap_studio.ico" 0
  CreateShortCut "$SMPROGRAMS\Recap Studio\Recap Studio Shell.lnk" "$INSTDIR\launch_recap_shell.bat" "" "$INSTDIR\assets\recap_studio.ico" 0
  CreateShortCut "$SMPROGRAMS\Recap Studio\Setup Environment.lnk" "powershell.exe" `-ExecutionPolicy Bypass -NoExit -Command "Set-Location '$INSTDIR'; .\scripts\setup_windows.ps1"` "$INSTDIR\assets\recap_studio.ico" 0
  CreateShortCut "$SMPROGRAMS\Recap Studio\Open Input Folder.lnk" "$INSTDIR\input"
  CreateShortCut "$SMPROGRAMS\Recap Studio\Open Output Folder.lnk" "$INSTDIR\out"
  CreateShortCut "$SMPROGRAMS\Recap Studio\Uninstall Recap Studio.lnk" "$INSTDIR\Uninstall.exe" "" "$INSTDIR\assets\recap_studio.ico" 0
  CreateShortCut "$DESKTOP\Recap Studio.lnk" "$INSTDIR\bin\recap-studio.exe" "" "$INSTDIR\assets\recap_studio.ico" 0
SectionEnd

Section "Install /recap-maker Skill Globally (Claude & Antigravity)" SecGlobalSkills
  ReadEnvStr $0 "USERPROFILE"
  ${If} $0 != ""
    CreateDirectory "$0\.claude\skills\recap-maker"
    CopyFiles /SILENT "$INSTDIR\.claude\skills\recap-maker\SKILL.md" "$0\.claude\skills\recap-maker\SKILL.md"
    CreateDirectory "$0\.agents\skills\recap-maker"
    CopyFiles /SILENT "$INSTDIR\.agents\skills\recap-maker\SKILL.md" "$0\.agents\skills\recap-maker\SKILL.md"
  ${EndIf}
SectionEnd

!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecCore} "Desktop GUI launcher (recap-studio.exe), Rust recap-core.exe, Remotion 4 engine, Nano Banana 3 assets, and skills."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecPath} "Allows running 'recap-studio' and 'recap-core' directly from any PowerShell or terminal."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecShortcuts} "Adds branded Recap Studio GUI shortcuts with custom icon to Desktop and Start Menu."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecGlobalSkills} "Copies the /recap-maker skill to your user profile for Claude Code and Antigravity."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  Delete "$DESKTOP\Recap Studio.lnk"
  RMDir /r "$SMPROGRAMS\Recap Studio"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\RecapStudio"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio"
SectionEnd
