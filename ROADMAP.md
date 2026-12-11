# Cybersecurity curriculum

From web developer to job-ready security practitioner. Strong foundations, web security early, specialization last.

- **Unit of measure:** the session, a block of about 2.5 hours. The plan is 244 sessions (about 610 hours) in 14 phases.
- **Pace:** 3 sessions a week by default, which finishes in about 81 weeks (19 months). The end date is a forecast that moves with your real pace; see [How the timeline adjusts](#how-the-timeline-adjusts).
- **Budget:** free tools first, one paid lab subscription (about 14 to 25 USD a month) only where needed. Certification exams are extra and optional. Working with the AI mentor needs your own Claude subscription, which is not counted here.
- **Proof:** public portfolio, certifications, real findings, interview readiness
- **Progress:** tracked in the local tracker app (`npm start`, then http://localhost:4310). Your data lives in `my/`, which is never shared.
- **Revision 3, 10 Dec 2026.** History is in the [review log](#review-log) at the end.

## How to read this plan

The order follows one rule: **you can't attack or defend what you don't understand.** Every attack is a system doing exactly what it was built to do, on input its designer didn't expect. So we learn how each layer works before we learn how it breaks, and how it breaks before we learn how to detect and prevent it.

Web security comes early because it is where your experience already gives you depth, and it produces job-relevant work within months. The deeper science (cryptography, computer internals, the lower network layers) follows directly after, with nothing removed.

Three ideas run through every phase:

1. **Trust boundaries.** Where does data cross from someone you don't trust to something you do? Nearly every vulnerability lives on such a line.
2. **Data versus code.** SQL injection, XSS, buffer overflows and prompt injection are the same bug: input meant as data gets interpreted as instructions. One important difference: SQL injection has a complete fix (parameterized queries) and prompt injection has none yet. With AI systems you assume the model will be fooled and limit what it is allowed to do.
3. **The attacker's economics.** Security is never absolute. It raises the cost of an attack above its value. AI is changing both sides of that sum, which is why it appears throughout this plan.

## How a topic works

A topic usually takes three sessions, one of each kind:

| Session | What happens |
|---|---|
| **Understand** | A written lesson on the concept and the science behind it, with small exercises as you read. |
| **Build** | You build something that makes the concept concrete: a tool, a parser, a toy implementation. |
| **Break and review** | A lab or CTF challenge that attacks what you built or studied, a short quiz, and a write-up in your own words. |

Rules of the house:

- **Explain it back.** Each topic ends with you explaining it from memory, as if to an interviewer.
- **Phase gates.** Each phase ends with a checkpoint: a practical challenge, a quiz and a mock interview round.
- **Spaced review.** Every exercise you miss becomes a knowledge gap that returns as a review card after 3 days, then 7, 21 and 60, until you have it right four times in a row. Checkpoint quizzes also draw on earlier phases.
- **Legal line.** You attack only your own lab, platforms built for it, or targets with written permission.

## How the timeline adjusts

Nothing in this plan is tied to a calendar date. Progress is counted in sessions completed, and the finish date is recalculated from your pace.

- **Any block of time counts.** A session is a unit of content planned for about 2.5 hours. A 10-hour weekend covers about 4 of them; a 75-minute evening gets you halfway through one, and it stays open until you finish it. You log the hours each session really took.
- **Long blocks get a different shape.** In a 10-hour day we chain Understand, Build and Break for one topic and add a fourth session of a longer lab or project work, so the time goes into depth and not into rushing ahead on tired recall.
- **Phases are gated by checkpoints, not dates.** If a topic needs more sessions than planned, it takes them, and the forecast moves. If you fly through one, we bank the time.
- **The forecast is always visible.** The tracker app shows the projected finish and both job windows for whatever pace you select, and measures your real pace from the sessions you log.

| Pace | Hours a week | Time to finish |
|---|---|---|
| 2 sessions a week | 5 | about 122 weeks (28 months) |
| **3 sessions a week** | **7.5** | **about 81 weeks (19 months)** |
| 4 sessions a week | 10 | about 61 weeks (14 months) |
| 3 a week plus one 10-hour weekend a month | about 10 | about 62 weeks (14 months) |

## Threads that run the whole way

| Thread | What it means in practice |
|---|---|
| **Publish from the first lab** | Every lab produces a short public write-up, starting in Phase 1. |
| **Security at your current job** | Volunteer for threat models, dependency triage, security reviews of pull requests. An internal move from developer to security is the most realistic first security job. |
| **Working with AI** | Attempt every exercise unaided first, then use an AI assistant and verify what it tells you. Phase gates are done without AI, plus one AI-assisted task where you critique the output. |
| **Standard of the topic** | A 20-minute reading of one real standard at its current version, tied to the topic. |
| **Field review every 36 sessions** | One session on what moved in the field, and the plan is adjusted. Six of these are built into the phase totals below, at sessions 36, 72, 108, 144, 180 and 216. |

## Your lab

The lab plan is written for an Apple Silicon Mac (arm64) with 16 GB of RAM or more and Docker installed. On an x86 machine or on Linux, use VirtualBox or virt-manager with x86 images in place of UTM, and ask your mentor to adapt the steps. The terminal exercises need a macOS or Linux shell; on Windows, use WSL.

- **Linux VMs** run through UTM (free), using ARM builds of Kali and Ubuntu.
- **Windows:** Windows Server 2025 has an ARM64 build that people run in UTM, so a small local Active Directory lab may be possible. We test that in Phase 9 and fall back to a hosted lab if it fights us.
- **x86-64 binaries** for Phase 7 run on browser-based platforms, which avoids emulation.

## The phases at a glance

Weeks are shown at the default pace of 3 sessions a week.

| # | Phase | Sessions | Hours | Ends at session | About week |
|---|---|---|---|---|---|
| 0 | Orientation and lab setup | 4 | 10 | 4 | 1 |
| 1 | Linux and the command line | 12 | 30 | 16 | 5 |
| 2 | Networking I: how the web travels | 6 | 15 | 22 | 7 |
| 3 | Web and application security | 37 | 92.5 | 59 | 20 |
| 4 | Cryptography | 19 | 47.5 | 78 | 26 |
| 5 | Identity and AI systems security | 10 | 25 | 88 | 29 |
| 6 | How computers really work | 16 | 40 | 104 | 35 |
| 7 | Binary exploitation and reverse engineering | 13 | 32.5 | 117 | 39 |
| 8 | Networking II: the lower layers and their attacks | 12 | 30 | 129 | 43 |
| 9 | Offensive security: systems and networks | 47 | 117.5 | 176 | 59 |
| 10 | Defensive security and detection engineering | 23 | 57.5 | 199 | 66 |
| 11 | Cloud, containers and software supply chain | 19 | 47.5 | 218 | 73 |
| 12 | Governance, risk and regulation | 6 | 15 | 224 | 75 |
| 13 | Specialization, capstone and job hunt | 20 | 50 | 244 | 81 |

A paid lab subscription is needed only in Phase 9, and optionally in Phase 10.

---

## Phase 0: Orientation and lab setup (4 sessions)

**Why:** A shared vocabulary and a safe place to break things.

**Concepts**
- Confidentiality, integrity, availability; authentication, authorization, accounting
- Threat, vulnerability, exploit, risk; attack surface; defense in depth; least privilege
- The three ideas; threat modeling in one page
- Law and ethics: authorization, scope, responsible disclosure
- A map of the industry in 2026: which roles are growing, which are shrinking, and how AI changed entry-level work
- The rule for using AI while you study

**Build:** UTM with a Kali VM and an Ubuntu target, an isolated lab network, a public Git repository for your portfolio, a note-taking system.

**Break:** Threat-model an app you built yourself. Find three trust boundaries in it.

**Checkpoint:** Lab works end to end; you can explain CIA and the three ideas with your own examples.

## Phase 1: Linux and the command line (12 sessions)

**Why:** Most servers, security tools and targets run Linux.

**Concepts**
- Filesystem layout, everything-is-a-file, inodes and links
- Users, groups, permissions, SUID/SGID, capabilities, sudo
- Processes, signals, file descriptors, pipes and redirection
- Services (systemd), cron, logs, package management
- SSH: keys, agents, tunnels
- Bash scripting; text processing with grep, sed, awk, jq
- Python for security scripting

**Build:** A permission auditor that finds SUID binaries and world-writable files; a log parser that spots failed-login bursts; dotfiles for your lab.

**Break:** OverTheWire Bandit, all levels. First local privilege escalation through a misconfigured SUID binary. **First public write-up.**

**Checkpoint:** Timed terminal challenge with no GUI, no search engine and no AI.

## Phase 2: Networking I: how the web travels (6 sessions)

**Why:** Exactly the networking that web security stands on. The lower layers come back in full in Phase 8.

**Concepts**
- Layered models and why layering matters for security
- IP addresses and ports; TCP in working detail (handshake, state) and UDP
- DNS: resolution, record types, caching
- HTTP/1.1, HTTP/2 and HTTP/3 at the wire level; proxies
- TLS from the outside: what it protects and what it doesn't
- Wireshark and tcpdump basics

**Build:** An HTTP server on raw sockets; a DNS resolver that walks from the root servers.

**Break:** Capture and dissect your own browser's traffic; packet-capture challenges on HTTP and DNS.

**Checkpoint:** "What happens when you type a URL and press Enter?" answered for 10 minutes, from DNS to rendered page. (We extend it down to the frames in Phase 8.)

## Phase 3: Web and application security (37 sessions)

**Why:** Your developer background becomes an advantage here, and it is the largest job market.

**Concepts**
- The browser security model: same-origin policy, CORS, cookies and their flags, CSP
- Sessions and authentication basics (identity gets its own phase after cryptography)
- Access control failures: IDOR, privilege escalation, multi-tenant leaks
- Injection: SQL, NoSQL, command, template (SSTI)
- XSS (reflected, stored, DOM), CSRF, clickjacking
- SSRF, XXE, insecure deserialization, file upload, path traversal
- Request smuggling, cache poisoning, race conditions, business logic flaws
- API security (REST and GraphQL); prototype pollution and other JavaScript-specific bugs
- **Software supply chain in the npm world:** self-spreading package worms, compromised build pipelines, install scripts, lockfiles, provenance and trusted publishing
- Mobile app security basics: storage, transport, reversing an APK
- Secure code review; threat modeling with STRIDE
- Standards at current versions: OWASP Top 10:2025, OWASP API Security Top 10, ASVS 5.0

**Build**
- A deliberately vulnerable app in TypeScript with one bug per class, then the fixed version with tests proving each fix
- A small intercepting proxy
- A custom scanner for one bug class
- An audit and hardening of a real npm project and its CI (pinned actions, install-script controls, SBOM)

**Break:** PortSwigger Web Security Academy (free), all apprentice and practitioner labs; OWASP Juice Shop end to end; a code review of a real open-source project.

**Checkpoint:** A full web pentest of a target app with a professional report. Mock application security interview.

**Optional certification:** Burp Suite Certified Practitioner (needs a paid Burp Suite Professional licence).

*Includes the first field review.*

## Phase 4: Cryptography (19 sessions)

**Why:** The mathematics that makes trust possible over hostile networks. You have just used TLS, cookies, tokens and password hashes for 37 sessions; now you learn why they work and how they fail.

**Concepts**
- Modular arithmetic, primes, XOR, probability, entropy; randomness
- Symmetric encryption: stream and block ciphers, AES and its modes (ECB, CBC, CTR, GCM)
- Hash functions, MACs, HMAC, authenticated encryption
- Public-key crypto: RSA, Diffie-Hellman, elliptic curves, signatures
- Forward secrecy and the TLS 1.3 handshake step by step
- Certificates, PKI, certificate transparency
- Password storage: salting, bcrypt, scrypt, Argon2; cracking economics
- **Post-quantum cryptography, hands on:** the NIST standards FIPS 203, 204 and 205, hybrid key exchange in TLS, "harvest now, decrypt later", crypto-agility, and the migration timeline that retires today's public-key algorithms in the 2030s

**Build:** Toy RSA and toy Diffie-Hellman from scratch; a password hasher and a cracker for it; a TLS handshake with a hybrid post-quantum key exchange, walked through by hand in Wireshark.

**Break:** Cryptopals sets 1 to 3: repeating-key XOR, ECB detection, CBC bit-flipping, the padding oracle attack. Crack a hash dump with hashcat.

**Checkpoint:** Review a piece of code that uses crypto and find five mistakes. Explain why "never roll your own crypto" is true, using what you broke.

*Includes a field review.*

## Phase 5: Identity and AI systems security (10 sessions)

**Why:** The two areas where attacks moved fastest in 2025 and 2026. Most intrusions now abuse identities with no malware involved, and AI agents mix untrusted data with real permissions. Both build on web security, and identity builds on the signatures and key exchange you just learned.

**Part 1: Identity (6 sessions)**
- SSO, SAML, OAuth 2.0, OpenID Connect and JWT in depth; cloud identity providers (Entra ID, Okta)
- Passkeys and FIDO2, and why they resist phishing
- How MFA gets bypassed: adversary-in-the-middle phishing kits, token and refresh-token theft, device-code and consent phishing, MFA fatigue, help-desk social engineering
- Non-human identities: service accounts, API keys, SaaS-to-SaaS OAuth grants
- NIST SP 800-63-4, the digital identity guideline

**Part 2: AI systems and agents (4 sessions)**
- Direct and indirect prompt injection; why there is no complete fix
- The dangerous combination: private data, untrusted content and a way to send data out
- Agents and tools: tool misuse, excessive agency, agent identity and privilege, memory and RAG poisoning, tool poisoning in MCP servers
- Insecure output handling; model and data supply chain
- Standards: OWASP Top 10 for LLM Applications, OWASP Top 10 for Agentic Applications (Dec 2025), MITRE ATLAS

**Build:** An OpenID Connect login with passkeys. A small TypeScript agent with retrieval and two MCP tools, then hardened with least privilege, human approval and egress control.

**Break:** Attack your own login with an adversary-in-the-middle proxy and steal a session, then detect the token replay. PortSwigger's Web LLM attack labs; Damn Vulnerable MCP Server; Gandalf; then your own agent.

**Checkpoint:** A short security review of an AI feature and its login flow, written for a product team.

**First job window (session 88, about week 29 at 3 a week):** Security-minded developer, product security, or an internal move at your current employer. Postings titled "junior application security" often ask for years of experience, so the realistic route is sideways from development. Start low-volume applications and networking here, and keep studying.

## Phase 6: How computers really work (16 sessions)

**Why:** Memory corruption, malware and exploitation make no sense without knowing what a program is at run time. This is the science most self-taught people skip.

**Concepts**
- Binary, hex, endianness, integers and their overflows, text encodings
- C: pointers, arrays, strings, structs, manual memory management
- Compilation, linking, loading; the ELF file format
- Process memory layout: stack, heap, code, data; stack frames and calling conventions
- Assembly reading skills (ARM64 on your machine, x86-64 by comparison)
- System calls, user mode versus kernel mode, virtual memory
- Debugging with gdb/lldb; tracing with strace/ltrace
- Why the industry is moving to memory-safe languages

**Build:** Your own `hexdump`, `strings` and a minimal shell in C; a tiny memory allocator.

**Break:** Crash your own C programs on purpose: stack overflow, use-after-free, integer overflow, format string. Watch each one in the debugger.

**Checkpoint:** Given a small binary and a debugger, explain what it does and where its bug is. Draw a stack frame from memory.

## Phase 7: Binary exploitation and reverse engineering (13 sessions)

**Why:** Directly after Phase 6, while memory layout is fresh. You must understand memory corruption and be able to read a binary, without becoming an exploit developer.

**Concepts**
- Stack buffer overflows and control of the instruction pointer
- Mitigations and why each exists: stack canaries, NX/DEP, ASLR, PIE, RELRO
- Return-oriented programming in outline; heap bugs in outline
- Static analysis with Ghidra; dynamic analysis with a debugger
- Malware analysis basics: safe handling, behavior, indicators of compromise
- **AI-driven vulnerability discovery:** what automated systems can now find and patch, and why the scarce skill is moving from finding bugs to judging, triaging and fixing them

**Build:** A working exploit for your own vulnerable C program, first with mitigations off, then defeating them one at a time.

**Break:** pwn.college introductory modules and picoCTF binary and reversing challenges. One session reversing a binary with an AI assistant beside Ghidra and documenting where it was wrong.

**Checkpoint:** Reverse a small crackme and exploit a small overflow, with a write-up of each.

*Includes a field review.*

## Phase 8: Networking II: the lower layers and their attacks (12 sessions)

**Why:** Everything below HTTP, which is where network attacks, pivoting and network detection live. It leads straight into offensive security.

**Concepts**
- Ethernet, MAC addresses, ARP, switches, VLANs
- IP addressing and subnetting in depth, routing, NAT, ICMP
- TCP sequence numbers and state in depth
- DNSSEC and DNS abuse
- Firewalls, VPNs, Wi-Fi security, network segmentation
- Zero trust architecture (NIST SP 800-207)
- Why internet-facing edge devices and VPN appliances are a favorite way in
- Wireshark and tcpdump fluency

**Build:** A TCP port scanner; a packet sniffer. Mix of Python and TypeScript.

**Break:** ARP spoofing and a man-in-the-middle in your lab; DNS spoofing; packet-capture forensics challenges; then run nmap and explain every packet it sends.

**Checkpoint:** The URL question again, now for 15 minutes and down to the frames. Diagnose a broken network from a capture file.

## Phase 9: Offensive security: systems and networks (47 sessions)

**Why:** The full attack lifecycle against hosts and corporate networks, which is also what defenders need to recognize. This is the longest phase because skill here comes only from volume.

**Concepts**
- Methodology: reconnaissance, enumeration, exploitation, post-exploitation, reporting
- MITRE ATT&CK as the map (v19 in 2026 split Defense Evasion into Stealth and Defense Impairment) and the kill chain
- OSINT and external reconnaissance
- Service enumeration (SMB, FTP, SSH, SNMP, databases); vulnerability research, CVEs and CVSS
- Exploitation with and without Metasploit; shells, payloads, staging
- Linux privilege escalation; Windows internals and Windows privilege escalation
- Active Directory: Kerberos, NTLM, Kerberoasting, pass-the-hash, BloodHound, delegation abuse
- Living off the land and how attackers evade EDR, in outline
- Pivoting, tunneling, lateral movement; password attacks
- Modern social engineering: phishing, voice phishing, help-desk pretexts, deepfakes, and the verification procedures that stop them
- How attackers use AI: faster reconnaissance, exploit development, and largely automated campaigns
- Writing a pentest report a client can act on

**Build:** Your own enumeration script; a reverse shell handler; a reusable report template; a methodology checklist.

**Break:** 15 to 20 machines on Hack The Box or TryHackMe, easy to medium, each with a write-up; an Active Directory lab attacked end to end.

**Checkpoint:** A 24-hour mock exam: several machines, then a report. It can be one long weekend or spread over sessions.

**Optional certification:** a practical pentest exam (HTB CPTS, PNPT or eJPT), only if you choose the pentest track.

*Includes a field review.*

## Phase 10: Defensive security and detection engineering (23 sessions)

**Why:** Most security jobs are defensive. Routine alert triage is being automated, so this phase aims at the work that remains and grows: engineering detections, automating response, and deciding what to fix first.

**Concepts**
- Logging and telemetry: Linux, Windows event logs and Sysmon, network, cloud and identity sources
- SIEM concepts and query languages; Sigma rules
- **Detection as code:** rules in Git, tested in CI, mapped to ATT&CK; false positives and the pyramid of pain
- Network monitoring with Zeek and Suricata; how EDR works; eBPF-based sensors
- Incident response lifecycle; ransomware and extortion as the dominant case
- Digital forensics: disk, memory (Volatility), timeline analysis, chain of custody
- Threat intelligence and hunting
- Hardening: CIS benchmarks, patching, baselines
- **Vulnerability and exposure management:** CVSS v4, EPSS, the CISA Known Exploited Vulnerabilities list, attack surface management, and how to prioritize when the public vulnerability database no longer scores everything
- **AI in the SOC:** what LLM triage does well, where it fails, and how to evaluate it

**Build:** A detection lab (Wazuh or Elastic) fed by your VMs; a Git repository of tested detections for the attacks you ran in Phases 3, 5 and 9; an LLM-assisted triage pipeline with a measured error rate; an incident response playbook.

**Break:** Purple teaming against yourself: attack, find it in the logs, write the detection. Blue-team challenges on CyberDefenders or Blue Team Labs Online. Read one published AI-orchestrated intrusion report and map it to ATT&CK and ATLAS.

**Checkpoint:** Investigate a staged incident from raw evidence and write the incident report. Mock detection engineer interview.

*Includes a field review.*

## Phase 11: Cloud, containers and software supply chain (19 sessions)

**Why:** Modern infrastructure is cloud infrastructure, and these roles reward people who can code.

**Concepts**
- The shared responsibility model
- IAM as the real cloud perimeter (AWS as the reference cloud; Entra ID and hybrid identity in outline)
- Common misconfigurations: public storage, over-permissive roles, exposed metadata services
- SaaS security; cloud logging and detection
- Container internals (namespaces, cgroups) and escapes; Kubernetes attack paths
- Infrastructure as code and scanning it
- CI/CD and GitHub Actions hardening; secrets management
- Supply chain integrity: SLSA, Sigstore, SBOM formats (CycloneDX, SPDX), the Secure Software Development Framework (NIST SP 800-218)
- **AI-generated code:** the flaws it tends to contain, hallucinated package names that attackers register ("slopsquatting"), secrets leaking through AI tools
- SAST, DAST, dependency scanning and AI code review in a pipeline

**Build:** A small app deployed with infrastructure as code and a pipeline that runs security checks on every commit, including a check that blocks non-existent or brand-new packages and a secret scanner. A least-privilege IAM design.

**Break:** flaws.cloud and flaws2.cloud if still online, CloudFoxable or CloudGoat on AWS free tier; a container escape in your lab; have an AI assistant generate an app, then audit it and publish the findings.

**Checkpoint:** Security review of a cloud architecture, with findings ranked by risk.

**Second job window (session 218, about week 73 at 3 a week):** Detection engineering, cloud security and security automation roles. Entry-level alert-triage roles are shrinking, so we aim one step past them.

*Includes a field review.*

## Phase 12: Governance, risk and regulation (6 sessions)

**Why:** Security exists to manage business risk. This is the vocabulary of managers, auditors and interviewers. The weekly standards readings mean this phase consolidates and doesn't start from zero.

**Concepts**
- Risk assessment and treatment; qualitative and quantitative risk
- Frameworks: NIST CSF 2.0, ISO 27001:2022, CIS Controls v8.1, SOC 2, PCI DSS 4.0.1
- European regulation: GDPR, NIS2, DORA, the Cyber Resilience Act
- AI governance: NIST AI Risk Management Framework, ISO/IEC 42001, the EU AI Act
- Secure by design; privacy engineering
- Policies, security awareness, business continuity, third-party risk

**Build:** A risk register (including an AI-system risk) and two short policies (security, and acceptable AI use) for a fictional company based on your app.

**Checkpoint:** Present the risk register to your mentor as if to the board.

**Optional add-on, about 6 more sessions:** gap review against the exam objectives, practice exams to 85 percent, then CompTIA Security+. The exam changed in November 2026 (SY0-801), so use only material written for that version. This is optional because of its cost, not for lack of room; say the word and it becomes part of the plan.

## Phase 13: Specialization, capstone and job hunt (20 sessions)

**Why:** By now you'll know which work you enjoy. We go deep in one track and turn everything into job offers.

**Choose one track**
- **Application security:** advanced web exploitation, code review at scale, advanced mobile
- **AI and agent security:** AI red teaming with tools such as garak, PyRIT and promptfoo; practice on Microsoft's AI Red Teaming Playground Labs and Gray Swan Arena
- **Penetration testing:** harder machines, advanced Active Directory, a practical exam
- **Detection and response:** advanced detection engineering, malware analysis, threat hunting
- **Cloud security:** multi-account architecture, Kubernetes in depth, cloud attack paths

**Electives outside the core,** if one pulls you: industrial control systems, IoT, hardware and firmware, confidential computing.

**Capstone:** One substantial public project in your track. Examples: a red-team report on an open-source AI agent with a reusable test harness; an open-source security tool; a purple-team lab with published detections.

**Real findings:** A sustained bug bounty or open-source audit effort. Aim first for a merged security fix, then for an accepted bounty report; automated tools now find the easy bugs at scale, so a well-argued fix shows more than a duplicate report.

**Job hunt:** CV and profile rebuilt around evidence; portfolio site polished; mock interviews (technical, scenario, behavioral); applications tracked weekly.

---

## What you will have at the end

| Proof | What it consists of |
|---|---|
| **Portfolio** | About fifteen tools you built, 50 or more write-ups published from Phase 1 onward, three professional-style reports (web pentest, network pentest, incident), an audit of AI-generated code, and a capstone. |
| **Certifications** | Chosen by track and budget from the table below. None is required to finish the plan. |
| **Real findings** | At least one merged security fix or accepted bug bounty report. |
| **Interview readiness** | A mock interview passed at every phase gate and a question bank built from your own weak spots. |

## Certifications and what they really cost

Prices are approximate, came mostly from third-party sources in December 2026, and must be checked before you book anything.

| Certification | When | Rough cost | Verdict |
|---|---|---|---|
| Burp Suite Certified Practitioner | After Phase 3 | Exam fee plus a Burp Suite Professional licence (about 475 USD a year) | Best fit for your background. Time the exam inside one licence year. |
| HTB CPTS, PNPT or eJPT | After Phase 9 | Roughly 250 to 550 USD | Only if you choose the pentest track. |
| Blue Team Level 1 | After Phase 10 | About 400 GBP | Only if you choose detection and response; employer recognition is less proven. |
| CompTIA Security+ (SY0-801) | After Phase 12 | About 440 USD | A CV filter mainly for US, government and managed-service roles. Take it if postings in your market ask for it. |
| OSCP | Later | About 1,700 USD | Wait until an employer pays. |
| AI security certifications | Not yet | Varies | New in 2026 and not yet a hiring filter. A portfolio counts for more. |

A full certification path adds roughly 900 to 1,500 USD on top of the monthly lab budget, so we decide at each gate.

## Monthly spend, and when

| When | What |
|---|---|
| Phases 0 to 8 | Nothing. The free resources are better than most paid material. |
| Phase 9 | Hack The Box or TryHackMe subscription, roughly 14 to 25 USD a month. |
| Phase 10 | Optional blue-team platform, only if the free challenges run out. |
| Phase 11 | AWS free tier; a few dollars at most if you tear labs down after each session. |

## Standards and versions this plan refers to

Checked on 10 Dec 2026. Standards move; we re-check at each field review.

| Standard | Version | Used in |
|---|---|---|
| OWASP Top 10 | 2025 | Phase 3 |
| OWASP ASVS | 5.0 | Phase 3 |
| NIST post-quantum standards | FIPS 203, 204, 205 | Phase 4 |
| OWASP Top 10 for LLM Applications | 2025 edition; a 2026 edition was announced | Phase 5 |
| OWASP Top 10 for Agentic Applications | First edition, Dec 2025 | Phase 5 |
| NIST SP 800-63 (digital identity) | Revision 4 | Phase 5 |
| MITRE ATT&CK | v19 and later | Phases 9 and 10 |
| CVSS | v4.0 | Phase 10 |
| SLSA | v1.2 | Phase 11 |
| NIST CSF | 2.0 | Phase 12 |
| CompTIA Security+ | SY0-801 | Phase 12 add-on |

## Review log

**Revision 3, 10 Dec 2026.** Goals for this revision: keep the foundations, move web earlier, restore everything cut in revision 2, extend the duration and never cut material to make room, plan for 3 sessions a week with occasional 10-hour weekends, and make the timeline adjust to the learner's pace.

- **Measured in sessions, not weeks.** 244 sessions; the calendar is a forecast from your pace.
- **Web security moved from session 59 to session 23.** Networking was split: the part web needs comes first (Phase 2), the lower layers come later in full (Phase 8).
- **New order after web:** cryptography, identity and AI, computer internals, binary exploitation (now directly after internals), networking II, offensive security.
- **Restored:** all Bandit levels, dotfiles, the memory allocator, toy Diffie-Hellman, Cryptopals set 3, all PortSwigger apprentice and practitioner labs, Juice Shop, the intercepting proxy, the custom scanner, mobile security, VLANs and Wi-Fi, the reverse shell handler, 15 to 20 machines, the 24-hour mock exam, defeating mitigations one at a time, disk forensics, hardening.
- **Phases resized to the time the work needs.** Review showed that web and offensive security did not fit their original hours, so they grew: web to 37 sessions, offensive to 47.
- **Everything added in revision 2 is kept.**
- **Still optional:** Security+ and the other exams, because of cost.

**Revision 2, 10 Dec 2026.** Two independent reviews. Added identity and AI systems security, AI topics in every later phase, npm supply chain, vulnerability and exposure management, detection as code, hands-on post-quantum cryptography, European regulation, the running threads, current standard versions and honest certification costs. Reworded both job windows away from junior AppSec titles and tier-1 SOC.

**Revision 1, 10 Dec 2026.** First plan: 12 phases, 90 weeks at 5 hours a week.
