!include "MUI2.nsh"
!include "Sections.nsh"
!include "LogicLib.nsh"
!include "WinMessages.nsh"
!include "StrFunc.nsh"

${StrStr}

Unicode True
SetCompressor /SOLID lzma

Name "Recap Studio 1.0.0"
OutFile "../dist/RecapStudio-Setup-1.0.0.exe"
InstallDir "$LOCALAPPDATA\RecapStudio"
InstallDirRegKey HKCU "Software\RecapStudio" "InstallDir"
RequestExecutionLevel user

!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "Recap Studio v1.0.0 Setup Wizard"
!define MUI_WELCOMEPAGE_TEXT "Travel & Church Event Recap Video Automation Kit$\r$\n(Native Rust Engine + Remotion 4 + Claude Code / Antigravity)$\r$\n$\r$\nThis wizard installs Recap Studio into your local user folder (no Admin rights required)."

!define MUI_FINISHPAGE_TITLE "Recap Studio Installed Successfully"
!define MUI_FINISHPAGE_TEXT "Drop your photos/videos into input\media, BGM into input\bgm, edit input\brief.md, and run /recap-maker in Claude Code or Antigravity."
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_TEXT "Run setup_windows.ps1 now (install Remotion npm packages)"
!define MUI_FINISHPAGE_RUN_FUNCTION "LaunchSetupScript"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Korean"

Function LaunchSetupScript
  SetOutPath "$INSTDIR"
  ExecShell "open" "powershell.exe" `-ExecutionPolicy Bypass -NoExit -Command "Set-Location '$INSTDIR'; .\scripts\setup_windows.ps1"`
FunctionEnd

Section "Recap Studio Core (Rust Engine + Remotion + Skills)" SecCore
  SectionIn RO
  SetOutPath "$INSTDIR"
  File /r "../work/stage-win64/*"
  SetOutPath "$INSTDIR\.claude"
  File /r "../work/stage-win64/.claude/*"
  SetOutPath "$INSTDIR\.agents"
  File /r "../work/stage-win64/.agents/*"
  SetOutPath "$INSTDIR"
  CreateDirectory "$INSTDIR\input\media"
  CreateDirectory "$INSTDIR\input\bgm"
  CreateDirectory "$INSTDIR\out"
  CreateDirectory "$INSTDIR\video-engine\public\media"
  CreateDirectory "$INSTDIR\video-engine\public\cutouts"
  CreateDirectory "$INSTDIR\video-engine\public\bgm"

  WriteRegStr HKCU "Software\RecapStudio" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "DisplayName" "Recap Studio 1.0.0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "DisplayVersion" "1.0.0"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "Publisher" "Recap Studio"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio" "NoRepair" 1
  WriteUninstaller "$INSTDIR\Uninstall.exe"
SectionEnd

Section "Add recap-core.exe to User PATH" SecPath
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
  CreateShortCut "$SMPROGRAMS\Recap Studio\Recap Studio Shell.lnk" "$INSTDIR\launch_recap_shell.bat" "" "" 0
  CreateShortCut "$SMPROGRAMS\Recap Studio\Open Input Folder.lnk" "$INSTDIR\input"
  CreateShortCut "$SMPROGRAMS\Recap Studio\Open Output Folder.lnk" "$INSTDIR\out"
  CreateShortCut "$SMPROGRAMS\Recap Studio\Uninstall Recap Studio.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortCut "$DESKTOP\Recap Studio.lnk" "$INSTDIR\launch_recap_shell.bat" "" "" 0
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
  !insertmacro MUI_DESCRIPTION_TEXT ${SecCore} "Native Rust recap-core.exe, Remotion 4 motion engine, scripts, templates, and project skills."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecPath} "Allows running 'recap-core' directly from any PowerShell or terminal window."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecShortcuts} "Adds Recap Studio terminal and quick folder shortcuts to Desktop and Start Menu."
  !insertmacro MUI_DESCRIPTION_TEXT ${SecGlobalSkills} "Copies the /recap-maker skill to your user profile for Claude Code and Antigravity."
!insertmacro MUI_FUNCTION_DESCRIPTION_END

Section "Uninstall"
  Delete "$DESKTOP\Recap Studio.lnk"
  RMDir /r "$SMPROGRAMS\Recap Studio"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\RecapStudio"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RecapStudio"
SectionEnd
