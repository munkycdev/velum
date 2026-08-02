# Platform QA Checklist

`TechnicalDesign.md` requires the native-feel behaviors below to be verified on
**both** webviews every release — WebView2 on Windows and WKWebView on macOS.
They render differently, so passing on one says nothing about the other. This
is a manual checklist by design: these are judgments about feel, and a green
assertion would be a worse signal than a person spending five minutes with the
app.

Record a run by copying the table and noting the build, the OS versions, and
who ran it.

## Recorded results

### 2026-08-01 — Velum 0.1.0, Windows 11 26200 (WebView2 150.0.4078.105)

Automated portions only; every check needing visual or tactile judgment is
still open. macOS is entirely unrun — no Mac available.

| # | Result |
|---|---|
| 1 | **Not established.** The window appears in **57–82 ms** warm (254–615 ms on a first run). Time to *interactive* measured between **0.7 s and 3.5 s** across the session, and the spread tracks how warm WebView2 was rather than anything in the build — so no honest sub-second claim can be made yet. Needs in-app instrumentation (see below), not external polling. |
| 3 | **Pass.** With no engine running, the shell spawned the bundled engine and reached health on its own. |
| 4 | **Pass.** With an engine already listening, the shell attached to it; no second engine was started. |
| 5 | **Pass.** Closing the client left the engine serving. |
| — | **Pass (new).** With `node` removed from PATH — verified absent, `node --version` exits 1 — the packaged app still started its engine and served. The runtime is the app's own. |

Measured with the release build. "Interactive" is the first established
connection from the webview to the engine, which requires the frontend to
have loaded, mounted, and issued a request; window-handle creation alone is
not interactivity and was never used as the number.

**The measurement method is the limiting factor.** Polling
`Get-NetTCPConnection` costs ~300 ms per call, so it cannot resolve a
sub-second event, and short-lived HTTP connections can be missed between
polls. Before claiming this criterion either way, have the frontend record
its own ready timestamp and expose it — that measures the thing the
criterion is actually about.

Engine startup on its own is **699 ms** from spawn to serving, which is the
floor the client inherits on a genuine cold start.

Payload for context: `velum.exe` 4.5 MB, bundled engine 95.3 MB (87 MB of
which is the private Node runtime), giving a **25.2 MB NSIS installer and a
37.3 MB MSI**.

## Launch and lifecycle

| # | Check | Windows | macOS |
|---|---|---|---|
| 1 | Cold launch to interactive is under one second (app not previously run this boot) | | |
| 2 | The window appears with content, not a white flash then content | | |
| 3 | With no engine running, the client starts one and connects without user action | | |
| 4 | With an engine already running (started by the service registration), the client attaches to it rather than starting a second | | |
| 5 | Closing the window leaves the engine running — MCP clients and scheduled jobs still work | | |
| 6 | With no instance initialized, the client says so plainly instead of showing empty modules | | |

## Window and chrome

| # | Check | Windows | macOS |
|---|---|---|---|
| 7 | Snap layouts work (Win+Arrow, and the maximize-button hover menu on Windows 11) | | n/a |
| 8 | Traffic lights are correctly inset over the app background; no double titlebar | n/a | |
| 9 | The window material (Mica / sidebar vibrancy) is present but restrained — paper, not glass | | |
| 10 | Switching the OS between light and dark updates the app without a restart | | |
| 11 | Dark mode reads as paper in low light: nothing inverted, nothing glowing | | |
| 12 | Resizing to the minimum size leaves every module usable | | |

## Menus and shortcuts

| # | Check | Windows | macOS |
|---|---|---|---|
| 13 | Native menu bar present with App/File/Edit/View/Window/Help | n/a | |
| 14 | Cmd/Ctrl+1..4 switch modules; Cmd/Ctrl+, opens Settings | | |
| 15 | Cmd/Ctrl+N focuses the capture box from any module | | |
| 16 | Cmd/Ctrl+Enter captures the entry in the box | | |
| 17 | Edit menu items (undo/redo/cut/copy/paste/select-all) work in the capture box | n/a | |
| 18 | No shortcut fires while typing in a text field unless it is modified | | |

## Input and interaction

| # | Check | Windows | macOS |
|---|---|---|---|
| 19 | Scrolling feel matches the platform: momentum on macOS, no rubber-banding of the app frame | | |
| 20 | Right-click in a text field offers the platform's own context menu | | |
| 21 | Right-click on chrome does **not** offer a browser context menu (reload, view source, …) | | |
| 22 | Text selection works in prose and source content, and does not work on chrome | | |
| 23 | IME input (e.g. Japanese, Korean, Pinyin) composes correctly in the capture box, including candidate window placement | | |
| 24 | Drag-and-drop of a file onto the window does not navigate away from the app | | |
| 25 | No default webview controls anywhere — every control is custom-styled | | |

## Accessibility

| # | Check | Windows | macOS |
|---|---|---|---|
| 26 | Screen reader (Narrator / VoiceOver) announces rail items by name, including the review count | | |
| 27 | Tab order follows visual order; every interactive control is reachable | | |
| 28 | Focus is always visible, and the ring is not clipped by scroll containers | | |
| 29 | Citations and wiki links announce as buttons, and broken ones announce as disabled | | |
| 30 | Reduced-motion is respected (System Settings → Accessibility) | | |

## End-to-end

| # | Check | Windows | macOS |
|---|---|---|---|
| 31 | Capture an entry; it appears in the list without a manual refresh | | |
| 32 | Capture from outside the app (CLI or MCP); the open window updates unprompted | | |
| 33 | Open a wiki page, drill into a citation, return via a cited-by link | | |
| 34 | Approve a queued proposal; the wiki updates and the rail count decreases | | |
| 35 | Stop the engine; the client says it is unreachable rather than showing empty state | | |
| 36 | A non-developer can install from the produced installer and complete journal → review → wiki | | |
