; Inno Setup script for Smirk PDF.
; Built by .github/workflows/release.yml after scripts/package-win.mjs has made the app folder.
;   ISCC.exe /DMyAppVersion=1.2.3 /DSourceDir=<packaged app folder> installer.iss

#ifndef MyAppVersion
  #define MyAppVersion "0.0.0"
#endif
#ifndef SourceDir
  #define SourceDir "build\Smirk PDF"
#endif
#define MyAppName "Smirk PDF"
#define MyAppExe "Smirk PDF.exe"
#define ProgId "SmirkPDF.Document"

[Setup]
AppId={{9C2E4B71-3A5D-4F86-B0E2-7D41C8A95F13}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher=PullFool
; Per-user install: no admin prompt.
PrivilegesRequired=lowest
DefaultDirName={localappdata}\Programs\{#MyAppName}
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
OutputDir=.
OutputBaseFilename=Smirk-PDF-Setup
SetupIconFile=build\icon.ico
UninstallDisplayIcon={app}\{#MyAppExe}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=yes
ChangesAssociations=yes

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"
Name: "pdfassoc"; Description: "Add Smirk PDF to ""Open with"" for PDF files"; GroupDescription: "PDF files:"

[Files]
Source: "{#SourceDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
; AppUserModelID: the same fixed ID the app gives its window (src/platform.js), so the
; taskbar button and pins use this shortcut's icon.
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExe}"; AppUserModelID: "PullFool.SmirkPDF"
Name: "{group}\Uninstall {#MyAppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExe}"; AppUserModelID: "PullFool.SmirkPDF"; Tasks: desktopicon

; Windows does not let installers make themselves the default app any more; this registers
; Smirk PDF for .pdf so it shows in "Open with" and in Settings > Default apps, where the
; user can choose it. Per-user keys (HKCU), removed on uninstall.
[Registry]
Root: HKA; Subkey: "Software\Classes\{#ProgId}"; ValueType: string; ValueData: "PDF document"; Flags: uninsdeletekey; Tasks: pdfassoc
Root: HKA; Subkey: "Software\Classes\{#ProgId}\DefaultIcon"; ValueType: string; ValueData: """{app}\{#MyAppExe}"",0"; Tasks: pdfassoc
Root: HKA; Subkey: "Software\Classes\{#ProgId}\shell\open\command"; ValueType: string; ValueData: """{app}\{#MyAppExe}"" ""%1"""; Tasks: pdfassoc
Root: HKA; Subkey: "Software\Classes\.pdf\OpenWithProgids"; ValueType: string; ValueName: "{#ProgId}"; ValueData: ""; Flags: uninsdeletevalue; Tasks: pdfassoc
Root: HKA; Subkey: "Software\Classes\Applications\{#MyAppExe}\SupportedTypes"; ValueType: string; ValueName: ".pdf"; ValueData: ""; Flags: uninsdeletekey; Tasks: pdfassoc
Root: HKA; Subkey: "Software\Classes\Applications\{#MyAppExe}\shell\open\command"; ValueType: string; ValueData: """{app}\{#MyAppExe}"" ""%1"""; Tasks: pdfassoc
Root: HKA; Subkey: "Software\Smirk PDF\Capabilities"; ValueType: string; ValueName: "ApplicationName"; ValueData: "{#MyAppName}"; Flags: uninsdeletekey; Tasks: pdfassoc
Root: HKA; Subkey: "Software\Smirk PDF\Capabilities"; ValueType: string; ValueName: "ApplicationDescription"; ValueData: "Read, edit and sign PDF files"; Tasks: pdfassoc
Root: HKA; Subkey: "Software\Smirk PDF\Capabilities\FileAssociations"; ValueType: string; ValueName: ".pdf"; ValueData: "{#ProgId}"; Tasks: pdfassoc
Root: HKA; Subkey: "Software\RegisteredApplications"; ValueType: string; ValueName: "{#MyAppName}"; ValueData: "Software\Smirk PDF\Capabilities"; Flags: uninsdeletevalue; Tasks: pdfassoc

[Run]
Filename: "{app}\{#MyAppExe}"; Description: "{cm:LaunchProgram,{#MyAppName}}"; Flags: nowait postinstall skipifsilent
; In-app updates run this installer with /VERYSILENT after the app has quit: start it again.
Filename: "{app}\{#MyAppExe}"; Flags: nowait; Check: WizardSilent

; Settings and saved signatures live in %LOCALAPPDATA%\pdfool (NW.js data dir), not in {app},
; so uninstalling or updating never deletes them.
