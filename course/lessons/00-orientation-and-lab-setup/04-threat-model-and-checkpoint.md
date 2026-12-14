# Threat-model your own app, and the Phase 0 checkpoint

Phase 0, session 4. Kind: Break and review, followed by the phase checkpoint. Expect 3 to 4 hours in total. It does not have to be one sitting, but do Part B in one go.

This session has two parts with different rules.

- **Part A** is a Break assignment. You work unaided first; when you are stuck you may ask your mentor for a hint, smallest first.
- **Part B** is the checkpoint. It is done **without AI help of any kind**: no hints, no chat, no search engine for the quiz. The exercises in Part B have no hints for that reason. Your first attempt at each one is what counts.

The session is closed by your mentor after reviewing both parts.

## Part A: threat-model an app you built

In session 3 you modeled a system that was described to you in four sentences. Now do it for a real one, where nobody has drawn the boxes for you. This is the first time in the course that you look at your own work the way an attacker would.

### The target

Pick an application you built or helped build and know well enough to describe from memory: a side project, a client project, something from work. Small is fine. It needs at least a client, a server and somewhere data is stored; a third-party service makes it more interesting.

Two rules about the target:

1. **You only model and read.** This assignment involves a diagram and your own source code. You do not send a single test request to a deployed system, unless that system is entirely yours.
2. **Anonymize what is not yours to publish.** If the app belongs to an employer or a client, change its name and leave out anything that identifies it or its users: domains, addresses, customer names, internal hostnames. A threat model is a map of where a system is weak. Decide who may see it before you write it.

### What to produce

One page, in Markdown, saved as `my/work/00-orientation-and-lab-setup/threat-model.md`. Follow the four questions.

**1. What are we working on?**

- Two or three sentences: what the app does, who uses it, and what data it holds that someone would want.
- A data flow diagram: every component that processes or stores data, every flow between them, numbered, and every trust boundary marked. Text art is fine.
- At least **three trust boundaries**, each with one line saying which side trusts which, and with what.

**2. What can go wrong?**

- Walk every numbered flow through STRIDE. You do not need to write down the letters that turn up nothing.
- List at least **six threats**, covering at least **four different STRIDE categories**. Each threat names where it happens and what an attacker would concretely do. "Injection is possible" is not a threat. "The search box value is placed into the SQL string in flow 2, so a user can read other tables" is.

**3. What are we going to do about it?**

- For each threat: a risk rating (high, medium or low, with half a sentence of reasoning about likelihood and impact) and a response (mitigate, avoid, transfer or accept). For a mitigation, say what it is specifically.
- Order the table by risk, highest first.
- State who this model does **not** defend against, and at least one assumption it rests on (for example, "the hosting provider is not compromised").

**4. Did we do a good enough job?**

Take the highest-risk threat in your table and check it against the real source code. Then write the short report a tester would write:

- **Flaw:** what the weakness is, or, if the code already handles it, what it handles and how.
- **How found:** which file and which lines you read, and what told you the answer.
- **Fix:** the change you would make, or the test that would prove the existing defense keeps working.

Finding that your code already defends against the threat is a valid result. Finding that it does not is a better one.

### How it is graded

| Criterion | What a pass looks like |
|---|---|
| The diagram | A stranger could redraw the system from it; flows are numbered; boundaries are marked |
| Trust boundaries | Three or more, each real, each with who trusts whom |
| Threats | Six or more, four or more categories, each concrete and tied to a flow or component |
| Risk and response | Ratings are reasoned and the order follows them; mitigations are specific |
| Limits | Says who is not defended against and names an assumption |
| The check | Points at actual code and reaches a conclusion that follows from it |

### Reading

The OWASP Threat Modeling Cheat Sheet: https://cheatsheetseries.owasp.org/cheatsheets/Threat_Modeling_Cheat_Sheet.html

Read it before you start. It is the short practitioner's version of what session 3 taught, and it is what a colleague in application security would point you to.

When the write-up passes, you may publish it in your portfolio, provided rule 2 above is met.

## Part B: the Phase 0 checkpoint

Close the chat with your mentor and any other AI tool before you start. The checkpoint has three pieces: a practical proof that the lab works, a quiz, and an explain-back. A mock interview with your mentor follows afterwards.

