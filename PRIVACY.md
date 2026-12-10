# Mokt — Privacy Policy

_Draft for the Chrome Web Store and Figma Community. Effective date — on publication._

Mokt (the Chrome extension, the Figma plugin and the `mokt` MCP server) does not collect user data and
sends nothing to the Mokt developers or to third parties. Mokt has no server, analytics or telemetry of
its own.

## What the extension does with data

- **The page you capture.** The extension reads the DOM, styles and resources of the open page (images,
  fonts, style sheets) — only on your command: from the extension menu or from an AI agent you connected
  yourself with a key. Resources are fetched from the same site as the page, with your cookies for that
  site — as the browser itself would. The result (an HTML file, a PNG) is saved on your computer.
- **Form fields.** Passwords are not saved in a capture; hidden fields with tokens (`csrf`, `token`) are
  cleared.
- **Extension storage** (`chrome.storage.local`, on your computer): the bridge key and the port number.
  Nothing else. Two menu preferences (PNG scale and "With background") are kept in the site's own
  `localStorage` under `mokt-png-scale` and `mokt-png-under`.
- **Clipboard.** The extension writes to the clipboard only when you ask: "Copy" in the PNG panel,
  "Copy dump", or picking an element after "Copy code". It never reads the clipboard.
- **The bridge to an AI agent** connects only to `127.0.0.1` (your computer), only with a key that you
  know; both sides are verified (HMAC). Without the key the extension connects to nothing.

## Extension permissions and why

| Permission | Why |
|---|---|
| `<all_urls>` (site access) | capture any page you open and fetch its images and fonts into the capture |
| `scripting` | insert the Mokt menu and the capture code into the page |
| `activeTab` | work with the tab where you clicked the icon or pressed the shortcut |
| `debugger` | screenshots at the needed width and density, holding `:hover` while frozen, a real mouse click on the agent's command. Chrome shows a "Mokt started debugging this browser" bar while it runs |
| `storage` | keep the bridge key and the port |
| `alarms` | check every 30 seconds whether the bridge is running on your computer |

## Figma plugin and MCP server

The Figma plugin works inside a Figma file: it reads the selected layers and creates layers from a dump
you pasted. It touches the clipboard only when you press "Copy". The `mokt` MCP server runs on your
computer and saves results to `~/Downloads/mokt`; its service files live in `~/.mokt`.

## Contact

_Address for questions — on publication._
