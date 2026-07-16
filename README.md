# Mass Connection Remover

Unofficial Chrome extension for LinkedIn’s connections page. **Not affiliated with LinkedIn.**

A Manifest V3 extension that helps you **search, select, and batch-remove connections** on LinkedIn’s official Connections page — with pause/stop controls, optional auto-confirm, and a draggable panel that stays out of the way.

![Mass Connection Remover control panel](docs/panel-screenshot.png)

> **Use responsibly.** Automating actions on LinkedIn may violate LinkedIn’s terms of service and can risk rate limits or account restrictions. This tool is provided as-is for personal use. You are responsible for how you use it.

## Features

- Checkboxes on each connection row (modern LinkedIn UI + legacy fallback)
- Floating **Mass Connection Remover** panel (only on the Connections page)
- Search by name or occupation
- Select All / Deselect All
- Batch remove with randomized delays between actions
- Per-row quick remove (trash) button
- Optional **auto-confirm** for the remove confirmation popup
- Pause / Resume and **Stop**
- Drag, collapse, and remember panel position
- No analytics, no remote servers — see [PRIVACY.md](PRIVACY.md)

## Install (unpacked)

1. Clone or download this repository
2. Open Chrome → `chrome://extensions`
3. Enable **Developer mode**
4. Click **Load unpacked** and select this project folder
5. Open:

   `https://www.linkedin.com/mynetwork/invite-connect/connections/`

You should see checkboxes on connection rows and the Mass Connection Remover panel.

### After updating

1. Reload the extension on `chrome://extensions`
2. Hard-refresh the Connections tab (`Cmd/Ctrl + Shift + R`)

If the toolbar icon looks wrong after an update, **remove** the extension and **Load unpacked** again (Reload alone can keep a cached icon).

## Usage

1. Select connections with checkboxes, or use **Select All**
2. Optionally filter with search (hidden rows stay selected)
3. Click **Remove Selected**, or use the trash button on a single row
4. Keep **Auto-confirm remove popup** checked for one-click confirmation, or uncheck to confirm manually
5. Use **Pause** / **Resume** or **Stop** as needed
6. Drag the panel header to reposition; use the chevron to collapse it

The extension activates **only** on the Connections page. Navigating elsewhere on LinkedIn hides the UI.

## Development

```bash
npm install
npm test
```

Tests cover legacy and modern LinkedIn DOM mocks with Jest + JSDOM (`63` tests).

### Project layout

```text
manifest.json       Chrome MV3 manifest
background/         Service worker
content/            Content script + styles
icons/              Extension icons
docs/               Screenshots and docs assets
tests/              E2E mocks + Jest suite
PRIVACY.md          Privacy policy
LICENSE             MIT
```

## Permissions

| Permission | Purpose |
|------------|---------|
| `storage` | Save local panel preferences |
| `https://www.linkedin.com/*` | Run on LinkedIn and inject the Connections UI |

Details: [PRIVACY.md](PRIVACY.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Disclaimer

**Mass Connection Remover** is an unofficial Chrome extension for LinkedIn’s connections page. It is **not affiliated with, endorsed by, or sponsored by LinkedIn or Microsoft.** LinkedIn is a trademark of LinkedIn Corporation. Use at your own risk.

## License

[MIT](LICENSE)
