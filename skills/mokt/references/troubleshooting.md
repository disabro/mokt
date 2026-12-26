# Mokt troubleshooting

Mokt messages are currently in Russian. Below, each message is quoted as Mokt prints it, with an English translation.

## Nothing changed after an update

Code is read once at startup — separately by each of the three parts:

| What is stale | Sign | What to do |
|---|---|---|
| MCP | no new tools or parameters (`shot`, `run`, `viewport`); `⚠ the Mokt MCP server was updated on disk` | `/mcp` → reconnect `mokt` (or start a new chat) |
| `ir-capture` | `⚠ ir-capture on port … runs version …`; old `page` behavior (image paths) | the `restart` tool — restarts with the same parameters; or restart it by hand |
| Extension | `⚠ the extension in Chrome is …, disk has …`; the old menu | `restart` (the bridge reloads it itself); installed from the Chrome Web Store — Chrome updates it by itself, carry on |

`tabs` shows the versions of all three (`mcp`, `ircapture`, `extension`).

## Bridge

- **`the bridge is running, but the Mokt extension is not connected`** — ask what their Mokt settings page shows
  (right-click the Mokt icon → Options): the **Mokt MCP** switch at the bottom is off → they turn it on (no new key
  needed); the key is deleted or was never saved → `restart` with `mode: "bridge"` puts it on their clipboard, they
  paste it ([setup.md](setup.md), section 5); Chrome is closed → the bridge waits. No Mokt icon at all → the
  [Chrome Web Store](https://chromewebstore.google.com/detail/gdhdbaakknflhmckgbmiibojmapndmgh). The extension
  reconnects every 30 s.
- **A red "Errors" button with WebSocket 8799 in `chrome://extensions`** — the key is set, but the bridge is not
  running. It does no harm; the **Mokt MCP** switch on the settings page (off) stops the extension knocking.
- **`the active tab is not a website`** — the person has a `chrome://` page or an empty tab in front:
  open the site or pass `tab`.

## Capture

- **`the window size was not applied`** — someone else is using the tab's debugger (DevTools are open,
  or another extension with a debugger) or the site zoom is not 100 %. Mokt sets 100 % for the duration of the capture and
  restores it afterwards; with `"zoom":"keep"` you get an error. Close DevTools.
- **`the tab's debugger is busy`** — DevTools are open for this tab: close them.
- **The "Mokt is debugging this browser" bar** — this is expected during a capture and a freeze.
- **`blocked` in the response, a "Just a moment" page or a captcha** — the site checks for a robot. Stop and tell the
  person; do not retry, solve it or switch browsers on your own ([sites.md](sites.md#traps)).
- **`blocked` in the response, a "You are being rate limited" page** — too many loads in a row. Stop,
  wait 10–15 minutes, then continue with 30 s pauses ([recipes.md](recipes.md#5-many-pages-of-the-same-kind)).
  The ban is on the person's IP: their browser is blocked too.
- **The original state was captured, not the state after the click** — the click hit nothing (the site was still rendering) or the
  wrong thing. Add an `expect` after the click, `{"click": {"text": …, "timeout": 10000}}` to wait for the button,
  `{"idle": 500}` to wait for the network. A list does not open — `"input": "cdp"`.
- **`click "…": 2 identical matches`** — the text appears in several places: use `within` (where to search),
  `role`, or `@N` from `outline`.
- **`@N` is not found** — the page reloaded (`page` with `url`, `open`): the numbers live until a
  reload. Run `outline` again, or use text and a selector (`outline` with `selectors: true`).
- **Images are placeholders, `failed` with HTTP codes** — 404s on the site itself (icons, avatars) are normal.
  Images from other domains are downloaded by the extension background or by Node with the page's cookies; CORS does not get in the way.
- **The stand has no fonts or images** — it was opened via `file://`: the browser does not load fonts from `file://` (CORS).
  Open it through a local server: `python3 -m http.server 8791` in the stand folder →
  `http://localhost:8791/_src-….html`. Another cause — the file was moved without its `_files/` folder (the HTML
  refers to it by a relative path): move them together.
- **`no tab with "…"`** **although the tab is open** — the site changed its own URL (a clip feed, filters), and the
  URL fragment no longer matches. Pass `tab` as a number — the id from `open` or `tabs`.
- **The `shot` cut is smaller than the page** — Chrome does not capture more than 16 384 px on a side: the response has
  a warning; capture in parts (`from`/`to`).
- **`duo`: `unknown command: /duo`** — Mokt's own Chrome is running, but `duo` is captured by the extension menu on the
  page, so it works only through the bridge. Without the bridge — `shot` (`select`, `hideFixed`).

## Typing and `act`

- **`type` changed the text on screen, but the site does not see it** (search, a contenteditable chat) — `type`
  now uses real debugger input, so the editor gets `beforeinput`. Still `⚠ the field does not contain the typed
  text` — the site rejected the input: click the field (`input: "cdp"`) and retry; check with `outline`.
- **`selector "…" matched N elements`** — the first visible one was used. Need another — narrow the selector or use `@N`.
- **`the page was loading or changing while act ran`** — the page was reloading (formerly `Illegal invocation`,
  `Cannot read properties of null`). Call `act` again.
- **`tabs` is empty, no sign-ins** — Mokt's own Chrome is running (`mode: serve`). For the person's Chrome — `restart {"mode":"bridge"}`.

## Mokt's own Chrome

- **"Chrome Safe Storage" / Keychain prompts on a Mac** — the test Chrome or Mokt's own Chrome
  asked for a key to encrypt cookies. It starts with `--use-mock-keychain --password-store=basic` and
  does not touch the Keychain. If the prompt still shows — click "Cancel", do not enter a password: nothing breaks. Mokt's own
  profile `~/.mokt/chrome-profile` may lose its logins after such a prompt — log in once again.
- **`Chrome closed right away — is profile … already open in another Chrome?`** — this profile is open in another window:
  close it or use a different `--profile`.
- **Chrome is not found** — `CHROME=/path/to/chrome`. In an agent sandbox the system Chrome sometimes does not
  start — use Chrome for Testing: `npx @puppeteer/browsers install chrome@stable --path ~/.cache/puppeteer`.
- **The site opened in another language** — headless Chrome has its own language; the site picks by it or by IP.
  Put the language in the URL (`/en/…`) or capture through the bridge.
- **MCP startup log** — `~/.mokt/mcp-capture.log`.

## Claude's built-in browser

Extensions cannot be installed there. MCP works with its own Chrome or with the bridge, not with Claude's browser panel.
