# Threat modeling, law and ethics, and the map of the industry

Phase 0, session 3. Kind: Understand. Reading time about 40 minutes, exercises about 80 to 100 minutes. One exercise needs a terminal with `curl`.

Answer each exercise where it appears. The session logs itself when every exercise is finished.

## What you will be able to do after this session

- Use the words threat, vulnerability, exploit and risk precisely, and estimate a risk with simple arithmetic
- Produce a one-page threat model of a small system using four questions and the STRIDE checklist
- Say what makes security testing legal, what a scope is, and what to do when you find a flaw you were not asked to look for
- Describe the main kinds of security work, how AI has changed the entry-level end of it, and the rule for using AI while you study

## 1. Four words that are not synonyms

In everyday speech these four are used interchangeably. In security work each has its own meaning, and interviewers check that you know the difference.

| Term | Meaning | Example |
|---|---|---|
| **Threat** | Something that could cause harm: an actor or an event | A criminal group that steals and sells customer databases |
| **Vulnerability** | A weakness that a threat could use | The orders endpoint does not check that the order belongs to the logged-in user |
| **Exploit** | The concrete technique or code that uses a vulnerability | A script that requests `/orders/1` to `/orders/90000` and saves each response |
| **Risk** | How likely the harm is, combined with how bad it would be | A real chance this year of leaking every customer's address, with fines and lost trust as the result |

A threat exists whether or not you have a weakness. A vulnerability can sit unnoticed for years if no threat cares about it. An exploit is what turns the possibility into an event. Risk is the only one of the four that a business can put a number on, and it is the one that managers decide by.

One more term: the **attack surface** is every point where someone outside can send input to a system or get output from it. Every open port, every form field, every API endpoint, every file upload, every dependency you install. A smaller attack surface means fewer places to make a mistake, which is why removing an unused feature is a security improvement.

Publicly known vulnerabilities in widely used software get an identifier of the form `CVE-2021-44228` and, usually, a severity score from 0 to 10 under a system called CVSS (version 4.0 is the current one). You will work with both from Phase 3 on. For now, note what the score is: a measure of how bad the weakness is in general. It is not your risk. The same vulnerability is an emergency on a server that faces the internet and a low priority on a machine in an isolated lab.

```exercise
{
  "id": "p0s3-four-words",
  "type": "classify",
  "title": "Threat, vulnerability, exploit or risk?",
  "topic": "Threat, vulnerability, exploit and risk",
  "prompt": "Assign each statement to the term it describes.",
  "categories": ["Threat", "Vulnerability", "Exploit", "Risk"],
  "items": [
    { "text": "The admin panel accepts the password `admin`", "answer": "Vulnerability" },
    { "text": "A former employee who is angry about being dismissed", "answer": "Threat" },
    { "text": "A crafted request that makes the server return the contents of its password file", "answer": "Exploit" },
    { "text": "There is roughly a one in ten chance per year of an outage that costs two days of sales", "answer": "Risk" },
    { "text": "The upload form saves files without checking their type", "answer": "Vulnerability" },
    { "text": "A flood that reaches the server room", "answer": "Threat" }
  ],
  "explanation": "Weaknesses in the system are vulnerabilities. Actors and events that could cause harm are threats, and they do not have to be people. The technique that uses a weakness is the exploit. Likelihood combined with impact is risk."
}
```

## 2. Putting a number on risk

The simplest useful model:

> risk = likelihood × impact

If an incident has a 5% chance of happening in a year and would cost 40,000, the expected loss is 0.05 × 40,000 = 2,000 per year. To use a percentage in a calculation, divide it by 100 first: 5% is 0.05.

The number is rough, and everyone knows it. Its value is in comparison. It lets you rank ten problems, and it lets you judge a defense: a control is worth buying when it removes more expected loss than it costs.

Worked example. A defense costs 500 per year and lowers that 5% to 1%.

