# For developers

```sh
npm install
npm start          # development server, http://127.0.0.1:5173
npm run build      # static site in dist/
npm run preview    # serve the built site
npm test           # browser tests, needs Google Chrome
npm run lint
```

The built app is a static site: no server side code, no database. Only
`npm start -- <folder>` adds a small local service that hands the files of that
one folder to the page, and refuses other computers and web sites.

| File | Does |
| --- | --- |
| `src/main.js` | the page: buttons, list, keys |
| `src/library.js` | reads folders, files and ZIPs, makes thumbnails |
| `src/viewer.js` | display, layouts, zoom, touch |
| `src/panels.js` | measurements, painted areas, saving |
| `scripts/start.js` | `npm start` |
| `scripts/local-folder.js` | opens the folder given to `npm start` |
| `tests/` | browser tests, with made-up scans from `demo-files.js` |

The medical image work is done by the [dwv](https://github.com/ivmartel/dwv)
library. Its version is fixed in `package.json` because `viewer.js` works around
a few of its limits: drawing at the screen resolution, touch input, and rotating
a scan that has measurements. Check these when updating it.

## Publish on the web

In the GitHub repository settings, under **Pages**, set the source to
**GitHub Actions**. Each push to `main` then builds and publishes the site, at
`https://<your name>.github.io/scan-lightbox/`. Until then, pushes only run
the checks.

## Never commit medical files

Scans and reports contain names and birth dates. `.gitignore` blocks the usual
file types, but files without an extension are not caught: keep real data
outside this folder, and use made-up scans for screenshots.
