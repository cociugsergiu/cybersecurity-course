# Build your lab

Phase 0, session 2. Kind: Build. Expect 2.5 to 4 hours, much of it waiting for downloads and installers. Written for an Apple Silicon Mac with UTM; the requirements are the same on any hypervisor, only the menus differ.

This is a Build session, so you get a specification and not a walkthrough. Work from the official documentation of each tool first. When you are stuck for more than about fifteen minutes, ask your mentor for a hint; hints come smallest first. The session is closed by your mentor after reviewing the result, not by the app.

## What you will have after this session

- An attacker machine (Kali Linux) and a target machine (Ubuntu Server) running as virtual machines on your computer
- A lab network on which the two can reach each other and the target can reach nothing else
- A way to throw a broken machine away and get a clean one back in minutes
- A public portfolio repository with its first commit
- A note-taking system you will actually use
- A short write-up of the lab, which is your first portfolio piece

## 1. Why a lab, and why isolated

From Phase 1 on you will run exploits, install deliberately vulnerable software and execute code you do not trust. Three reasons this must not happen on your own machine or your home network:

1. **Law and permission.** Attacking a system without authorization is a crime almost everywhere, whatever your intent. Machines you own, on a network only you use, are the one target where permission is never in doubt. Session 3 covers this properly.
2. **Containment.** A vulnerable target that can reach the internet can also be reached, or can call out. A scan aimed at the wrong address range lands on your router, your employer's VPN or a stranger. Isolation turns a typing mistake into a non-event.
3. **Repeatability.** You will break these machines on purpose. A lab is only useful if a wrecked machine can be restored quickly.

Notice that this is defense in depth applied to yourself: the hypervisor separates the guests from your host, the network mode separates them from the internet, and a restorable clean state limits the damage when both of those fail.

## 2. The pieces

A **hypervisor** runs virtual machines (guests) on your computer (the host). UTM is a free one for macOS, built on QEMU and Apple's virtualization framework.

Your Mac's processor is ARM64 (also written `aarch64`). A guest with the same architecture is **virtualized** and runs at near full speed. A guest with a different one, such as x86-64, has to be **emulated** instruction by instruction and is many times slower. Both guests in this session must be ARM64. Later phases need x86 and Windows targets; those will come from hosted labs.

Each guest gets one or more virtual network cards, and each card is attached in a **network mode**. The names below are UTM's; every hypervisor has the same ideas under slightly different names.

| Mode | The guest can reach | Can reach the guest |
|---|---|---|
| **Shared** (NAT) | The internet and your home network, through the host | The host and other guests on the same shared network |
| **Bridged** | Everything on your home network, as if it were a physical machine plugged into it | Every device on your home network |
| **Host only** | The host and other guests on the same host-only network. No internet. | The host and those guests |

```exercise
{
  "id": "p0s2-network-modes",
  "type": "classify",
  "title": "Pick the network mode",
  "topic": "Virtual network modes and what each one exposes",
  "prompt": "For each requirement, choose the mode that satisfies it while exposing the least.",
  "categories": ["Shared (NAT)", "Bridged", "Host only"],
  "items": [
    { "text": "A deliberately vulnerable target that only your attacker VM should ever talk to", "answer": "Host only" },
    { "text": "A fresh VM that needs to download security updates, and nothing on your home network needs to connect to it", "answer": "Shared (NAT)" },
    { "text": "A VM that your phone, on the same Wi-Fi, must be able to open in its browser", "answer": "Bridged" },
    { "text": "The network card on the attacker VM that it uses to scan the target", "answer": "Host only" }
  ],
  "explanation": "Host only keeps traffic between the guests and the host, so it is the lab network for both machines. Shared gives outbound internet without making the guest a device on your home network. Bridged is the only mode where other devices on your network can connect in, which is exactly why a vulnerable target never gets it."
}
```

## 3. Specification

Build this. How you get there is up to you; the acceptance tests in section 4 decide whether it is done.

### Machines

| | Attacker | Target |
|---|---|---|
| System | Kali Linux, current release, ARM64 | Ubuntu Server, current LTS, ARM64 |
| Suggested size | 4 CPU cores, 8 GB memory, 64 GB disk | 2 cores, 2 GB memory, 20 GB disk |
| Desktop | Yes | No, terminal only |
| Network | May reach the internet for updates. Has a card on the lab network. | Lab network only, once it is installed and updated |

### Requirements

