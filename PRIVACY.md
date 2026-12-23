# Mokt — Privacy Policy

Effective 10 December 2026, updated 24 December 2026. Applies to the Mokt MCP server (`mokt`)
and the Mokt skill, in Claude Code, Codex and ChatGPT, and to the Mokt extension for Chrome. The same text is at https://mokt.dev/privacy/.

## In short

Mokt runs on your computer. It has no server, no accounts, no analytics and no telemetry. The developer of
Mokt does not receive, collect or store any data about you or about what you do with Mokt.

## What data Mokt handles

- **Pages your agent opens.** When you ask your AI agent to use Mokt, it opens the page in a separate Chrome
  window on your computer and reads its structure, styles, images and fonts. Requests go directly from your
  computer to that site, as when you visit it yourself.
- **Results.** Captured pages, PNG screenshots and reports are saved as files on your computer, by default in
  `~/Downloads/mokt`. Service files (settings, logs, Mokt's own Chrome profile with the sign-ins you make there) live in `~/.mokt`.
- **Form fields.** Passwords are not saved in captures, and hidden fields with tokens are cleared.

## Who receives the data

Nobody on Mokt's side. Your AI agent receives the tool results you ask for; how that agent and its provider
(such as Anthropic or OpenAI) handle data is covered by their own privacy policies.

## Mokt for Chrome

The Mokt extension works in your browser and sends nothing to the developer. To take a screenshot or copy a
layout, it reads the page you are on (its text, styles and images). Screenshots and copied layouts go to your
clipboard or your Downloads folder. Settings (the bridge key and port) stay in Chrome's local storage on your
computer.

The agent bridge is optional and off until you turn it on. It connects only to Mokt running on your own computer
(127.0.0.1), and only with the key you paste into the extension's Options. Through it, your AI agent opens pages
and receives the pages and screenshots it asks for, as described above. To turn it off, clear the key in Options
or remove the extension.

## How long it is kept

Files stay on your computer until you delete them. Delete `~/Downloads/mokt` and `~/.mokt` to remove
everything Mokt has saved.

## Contact

IE Denis Zhelonkin · denism@kakao.com