To pass the phase: the practical passes, at least 80% of the quiz is right on the first attempt, and the explain-backs cover the three properties and the three ideas with examples of your own.

### B1. Practical: the lab works end to end

Start both virtual machines. From the attacker, in one command, log in to the target over SSH and have the target report its own network situation.

```exercise
{
  "id": "p0s4-lab-end-to-end",
  "type": "output",
  "title": "One command, whole lab",
  "prompt": "On the Kali VM, run this with your own user name and the target's lab address, and paste the full output.\n\n```bash\nssh <user>@<target address> \"hostname; ip -brief address; ping -c 2 -W 2 1.1.1.1\"\n```",
  "expect": [
    {
      "pattern": "\\bUP\\b",
      "message": "The output should include the target's network cards, with at least one in state UP. Paste everything the command printed."
    },
    {
      "pattern": "100% packet loss|unreachable",
      "message": "The target reached the internet, so it is not contained. The lab does not pass until that is fixed."
    }
  ],
  "explanation": "A login over the lab network proves the path from attacker to target and a working service on the target. The target's own failed ping proves it is contained."
}
```

### B2. Quiz

```exercise
{
  "id": "p0s4-quiz-cia",
  "type": "classify",
  "title": "Which property failed?",
  "topic": "Classifying incidents by confidentiality, integrity and availability",
  "prompt": "Assign each incident to the property that failed first and most directly.",
  "categories": ["Confidentiality", "Integrity", "Availability"],
  "items": [
    { "text": "A misconfigured storage bucket lets anyone on the internet list and download a clinic's patient scans", "answer": "Confidentiality" },
    { "text": "A student changes their own grade in the university database", "answer": "Integrity" },
    { "text": "A certificate expires and customers cannot open the banking site for six hours", "answer": "Availability" },
    { "text": "A software update is replaced on the download server with a version that contains a backdoor", "answer": "Integrity" },
    { "text": "An employee photographs a screen showing salaries and sends the picture to a journalist", "answer": "Confidentiality" }
  ],
  "explanation": "Reading by the wrong party is a confidentiality failure. Unauthorized change is an integrity failure, including a swapped software update. Authorized users being unable to use the system is an availability failure, even when no attacker is involved."
}
```

```exercise
{
  "id": "p0s4-quiz-data-code",
  "type": "bug",
  "title": "Where does data become code?",
  "topic": "Command injection: data interpreted as code by a shell",
  "prompt": "This endpoint returns a thumbnail of an uploaded image. Select the line where a value chosen by the caller becomes part of something that is interpreted as code.",
  "code": "app.get(\"/api/thumbnail\", requireLogin, (req, res) => {\n  const file = req.query.file;\n  if (!file) return res.status(400).end();\n  const png = execSync(`convert uploads/${file} -resize 200x200 png:-`);\n  res.type(\"png\").send(png);\n});",
  "answer": 4,
  "explanation": "Line 4 builds one string containing the caller's value and hands it to a shell, which parses it. A file name such as `x.png; cat /etc/passwd` ends the first command and starts another. Line 2 is where the untrusted value enters, which is the trust boundary, but nothing interprets it there. The fix is to pass the name as a separate argument with no shell involved, and to check that it names a file inside the uploads folder."
}
```

```exercise
{
  "id": "p0s4-quiz-brute-force",
  "type": "number",
  "title": "Cost of guessing",
  "topic": "Estimating brute-force cost",
  "prompt": "A login code has 5 digits, so there are 100,000 possible codes. The server allows 5 guesses, then locks the account for 15 minutes, and this repeats.\n\nIn the worst case for the attacker, how many **days** does it take to try every code? Count 15 minutes per 5 guesses and ignore the time the guesses themselves take.",
  "answer": 208.3,
  "tolerance": 0.03,
  "unit": "days",
  "explanation": "100,000 codes ÷ 5 per round = 20,000 rounds. 20,000 × 15 minutes = 300,000 minutes. 300,000 ÷ 60 = 5,000 hours. 5,000 ÷ 24 ≈ 208 days. The code did not become harder to guess; each guess became more expensive."
}
```

```exercise
{
  "id": "p0s4-quiz-risk",
  "type": "number",
  "title": "Is it worth buying?",
  "topic": "Judging a control by the expected loss it removes",
  "prompt": "An incident has a 4% chance per year and would cost 250,000. A control costs 3,000 per year and lowers the chance to 1%.\n\nWhat is the net benefit per year of the control?",
  "answer": 4500,
  "tolerance": 0.02,
  "unit": "per year",
  "explanation": "Before: 0.04 × 250,000 = 10,000. After: 0.01 × 250,000 = 2,500. Removed: 7,500. Net benefit: 7,500 − 3,000 = 4,500 per year."
}
```

```exercise
{
  "id": "p0s4-quiz-four-words",
  "type": "classify",
  "title": "Four words",
  "topic": "Threat, vulnerability, exploit and risk",
  "prompt": "Assign each statement to the term it describes.",
  "categories": ["Threat", "Vulnerability", "Exploit", "Risk"],
  "items": [
    { "text": "Session cookies on the site never expire", "answer": "Vulnerability" },
    { "text": "A competitor who wants the customer list", "answer": "Threat" },
    { "text": "A link that, when a logged-in user clicks it, sends their session cookie to another server", "answer": "Exploit" },
    { "text": "A small chance each year of a breach that would end the company", "answer": "Risk" },
    { "text": "A power cut in the data center", "answer": "Threat" }
  ],
  "explanation": "A weakness in the system is a vulnerability. An actor or event that could cause harm is a threat. The technique that uses the weakness is the exploit. Likelihood together with impact is risk."
}
```

```exercise
{
  "id": "p0s4-quiz-lab-isolation",
  "type": "choice",
  "title": "What the lab network blocks",
  "topic": "What an isolated lab network does and does not block",
  "prompt": "A target VM has a single network card in host-only mode. Select every statement that is true.",
  "options": [
    "The target cannot reach the internet",
    "The host computer can still connect to the target",
    "Devices on your home Wi-Fi can connect to the target",
    "Another VM with one card on the same host-only network and a second card in shared mode could pass traffic between the target and the internet if it were set up or compromised to do so",
    "Nothing running on the target can ever affect the host"
  ],
  "answer": [0, 1, 3],
  "explanation": "Host only means the host and the guests on that network, with no route out. The host remains a path in and out, and so does any guest with a second card on another network. Isolation limits what goes wrong; it does not make the target harmless, because the hypervisor and anything shared with the host are still there."
}
```

```exercise
{
  "id": "p0s4-quiz-authorized",
  "type": "choice",
  "title": "Permission",
  "topic": "Authorization and scope in security testing",
  "prompt": "Which of these are you authorized to do? Select every one that applies.",
  "options": [
    "Scan a practice platform's target machine, following that platform's rules",
    "Test your friend's company website because your friend, a developer there, said it was fine",
    "During an agreed test of `api.example.com`, look at `staging.example.com`, which is not in the agreement but is clearly the same company",
    "Run an exploit against the target VM in your own lab",
    "Check whether a public website is vulnerable, as long as you change nothing and report what you find"
  ],
  "answer": [0, 3],
  "explanation": "Permission must come from the owner, for that system, for that technique. A developer is not the owner. A related system outside the written scope is outside your authorization. Good intent and causing no damage do not replace permission."
}
```

```exercise
{
  "id": "p0s4-quiz-stride",
  "type": "classify",
  "title": "STRIDE",
  "topic": "The six STRIDE threat categories",
  "prompt": "Assign each event to the STRIDE category that fits it best.",
  "categories": ["Spoofing", "Tampering", "Repudiation", "Information disclosure", "Denial of service", "Elevation of privilege"],
  "items": [
    { "text": "A fake Wi-Fi access point uses the same name as the office network, and laptops connect to it", "answer": "Spoofing" },
    { "text": "A regular user opens `/admin/users` directly, and the page loads", "answer": "Elevation of privilege" },
    { "text": "A user denies having approved a payment, and the system kept no record of the approval", "answer": "Repudiation" },
    { "text": "An attacker edits a configuration file on the server so that all email is also copied to them", "answer": "Tampering" },
    { "text": "An API response includes every user's password hash in a field the page never shows", "answer": "Information disclosure" },
    { "text": "A search with a very expensive pattern keeps the server's processor busy for minutes", "answer": "Denial of service" }
  ],
  "explanation": "Ask what was attacked: identity, unauthorized change, the ability to prove who did what, secrecy, being able to use the system, or the limits on what an account may do."
}
```

### B3. Explain-back

Write these from memory, in your own words, with your own examples. Do not look anything up.

```exercise
{
  "id": "p0s4-explain-cia",
  "type": "explain",
  "title": "The three properties",
  "topic": "Confidentiality, integrity and availability",
  "prompt": "Explain confidentiality, integrity and availability. For each, give an example of a failure from a system you have worked on or use, not one from the lessons. Then give one example of two of them pulling against each other.",
  "context": "Checkpoint answer, written without notes. Confidentiality: only authorized parties can read. Integrity: only authorized parties can change, and changes are detectable. Availability: the system works when authorized parties need it. A trade-off example could be encryption or strict access controls (confidentiality) making data harder to recover or reach (availability), or lockouts protecting accounts while letting an attacker lock users out. Examples must be the learner's own; accept any that fit.",
  "rubric": [
    "Confidentiality explained correctly, with a fitting example of its failure",
    "Integrity explained correctly, with a fitting example of its failure",
    "Availability explained correctly, with a fitting example of its failure",
    "Gives an example where improving one of the three costs something in another"
  ]
}
```

```exercise
{
  "id": "p0s4-explain-three-ideas",
  "type": "explain",
  "title": "The three ideas",
  "topic": "Trust boundaries, data versus code, attacker economics",
  "prompt": "Explain the three ideas this course is built on: trust boundaries, data versus code, and attacker economics. Give your own example of each, and for attacker economics say what a defender is actually trying to achieve.",
  "context": "Checkpoint answer, written without notes. Trust boundary: a point where data moves from something less trusted to something more trusted; most vulnerabilities sit on one. Data versus code: injection happens when input meant as data is interpreted as instructions by some interpreter (a shell, a database, a browser, a model). Attacker economics: no system is unbreakable, so the goal is to make an attack cost more than it is worth to the attacker. Examples must be the learner's own; accept any that fit.",
  "rubric": [
    "Trust boundaries: where data crosses from less trusted to more trusted, with a fitting example",
    "Data versus code: input meant as data being interpreted as instructions by something that executes it, with a fitting example",
    "Attacker economics: security is not absolute, with a fitting example of cost versus gain",
    "The defender's aim is to raise the cost of an attack above its value to the attacker, not to make attack impossible"
  ]
}
```

```exercise
{
  "id": "p0s4-explain-not-malfunction",
  "type": "explain",
  "title": "Nothing broke",
  "topic": "The security mindset",
  "prompt": "A colleague says after an incident: \"The system malfunctioned and leaked the data.\" The cause was an endpoint that returned any customer's record to any logged-in user. Explain why \"malfunctioned\" is the wrong word, and what question the developers failed to ask.",
  "context": "Checkpoint answer, written without notes. The lesson's point: an attack is a system doing exactly what it was built to do on input its designer did not expect; nothing malfunctioned, the code fetched the record for the id it was given and no authorization check was ever written. Developers ask whether it works; the security question is what else it can be made to do, or what the code assumes about its input and who can violate that assumption.",
  "rubric": [
    "Nothing malfunctioned: the code did exactly what it was written to do, which was to return the record for whatever id it received",
    "The flaw is a missing check (authorization: whether the record belongs to the requester), not a broken one",
    "The question not asked is the security one: what else can this be made to do, or what does the code assume about its input and who can violate that"
  ]
}
```

### B4. Mock interview

When B1 to B3 are done, tell your mentor. The interview is a conversation of about fifteen minutes: five or six questions on Phase 0, answered in your own words without notes, with follow-up questions on your answers. You may use the chat again from this point, but only to answer.

## After the checkpoint

On a pass, Phase 0 is complete and Phase 1, Linux and the command line, begins. Anything missed in the quiz comes back as review cards, as usual.
