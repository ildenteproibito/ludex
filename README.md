<p align="center">
  <img src="assets/logo.png" width="112" height="112" alt="Ludex logo" />
</p>

<h1 align="center">Ludex</h1>

<p align="center">
  <strong>Every game. One launcher.</strong><br />
  An open-source desktop launcher that puts Steam, Epic, GOG and Xbox games on one shelf.
</p>

<p align="center">
  <a href="LICENSE"><img alt="GPL-3.0 license" src="https://img.shields.io/badge/license-GPL--3.0-c7f94f?style=flat-square" /></a>
  <img alt="Pre-release" src="https://img.shields.io/badge/status-pre--release-8b7bff?style=flat-square" />
  <img alt="React 18, TypeScript, Vite" src="https://img.shields.io/badge/React%2018-TypeScript%20%2B%20Vite-3178c6?style=flat-square" />
  <img alt="Stores" src="https://img.shields.io/badge/stores-Steam%20%7C%20Epic%20%7C%20GOG%20%7C%20Xbox-1f1f23?style=flat-square" />
</p>

<p align="center">
  <a href="https://github.com/ildenteproibito/ludex"><img alt="GitHub repository" src="https://img.shields.io/badge/GitHub-ildenteproibito%2Fludex-181717?style=flat-square&logo=github" /></a>
  <a href="https://ludex-bev.pages.dev"><img alt="Live site on Cloudflare Pages" src="https://img.shields.io/badge/site-ludex--bev.pages.dev-c7f94f?style=flat-square" /></a>
</p>

<p align="center">
  <strong>Live site:</strong> <a href="https://ludex-bev.pages.dev">ludex-bev.pages.dev</a><br />
  <strong>Download:</strong> <a href="https://ludex-bev.pages.dev/download/Ludex-Setup.exe">Ludex-Setup.exe</a> for Windows 10 and 11, 64-bit
</p>

---

<p align="center">
  <img src="public/screens/home.png" alt="Ludex home screen in the lime theme with the Coloring Game 5 banner and the recently added row" width="100%" />
</p>

## Overview

Ludex is a game launcher with a single, quiet place for every store. This repository hosts its
official website: the product story, real screenshots from the launcher, and a working library
demo that you can search, filter and browse.

The site is a static React app. It has no backend and no account system.

## Highlights

- **Real launcher screenshots.** The hero and the Screens section use captures from the actual
  launcher UI: home, game page, library, release calendar and store.
- **Interactive library demo.** Store filters, live search, hover states and a wishlist heart that
  works in the browser.
- **Real game data.** Eight Steam titles from the launcher library, with their official covers.
- **Dark, content-first design.** A responsive layout from 390 px to 1440 px, with a pointer
  spotlight in the hero and a quick-search palette (`Ctrl K`).
- **Open source by default.** The website code and its configuration are public under the
  GPL-3.0 license.

## Demo data

The library demo is a limited slice of a real library, not a connected account. It loads **eight
Steam games only**.

The Epic, GOG, Xbox and Custom filters are part of the launcher's store filter design. In this
demo they show an empty state on purpose. A note below the filters says this on the page, so an
empty result is never a broken filter.

## Screens

| Game page | Library |
| --- | --- |
| ![Game page](public/screens/game.png) | ![Library](public/screens/library.png) |

| Release calendar | Settings |
| --- | --- |
| ![Release calendar](public/screens/calendar.png) | ![Settings](public/screens/settings.png) |

| Store |
| --- |
| ![Store](public/screens/store.png) |

## Tech stack

| Layer | Choice |
| --- | --- |
| UI | React 18 |
| Language | TypeScript 5 |
| Build tool | Vite 6 |
| Icons | Lucide |
| Styling | Hand-written CSS with design tokens |
| Assets | PNG screenshots and covers |

No UI framework, CSS-in-JS library or animation package. The site is a static build with no
backend, no account system and no data API.

## Getting started

**Requirements:** Node.js 18 or newer and npm.

```bash
git clone https://github.com/ildenteproibito/ludex.git
cd ludex
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server on `127.0.0.1:5173` |
| `npm run build` | Type-check with `tsc` and build to `dist/` |
| `npm run preview` | Serve the production build locally |

## Project structure

```text
.
├── assets/               Logo used at the top of this README
├── public/
│   ├── games/            Official covers for the library demo
│   └── screens/          Screenshots from the launcher
├── src/
│   ├── components/       Page sections: hero, library, screens, features, footer
│   ├── data.ts           Demo library data and store list
│   ├── site.ts           Repository links and site configuration
│   ├── styles.css        Design tokens, layout and components
│   └── App.tsx           Page composition
├── index.html
└── package.json
```

## Repository status

Pre-release. This repository holds the **website**. The desktop launcher source is not published
yet, and the site does not offer a download.

## Contributing

- Found a bug or have an idea? Open an [issue](https://github.com/ildenteproibito/ludex/issues).
- Pull requests are welcome. Keep the change focused and run `npm run build` before you open one.
- Match the existing visual language: dark surfaces, one lime accent, short copy.

## License

The website code is released under the [GPL-3.0 License](LICENSE).

Game names, cover art and screenshots belong to their respective owners. Ludex is not affiliated
with Valve, Epic Games, CD Projekt or Microsoft.
