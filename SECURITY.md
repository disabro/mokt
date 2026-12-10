# Security

Mokt controls a Chrome browser on your computer, so we take reports seriously.

**Report a vulnerability privately:** denism@kakao.com, or GitHub → this repository → Security → "Report a
vulnerability". Please do not open a public issue. We reply within a week.

How Mokt is built to stay safe:

- The MCP server listens only on `127.0.0.1`. HTTP commands from web pages and other browser extensions are
  refused (Origin and Sec-Fetch-Site checks, Host check against DNS rebinding).
- The bridge to your everyday Chrome is off until you paste a random key into the extension; both sides prove
  the key (HMAC) on every connection. The key never passes through the AI agent.
- Mokt's own Chrome closes when the agent disconnects or after 20 minutes without work; abandoned Chrome
  processes are cleaned up on the next start.
- When exploring a page on its own, Mokt skips buttons that look like buying, deleting, sending or signing out.

Supported version: the latest release.
