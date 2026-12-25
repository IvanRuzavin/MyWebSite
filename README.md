# ivanruzavin-super.web.app

Personal site and CV of Ivan Ruzavin, embedded software engineer at MikroE.
Plain HTML, CSS and JavaScript, no build step. Hosted on Firebase Hosting.

- Boot intro (`public/js/intro.js`): a UNI-DS v8 on the table, in perspective (drag to tilt and turn it). Plug in USB-C, touch the POWER pad, then follow the
  power rail to the MCU (clock and memory init), I²C to the EEPROM click (Wi-Fi credentials), SPI to the
  Wi-Fi click (connect), and fly out through the Wi-Fi waves into the site
- Sound (`public/js/sound.js`), all synthesised with Web Audio, no audio files: intro effects (plug, touch pad,
  power hum, typing, bus traffic, Wi-Fi chime, portal) and a quiet generative ambient track on the main page.
  One speaker button mutes both; the choice is remembered
- Interactive MCU planet: every vendor and architecture I bring up in mikroSDK, with live MCU counts
- Skills drawn as an MCU pinout, projects with demos, career timeline
- Animated project cards (`public/js/cards.js`, chosen by `"anim"` in `profile.json`): mikroSDK call path down
  to the registers, CORE startup from reset to `main()`, and the MAX32690 SmartWatch screens ported pixel for pixel
  from its C code, and the SoVa DigiFrame 64x64 LED clock (night, day, rain and a scrolling message) redrawn from its firmware, and VoiceCommander: speech, recognition and the command it sends, and the SoVa App: a phone switching between its five tabs
- Visitor counter in the footer: one Firestore document (`stats/views`), rules in `firestore.rules`; each browser
  is counted once, nothing about the visitor is stored. Deploy the rules with `firebase deploy --only firestore:rules`
- The same data builds the website and the CV PDFs

## Layout

| Path | What |
|---|---|
| `public/` | the website (what Firebase serves) |
| `public/data/profile.json` | **all content**: summary, experience, projects, skills… edit this |
| `public/data/vendors.json` | vendor and MCU numbers, generated from core_packages (daily in CI) |
| `public/cv/Ivan_Ruzavin_CV.pdf` | downloadable CV (no phone number) |
| `tools/build_cv.py` | builds the CV PDFs from `profile.json` with headless Chrome |
| `tools/update_vendors.py` | regenerates `vendors.json` from a core_packages checkout |
| `tools/make_media.py` | converts project GIFs to small animated WebP (needs Pillow) |
| `private/contact.json` | phone number for the application CV; git-ignored, never published |
| `out/` | application CVs with phone number; git-ignored |

## Run locally

```sh
python -m http.server 8000 -d public
# open http://localhost:8000   (add ?skipboot to skip the intro)
```

Opening `index.html` straight from disk does not work: the page loads its JSON with `fetch`.

## Update content

1. Edit `public/data/profile.json`.
2. Rebuild the CVs: `python tools/build_cv.py`
   - `out/IVAN_RUZAVIN_CV.pdf` and `out/IVAN_RUZAVIN_CV_ATS.pdf` (with phone, for applications)
   - `public/cv/Ivan_Ruzavin_CV.pdf` (without phone, for the website)
3. Push to `main`; the GitHub Action deploys.

Placeholders `{vendors}`, `{arches}`, `{mcus}` and `{years}` in texts are filled from the live numbers.

## Deploy

`.github/workflows/deploy.yml` runs on every push to `main` and daily: it refreshes `vendors.json`
from [core_packages](https://github.com/MikroElektronika/core_packages), commits it if it changed, and
deploys `public/` to Firebase Hosting. It needs the repository secret `FIREBASE_SERVICE_ACCOUNT`.
