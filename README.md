<div align="center">

<a href="https://f0xk3y.github.io/AD-Notes/en/">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/banner-dark.png">
    <img src="docs/banner-light.png" alt="From a normal user to the whole forest: Active Directory red team notes, in Arabic and English" width="100%">
  </picture>
</a>

<a href="https://f0xk3y.github.io/AD-Notes/en/"><img src="docs/read-en.png" alt="Read in English" height="40"></a>&nbsp;&nbsp;<a href="https://f0xk3y.github.io/AD-Notes/"><img src="docs/read-ar.png" alt="اقرأ بالعربي" height="40"></a>

![9 notes](https://img.shields.io/badge/notes-9-4d606b)
![510 sections](https://img.shields.io/badge/sections-510-4d606b)
![415 command blocks](https://img.shields.io/badge/command_blocks-415-4d606b)
![2 languages](https://img.shields.io/badge/languages-AR_%7C_EN-4d606b)
![Works offline](https://img.shields.io/badge/works-offline-1f7a4d)

</div>

Nine study notes on attacking and defending Active Directory, written while preparing for CRTP and CRTE. They follow the order of a real attack, and each technique comes with the idea behind it, the commands, the tools and how loud it is.

## The path

The notes are grouped by the access you already have.

```mermaid
flowchart LR
    subgraph A["You have a normal user"]
        direction TB
        A1[Enumeration] --> A2[Windows Local PrivEsc] --> A3[AD Privilege Escalation]
    end
    subgraph B["You are admin on a machine"]
        direction TB
        B1[Lateral Movement] --> B2[Credential Dumping] --> B3[Kerberos Delegation]
    end
    subgraph C["You are Domain Admin"]
        direction TB
        C1[Domain Persistence] --> C2[Trusts and Cross-Forest]
    end
    A --> B ==> C
    T[Operational Tips] -.-> A & B & C
```

## The notes

| Note | What it covers | English | العربية |
|---|---|---|---|
| **Enumeration** | Users, computers, ACLs, GPOs and trusts, with PowerView and the AD Module side by side | [Read](https://f0xk3y.github.io/AD-Notes/en/AD-Enumeration-Cheatsheet.html) | [اقرأ](https://f0xk3y.github.io/AD-Notes/AD-Enumeration-Cheatsheet.html) |
| **Windows Local PrivEsc** | Stored passwords, privileges, services, tasks and DLLs, up to SYSTEM | [Read](https://f0xk3y.github.io/AD-Notes/en/Windows-Local-PrivEsc.html) | [اقرأ](https://f0xk3y.github.io/AD-Notes/Windows-Local-PrivEsc.html) |
| **AD Privilege Escalation** | Kerberoasting, AS-REP, gMSA, dMSA, LAPS, Shadow Credentials and GPO | [Read](https://f0xk3y.github.io/AD-Notes/en/AD-Privilege-Escalation.html) | [اقرأ](https://f0xk3y.github.io/AD-Notes/AD-Privilege-Escalation.html) |
| **Lateral Movement** | Moving between machines and reusing credentials | [Read](https://f0xk3y.github.io/AD-Notes/en/AD-Lateral-Movement.html) | [اقرأ](https://f0xk3y.github.io/AD-Notes/AD-Lateral-Movement.html) |
| **Credential Dumping** | LSASS, SAM, LSA Secrets, NTDS.dit and DCSync | [Read](https://f0xk3y.github.io/AD-Notes/en/AD-Credential-Dumping.html) | [اقرأ](https://f0xk3y.github.io/AD-Notes/AD-Credential-Dumping.html) |
| **Kerberos Delegation** | Unconstrained, Constrained and RBCD | [Read](https://f0xk3y.github.io/AD-Notes/en/AD-Kerberos-Delegation.html) | [اقرأ](https://f0xk3y.github.io/AD-Notes/AD-Kerberos-Delegation.html) |
| **Domain Persistence** | Forged tickets, DSRM, AdminSDHolder and ACL backdoors | [Read](https://f0xk3y.github.io/AD-Notes/en/AD-Domain-Persistence.html) | [اقرأ](https://f0xk3y.github.io/AD-Notes/AD-Domain-Persistence.html) |
| **Trusts and Cross-Forest** | From child to parent, and from one forest to another | [Read](https://f0xk3y.github.io/AD-Notes/en/AD-Trusts-Cross-Forest.html) | [اقرأ](https://f0xk3y.github.io/AD-Notes/AD-Trusts-Cross-Forest.html) |
| **Operational Tips** | Loading and moving tools, pivoting and dealing with protections | [Read](https://f0xk3y.github.io/AD-Notes/en/AD-Operational-Tips.html) | [اقرأ](https://f0xk3y.github.io/AD-Notes/AD-Operational-Tips.html) |

## In numbers

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/blocks-dark.png">
  <img src="docs/blocks-light.png" alt="Command blocks per note: Windows Local PrivEsc 151, Enumeration 93, Domain Persistence 38, Kerberos Delegation 37, AD Privilege Escalation 32, Trusts 19, Credential Dumping 17, Operational Tips 17, Lateral Movement 9">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/opsec-dark.png">
  <img src="docs/opsec-light.png" alt="OPSEC ratings across the notes: 63 quiet, 63 medium, 56 loud">
</picture>

**OPSEC levels:** 🟢 quiet, close to normal administration traffic. 🟡 medium, may be logged in MDI or a SIEM. 🔴 loud, easily detected by MDI, EDR or the event logs.

## The site

| English | العربية |
|---|---|
| ![English home page](docs/home-en.png) | ![Arabic home page](docs/home-ar.png) |

![A note in dark mode](docs/note-dark.png)

- Switching language keeps you at the same section.
- Search covers every note. Press `/` to open it.
- Light and dark modes, copy buttons, and a layout that works on a phone.
- No trackers and no outside requests. Download the folder and it works offline.

## Build it yourself

You need Node.js. There is nothing to install.

```bash
git clone https://github.com/f0xk3y/AD-Notes.git
cd AD-Notes
node build/build.mjs
```

The Arabic notes are the `.md` files in the main folder, and the English ones are in `en/`. Keep the headings of both in the same order, because the language switch relies on it.

## Credits

The notes build on public work by [HackTricks](https://book.hacktricks.wiki/), [The Hacker Recipes](https://www.thehacker.recipes/), [ired.team](https://www.ired.team/), [adsecurity.org](https://adsecurity.org/), [dirkjanm](https://dirkjanm.io/) and the authors of every linked tool. Each note lists its own references. Course slides and lab walkthroughs are not included. The fonts are Alexandria and IBM Plex, under the SIL Open Font License.

## Legal

For study, labs and tests you have written permission to run. Using these techniques on systems you are not authorized to test is illegal.
