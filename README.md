# Scan Lightbox

[![Checks](https://github.com/sedhossein/scan-lightbox/actions/workflows/deploy.yml/badge.svg)](https://github.com/sedhossein/scan-lightbox/actions/workflows/deploy.yml)

**See your own X-ray, CT and MRI results, on your own computer.**

Your hospital gave you a download or a CD full of files you cannot open?
Choose that folder here. Every scan and report appears in one list, ready to
zoom, scroll and compare.

![Opening a folder, going through slices, zooming and measuring](docs/images/demo.gif)

- **Private:** your files stay on your computer. Nothing is uploaded, and
  there is no account.
- **Easy:** no sorting or renaming. Open the whole folder as you got it.
- **Sharp:** you see the original medical images, not small copies.
- **Free** and open source, for macOS, Windows and Linux.

> This app is for looking at your images. It is not a medical device and does
> not replace your doctor's reading of them.

## Install

You do this once. It needs [Node.js](https://nodejs.org/en/download)
(version 22.12 or newer) and [Git](https://git-scm.com/downloads).

### macOS

1. Install Node.js and Git from the links above. With
   [Homebrew](https://brew.sh), this is enough: `brew install node git`
2. Open **Terminal** and run:

   ```sh
   git clone https://github.com/sedhossein/scan-lightbox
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
   git clone https://github.com/sedhossein/scan-lightbox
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
   git clone https://github.com/sedhossein/scan-lightbox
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

![A CT scan open](docs/images/viewer.png)

| Measure | Paint |
| --- | --- |
| ![Measuring](docs/images/measure.png) | ![Painting an area](docs/images/paint.png) |

| Three directions | Side by side |
| --- | --- |
| ![Three directions](docs/images/three-views.png) | ![Two scans side by side](docs/images/side-by-side.png) |

The animation and screenshots show made-up scans, not a real person.

## More

- [For developers](docs/for-developers.md)
- Built on [DWV](https://github.com/ivmartel/dwv), which reads and draws the
  medical images. Licence: [GPL-3.0](LICENSE).