1. Both guests are virtualized, not emulated.
2. Every installer image is downloaded from the project's own site and its SHA-256 checksum is verified before first boot. You are about to give this software full control of a machine; check it is the file the project published.
3. No default or reused passwords. Each account gets its own password, stored in a password manager.
4. Both systems are fully updated after installation.
5. The target runs an SSH server, so there is a real service on it to reach.
6. The attacker can reach the target over the lab network.
7. The target cannot reach the internet or your home network.
8. Each machine has a clean, restorable state: a snapshot or a clone taken after updates, named so that you will recognize it in six months. You have tested restoring from it at least once.
9. Nothing is shared between host and guests that you have not chosen deliberately. Check the shared folder and clipboard settings and decide.

### Portfolio repository

10. A **public** Git repository on a host of your choice, created outside this course folder. Its README says in a few sentences who you are, what you are learning and what a visitor will find there.
11. It contains nothing private: no passwords, keys, tokens, IP addresses of real systems or screenshots showing them. Add a `.gitignore` before the first commit.
12. Commits carry the name and email address you want strangers to see. Decide this before the first push; history is hard to rewrite afterwards.

### Notes

13. One place for notes, in plain text or Markdown, searchable, and backed up. A private repository or a folder of Markdown files is enough.
14. One note for this session holding the commands that worked, the errors you hit and how you got past them. This is the habit that matters: in a real engagement, the notes are what the report is written from.

### Where to start reading

- UTM documentation: https://docs.getutm.app
- Kali's guide to installing in UTM: https://www.kali.org/docs/virtualization/
- Ubuntu Server downloads for ARM: https://ubuntu.com/download/server/arm

## 4. Acceptance tests

Run these as you reach each stage.

```exercise
{
  "id": "p0s2-arch-check",
  "type": "output",
  "title": "Prove the guest is virtualized",
  "prompt": "In a terminal inside the Kali VM, run this and paste the output.\n\n```bash\nuname -m\n```",
  "expect": [
    {
      "pattern": "aarch64|arm64",
      "message": "This guest is not ARM64, so on an Apple Silicon Mac it is being emulated and will be very slow. Download the ARM64 image and rebuild the VM with virtualization."
    }
  ],
  "hints": [
    "`uname -m` prints the machine's processor architecture.",
    "If it prints x86_64, the installer image was the wrong one. Look for ARM64 or Apple Silicon on the download page."
  ],
  "explanation": "aarch64 is the Linux name for 64-bit ARM, the same architecture as the host, so the guest's instructions run directly on the processor."
}
```

```exercise
{
  "id": "p0s2-isolation-predict",
  "type": "predict",
  "title": "What can the target see?",
  "topic": "What an isolated lab network does and does not block",
  "prompt": "Your target is installed, updated and now attached to the lab network only. You are about to run two commands **on the target**: first a ping to the attacker VM's lab address, then this one:\n\n```bash\nping -c 3 1.1.1.1\n```\n\nPredict the result of each before you run them.",
  "reveal": "The ping to the attacker VM gets replies: 3 packets transmitted, 3 received, 0% packet loss.\n\nThe ping to 1.1.1.1 fails. Depending on how the network was configured you see either `ping: connect: Network is unreachable` or 3 packets transmitted, 0 received, 100% packet loss.",
  "question": "Run both to confirm. Then explain why the second one fails, and name one thing that can still reach the target besides the attacker VM. Why does that one thing matter?",
  "rubric": [
    "The lab network connects only the guests and the host; nothing on it forwards traffic to the internet, so there is no route out",
    "The host (the Mac itself) can still reach the target",
    "This matters because the isolation is not total: the host is a path in and out, so a compromised guest and the host can still affect each other, or the host could expose the target further"
  ],
  "hints": [
    "Look at the table of network modes: who is on a host-only network?",
    "For a packet to reach the internet, some machine on the network must be willing to pass it on. Is there one?",
    "The mode is called host only for a reason."
  ]
}
```

```exercise
{
  "id": "p0s2-reach-target",
  "type": "output",
  "title": "Attacker reaches target",
  "prompt": "On the Kali VM, ping the target's lab address and paste the full output.\n\n```bash\nping -c 3 <target address>\n```",
  "expect": [
    {
      "pattern": "3 packets transmitted",
      "message": "Paste the whole output, including the summary lines at the end."
    },
    {
      "pattern": "[ ,]0(\\.0)?% packet loss",
      "message": "Packets were lost, so the attacker cannot reliably reach the target. Check that both VMs have a card on the same lab network and that you used the target's address on that network."
    }
  ],
  "hints": [
    "On the target, `ip -brief address` lists each network card with its address.",
    "Both VMs need a card in the same mode. If the attacker has two cards, check which one received a lab address.",
    "If both have addresses in the same range and still cannot talk, look in the hypervisor's network settings for an option that isolates guests from each other."
  ],
  "explanation": "Replies with no loss show a working path between the two machines on the lab network."
}
```

