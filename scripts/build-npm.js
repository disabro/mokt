#!/usr/bin/env node
'use strict'
const fs = require('fs'), path = require('path')

const ROOT = path.join(__dirname, '..')
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? path.resolve(process.argv[i + 1]) : null }
const SRC = arg('--src') || path.join(ROOT, 'release/plugins/mokt')
const OUT = arg('--out') || path.join(ROOT, 'release-assets/npm/mokt')
const MCP_NAME = 'io.github.disabro/mokt'

const plugin = JSON.parse(fs.readFileSync(path.join(SRC, 'plugin.json'), 'utf8'))
const version = plugin.version

fs.rmSync(OUT, { recursive: true, force: true })
fs.mkdirSync(OUT, { recursive: true })
for (const d of ['tools', 'dist', 'extension', 'LICENSE']) fs.cpSync(path.join(SRC, d), path.join(OUT, d), { recursive: true })
require('./strip-comments.js').cleanDir(OUT)

const description = 'Design tool for AI agents: what still differs from the design, your own components first. Local.'
if (description.length > 100) throw new Error('description > 100: ' + description.length)

const pkg = {
  name: 'mokt-mcp',
  version,
  mcpName: MCP_NAME,
  description,
  keywords: ['mcp', 'mcp-server', 'model-context-protocol', 'claude', 'codex', 'ai-agent', 'design', 'design-review', 'components', 'ui', 'css', 'chrome'],
  homepage: 'https://mokt.dev',
  repository: { type: 'git', url: 'git+https://github.com/disabro/mokt.git' },
  bugs: { url: 'https://github.com/disabro/mokt/issues' },
  author: 'Denis Zhelonkin (https://mokt.dev)',
  license: 'SEE LICENSE IN LICENSE',
  bin: { 'mokt-mcp': 'tools/mokt-mcp.js' },
  files: ['tools', 'dist', 'extension', 'LICENSE', 'README.md'],
  engines: { node: '>=22' },
  os: ['darwin', 'linux', 'win32']
}
fs.writeFileSync(path.join(OUT, 'package.json'), JSON.stringify(pkg, null, 2) + '\n')

fs.writeFileSync(path.join(OUT, 'README.md'), `# Mokt

**See it. Mokt it.** A design tool for people who build interfaces with AI agents — an MCP server that gives
your agent a designer's eye.

- \`compare\` with \`map: true\` — the discrepancy map: what still differs from the design, worst first, numbered on a
  screenshot; differences you mark as intended stay accepted
- \`similar\` — the component you already have in your code, with its tokens and variants, so the agent reuses it
- \`extract\` with \`snippet: true\` — a block as one HTML file to polish without rebuilds, then back into the project
- \`extract\`, \`page\` — a block or a whole page with its real styles, fonts, images, hovers and menus
- \`outline\`, \`shot\`, \`probe\` — how a page is built, PNGs at any width, menus and tooltips caught open

Runs on your computer in its own Chrome window: no server, no account, no telemetry.
Results are saved to \`~/Downloads/mokt\`.

## Requirements

Node.js 22+ and Google Chrome (macOS, Windows, Linux).

## Use with any MCP client

\`\`\`json
{
  "mcpServers": {
    "mokt": { "command": "npx", "args": ["-y", "mokt-mcp"] }
  }
}
\`\`\`

Claude Code: \`claude mcp add mokt -- npx -y mokt-mcp\`

For Claude Code and Codex there is also a plugin with a skill that teaches the agent the workflow:
see [github.com/disabro/mokt](https://github.com/disabro/mokt).

## Links

- Website: https://mokt.dev
- Guide for AI agents: https://mokt.dev/llms.txt
- Privacy: https://mokt.dev/privacy/ · Terms: https://mokt.dev/terms/

Free for you and your team. Building Mokt into a product or service for others needs a commercial licence.
`)

const server = {
  $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json',
  name: MCP_NAME,
  title: 'Mokt',
  description,
  websiteUrl: 'https://mokt.dev',
  repository: { url: 'https://github.com/disabro/mokt', source: 'github' },
  version,
  packages: [{ registryType: 'npm', identifier: 'mokt-mcp', version, transport: { type: 'stdio' } }]
}
fs.writeFileSync(path.join(OUT, 'server.json'), JSON.stringify(server, null, 2) + '\n')

console.log('npm package →', path.relative(ROOT, OUT), 'v' + version)
