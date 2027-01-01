# Scan Lightbox

Look at your own X-ray, CT and MRI results in your web browser.

Hospitals often give you your scans as a download or a CD, with no easy way to
open them. Open that folder here and everything appears in one list: the
pictures, the reports and the notes.

Your files **stay on your computer**. Nothing is uploaded.

![The first page: open a folder or open files](docs/images/start.png)

> This app is for looking at your images. It is not a medical device and does
> not replace your doctor's reading of them.

## Start

You need [Node.js](https://nodejs.org) (version 22 or newer). Then run:

```sh
git clone https://github.com/sedhossein/scan-lightbox && cd scan-lightbox && npm install && npm start
```

Your browser opens the app. It works on macOS, Windows and Linux.

To open a folder straight away, add its location:

```sh
npm start -- ~/Downloads/my-scans
```

Your browser then shows everything at once, without asking any question.

## Open your scans

- **Open a folder**: choose the whole folder from your hospital. Unzip it
  first, or use **Open files** and pick the ZIP.
- **Open files**: one or a few files, or a ZIP.
- **Drag and drop**: drop a folder or files onto the page.

![A scan open in Scan Lightbox](docs/images/viewer.png)

Opening something new clears what was open before.

## What you can do

- See every scan as a small picture, grouped by body part and date
- Zoom, move and change brightness
- Scroll or play through CT and MRI slices, and moving recordings
- Compare two scans side by side, or lay one over the other
- See a scan from three directions
- Measure lengths, areas and angles, and add labels
- Paint or trace areas
- Read PDF and text reports
- Save a picture, print it, or save your measurements

[How to use it](docs/how-to-use.md), step by step.

## Screenshots

| Measure | Paint |
| --- | --- |
| ![Measuring](docs/images/measure.png) | ![Painting an area](docs/images/paint.png) |

| Three directions | Side by side |
| --- | --- |
| ![Three directions](docs/images/three-views.png) | ![Two scans side by side](docs/images/side-by-side.png) |

| On a phone | The list on a phone |
| --- | --- |
| <img src="docs/images/phone.png" alt="Phone view" width="260"> | <img src="docs/images/phone-list.png" alt="List of scans on a phone" width="260"> |

The screenshots show made-up scans, not a real person.

## More

- [For developers](docs/for-developers.md)
- Built on [DWV](https://github.com/ivmartel/dwv), which reads and draws the
  medical images. Licence: [GPL-3.0](LICENSE).
