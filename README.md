# Telegram Media Downloader 📥

An essential Chrome/Chromium extension for effortlessly downloading videos, audio, and images directly from the Telegram Web interface (WebK/WebZ), especially when native download options are absent or cumbersome.

---

## ✨ Features

* **Seamless Video Download:** Automatically handles multi-part video streams and stitches them together for a complete file save.
* **Intuitive UI Injection:** Adds dedicated Download buttons to the media viewer, stories, and pinned audio/video messages.
* **Progress Visualization:** Displays a clear progress bar during the download of large media files.
* **Consistent ID:** Uses the locally generated Private Key to maintain a stable Extension ID during updates.
* **Root Logo:** Uses the `icon.png` file from the root directory as the extension's icon.

---

## 🛠️ Installation (Developer Mode)

Since this extension is intended for local testing and use, you must install it via **Developer Mode** in your browser.

### Prerequisites

* The extension's source code folder.
* Your extension logo file, **`icon.png`**, must be in the main (root) folder.

### Installation Steps

1.  **Go to Extensions:** Open your browser and navigate to the extensions management page:
    * Chrome: `chrome://extensions/`
    * Edge/Others: `edge://extensions/` or similar.

2.  **Enable Developer Mode:** In the top-right corner, toggle the **Developer mode** switch **ON**.

3.  **Load the Extension:** Click the **"Load unpacked"** button that appears on the top-left.

4.  **Select Folder:** In the dialog box, navigate to and select the **root folder** of the `Telegram Media Downloader` project (the folder containing `manifest.json` and `icon.png`).

5.  **Activation:** The extension should now be installed and active. You can pin it to your browser toolbar for quick access.

---

## 🔑 Development Key Management

When packaging this extension for distribution, please note the following:

* When you first used **"Pack extension..."**, a private key file (`.pem`) was created.
* **Always reuse this private key file** when repacking or updating the extension. This ensures the extension retains its unique ID (`ID: fpgffkelpiefmjpncmebcacgminecpei` or whatever was generated).

To update the extension:
1.  Increase the version number in `manifest.json`.
2.  In the **"Pack extension"** dialog, provide the path to your **`.pem` file** in the **"Private key file"** field.

---

## 🤝 Contribution

If you find a bug or have a suggestion, please feel free to raise an issue or submit a pull request!