# Scan Lightbox: free DICOM viewer for X-ray, CT and MRI

[![Checks](https://github.com/sedhossein/scan-lightbox/actions/workflows/deploy.yml/badge.svg)](https://github.com/sedhossein/scan-lightbox/actions/workflows/deploy.yml)

**See your own X-ray, CT and MRI results in your web browser.**

### ▶ [Try it online](https://sedhossein.github.io/scan-lightbox/): nothing to install

The online version starts with example knee scans (about 20 MB to load). Open
your own folder any time: it stays in your browser.

Your hospital gave you a download or a CD full of files you cannot open?
Choose that folder here. Every scan and report appears in one list, ready to
zoom, scroll and compare.

![Going through CT slices, zooming in and out, measuring and comparing two scans](docs/images/demo.gif)

- **Private:** your files stay on your computer. Nothing is uploaded, and
  there is no account.
- **Easy:** no sorting or renaming. Open the whole folder as you got it.
- **Sharp:** you see the original medical images, not small copies.
- **Free** and open source, for macOS, Windows and Linux.

> This app is for looking at your images. It is not a medical device and does
> not replace your doctor's reading of them.

## Common questions

**How do I open the CD or download from my hospital?** Unzip it if needed,
then choose **Open a folder**. You do not need to find the right file.

**What is a DICOM file (`.dcm`)?** The format hospitals use for medical images.
Its files often have no extension at all, and a `DICOMDIR` file next to them.
This app opens them.

**Is it safe to use online?** The page reads your files inside your browser.
It is built so that it cannot send them anywhere else.

## Install

You do this once. It needs [Node.js](https://nodejs.org/en/download)
(version 22.12 or newer) and [Git](https://git-scm.com/downloads).

### macOS

1. Install Node.js and Git from the links above. With
   [Homebrew](https://brew.sh), this is enough: `brew install node git`
2. Open **Terminal** and run:

   ```sh
   git clone --depth 1 https://github.com/sedhossein/scan-lightbox
   cd scan-lightbox
   npm install
   npm start
   ```

### Windows

1. Install Node.js and Git. In **Command Prompt**, this does both:

   ```bat
   winget install OpenJS.NodeJS.LTS Git.Git
   ```

2. Close Command Prompt, open it again, and run:

   ```bat
   git clone --depth 1 https://github.com/sedhossein/scan-lightbox
   cd scan-lightbox
   npm install
   npm start
   ```

### Linux

1. Install Git with your package manager, and Node.js from
   [nodejs.org](https://nodejs.org/en/download). The Node.js that comes with
   some systems is too old: `node -v` should show 22.12 or higher.
2. In a terminal, run:

   ```sh
   git clone --depth 1 https://github.com/sedhossein/scan-lightbox
   cd scan-lightbox
   npm install
   npm start
   ```

**No Git?** On this page, press **Code**, then **Download ZIP**. Unzip it, open
a terminal in that folder, and run `npm install` and `npm start`.

## Use

`npm start` opens the app in your web browser. Next time, go to the
`scan-lightbox` folder and run only `npm start`. To stop it, press
**Ctrl + C** in the terminal.

Then choose one:

- **Open a folder**: the whole folder from your hospital. Unzip it first.
- **Open files**: one or a few files, or a ZIP.
- **Drag and drop** a folder or files onto the page.

You can also open a folder straight from the terminal:

```sh
npm start -- ~/Downloads/my-scans
```

## Try it with real scans

No scans at hand? This downloads real CT and MRI scans of knees (about 85 MB)
and opens them:

```sh
npm run examples
```

They come from the [Visible Human Project](https://www.nlm.nih.gov/research/visible/visible_human.html),
made from people who gave their bodies to science. *Courtesy of the U.S.
National Library of Medicine.*

## What you can do

- See every scan as a small picture, grouped by body part and date
- Zoom in and out smoothly, move around, change brightness
- Scroll or play through CT and MRI slices, and moving recordings
- Compare two scans side by side, or lay one over the other
- See a scan from three directions
- Measure lengths, areas and angles, and add labels
- Paint or trace areas
- Read PDF and text reports next to your scans
- Save a picture, print it, or save your measurements

[How to use it](docs/how-to-use.md), step by step.

## Screenshots

| Measure | Paint |
| --- | --- |
| ![Measuring](docs/images/measure.png) | ![Painting an area](docs/images/paint.png) |

| Three directions | Side by side |
| --- | --- |
| ![Three directions](docs/images/three-views.png) | ![Two scans side by side](docs/images/side-by-side.png) |

The pictures show the Visible Human example scans, courtesy of the U.S.
National Library of Medicine. The library does not endorse this app, and these
copies (from NCI Imaging Data Commons) may not be its most current data.

## More

- [For developers](docs/for-developers.md)
- [How to contribute](docs/contributing.md)
- Built on [DWV](https://github.com/ivmartel/dwv), which reads and draws the
  medical images. Licence: [GPL-3.0](LICENSE).
