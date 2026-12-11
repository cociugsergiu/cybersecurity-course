# The security mindset and the three ideas

Phase 0, session 1. Kind: Understand. Reading time about 35 minutes, exercises about 75 to 90 minutes. The two terminal exercises need a macOS or Linux shell (on Windows, use WSL).

Answer each exercise where it appears. Written answers are assessed, and a miss gets you a fresh explanation and a follow-up question. Every section also has a private notes box for your own reasoning.

## What you will be able to do after this session

- Explain how a security person looks at a system differently from the developer who built it
- Name the three properties security protects and classify an incident by which one failed
- Explain the three ideas this whole course is built on, each with an example of your own
- Explain two design principles, least privilege and defense in depth, and recognize the layers of a real defense

## 1. The shift in question

As a developer you ask: **does it work?** You write a function, feed it the inputs you expect, and check the output. If the happy path passes and the obvious error cases are handled, the feature ships.

A security person asks a different question: **what else can it be made to do?**

The difference matters because software never does what you meant. It does what you wrote, on whatever input arrives. Your intention exists only in your head. An attacker has no interest in your intention. They study what the system actually accepts and look for an input, a sequence or a timing that produces behavior you never pictured.

Here is the sentence to remember from this lesson:

> An attack is a system doing exactly what it was built to do, on input its designer did not expect.

Nothing breaks in the physical sense. The login form that leaks every password hash did not malfunction. It ran the query it was given.

So the security mindset is a habit, and you can train it. For every feature, ask three things:

1. What does this code assume about its input? (Length, type, format, who sent it, how often.)
2. Who can reach it, and can they violate that assumption?
3. If they do, what happens?

You already have most of the knowledge this needs. You know how web apps are built, which means you know where the assumptions hide. What changes is the direction you look from.

## 2. What we are protecting: three properties

Security has a precise meaning. A system is secure to the degree that it keeps three properties, known as the **CIA triad**.

| Property | The promise | A failure looks like |
|---|---|---|
| **Confidentiality** | Only authorized parties can read the data | A database of customer records is copied by an outsider |
| **Integrity** | Only authorized parties can change the data, and changes are detectable | An attacker alters the bank account number on an invoice |
| **Availability** | The system works when authorized parties need it | Ransomware encrypts a hospital's servers and appointments stop |

Every incident you will ever read about is a failure of one or more of these. Classifying an incident this way is the first thing an analyst does, because the three call for different defenses: encryption serves confidentiality, signatures and checksums serve integrity, redundancy and backups serve availability.

They also pull against each other. Encrypting every backup helps confidentiality and hurts availability on the day someone loses the key. Security work is mostly choosing between such trade-offs, and rarely about finding a perfect answer.

Three more terms describe how a system decides who is "authorized". You know them from building login flows, but the words are often mixed up:

| Term | Question it answers | Example |
|---|---|---|
| **Authentication** | Who are you? | Password, passkey, session cookie |
| **Authorization** | What are you allowed to do? | Role checks, ownership checks |
| **Accounting** (or auditing) | What did you do? | Logs that record who did what and when |

A classic interview trap: an endpoint that checks the user is logged in (authentication) but never checks the record belongs to them (authorization). Change the id in the URL and you read someone else's data. The login worked perfectly, and the system is still broken.

```exercise
{
  "id": "p0s1-classify-incidents",
  "type": "classify",
  "title": "Which property failed?",
  "topic": "Classifying incidents by confidentiality, integrity and availability",
  "prompt": "For each incident, choose the property that failed first and most directly.",
  "categories": [
    "Confidentiality",
    "Integrity",
    "Availability"
  ],
  "items": [
    {
      "text": "A flood of junk traffic makes an online shop unreachable for six hours.",
      "answer": "Availability"
    },
    {
      "text": "Someone changes the download on a software project's website to a version with a backdoor.",
      "answer": "Integrity"
    },
    {
      "text": "An employee emails a spreadsheet of salaries to the whole company by mistake.",
      "answer": "Confidentiality"
    }
  ],
  "hints": [
    "Ask of each one: was something read, changed, or made unreachable?",
    "No attacker is needed for a failure. A mistake counts."
  ],
  "explanation": "The shop could not be reached, so availability failed. The download was altered without authorization, so integrity failed; users who install it may lose confidentiality later, but that is a consequence. The salaries were read by people who should not see them, so confidentiality failed, even though nobody attacked anything."
}
```