- Expected loss before: 0.05 × 40,000 = 2,000
- Expected loss after: 0.01 × 40,000 = 400
- Loss removed: 2,000 − 400 = 1,600
- Net benefit: 1,600 − 500 = 1,100 per year, so it is worth it

This is attacker economics from session 1, seen from the defender's side.

Once you know a risk, there are four things you can do with it:

| Response | Meaning | Example |
|---|---|---|
| **Mitigate** | Reduce the likelihood or the impact | Add the ownership check; keep backups |
| **Avoid** | Stop doing the risky thing | Do not store card numbers at all |
| **Transfer** | Make it someone else's cost | Insurance; a payment provider that handles the cards |
| **Accept** | Decide, knowingly, to live with it | A low risk that costs more to fix than it could ever lose |

Accepting a risk is a legitimate decision when the person accountable makes it on purpose. Not knowing about a risk is something else.

```exercise
{
  "id": "p0s3-expected-loss",
  "type": "number",
  "title": "Expected loss",
  "topic": "Estimating risk as likelihood times impact",
  "prompt": "A small shop estimates a 10% chance per year that its customer database is stolen. If that happens, the cost in fines, notification and lost business would be 80,000.\n\nWhat is the expected loss per year?",
  "answer": 8000,
  "tolerance": 0.02,
  "unit": "per year",
  "hints": [
    "Which two quantities does the model multiply?",
    "Turn the percentage into a decimal before multiplying: 10% is 0.10."
  ],
  "explanation": "0.10 × 80,000 = 8,000 per year. The shop will not lose 8,000 in any real year; it loses either nothing or 80,000. The figure is an average that lets this risk be compared with others."
}
```

```exercise
{
  "id": "p0s3-control-value",
  "type": "number",
  "title": "Is the control worth it?",
  "topic": "Judging a control by the expected loss it removes",
  "prompt": "Same shop: 10% chance per year, 80,000 impact. A managed login service with two-factor authentication costs 1,500 per year and would lower the chance to 2%.\n\nWhat is the net benefit per year of buying it? (Expected loss removed, minus the cost of the control.)",
  "answer": 4900,
  "tolerance": 0.02,
  "unit": "per year",
  "hints": [
    "Work out the expected loss twice: once with the old likelihood and once with the new one.",
    "Before: 0.10 × 80,000. After: 0.02 × 80,000. The difference is what the control removes.",
    "Then subtract what the control costs."
  ],
  "explanation": "Before: 0.10 × 80,000 = 8,000. After: 0.02 × 80,000 = 1,600. Removed: 6,400. Net benefit: 6,400 − 1,500 = 4,900 per year, so the control pays for itself several times over."
}
```

## 3. Threat modeling on one page

A **threat model** is a structured answer to "what could go wrong with this system, and what will we do about it?", written down before the attacker answers it for you. It is the security mindset from session 1 turned into a repeatable method. It is cheapest at design time, when fixing a problem means changing a diagram.

The method has four questions, in this order:

1. **What are we working on?** Draw the system.
2. **What can go wrong?** Find the threats.
3. **What are we going to do about it?** Decide a response for each.
4. **Did we do a good enough job?** Check the model and the fixes.

### Question 1: draw it

Draw a **data flow diagram**: boxes for the things that process or store data, arrows for the data moving between them, and a dashed line wherever an arrow crosses a **trust boundary**. Recall from session 1 that a trust boundary is a point where data moves from something less trusted to something more trusted.

A small note-taking app:

```
 [Browser] ---1---> [API server] ---2---> [Database]
     ^         |          |
     |         |          +-----3---> [Email service]
     |         |
   user     internet

 1  login, notes (HTTPS)      crosses: internet -> your server
 2  queries                   crosses: application -> data store
 3  password reset emails     crosses: your system -> a third party
```

Three arrows, three boundaries. Each is a place where one side has to decide how far to believe the other.

### Question 2: what can go wrong

Staring at a diagram and hoping for ideas works badly. **STRIDE** is a checklist of six kinds of threat. Walk each arrow and each box through it.

