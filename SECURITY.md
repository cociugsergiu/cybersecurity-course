# Security

## Supported versions

Only the `main` branch is supported. Fixes land there; there are no older releases to patch.

## Reporting a vulnerability

Please report privately, not in a public issue. Use GitHub's private vulnerability reporting: on the repository [cociugsergiu/cybersecurity-course](https://github.com/cociugsergiu/cybersecurity-course), open **Security**, then **Report a vulnerability**. This creates a private security advisory that only the maintainer can see.

Include what you did, what happened, what you expected, and the commit you tested.

## What to expect

This is a one-person project, so responses are best effort. You will get a reply in the advisory, and a fix goes to `main` once the problem is confirmed. You are credited in the advisory unless you prefer not to be.

## Scope

In scope is the local app (`server/`, `core/`, `ui/`) as its threat model describes it:

- **The local server.** It listens on 127.0.0.1 only, accepts only `localhost` and `127.0.0.1` Host headers, refuses cross-origin changes, and sends a strict Content-Security-Policy. A web page in your browser being able to read or change your data, or anything on the network reaching the server, is a vulnerability.
- **Shared course files.** A course or backup file from someone else is untrusted. An imported file being able to write outside its new course folder, overwrite an existing course, run code, or put active content into the page is a vulnerability.
- **AI output.** Everything the AI returns is treated as untrusted data and checked before it is saved or shown. AI output that runs script in the page or escapes those checks is a vulnerability.
- **Prompt injection.** Course text, lessons and your own input reach the AI. The AI gets no tools to read or write files or run commands; with the `claude` command it may search the web but not fetch pages. Text that makes it leak hidden answer keys, reach your files, or act beyond the request is in scope.

## Out of scope

- Anything that needs someone who already controls your user account or machine (they can read `my/` directly).
- Running the server on a different host or behind a proxy, or changing its listening address.
- The AI giving a wrong, weak or misleading answer without a security impact; report those as normal issues.
- Problems in Node.js, your browser, the Anthropic API or Claude Code themselves; report those to their makers.
- Lesson content about attacks, and the deliberately vulnerable lab targets the course asks you to run.