```exercise
{
  "id": "p0s1-find-missing-check",
  "type": "bug",
  "title": "Logged in is not the same as allowed",
  "topic": "Authentication versus authorization (missing ownership check)",
  "prompt": "This endpoint returns an invoice. `requireLogin` rejects requests without a valid session. A logged-in user can still read invoices that belong to other customers. Select the line that uses a value chosen by the caller without checking whose record it leads to.",
  "code": "app.get(\"/api/invoices/:id\", requireLogin, async (req, res) => {\n  const invoice = await db.invoices.findById(req.params.id);\n  if (!invoice) return res.status(404).end();\n  res.json(invoice);\n});",
  "answer": 2,
  "hints": [
    "Which of the three terms in the table does requireLogin cover, and which does nothing here cover?",
    "Which line contains something the caller typed into the URL?"
  ],
  "explanation": "Line 2 looks the invoice up by an id that the caller chooses, and nothing afterwards checks that the invoice belongs to the logged-in user. Authentication happened; authorization never did. Strictly, the flaw is a line that is missing: the fix is to include the owner in the lookup, or to compare invoice.ownerId with the session's user before responding. This flaw is called an insecure direct object reference, and you will exploit many of them in Phase 3."
}
```

## 3. The first idea: trust boundaries

A **trust boundary** is any place where data or control passes from something you trust less to something you trust more.

You work with these every day:

- The browser sends a request to your server. Everything in it, including headers, cookies, hidden form fields and the JSON body, was produced by a machine you do not control.
- Your server reads a row from the database. Who wrote that row? Perhaps a user, last year.
- Your app installs an npm package. Its author's code now runs with your app's permissions.
- A webhook arrives from a payment provider. Or from someone pretending to be one.

The rule is simple to state: **data that crosses a trust boundary must be checked on the trusted side.** Client-side validation is a convenience for honest users and stops no attacker, because the attacker does not use your client.

Most vulnerabilities are a boundary that someone did not see, or saw and did not check. The hard part is noticing them. A famous real case: in 2013 attackers reached the payment systems of the retailer Target after first stealing the network credentials of a heating and air-conditioning contractor. The boundary between "a vendor's access" and "the network that holds card data" existed on paper and was not enforced.

When you look at any system from now on, draw the boxes, draw the arrows, and ask at each arrow: does trust change here?

