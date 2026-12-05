; ------------------------------------------------------------
;  Kina — Inno Setup 7 Installer Script (Clean Layout, Icon & Uninstall)
; ------------------------------------------------------------
[Setup]
AppId={{8F64A12E-5C79-4E31-9B18-7A2F4D91C3E0}
AppName=Kina
AppVersion=1.1.0
AppPublisher=Player & Kina
DefaultDirName={localappdata}\Programs\Kina
DefaultGroupName=Kina
PrivilegesRequired=lowest
OutputDir=D:\---Antigravity_Project---\Kina-Pet\dist
OutputBaseFilename=Kina-Setup
SetupIconFile=D:\---Antigravity_Project---\Kina-Pet\src\kina_neko.ico
UninstallDisplayIcon={app}\resources\kina_neko.ico
Compression=lzma2/fast
SolidCompression=yes
WizardStyle=modern
DisableProgramGroupPage=yes
CloseApplications=no

[Languages]
Name: "default"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[InstallDelete]
Type: files; Name: "{autodesktop}\Kina.lnk"
Type: files; Name: "{app}\Kina.exe"
Type: files; Name: "{app}\Uninstall.exe"

[Dirs]
Name: "{app}\KinaData"
Name: "{app}\resources"; Attribs: hidden

[Files]
Source: "D:\---Antigravity_Project---\Kina-Pet\dist\Kina\Kina.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\---Antigravity_Project---\Kina-Pet\dist\Kina\Uninstall.exe"; DestDir: "{app}"; Flags: ignoreversion
Source: "D:\---Antigravity_Project---\Kina-Pet\dist\Kina\KinaData\*"; DestDir: "{app}\KinaData"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "D:\---Antigravity_Project---\Kina-Pet\src\kina_neko.ico"; DestDir: "{app}\resources"; Attribs: hidden; Flags: ignoreversion
Source: "D:\---Antigravity_Project---\Kina-Pet\dist\Kina\resources\runtime\*"; DestDir: "{app}\resources\runtime"; Attribs: hidden; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "D:\---Antigravity_Project---\Kina-Pet\dist\Kina\resources\app\package.json"; DestDir: "{app}\resources\app"; Attribs: hidden; Flags: ignoreversion
Source: "D:\---Antigravity_Project---\Kina-Pet\dist\Kina\resources\app\src\*"; DestDir: "{app}\resources\app\src"; Attribs: hidden; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Kina"; Filename: "{app}\Kina.exe"; IconFilename: "{app}\resources\kina_neko.ico"
Name: "{group}\Uninstall Kina"; Filename: "{app}\Uninstall.exe"; IconFilename: "{app}\resources\kina_neko.ico"
Name: "{autodesktop}\Kina"; Filename: "{app}\Kina.exe"; IconFilename: "{app}\resources\kina_neko.ico"; Tasks: desktopicon

[Registry]
; Truly Auto-Run saat Windows menyala
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "Kina"; ValueData: """{app}\Kina.exe"""; Flags: uninsdeletevalue

[Run]
Filename: "cmd.exe"; Parameters: "/c attrib +h ""{app}\unins000.exe"" & attrib +h ""{app}\unins000.dat"" & mklink /J ""{app}\resources\app\KinaData"" ""{app}\KinaData"""; Flags: runhidden
Filename: "powershell.exe"; Parameters: "-NoProfile -NonInteractive -WindowStyle Hidden -Command ""Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class Sh {{ [DllImport(\""shell32.dll\"", CharSet=CharSet.Unicode)] public static extern void SHChangeNotify(int e, int f, string a, string b); }}'; [Sh]::SHChangeNotify(0x00000004, 0x1005, '{app}\Kina.exe', $null); [Sh]::SHChangeNotify(0x00000002, 0x1005, '{app}\Kina.exe', $null); [Sh]::SHChangeNotify(0x00002000, 0x1005, '{app}\Kina.exe', $null); [Sh]::SHChangeNotify(0x00001000, 0x1005, '{app}', $null); [Sh]::SHChangeNotify(0x08000000, 0x0000, $null, $null)"""; Flags: runhidden nowait
Filename: "powershell.exe"; Parameters: "-NoProfile -NonInteractive -WindowStyle Hidden -Command ""$s=(New-Object -ComObject WScript.Shell).CreateShortcut([Environment]::GetFolderPath('Desktop')+'\Kina.lnk');$s.TargetPath='{app}\Kina.exe';$s.WorkingDirectory='{app}';$s.IconLocation='{app}\resources\kina_neko.ico,0';$s.Save()"""; Description: "Tambahkan icon Kina ke Desktop"; Flags: postinstall runhidden skipifsilent
Filename: "{app}\Kina.exe"; Description: "Jalankan Kina sekarang (Ctrl+Alt+K)"; Flags: nowait postinstall skipifsilent
Filename: "{app}\Kina.exe"; Flags: nowait; Check: ShouldRelaunchAfterSilent

[Code]
function ShouldRelaunchAfterSilent(): Boolean;
var
  I: Integer;
begin
  Result := False;
  for I := 1 to ParamCount do
  begin
    if CompareText(ParamStr(I), '/RELAUNCH=1') = 0 then
    begin
      Result := True;
      Exit;
    end;
  end;
end;

[UninstallRun]
Filename: "taskkill.exe"; Parameters: "/F /IM Kina.exe"; Flags: runhidden; RunOnceId: "KillRunningKina"
Filename: "cmd.exe"; Parameters: "/c rmdir ""{app}\resources\app\KinaData"""; Flags: runhidden; RunOnceId: "RemoveKinaDataJunction"

[UninstallDelete]
Type: files; Name: "{autodesktop}\Kina.lnk"
Type: filesandordirs; Name: "{app}\resources"
Type: filesandordirs; Name: "{app}\KinaData"
Type: filesandordirs; Name: "{app}"
