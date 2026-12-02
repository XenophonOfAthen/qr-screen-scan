<p align="center"><img src="icon.png" width="96" alt="Screen QR Scanner icon"></p>

<h1 align="center">Screen QR Scanner</h1>

<p align="center">Scan any QR code that's on your PC screen — and always get asked before a link opens.</p>

A small Windows tray app. See a QR code in a video, a stream, a Discord message, a PDF or a web page?
Press **Ctrl+Shift+Q** and it reads every QR code visible on all of your monitors.

![Screen QR Scanner in day and night themes](docs/preview.png)

## Features

- **Lives in the system tray** — click the tray icon or press **Ctrl+Shift+Q** from anywhere to scan.
- **Scans all monitors** at full resolution, and finds **several QR codes at once**.
- **Nothing opens without your click.** Each code gets a card showing the site name and full address,
  with big **Open site** and **Copy link** buttons. Warning tags flag:
  - insecure `http://` links
  - look-alike site names (special characters imitating another site)
  - links hiding a username/password part
- **Wi-Fi codes** show the network name with a **Copy password** button; plain text can be copied.
- **No QR code detected?** It tells you, with tips (zoom in, show the whole code, pause the video).
- **Day and Night themes** — follows your Windows light/dark setting, or pick one with the sun/moon button
  or the tray menu.
- Optional **Start with Windows** (right-click the tray icon). Closing the panel keeps it running in the tray.
- Runs fully offline — nothing is uploaded anywhere.

## Download

Get the latest version from the **[Releases page](https://github.com/XenophonOfAthen/qr-screen-scan/releases/latest)**:

| File | What it is |
|---|---|
| `Screen-QR-Scanner-Setup-x.y.z.exe` | Installer: adds Start menu and desktop shortcuts, and an uninstaller. |
| `Screen-QR-Scanner-Portable-x.y.z.exe` | Portable: no install, just run it. |

> **"Windows protected your PC"?** The app isn't code-signed (certificates cost money), so SmartScreen may warn
> the first time. Click **More info → Run anyway**. The full source is right here if you'd rather build it yourself.

Once it's running, look for the icon in your system tray (you may need to click the **^** arrow next to the clock).

## Run from source

Requires [Node.js](https://nodejs.org/) 18 or newer.

```powershell
git clone https://github.com/XenophonOfAthen/qr-screen-scan.git
cd qr-screen-scan
npm install
npm start
```

After the first `npm install`, you can also just double-click **`Start QR Scanner.vbs`** to launch it without a console window.

To build the Windows installer and portable exe yourself: `npm run dist` (output goes to `dist/`).

> If npm says Electron's install script was skipped, run `npm approve-scripts electron` and then `npm rebuild electron`.

## How it works

The app captures each screen with Electron's `desktopCapturer`, then decodes QR codes with
[jsQR](https://github.com/cozmo/jsQR). To find more than one code, it blanks out each code it
finds and searches again. Links are opened in your default browser only after you confirm.

## License

[MIT](LICENSE). Bundled fonts: [Archivo Black](https://github.com/Omnibus-Type/ArchivoBlack) and
[Inter](https://github.com/rsms/inter), both under the SIL Open Font License (see `fonts/`).
