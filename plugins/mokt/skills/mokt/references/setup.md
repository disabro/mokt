# First-time setup

Read this when the person asks to set Mokt up ("set up Mokt", "install Mokt", "turn on the Mokt bridge"),
or when a Mokt task cannot start because something is missing. Check in order, fix only what is missing,
and say in one line what you did at each step. Ask before installing anything.

## What Mokt needs

| Piece | Needed for | How to check |
|---|---|---|
| Node.js 22+ | the `mokt` MCP server | `node --version` |
| Google Chrome | everything with sites | the `tabs` tool answers (it starts Mokt's own Chrome) |
| the `mokt` MCP server | every tool | `mcp__mokt__*` tools (`tabs`, `open`, …) are in your tool list |
| the Mokt Chrome extension | only the bridge (the person's own Chrome, with their sign-ins) and the manual menu | the person sees the Mokt icon in Chrome; install from the [Chrome Web Store](https://chromewebstore.google.com/detail/gdhdbaakknflhmckgbmiibojmapndmgh) |
| the Mokt Figma plugin | only Figma work | the person runs Mokt in Figma |

Everything lives in one public repository: https://github.com/disabro/mokt (README there has the same steps for
people). Nothing else is downloaded: Mokt's own Chrome is the installed Chrome with a separate profile
(`~/.mokt/chrome-profile`), created on first start.

## 1. Node.js

`node --version` below 22 or missing → ask the person to install the LTS from https://nodejs.org
(or `brew install node` on macOS, `winget install OpenJS.NodeJS.LTS` on Windows, `nvm install 22` with nvm), then continue.
Mokt itself says so in every reply: "Mokt needs Node.js 22 or newer — this is …". If the system Node cannot change,
the MCP config can name the full path to Node 22+ instead of `node`.

## 2. The MCP server

The `mokt` tools are missing:

- **Claude Code** — install the plugin (the skill comes with it):
  `claude plugin marketplace add disabro/mokt`, then `claude plugin install mokt@mokt`.
  Then ask the person to restart Claude Code (or reconnect in `/mcp`): new MCP tools appear only after that.
- **Codex** — `codex plugin marketplace add disabro/mokt`, or the server alone:
  `codex mcp add mokt -- node <path to the repo>/plugins/mokt/tools/mokt-mcp.js`. Then restart Codex.
- **Other agents** (Cursor and others) — add a stdio MCP server: command `node`, argument
  `<path>/plugins/mokt/tools/mokt-mcp.js`.

## 3. First run

Call `tabs`. By default Mokt starts its own Chrome window: say so, and that the person can sign in to the
sites they need **in that window** once — sign-ins are kept between runs. "Chrome not found" → Chrome is not
installed or is in an unusual place: ask the person to install Google Chrome or give its path in the `CHROME`
environment variable of the MCP server. **WSL** (the agent runs inside WSL, Chrome only in Windows): Windows Chrome
does not work from WSL — install Chrome inside Linux, `npx @puppeteer/browsers install chrome@stable --path ~/.cache/puppeteer`
(Mokt finds it there; add `--install-deps` with sudo if libraries are missing, `MOKT_HEADLESS=1` without a screen),
or run the agent in Windows. "ir-capture did not start: …" — the reason after the colon is what to fix.

## 4. Show what Mokt can do

Setup ends with a first result, not a bare "done" — this is the person's first contact with Mokt. Once
`tabs` works:

1. Say in one line that Mokt is ready.
2. Offer to try it right now on a site the person picks (https://mokt.dev if they have none in mind): `open`
   it and show a `shot` of the first screen, so they see Mokt working.
3. Suggest three things to ask next, in the person's language, with a site of theirs where you can, e.g.:
   - "Copy the header of <site> into my project" — the block with its real styles and states;
   - "Show me every menu, hover and hidden state on <site>";
   - "Compare my page with <site> and list what differs in sizes, colours and fonts".
4. One line, optional, in plain words and the person's language — for example: "If you'd like me to work on
   sites where you're already signed in (mail, Figma, admin panels), add the Mokt extension to Chrome: https://chromewebstore.google.com/detail/gdhdbaakknflhmckgbmiibojmapndmgh.
   It's optional." Then the bridge, below, only if they want it.

Keep it short; do not explain every tool.

## 5. The bridge (optional): work in the person's own Chrome

Only when the person wants it — they ask for it, or a page needs their sign-in (section 6). Talk to the person
in plain words: "your Chrome", "the Mokt extension", "the key", not "bridge", "MCP" or "HMAC".
Answer in the language the person wrote to you in: the prompt from the extension's Options comes in the language
of their Options page — keep that language for every step, the key line included, even though the commands and
Mokt's responses are in English.

1. **Is the extension installed?** You cannot see it from here until it connects — ask:
   "Do you see the Mokt icon in Chrome? (It may be under the puzzle-piece icon at the top right.)"
   If not: "Add it from the Chrome Web Store — https://chromewebstore.google.com/detail/gdhdbaakknflhmckgbmiibojmapndmgh → Add to Chrome. Then pin it from the puzzle-piece menu
   so the icon stays visible." Wait until they say it is there.
   The Chrome Web Store is the only way to install it — never suggest "Load unpacked" or a downloaded folder.
   If a response says the extension in Chrome is older than Mokt expects — it still works; Chrome updates it from
   the Web Store by itself. Carry on.
2. Call `restart` with `mode: "bridge"`. If the extension is not connected yet, the server puts the key on the
   person's clipboard by itself — the value never reaches you — and the response starts with `say`: the words for
   the person.
3. Tell the person this, in their language, as **a separate last paragraph** of your reply — a blank line
   before it, nothing after it, so it does not blend into the rest — and wait:
   "Your key for Chrome is ready — I put it on your clipboard. Go back to Chrome, open the Mokt settings
   (right-click the Mokt icon → Options), press Continue, paste the key into the field that opens and press Save."
   An older extension has no Continue button: then just "paste the key into the key field and press Save".
   Name the buttons in the person's own words and language (Russian settings say «Продолжить» and «Сохранить»):
   their settings page is translated. The settings also open from «Set up AI agent» in the Mokt menu on any site.
   If `say` has other words (a newer Mokt), use those. The last step on their settings page ("go back to your
   agent") ticks itself on your first command in their Chrome — nothing for them to press.
4. Call `tabs` again: you now see the person's tabs. Say so in one line ("Connected — I can see your tabs").
   Still not connected after a minute — ask what their Mokt settings page shows: the **Mokt MCP** switch at the
   bottom may be off (they turn it on), the key may be deleted or not saved (`restart` with `mode: "bridge"` puts it
   on the clipboard again — repeat step 3), or Chrome is closed.

The person controls the connection on that page: the **Mokt MCP** switch pauses it (the key stays; turning it on
reconnects without a new key), **Delete key** removes the key from their Chrome (to connect again — the steps
above). If they ask you to stop working in their Chrome, point them there; for your own side, `restart` with
`mode: "own"`.

Never read, search for, print or paste the key yourself — it gives full control of the person's browser.
Back to Mokt's own Chrome: `restart` with `mode: "own"`.

## 6. A page asks to sign in

You opened a page and got a sign-in screen (a password field, a "Log in" page, a redirect to `/login`) where the
person expected their content. Do not type passwords and do not ask for them. Tell the person, in one or two
sentences, that there are two ways:

- "I can work right in your Chrome, where you're already signed in: add the Mokt extension
  (https://chromewebstore.google.com/detail/gdhdbaakknflhmckgbmiibojmapndmgh) and I'll help you connect it — it takes a minute." Then section 5.
- Or: "Sign in once in the Chrome window Mokt opened — it remembers you next time." (Mokt's own Chrome,
  section 3.)

If the bridge is already on and the page still asks to sign in — the person is not signed in to that site in
their Chrome either: ask them to sign in there, then go on.
