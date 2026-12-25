# FairShare

[![CI](https://github.com/Pratwhou/fairshare/actions/workflows/ci.yml/badge.svg)](https://github.com/Pratwhou/fairshare/actions/workflows/ci.yml)
[![Live App](https://img.shields.io/badge/Live%20App-GitHub%20Pages-0f766e.svg)](https://pratwhou.github.io/fairshare/)
[![License: AGPL-3.0](https://img.shields.io/badge/License-AGPL--3.0-blue.svg)](LICENSE)

Split group expenses for trips, dinners, roommates, and events — **no sign-up, no app download, no tracking, and zero servers**.

**[Open Live App → https://pratwhou.github.io/fairshare/](https://pratwhou.github.io/fairshare/)**

## Features

- **Minimum-transfer settlement solver:** turns messy group IOUs into the fewest possible bank/UPI transfers using exact integer-cent accounting (never loses or invents a cent).
- **4 split modes:** Equal (with participant exclusions), Exact amounts, Weighted shares (`1×`, `2×`), and Percentages (`100%` check).
- **Instant shareable links:** encodes your entire trip right inside the URL `#s=...` hash so anyone you text can open and inspect it immediately.
- **One-click exports:** copy a WhatsApp/Discord-friendly summary or download an RFC-4180 CSV spreadsheet.
- **Works offline & respects light/dark mode:** zero backend, zero cookies, autosaves to `localStorage`.

## Run Locally & Test

```bash
git clone https://github.com/Pratwhou/fairshare.git
cd fairshare
npm test
```

Open `docs/index.html` using any local static server (e.g. `npx serve docs` or VS Code Live Server).

## Contributing

Contributions are welcome! See [CONTRIBUTING.md](CONTRIBUTING.md) and open `good first issue` tickets.

## License

GNU AGPLv3 © 2026 Pratwhou — see [LICENSE](LICENSE). Open-source contributions are welcome; derivative works and modified hosted services must remain open source under AGPLv3.
