# For developers

```sh
npm install
npm start          # development server, http://127.0.0.1:5173
npm run build      # static site in dist/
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
| `scripts/get-examples.js` | `npm run examples`, the files are in `examples.json` |
| `scripts/build-demo.js` | makes the built site the online demo |
| `scripts/local-folder.js` | opens the folder given to `npm start` |
| `tests/` | browser tests, with made-up scans from `demo-files.js` |

The medical image work is done by the [dwv](https://github.com/ivmartel/dwv)
library. Its version is fixed in `package.json` because `viewer.js` works around
a few of its limits: drawing at the screen resolution, touch input, and rotating
a scan that has measurements. Check these when updating it.

## Keeping up to date

`.github/dependabot.yml` asks Dependabot to look for new versions each Monday.
It puts all of them, packages and GitHub Actions, in **one pull request**, and
GitHub runs the check on it. Merge it when it passes. While it stays open, Dependabot updates or replaces it instead of adding
more. No new versions means no pull request.

Every version is written exactly, never `latest` or a range; a test checks it.
Dependabot does not watch the Node.js version and the build machines in the
workflow (`node-version`, `runs-on`): raise those by hand.

`konva` only gets small fixes this way: it has to match the version `dwv` uses.

## The online version

<https://sedhossein.github.io/scan-lightbox/> is published by GitHub Pages: each change merged
into `main` is checked, built and published. `scripts/build-demo.js` then adds
some example scans, which only this online version opens by itself.

## Never commit medical files

Scans and reports contain names and birth dates. `.gitignore` blocks the usual
file types, but files without an extension are not caught: keep real data
outside this folder, and use made-up scans for screenshots.