```exercise
{
  "id": "p0s1-headers-output",
  "type": "output",
  "title": "See the server instructing the browser",
  "prompt": "Run this in your terminal and paste the output below.\n\n```bash\ncurl -sI https://github.com | grep -i -E \"strict-transport|content-security|x-frame|set-cookie\"\n```",
  "expect": [
    {
      "pattern": "strict-transport-security",
      "message": "The output should include a strict-transport-security line. Check that you copied the whole command."
    },
    {
      "pattern": "content-security-policy|x-frame-options|set-cookie",
      "message": "Expected at least one more of the headers the command filters for."
    }
  ],
  "hints": [
    "Copy the command as one line. The quotes around the pattern matter.",
    "If nothing is printed, run `curl -sI https://github.com` alone first and check that you get headers back."
  ],
  "explanation": "Each line is a response header: an instruction from the server to your browser about how to treat this site."
}
```

```exercise
{
  "id": "p0s1-headers-why",
  "type": "text",
  "title": "What is the server afraid of?",
  "topic": "Security response headers as instructions across a trust boundary",
  "prompt": "Each of those lines is the server instructing the browser how to behave. Pick two of: `strict-transport-security`, `content-security-policy`, `x-frame-options`, or the flags at the end of a `set-cookie` line (`Secure`, `HttpOnly`, `SameSite`). The lesson has not explained them, on purpose: reason from the names. For each, work out what the server is afraid the browser might otherwise do, and who benefits if it does.",
  "rubric": [
    "For two of the listed headers or cookie flags, gives a plausible account of what the browser might do without it; a reasoned guess in the right direction is enough, exact mechanics are not required",
    "Identifies that the one who benefits from the unrestricted behavior is an attacker (for example someone on the network, a malicious site, or an injected script), not the site or the user"
  ],
  "context": "strict-transport-security: without it the browser may connect over plain HTTP, letting a network attacker read or alter traffic. content-security-policy: without it the browser runs any script that ends up in the page, which benefits an attacker who managed to inject one. x-frame-options: without it another site can embed the page in a frame and trick the user into clicking (clickjacking). set-cookie flags such as Secure, HttpOnly, SameSite: without them the cookie may travel over HTTP, be read by JavaScript, or be sent on requests triggered by other sites (browser defaults differ: some browsers already restrict this without the flag, so do not mark a learner wrong for saying so). Any two are acceptable. A reasonable guess at the mechanism is enough at this stage; deep detail is not expected.",
  "hints": [
    "Read each header's name literally. What would 'transport security' or 'frame options' be about?",
    "A browser does whatever a page tells it unless told otherwise. Think of who else can put content or requests in front of that browser.",
    "For strict-transport-security: what is the alternative to HTTPS, and who can see that traffic?"
  ]
}
```

## 4. The second idea: data versus code

Computers do not know the difference between information and instructions. Both are bytes. A program decides which is which by context, and when an attacker can influence that context, their data gets executed as code.

This one mistake has many names:

| Name | Data that gets treated as | Where |
|---|---|---|
| SQL injection | A database query | Server |
| Cross-site scripting (XSS) | JavaScript | The victim's browser |
| Command injection | A shell command | Server |
| Buffer overflow | Machine instructions or addresses | Process memory |
| Prompt injection | Instructions to an AI model | AI applications |

You have met the first two as a web developer. The pattern is always the same: the program builds something executable by joining trusted text with untrusted text, and the untrusted part escapes its role.

The fix is also always the same in spirit: **keep the two in separate channels.** A parameterized query sends the SQL and the values separately, so a value can never become SQL. A templating engine that escapes output keeps user text as text.

One member of the family has no complete fix yet. A language model receives instructions and data in the same stream of text, with no separate channel. That is why AI systems are secured differently: you assume the model can be fooled and you limit what it is permitted to do. You will build and break one in Phase 5.

```exercise
{
  "id": "p0s1-injection-predict",
  "type": "predict",
  "title": "Watch data become code",
  "topic": "Command injection: data interpreted as code by a shell",
  "prompt": "This needs a macOS or Linux shell (on Windows, use WSL). Create the folder `my/work/00-orientation-and-lab-setup/` and save this as `injection.mjs` inside it:\n\n```js\nimport { execSync, execFileSync } from \"node:child_process\";\n\nconst name = process.argv[2] ?? \"world\";\n\nconsole.log(\"--- built as one string and handed to a shell\");\nconsole.log(execSync(`echo Hello ${name}`).toString());\n\nconsole.log(\"--- passed as a separate argument, no shell involved\");\nconsole.log(execFileSync(\"echo\", [\"Hello\", name]).toString());\n```\n\nRun it once normally, from that folder:\n\n```bash\nnode injection.mjs \"Ada\"\n```\n\nNow look at this second command, and do not run it yet:\n\n```bash\nnode injection.mjs \"Ada; whoami\"\n```\n\nHere you are attacking yourself. Imagine that `name` arrived from a web form. Predict what each of the two halves will print.",
  "reveal": "--- built as one string and handed to a shell\nHello Ada\n<your username>\n\n--- passed as a separate argument, no shell involved\nHello Ada; whoami",
  "question": "Run it to confirm. Then explain in two or three sentences why the two halves behave differently, and say where the trust boundary in this program is.",
  "rubric": [
    "First half: the whole string is interpreted by a shell, so the semicolon ends the echo command and whoami runs as a second command; the input became code",
    "Second half: the name is handed to the program as one argument with no shell parsing it, so it stays data",
    "The trust boundary is where outside input enters the program (the command-line argument, process.argv) and is used to build something executable"
  ],
  "hints": [
    "What does a semicolon mean to a shell?",
    "Compare what receives the text in each half: a shell that parses a command line, or the echo program receiving a list of arguments."
  ]
}
```

## 5. The third idea: attacker economics

No system is unbreakable. Given unlimited time, money and skill, everything falls. So "is it secure?" is the wrong question, and professionals do not ask it.

The useful question is: **does attacking this cost more than the attacker gains?**

Attackers are mostly rational. They have budgets, deadlines and alternatives. A defense succeeds when it makes you a worse deal than the next target. This changes how you judge every measure:

- A four-digit PIN has 10,000 possibilities, which a script tries in seconds. Add a lockout after five wrong attempts and the same PIN becomes expensive to guess. The secret did not get stronger; the cost per guess went up.
- Password hashing with a deliberately slow function protects nobody against one guess. It protects against a billion guesses, by making each one cost real computing time.
- Nobody burns a rare, expensive exploit on a personal blog. They do use one against a target worth millions.

It works in the other direction too. Anything that lowers the attacker's cost shifts the balance, and automation is the great cost reducer. AI tools now write convincing phishing messages, find known bug patterns and chain attack steps faster than people can. The defenses that hold up are the ones whose cost to the attacker does not shrink with automation: a passkey is bound to the real site's address, so a convincing message alone does not capture it.

The same thinking applies to you as a defender. You have a budget as well, and you spend it where the risk is, which you will learn to estimate in session 3.

```exercise
{
  "id": "p0s1-econ-all-codes",
  "type": "number",
  "title": "Do the economics: no limit",
  "topic": "Estimating brute-force cost",
  "prompt": "A login form protects accounts with a six-digit code (000000 to 999999). An attacker's script can make 50 attempts per second. In the worst case, how many hours does it take to try every code?",
  "answer": 5.56,
  "tolerance": 0.03,
  "unit": "hours",
  "hints": [
    "How many different six-digit codes exist?",
    "Divide the number of codes by attempts per second, then convert seconds to hours."
  ],
  "explanation": "There are 1,000,000 codes. At 50 per second that is 20,000 seconds, which is about 5.6 hours. On average the attacker needs half of that."
}
```

```exercise
{
  "id": "p0s1-econ-rate-limit",
  "type": "number",
  "title": "Do the economics: with a limit",
  "topic": "How rate limiting changes brute-force cost",
  "prompt": "The site now allows five attempts per account per hour. In the worst case, how many years does the same search take against one account?",
  "answer": 22.8,
  "tolerance": 0.03,
  "unit": "years",
  "hints": [
    "How many hours for 1,000,000 codes at five per hour?",
    "A year has about 8,760 hours."
  ],
  "explanation": "1,000,000 codes at 5 per hour is 200,000 hours, about 22.8 years. The same six digits went from an afternoon to a generation. Note the limit is per account: it does not stop an attacker who tries one code against a million accounts. That comes back in Phase 3."
}
```

```exercise
{
  "id": "p0s1-econ-what-changed",
  "type": "choice",
  "title": "What did the defender change?",
  "topic": "Attacker economics: raising cost per attempt",
  "prompt": "Between those two calculations, what did the defender change?",
  "options": [
    "The secret became harder to guess",
    "The cost of each guess went up",
    "The attacker's computer became slower",
    "The code became longer"
  ],
  "answer": 1,
  "hints": [
    "Is the code itself any different in the second calculation?",
    "What does the attacker now have to spend more of to make the same number of guesses?"
  ],
  "explanation": "The secret is the same six digits. Only the price of a guess changed, here measured in time. Most practical defenses work this way: they make the attack too expensive, they do not make it impossible."
}
```

## 6. Two principles you will use constantly

**Least privilege.** Every user, program and key should have only the access its job needs, for only as long as it needs it. The reason is damage control: when something is compromised, and something will be, the attacker inherits exactly the permissions of what they took over. A database account that can only read one table turns a disaster into an incident.

**Defense in depth.** Never rely on one control. Assume each layer will fail sometimes and put another behind it. Input validation, parameterized queries, a database account with limited rights and monitoring that notices unusual queries are four layers against the same attack. Any one alone is a single point of failure.

Both come from the same humility: you will make mistakes, so design systems where one mistake is survivable.

```exercise
{
  "id": "p0s1-layers-order",
  "type": "order",
  "title": "Layers against one attack",
  "topic": "Defense in depth: independent layers",
  "prompt": "A malicious request tries SQL injection against your app. Put these four defenses in the order they come into play, from the first the request meets to the last.",
  "items": [
    "Input validation rejects values that are not the expected shape",
    "A parameterized query keeps the value out of the SQL text",
    "The database account can only read the one table it needs",
    "After the fact, monitoring raises an alert about the unusual query"
  ],
  "hints": [
    "Two of these live in your code, one in the database, and one watches from outside.",
    "Which one only matters once all the others have failed to stop the query?"
  ],
  "explanation": "Validation is in your handler, the parameterized query is where the value meets SQL, the account's permissions limit the damage if both failed, and monitoring tells you it happened. The order matters less than the independence: each layer assumes the ones before it can fail."
}
```

## 7. Primary source

Read the "Design Principles" passage of Saltzer and Schroeder's paper *The Protection of Information in Computer Systems* (Proceedings of the IEEE, 1975; the page header also lists earlier conference versions). The page is one long document: search it for "Design Principles". The passage is item 3 under part I, section A, about two pages. It lists eight principles, a to h, including least privilege, and then two more.

[The Protection of Information in Computer Systems](https://www.cs.virginia.edu/~evans/cs551/saltzer/)

It was written about time-sharing mainframes, half a century ago. That the list still fits is the reason to read primary sources: the technology changes and the principles stay. Look at the two extra ones at the end. "Work factor" is this lesson's attacker economics, and "compromise recording" is accounting.

```exercise
{
  "id": "p0s1-principles",
  "type": "text",
  "title": "Principles you have seen broken",
  "topic": "Saltzer and Schroeder's design principles",
  "prompt": "From the eight design principles in the paper, pick the two you have seen violated most often in web applications. Name each and give one concrete example.",
  "rubric": [
    "Names two principles that are actually among the eight in the paper",
    "Each example is concrete and really does violate the principle it is attached to"
  ],
  "context": "The eight principles: economy of mechanism (keep it simple), fail-safe defaults (deny unless allowed), complete mediation (check every access), open design (do not rely on secrecy of the design), separation of privilege (require more than one condition), least privilege, least common mechanism (minimize shared mechanisms), psychological acceptability (make the secure way easy). Accept loose naming if the principle is recognizable.",
  "hints": [
    "Start from a bug or a shortcut you have seen, then look for the principle it broke.",
    "Several of the eight are about what happens by default, and about how often a check is made."
  ]
}
```

## 8. Explain it back

Answer these three without looking back. Explaining something from memory is the fastest way to find out what you have not understood yet.

```exercise
{
  "id": "p0s1-explain-mindset",
  "type": "explain",
  "title": "Explain: two ways of looking",
  "topic": "The security mindset",
  "prompt": "Without looking back at the lesson: what is the difference between how a developer and a security person look at the same feature? And why does that mean an attack is not a malfunction?",
  "rubric": [
    "The developer checks that it works for the inputs they expect",
    "The security person asks what else it can be made to do: which assumptions it makes and who can break them",
    "An attack is the system working as built on input its designer did not expect, not the system malfunctioning"
  ],
  "hints": [
    "Start from the question each of them asks.",
    "When an attack succeeds, did the code do something other than what was written?"
  ]
}
```

```exercise
{
  "id": "p0s1-explain-three-ideas",
  "type": "explain",
  "title": "Explain: the three ideas",
  "topic": "Trust boundaries, data versus code, attacker economics",
  "prompt": "Explain each of the three ideas in a sentence or two, each with an example from a system you built or used. A bug class named in the lesson (such as SQL injection) is fine, as long as the instance is your own.",
  "rubric": [
    "Trust boundary: a point where data or control passes from less trusted to more trusted, and must be checked on the trusted side, with a fitting example",
    "Data versus code: untrusted input ends up being interpreted as instructions, with a fitting example",
    "Attacker economics: defenses work by making the attack cost more than it is worth, with a fitting example"
  ],
  "context": "The lesson's own examples: the Target contractor breach, the echo/whoami script, a PIN with lockout, slow password hashing. The learner was asked for instances of their own. A bug class named in the lesson (SQL injection, XSS) is acceptable if the instance is theirs. Reusing a lesson example verbatim is a minor flaw: mention it but do not fail the answer for it alone.",
  "hints": [
    "Take one application you know well and walk a request through it from the browser to the database.",
    "For a trust boundary: where did your code receive something it did not produce itself?"
  ]
}
```

```exercise
{
  "id": "p0s1-explain-secure-question",
  "type": "explain",
  "title": "Explain: the better question",
  "topic": "Why security is relative, not absolute",
  "prompt": "Why is \"is this system secure?\" a poorly formed question, and what should you ask in its place?",
  "rubric": [
    "No system is absolutely secure: with enough time, money and skill anything can be broken",
    "The better question is relative: does attacking it cost more than the attacker gains, or secure against whom and protecting what"
  ],
  "hints": [
    "What would a 'yes' to that question even mean?",
    "Secure against whom, and for how much effort?"
  ]
}
```

## Key terms

| Term | Meaning |
|---|---|
| CIA triad | Confidentiality, integrity, availability |
| Authentication | Proving who you are |
| Authorization | Deciding what you may do |
| Accounting | Recording what was done |
| Trust boundary | A point where data moves from less trusted to more trusted |
| Injection | Untrusted data being interpreted as code |
| Least privilege | Granting only the access a job needs |
| Defense in depth | Several independent layers of protection |
