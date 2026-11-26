# Equalizer

Equalizer adds bass, loudness, balance, and a 10-band curve to the YouTube tab you are watching. The controls sit on the YouTube page. Audio keeps playing through the extension, so the sound stays on when YouTube updates the player.

Equalizer is an open source project. It works on `https://www.youtube.com` today. YouTube Music and Spotify are planned next, and the community is welcome to extend the project and make it more useful. Chrome can run it on one YouTube tab at a time.

## What you need

- Google Chrome 116 or newer
- Node.js, only for the one-time build below

## Install

From this folder:

```bash
cd equalizer
npm install
npm run build
```

Then load it in Chrome:

1. Open `chrome://extensions`.
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Choose the `equalizer/dist` folder.

Pin **Equalizer** from the puzzle-piece menu so the toolbar icon stays visible.

After an update, run `npm run build` again, then click **Reload** on the extension card and refresh the YouTube tab.

## Turn it on

1. Open a YouTube video.
2. Click the **Equalizer** icon in the Chrome toolbar.

That click is required the first time on a tab. Chrome only allows capture after you invoke the extension. The switch inside the panel can turn processing off and back on after that. Click the toolbar icon again to turn capture off and return the tab to normal sound.

If the icon is hidden, open the puzzle-piece menu and pin Equalizer. Clicking the icon on a Chrome settings page does nothing. Open a YouTube video first.

## Use the panel

Hover the Equalizer button to open the panel. Move the pointer away and it hides. Click **Pin** (the pin icon) to keep it open.

The button at the bottom of the panel chooses where it sits:

- **Player** puts the button in the video controls. Pin places the panel under the video and moves the title and comments down.
- **Sidebar** puts it in the right column. Pin moves the related videos down.
- **Floating** keeps a button at the bottom-right. Pin keeps that panel open on top of the page and does not move the rest of YouTube.

Drag the curve to shape the bands. Bass, loudness, and balance each have their own switch. Presets and Discover sounds replace the curve, bass, and loudness. The bars on the button move while the video is playing.

Your settings are saved in Chrome and come back the next time you open YouTube.

## Open source

YouTube is the first site. Support for YouTube Music and Spotify is planned.

Anyone can extend this project. Useful contributions include support for those sites, clearer controls, and other improvements that help people shape what they are listening to. Fork the repository and open a pull request.
