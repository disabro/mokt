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
| the Mokt Chrome extension | only the bridge (the person's own Chrome) and the manual menu | the person sees the Mokt icon in Chrome |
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
4. One line, optional: Mokt can also work in their own Chrome, with their sign-ins (the bridge, below).

Keep it short; do not explain every tool.

## 5. The bridge (optional): work in the person's own Chrome

Only when the person wants you to work in their everyday Chrome, with their sign-ins.

1. **Is the extension installed?** You cannot see it from here until it connects — ask the person:
   "Do you see the Mokt icon in Chrome (puzzle-piece menu → Mokt)?" If not, walk them through it:
   - Chrome Web Store: _link after publication_ — "Add to Chrome";
   - until then, by hand: download https://github.com/disabro/mokt/archive/refs/heads/main.zip and unpack it
     somewhere it will stay (not Downloads — Chrome loads the extension from that folder every time);
     open `chrome://extensions` → turn on "Developer mode" (top right) → "Load unpacked" → choose the
     `extension` folder inside; pin Mokt from the puzzle-piece menu so the icon is visible.
   If the person already uses the bridge and a response says the extension in Chrome is older than on disk —
   `restart` reloads it; by hand: `chrome://extensions` → Mokt → the reload arrow.
2. Call `restart` with `mode: "bridge"`. If the extension is not connected yet, the server puts the bridge key
   on the person's clipboard by itself — the value never reaches you.
3. Tell the person: right-click the Mokt icon → "Options" → paste the key. The status turns green, "connected".
4. Call `tabs` again: you now see the person's tabs. Still "not connected" after a minute — the extension is
   missing or disabled, Chrome is closed, or the key was pasted with extra characters: go back to step 1.

Never read, search for, print or paste the key yourself — it gives full control of the person's browser.
Back to Mokt's own Chrome: `restart` with `mode: "own"`.
