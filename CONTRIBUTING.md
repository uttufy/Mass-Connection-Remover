# Contributing

Thanks for helping improve LinkedIn Mass Connection Remover.

## Development setup

```bash
npm install
npm test
```

Load the unpacked extension from this folder in Chrome (`chrome://extensions` → Developer mode → Load unpacked).

## Guidelines

- Keep changes focused and small
- Match existing code style in `content/content.js` and `content/content.css`
- Prefer dual-mode selectors (modern LinkedIn SDUI + legacy) when touching DOM logic
- Add or update Jest tests in `tests/e2e.test.js` for behavior changes
- Do not commit `node_modules`, build artifacts, credentials, or personal screenshots with private data

## Pull requests

1. Fork and create a feature branch
2. Ensure `npm test` passes
3. Describe what changed and how you verified it on a live LinkedIn connections page (if relevant)

## Reporting issues

Include:

- Chrome version
- Extension version (`manifest.json`)
- Steps to reproduce
- Whether you’re on the modern or legacy connections UI
- Console errors (redact personal info)