| Letter | Threat | In plain words | Property it attacks |
|---|---|---|---|
| **S** | Spoofing | Pretending to be someone or something else | Authentication |
| **T** | Tampering | Changing data or code without permission | Integrity |
| **R** | Repudiation | Doing something and being able to deny it | Accounting |
| **I** | Information disclosure | Reading what you should not | Confidentiality |
| **D** | Denial of service | Making the system unavailable | Availability |
| **E** | Elevation of privilege | Gaining rights you were not given | Authorization |

The right-hand column should look familiar: it is the three properties and the three "who is authorized" terms from session 1, each paired with its attack.

For arrow 1 above: can someone pretend to be another user (S)? Can a request be altered on the way (T)? Can a user read another user's notes by changing an id (I)? Can one client send so many requests that nobody else is served (D)?

```exercise
{
  "id": "p0s3-stride-classify",
  "type": "classify",
  "title": "Name the STRIDE category",
  "topic": "The six STRIDE threat categories",
  "prompt": "Assign each event to the STRIDE category that fits it best.",
  "categories": ["Spoofing", "Tampering", "Repudiation", "Information disclosure", "Denial of service", "Elevation of privilege"],
  "items": [
    { "text": "An attacker sends an email that appears to come from the company's own payroll address", "answer": "Spoofing" },
    { "text": "A customer changes the price field in the checkout request from 49.00 to 0.49", "answer": "Tampering" },
    { "text": "An administrator deletes records and, because nothing is logged, nobody can show who did it", "answer": "Repudiation" },
    { "text": "An error page shows the database connection string, including the password", "answer": "Information disclosure" },
    { "text": "A single request with a huge uploaded file fills the server's disk and the site stops responding", "answer": "Denial of service" },
    { "text": "A normal user adds `\"role\": \"admin\"` to their profile update request, and the server saves it", "answer": "Elevation of privilege" }
  ],
  "explanation": "Ask which property was attacked: identity (spoofing), unauthorized change (tampering), the ability to prove who did what (repudiation), secrecy (information disclosure), being able to use the system (denial of service), or the limits on what an account may do (elevation of privilege). The last item also involves tampering with a request, but the harm is the new rights."
}
```

### Questions 3 and 4: decide and check

For each threat you found, pick one of the four responses from section 2 and write it down. Rank by risk; you will never fix everything. Then check: does the diagram match the system that was actually built, and has each mitigation been tested?

The whole result fits on one page: the diagram, and a table.

| Where | Threat | STRIDE | Risk | Response |
|---|---|---|---|---|
| Arrow 1 | A user reads another user's notes by changing the note id | I | High | Mitigate: ownership check on every note request, with a test |
| Arrow 3 | A reset link is guessed or reused | S | Medium | Mitigate: long random token, single use, expires in 15 minutes |
| Database | Disk fails | D | Medium | Mitigate: daily backups, restore tested |
| Arrow 1 | A nation-state attacker targets the service | all | Low | Accept: outside what this app can defend against |

The last row belongs there. A threat model that claims to stop everyone is not finished; a useful one says who it does not defend against.

```exercise
{
  "id": "p0s3-four-questions-order",
  "type": "order",
  "title": "The four questions",
  "prompt": "Put the four questions of threat modeling in the order they are asked.",
  "items": [
    "What are we working on?",
    "What can go wrong?",
    "What are we going to do about it?",
    "Did we do a good enough job?"
  ],
  "explanation": "You cannot find threats in a system you have not described, cannot decide responses to threats you have not found, and cannot judge the work before it is done."
}
```

```exercise
{
  "id": "p0s3-mini-model",
  "type": "text",
  "title": "A small threat model",
  "topic": "Finding trust boundaries and threats in a simple system",
  "prompt": "A photo-sharing app works like this. A mobile app sends a photo to an API server. The API server stores the file in a cloud storage bucket and writes a row to a database. It also sends the photo to an outside AI service that returns a text description, which is saved and shown to other users.\n\nName three trust boundaries in this system. Then pick one of them and give one threat that crosses it, its STRIDE category, and a mitigation.",
  "context": "The learner has seen a data flow diagram of a note-taking app with three boundaries (browser to API, API to database, API to third-party email) and the STRIDE table. Any three reasonable boundaries are acceptable: mobile app to API server, API server to storage bucket, API server to database, API server to the outside AI service, and the AI service's response coming back into the system and being shown to users. The STRIDE category must be consistent with the threat described; do not require a specific one. The mitigation only needs to be plausible for that threat.",
  "rubric": [
    "Names three distinct trust boundaries that exist in the described system",
    "Gives a concrete threat that crosses one of the named boundaries",
    "Assigns that threat a STRIDE category that fits it",
    "Gives a mitigation that would reduce that specific threat"
  ],
  "hints": [
    "Sketch the boxes and arrows first. Each arrow between two different parties is a candidate.",
    "Do not forget arrows that come back: the description returned by the outside service is input too.",
    "For the threat, take one arrow and walk it through the six STRIDE letters until one clearly applies."
  ]
}
```

## 4. Law and ethics

Everything you learn in this course can be used to commit crimes. The technical skill is identical on both sides. What separates a penetration tester from a criminal is one thing, and it is not intent.

### Authorization

Nearly every country has a computer crime law, and nearly all of them are built on the same idea: accessing a computer system, or going beyond the access you were given, **without authorization** is an offense. Examples are the Computer Fraud and Abuse Act in the United States, the Computer Misuse Act 1990 in the United Kingdom, and in the European Union the national laws that implement Directive 2013/40/EU. More than seventy countries have joined the Budapest Convention on Cybercrime, which asks for the same offenses everywhere.

What follows from that:

- **Good intent is not a defense.** "I was only checking whether it was vulnerable" describes the offense.
- **Not causing damage is not a defense.** In most laws the access itself is the crime.
- **A system being easy to enter is not permission.** An unlocked door is still someone else's door.
- **Only the owner can authorize.** A friend who works at a company cannot give you permission to test that company. A customer cannot authorize a test of the cloud provider their site runs on.

Laws differ by country, and this lesson is not legal advice. Before any work on systems you do not own, learn the law where you live and where the target is.

### Scope and rules of engagement

Professional testing happens under a written agreement signed by someone with the authority to give it. Its core is the **scope**: exactly which systems may be tested. Around the scope sit the **rules of engagement**: which techniques are allowed, at which hours, what to do with data you come across, and whom to call when something breaks.

Scope is taken literally. If the agreement lists `shop.example.com` and you find a serious flaw on `admin.example.com`, you are outside your authorization the moment you touch it. You stop, report what you saw and ask for the scope to be extended.

Authorization for one technique does not cover another either. Permission to test a login form does not include flooding the server until it falls over, and most agreements forbid denial-of-service testing and social engineering of staff unless they are named explicitly.

### Where you may practice

- **Your own lab.** Machines you own, on a network only you use.
- **Platforms built for practice.** Their terms give you permission for their targets, and only their targets.
- **Bug bounty and vulnerability disclosure programs.** A company publishes a policy that authorizes strangers to test certain systems under stated rules. The policy is your written permission; read all of it, because being inside the scope but outside the rules is still unauthorized.
- **Anything else with written permission** from the owner.

```exercise
{
  "id": "p0s3-authorized",
  "type": "classify",
  "title": "Authorized or not?",
  "topic": "Authorization and scope in security testing",
  "prompt": "Decide for each action whether it is authorized.",
  "categories": ["Authorized", "Not authorized"],
  "items": [
    { "text": "Running a port scan against the target VM in your own isolated lab", "answer": "Authorized" },
    { "text": "On a shopping site where you are a customer, changing the order number in the address bar to see whether other people's orders are shown", "answer": "Not authorized" },
    { "text": "Testing a domain that a company's bug bounty policy lists as in scope, using only techniques the policy allows", "answer": "Authorized" },
    { "text": "Testing a domain that a bug bounty policy lists as in scope, by flooding it with requests, when the policy forbids denial-of-service testing", "answer": "Not authorized" },
    { "text": "Scanning your employer's internal network from your work laptop, because you are curious and want to help", "answer": "Not authorized" },
    { "text": "During a paid test of `shop.example.com`, trying a password you found there on `mail.example.com`, which the agreement does not list", "answer": "Not authorized" }
  ],
  "explanation": "The test is always the same: did the owner give permission, for this system, for this technique? Being a customer, being an employee, meaning well and being nearly in scope are not permission. Your own lab and a bug bounty policy followed to the letter are."
}
```

### When you find something

Sooner or later you will notice a flaw without looking for one: an error page that says too much, an id in a URL that plainly could be changed. What then?

**Coordinated vulnerability disclosure** is the accepted process. You report the flaw privately to the owner, give them a reasonable time to fix it (90 days is a common convention), and only then, if at all, is anything made public. The opposite, publishing details before a fix exists, hands the exploit to every attacker at once.

In practice:

1. Stop. Do not go further "to confirm the impact". Do not download data.
2. Write down what you saw and what you did, with times.
3. Find the reporting channel. Many organizations publish one in a file named `security.txt`, a format defined in RFC 9116, at a fixed address on their site.
4. Report privately, with enough detail to reproduce it, and no demands.

A report that reads like "pay me or I publish" is extortion, whatever the sender calls it.

```exercise
{
  "id": "p0s3-security-txt",
  "type": "output",
  "title": "Find a reporting channel",
  "prompt": "Fetching a file that a site publishes for exactly this purpose is ordinary web browsing. Run this and paste the output.\n\n```bash\ncurl -s https://www.google.com/.well-known/security.txt\n```",
  "expect": [
    {
      "pattern": "Contact:",
      "message": "The output should include at least one Contact: line. Check that you copied the whole command, including the dot before well-known."
    },
    {
      "pattern": "Expires:",
      "message": "Expected an Expires: line as well. Paste the complete output."
    }
  ],
  "hints": [
    "Copy the command as one line.",
    "If nothing is printed, check your connection by running the same command with `-sI` in place of `-s` and looking at the status line."
  ],
  "explanation": "Contact says where to report. Policy links to the rules that authorize testing and say what is in scope. Expires tells you when to stop trusting the file. Try the same path on a few sites you use; many have one, many do not."
}
```

```exercise
{
  "id": "p0s3-found-a-flaw",
  "type": "choice",
  "title": "You noticed a flaw",
  "topic": "Coordinated vulnerability disclosure",
  "prompt": "While paying a bill on your electricity provider's site, you notice that the invoice address ends in `?invoice=48213` and your own earlier invoice was `48209`. You suspect that changing the number would show another customer's invoice. The company has no bug bounty program. What do you do?",
  "options": [
    "Try three or four other numbers so that your report can prove the problem is real",
    "Write a script to measure how many invoices are exposed, then report the total",
    "Do not change the number. Report privately what you observed and why you suspect a problem, through the company's security contact or support",
    "Post a description on social media and tag the company, since that gets the fastest response",
    "Do nothing; it is not your problem"
  ],
  "answer": 2,
  "hints": [
    "Has the company authorized you to test anything?",
    "Which option leaves the other customers better protected without you accessing their data?"
  ],
  "explanation": "You have no authorization, so opening another customer's invoice would be unauthorized access, however good the reason. A script makes it worse. A public post tells every attacker before a fix exists. Doing nothing leaves the customers exposed. A private report of what you saw without crossing the line is both legal and useful, and the company can confirm the flaw in a minute."
}
```

## 5. The map of the industry

"Cybersecurity" is not one job. Knowing the main families helps you read job postings and, later, choose a direction. This course gives you a foundation in all of them before you pick.

| Family | What the work is | Typical first roles |
|---|---|---|
| **Offensive** (red team) | Finding weaknesses by attacking, with permission | Junior penetration tester, bug bounty hunter |
| **Defensive** (blue team) | Detecting, investigating and responding to attacks | SOC analyst, incident responder, detection engineer |
| **Application security** | Getting software built securely: design reviews, code review, tooling for developers | AppSec engineer, product security engineer |
| **Cloud and infrastructure security** | Securing cloud accounts, networks, containers and the software supply chain | Cloud security engineer, DevSecOps engineer |
| **Governance, risk and compliance** | Policies, risk assessments, audits and regulation | GRC analyst, auditor |

People with a development background most often enter through application security or cloud security, where being able to read and write code is the scarce skill.

### What AI changed

Read this section as the state of things when the lesson was written. The field moves quickly, and the course revisits it every 36 sessions.

AI systems now do much of the work that used to be a beginner's first year:

- **In defense**, sorting and summarizing routine alerts, the classic first-level SOC task, is increasingly automated. People handle what the automation escalates, and build and tune the detections.
- **In offense**, running the standard scans and writing up known classes of finding is quick with AI assistance. The findings that are still worth paying for need understanding of how a specific application is meant to work.
- **In application security**, AI reviews code and finds many common bugs. It also writes a large share of new code, which means more code to review, produced faster, by authors who may not have read it.
- **Attackers use the same tools.** Convincing phishing in any language, faster analysis of public fixes to build exploits, and automation of the tedious parts of an intrusion all got cheaper. That is attacker economics moving.
- **AI systems are themselves a new attack surface.** Applications that hand a model untrusted text and let it take actions have the data-versus-code problem from session 1 in a form that has no complete fix yet. People who can test and secure these systems are in demand.

The consequence for someone entering the field: an employer no longer needs a junior to do what a model does. They need a person who can tell when the model is wrong, who can explain why a finding matters, and who can do the part that requires understanding the system. Recognizing a tool's output is not enough; you have to be able to produce the reasoning yourself.

### The rule for using AI while you study

That is why this course has one rule about AI assistance:

> Use AI to explain and to check. Never use it to produce the work that is meant to prove you can do something.

In practice:

- Attempt first, unaided. Ask for a hint only after a real attempt, and ask for the smallest hint.
- When an AI explains something, verify it against a primary source or by running it. Models state wrong things confidently.
- Checkpoints, and any work you publish as proof of skill, are done without AI help.
- Never paste secrets, credentials or anyone's private data into an AI tool. In a job, that includes client data and findings.
- When you do use AI in real work, you are responsible for every line of the result.

The test is simple: if the AI were switched off tomorrow, could you still do it? If not, you have not learned it yet.

## 6. Primary source

Read the **Threat Modeling Manifesto**: https://www.threatmodelingmanifesto.org

It is one page, written in 2020 by a group of practitioners, and it is where the four questions in section 3 are stated. Read the values and principles, then the short list of anti-patterns. Notice the "Hero Threat Modeler" anti-pattern: threat modeling is something a whole team can do, not a talent a few people have.

For reference, not for reading today: the definition of risk used in section 2 follows NIST Special Publication 800-30 Revision 1, *Guide for Conducting Risk Assessments*, which is the document to cite when someone asks where "likelihood and impact" comes from.

## 7. Explain it back

Answer from memory first, in your own words. Then check the lesson and improve the answer if you need to.

```exercise
{
  "id": "p0s3-explain-four-words",
  "type": "explain",
  "title": "Four words, your own example",
  "topic": "Threat, vulnerability, exploit and risk",
  "prompt": "Take a system you know well: an app you built, or one you use every day. Using that one system, give an example of a threat, a vulnerability, an exploit and a risk, and make clear how the four are connected. Do not reuse the examples from the lesson.",
  "context": "The lesson defines threat as an actor or event that could cause harm, vulnerability as a weakness, exploit as the concrete technique that uses the weakness, and risk as likelihood combined with impact. The learner's examples should be their own and should hang together: the exploit uses the vulnerability, the threat is who or what would use it, and the risk states likelihood and consequence.",
  "rubric": [
    "Threat: names an actor or event that could cause harm to the chosen system, not a weakness",
    "Vulnerability: names a specific weakness in the chosen system",
    "Exploit: describes a concrete technique or action that uses that weakness",
    "Risk: expresses both how likely the harm is and how bad it would be, not only one of the two",
    "The four examples are connected to each other within the one system"
  ],
  "hints": [
    "Start with the weakness; the other three follow from it.",
    "Who would want to use that weakness, and what exactly would they do?",
    "For the risk, a sentence with both 'how likely' and 'what it would cost' is enough."
  ]
}
```

```exercise
{
  "id": "p0s3-explain-authorization",
  "type": "explain",
  "title": "The line between tester and criminal",
  "topic": "Authorization and scope in security testing",
  "prompt": "A friend says: \"I found a way to see other users' data on a website. I didn't take anything and I'm going to tell them, so I'm a white hat, right?\" Explain to your friend what separates legal security testing from a crime, what a scope is, and what they should have done at the moment they suspected the flaw.",
  "context": "The lesson says the dividing line is authorization from the owner, not intent or absence of damage; scope is the exact list of systems (with rules of engagement for techniques) that the authorization covers; and on suspecting a flaw without authorization one should stop without accessing other people's data and report privately through the owner's security contact (coordinated disclosure).",
  "rubric": [
    "The dividing line is authorization from the system's owner; good intent or causing no damage does not make access legal",
    "Scope is the defined set of systems (and permitted techniques) that the authorization covers, and anything outside it is unauthorized",
    "They should have stopped before accessing other users' data and reported privately to the owner what they observed"
  ],
  "hints": [
    "Which single thing does a penetration tester have that your friend did not?",
    "Think about what a signed agreement lists.",
    "What are the steps of coordinated disclosure, and which one comes first?"
  ]
}
```

```exercise
{
  "id": "p0s3-explain-ai-entry",
  "type": "explain",
  "title": "AI and the first job",
  "topic": "How AI changed entry-level security work",
  "prompt": "Explain how AI has changed what an employer needs from someone starting in security, and how the rule for using AI while you study follows from that.",
  "context": "The lesson says AI now handles much routine beginner work (alert triage, standard scans, common code review findings), so employers need juniors who can judge when the tool is wrong, explain why findings matter and do the work that needs understanding of the specific system. The study rule is: use AI to explain and to check, never to produce the work meant to prove a skill; attempt first; verify what it says.",
  "rubric": [
    "Routine entry-level tasks are increasingly done by AI, so being able to do only those is no longer enough",
    "What is needed is judgment and understanding: telling when the tool is wrong, explaining why something matters, doing what requires knowing the system",
    "The study rule (AI to explain and check, not to do the assessed work; attempt first) follows because that judgment is only built by doing the reasoning yourself"
  ],
  "hints": [
    "Which tasks did a beginner used to be hired for?",
    "If a model does those, what is left for a person to add?",
    "How would you acquire that ability if the model did your exercises?"
  ]
}
```

## Key terms

| Term | Meaning |
|---|---|
| Threat | An actor or event that could cause harm |
| Vulnerability | A weakness a threat could use |
| Exploit | The concrete technique or code that uses a vulnerability |
| Risk | Likelihood of harm combined with its impact |
| Attack surface | Every point where an outsider can send input to a system or get output from it |
| CVE | The public identifier of a known vulnerability |
| CVSS | The 0 to 10 severity score for a vulnerability; not the same as risk |
| Threat model | A written answer to what can go wrong with a system and what will be done about it |
| Data flow diagram | Boxes, arrows and trust boundaries showing how data moves through a system |
| STRIDE | Spoofing, tampering, repudiation, information disclosure, denial of service, elevation of privilege |
| Authorization (legal) | Permission from a system's owner to test it |
| Scope | The exact systems an authorization covers |
| Rules of engagement | The techniques, times and conditions an authorization allows |
| Coordinated vulnerability disclosure | Reporting a flaw privately and giving the owner time to fix it before anything is public |
| security.txt | A file, defined in RFC 9116, in which a site publishes how to report security problems |
