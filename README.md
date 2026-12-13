<div align="center">

# 📝 Novit

**A free, open-source floating Markdown scratchpad for Windows.**

Capture a thought without switching apps: press `Ctrl+Shift+N`, write, and get back to work. Novit stays on top and autosaves every note as a plain `.md` file you own.

[⬇️ Download for Windows](https://github.com/alimaandev/novit/releases/latest) · [🌐 Website](https://novit-site.vercel.app) · [⭐ Star on GitHub](https://github.com/alimaandev/novit)

[![Electron](https://img.shields.io/badge/Electron-2C5745?logo=electron&logoColor=EBE3A7)](https://www.electronjs.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-2C5745?logo=opensourceinitiative&logoColor=EBE3A7)](LICENSE)

</div>

![Novit Markdown scratchpad preview](https://raw.githubusercontent.com/alimaandev/novit/main/landing/assets/app-preview.png)

Novit is a lightweight desktop notes app for quick notes, task lists, and ideas. Its always-on-top window, global hotkey, live Markdown preview, and keyboard-first controls keep a scratchpad close without interrupting your workflow. Unlike a cloud-only notes app, Novit saves notes locally as readable Markdown files.

## Why Novit?

- **Always within reach:** summon or hide the floating window with `Ctrl+Shift+N` from anywhere.
- **Notes you own:** autosaved as plain `.md` files that you can back up, sync, or open in any editor.
- **Write your way:** use the formatting toolbar or Markdown, with a live GitHub-Flavored Markdown preview.
- **Fast to navigate:** search notes and switch between them from the sidebar or `Ctrl+K` command palette.
- **No account required:** your notes are stored on your computer.

## Features

| Feature | What it does |
| --- | --- |
| Floating window | Frameless, always-on-top scratchpad that stays over your other apps |
| Global hotkey | `Ctrl+Shift+N` shows or hides Novit |
| Markdown editor | WYSIWYG formatting toolbar, live preview, and clickable task checkboxes |
| Autosave | Saves changes as you type to local Markdown files |
| Notes sidebar | Create, rename, delete, and search notes |
| Command palette | `Ctrl+K` to switch notes or run actions from the keyboard |
| Themes | Four color themes, remembered between restarts |
| System tray | Show or hide Novit, create a note, or quit from the tray |

## Download and install

The latest prebuilt release is a Windows installer. Download it from [GitHub Releases](https://github.com/alimaandev/novit/releases/latest), run the installer, then press `Ctrl+Shift+N` to open your scratchpad.

Prebuilt downloads for macOS and Linux are not currently published. You can build from source on those platforms using the scripts below.

## Keyboard shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+Shift+N` | Show or hide the window *(global)* |
| `Ctrl+N` | Create a note |
| `Ctrl+K` | Open the command palette |
| `Esc` | Close the palette |

## Build from source

Requires Node.js and npm.

```bash
git clone https://github.com/alimaandev/novit.git
cd novit
npm install
npm run dev
```

Build an installer/package for your platform:

```bash
npm run build:win
npm run build:mac
npm run build:linux
```

The Windows installer and portable build are written to `dist/`. Run `npm run lint` to check the code.

## Where notes are stored

Notes are local plain-text Markdown files in the app's user-data folder:

| OS | Path |
| --- | --- |
| Windows | `%APPDATA%/novit/notes` |
| macOS | `~/Library/Application Support/novit/notes` |
| Linux | `~/.config/novit/notes` |

## Tech stack

[Electron](https://www.electronjs.org/) · [electron-vite](https://electron-vite.org/) · [marked](https://marked.js.org/) · [turndown](https://github.com/mixmark-io/turndown)

## License

MIT © [Ali Sher](https://github.com/alimaandev). See [LICENSE](LICENSE).