```exercise
{
  "id": "p0s2-target-contained",
  "type": "output",
  "title": "Target reaches nothing else",
  "prompt": "On the target, run this and paste the full output.\n\n```bash\nping -c 3 1.1.1.1\n```",
  "expect": [
    {
      "pattern": "100% packet loss|[Uu]nreachable",
      "message": "The target got replies from the internet, so it is not contained. Check which network modes its cards are attached to."
    }
  ],
  "hints": [
    "Shut the target down and look at every network card it has, not only the first.",
    "A card in shared or bridged mode is a route to the internet."
  ],
  "explanation": "No route to the outside means a mistake or a piece of hostile code on the target has nowhere to go."
}
```

```exercise
{
  "id": "p0s2-ssh-service",
  "type": "output",
  "title": "A real service to reach",
  "prompt": "On the Kali VM, check that the target's SSH port answers. Paste the output.\n\n```bash\nnc -zv <target address> 22\n```",
  "expect": [
    {
      "pattern": "open|succeeded",
      "message": "Port 22 did not answer. Check on the target that the SSH server is installed and running."
    }
  ],
  "hints": [
    "On the target, `systemctl status ssh` shows whether the service is running.",
    "Ubuntu's installer offers to install the OpenSSH server. If you skipped it, the package is `openssh-server`, and the target needs internet access for a moment to fetch it."
  ],
  "explanation": "A ping shows the machine is there. An open port shows a program on it is listening, and listening programs are what get attacked."
}
```

```exercise
{
  "id": "p0s2-portfolio-remote",
  "type": "output",
  "title": "The portfolio is published",
  "prompt": "In your portfolio repository, after the first push, run both commands and paste the combined output.\n\n```bash\ngit remote -v\ngit log --oneline -n 3\n```",
  "expect": [
    {
      "pattern": "\\(push\\)",
      "message": "No push remote is configured. Create the repository on your Git host and add it as a remote."
    },
    {
      "pattern": "(^|\\n)[0-9a-f]{7,40} \\S",
      "message": "Expected at least one commit in the log. Commit the README and push."
    }
  ],
  "hints": [
    "`git remote -v` lists the remote addresses; `git log --oneline` lists commits, one per line.",
    "Before pushing, run `git log -1 --format='%an <%ae>'` and check that it shows the name and address you want to be public."
  ],
  "explanation": "A remote with a pushed commit means the repository exists publicly. Open it in a private browser window to see it as a stranger does."
}
```

## 5. The write-up

Write one page, in Markdown, saved under `my/work/00-orientation-and-lab-setup/lab-writeup.md`. Your mentor grades it. When it passes you may publish it in the portfolio repository.

It should hold:

- A diagram of the lab: host, both guests, each network, and which direction traffic can flow. Text art or a drawing are both fine.
- A table of the machines: system, architecture, size, network cards and their modes. No passwords and no addresses outside the lab range.
- The decisions you made and why: how the attacker gets updates, how you restore a clean state, what you chose for shared folders and clipboard.
- What went wrong while building it and how you found the cause.
- What this lab does **not** protect against. Name at least two ways something could still get out of it.

That last point is the one an interviewer will ask about.

## 6. Reading

NIST Special Publication 800-115, *Technical Guide to Information Security Testing and Assessment* (2008, still the current version when this lesson was written; check for a newer revision): https://csrc.nist.gov/pubs/sp/800/115/final

Read the Executive Summary only, about three pages. It is the United States government's description of what security testing is for and how it is organized. Notice how much of it is about planning and permission, and how little about tools.

## Key terms

| Term | Meaning |
|---|---|
| Hypervisor | Software that runs virtual machines |
| Host, guest | The real computer, and a virtual machine running on it |
| Virtualization | Running a guest of the same processor architecture directly on the processor |
| Emulation | Translating a different architecture's instructions in software; much slower |
| NAT | Network address translation: guests share the host's connection outward and are not directly reachable from outside |
| Bridged network | The guest appears as its own device on the physical network |
| Host-only network | A private network of the host and its guests, with no route out |
| Snapshot | A saved state of a virtual machine that it can be returned to |
| Checksum | A short fingerprint of a file; if one bit of the file changes, the fingerprint changes |
