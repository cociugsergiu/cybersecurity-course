# One app, a thin window per system

The courses, the AI and every screen are shared (`core/`, `server/`, `ui/`). A folder here holds only what differs per system: the window, menus, shortcuts, where the key is kept, where courses are kept, and packaging.

| Folder | State | Window | Key store | Course folder |
|---|---|---|---|---|
| `macos/` | works | WKWebView (Swift) | Keychain | `~/Library/Application Support/local.course-studio` |
| `windows/` | planned | WebView2 | Credential Manager | `%APPDATA%\course-studio` |
| `linux/` | planned | WebKitGTK | Secret Service | `$XDG_DATA_HOME/course-studio` |

## The contract

Any program that can do this can host the app:

1. Start `node server/main.ts` with
   - `COURSE_SHELL`: the name of its folder here, such as `macos`
   - `COURSE_PACK_DIR`: the shared course (`<folder>/course`; it may be missing)
   - `COURSE_DATA_DIR`: the learner's own files (`<folder>/my`)
   - `PORT`: the port used last time, or `0`. If it is taken, a free one is used. Keep the number, because the page stores small things per address.
2. Write one line of JSON to its standard input: `{"token": "<at least 32 random characters>", "key": "<API key or null>"}`. Never pass either as an argument, in the environment or in a file.
3. Read standard output until the line `{"ready": true, "port": 12345}`.
4. Open `http://127.0.0.1:<port>/?token=<token>` in the window. The token works once; after that a cookie only this window has is required. Use `127.0.0.1`, not `localhost`.
5. When the person changes the key, write `{"key": "..."}` or `{"key": null}` as another line.
6. To quit, close standard input. The core stops by itself, also when the window crashes.

The window must also:

- stay on that one address, and open clicked web links in the person's browser
- show the page's `alert` and `confirm` dialogs
- offer a place to enter the API key, kept in the system's password store and never handed to the page
- write standard error to a log file the person can find

`platform.css` in the folder is added to every page, for small differences such as text selection or the title bar.
