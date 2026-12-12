# Ludex

Website for **Ludex**, an open-source game launcher that puts Steam, Epic, GOG and Xbox games in one library.

The site shows real screenshots from the launcher and a working library demo: store filters, search, real covers and real titles.

## Status

Pre-release. This repository holds the website. The desktop launcher source is not published yet.

## Development

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173`.

## Build

```bash
npm run build
npm run preview
```

## Structure

- `src/` — React components, data and styles
- `public/screens/` — launcher screenshots
- `public/games/` — cover images for the library demo
- `src/site.ts` — repository links and site config

## License

MIT. Not affiliated with Valve, Epic Games, CD Projekt or Microsoft.
