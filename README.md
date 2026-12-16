<div align="center">

<img src="build/icon.png" width="84" alt="Novit" />

# Novit

**A quiet, local-first Markdown workspace.**

Projects, tasks, snippets, quick capture and search — every note saved as a plain `.md`
file you own.

[![Download Novit for Windows](https://img.shields.io/badge/Download_for_Windows-2.0.0-5E6AD2?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/alimaandev/novit/releases/latest)

🌐 **Website:** [novit-site.vercel.app](https://novit-site.vercel.app) · 📦 **Releases:** [GitHub](https://github.com/alimaandev/novit/releases)

[![Version](https://img.shields.io/badge/version-2.0.0-5E6AD2?style=for-the-badge)](package.json)
[![Electron](https://img.shields.io/badge/Electron%2039-1C1C1F?style=for-the-badge&logo=electron&logoColor=white)](https://www.electronjs.org)
[![electron-vite](https://img.shields.io/badge/electron--vite%205-5E6AD2?style=for-the-badge&logo=vite&logoColor=white)](https://electron-vite.org)
[![License: MIT](https://img.shields.io/badge/License-MIT-1C1C1F?style=for-the-badge&logo=opensourceinitiative&logoColor=white)](LICENSE)

</div>

---

<p align="center">
  <img src="landing/assets/app-preview.png" width="720" alt="The Novit workspace showing a note, the project sidebar and the tasks panel" />
</p>

## ✨ What it is

Novit is a desktop Markdown workspace built around one idea: the file on disk is the
source of truth. No database, no account, no lock-in. Open the folder in any editor and
your notes are already there.

The interface is deliberately quiet — one centered sheet, system typography, eight
themes and a neutral paper default. It should feel like a place to think, not another
app to manage.

## 🆕 What's new in v2

- **Projects** — notes live in project folders instead of one flat list.
- **One-click migration** — v1 notes move into `Inbox` on first launch, with a backup in
  `.backup-v1`.
- **Redesigned workspace** — a quiet, Linear/Notion-inspired interface with eight themes
  and Apple SF Pro typography on macOS (system UI fallbacks elsewhere).
- **Inline images** — paste or drop an image and it renders as a figure right in the
  editor; click the figure to edit its Markdown source.
- **Three views** — Edit, Split and Preview, all sharing the same Markdown document.
- **Tasks and snippets** — aggregate open tasks and fenced code from every note, with
  checkboxes that write back to the file.
- **Quick capture** — a global note/task window from anywhere.
- **Unified palette** — `Ctrl+K` searches notes and commands from one place.
- **Configurable shortcuts** — remap the global hotkeys in Settings, with conflict
  reporting.

See the [v2.0.0 release notes](https://github.com/alimaandev/novit/releases/tag/v2.0.0)
for the installer and upgrade notes.

## 🎯 Features

| | |
| --- | --- |
| 📁 **Projects** | Group notes into folders; `Inbox` is always first |
| 📝 **Plain Markdown** | Every note is a real `.md` file, autosaved as you type |
| 🖼️ **Images** | Paste, drop or attach; stored in `.attachments/YYYY/MM/` and rendered inline |
| 👀 **Live preview** | GFM, syntax-highlighted code blocks and checkboxes that write back |
| ✅ **Tasks** | `- [ ]` lines with due dates, priority and tags, aggregated across projects |
| 🧩 **Snippets** | Every fenced code block, searchable by language and content |
| ⌘ **Command palette** | `Ctrl+K` for notes and actions; type `>` for command mode |
| ⚡ **Quick capture** | Global hotkeys for a new note or a new task without opening the app |
| 🎨 **8 themes** | Paper, Snow, Sage, Rose, Ink, Dusk, Forest and Midnight |
| 🪟 **Tray + floating window** | Show/hide, pin on top, or keep it out of the way |
| 🔒 **Local-first** | No cloud, no telemetry, no proprietary format |

## ⌨️ Keyboard shortcuts

Global shortcuts are configurable in **Settings → Shortcuts**:

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+Shift+N` | Show / hide the Novit window |
| `Ctrl+Shift+Space` | Quick capture a note |
| `Ctrl+Shift+T` | Quick capture a task |
| `Ctrl+Shift+F` | Open search from anywhere |

Inside the app:

| Shortcut | Action |
| :--- | :--- |
| `Ctrl+K` | Search notes and commands |
| `Ctrl+N` | New note |
| `Ctrl+S` | Save now |
| `Ctrl+,` | Open Settings |
| `Esc` | Close palette, settings or capture |

On macOS, use `Cmd` in place of `Ctrl`.

## 🚀 Getting started

```bash
# install dependencies
npm install

# development with hot reload
npm run dev

# unit tests
npm test

# lint
npm run lint

# production build
npm run build
```

### 📦 Building installers

```bash
npm run build:win     # Windows installer (NSIS)
npm run build:mac     # macOS DMG
npm run build:linux   # AppImage, snap and deb
npm run build:unpack  # unpacked app in dist/ for local testing
```

Artifacts land in `dist/`:

- `novit-2.0.0-setup.exe` — Windows installer
- `win-unpacked/novit.exe` — unpacked app for local testing

The Windows build is unsigned, so SmartScreen may warn on first launch: choose
**More info → Run anyway**.

## 📁 Where are my notes?

Everything lives under the OS application-data folder for Novit:

| OS | Workspace |
| :--- | :--- |
| **Windows** | `%APPDATA%/novit/notes` |
| **macOS** | `~/Library/Application Support/novit/notes` |
| **Linux** | `~/.config/novit/notes` |

Inside the workspace:

```text
notes/
├── Inbox/                  # default project, always listed first
├── Studio/                 # any folder becomes a project
│   └── Field notes.md
├── .attachments/2026/12/   # pasted and dropped images
├── .backup-v1/             # one-time backup of migrated v1 notes
└── ...
```

Settings and remapped shortcuts are stored in `settings.json` next to the workspace, in
the same application-data folder. Set `NOVIT_USER_DATA` to point Novit at a different
profile — useful for portable installs and testing.

## 🛠️ Tech stack

| | |
| :--- | :--- |
| 🧱 [Electron](https://www.electronjs.org/) | Desktop runtime |
| ⚡ [electron-vite](https://electron-vite.org) | Dev server and build tooling |
| ✍️ [CodeMirror 6](https://codemirror.net/) | Source-first Markdown editor |
| 📖 [marked](https://marked.js.org/) | Markdown → HTML rendering |
| 🎨 [highlight.js](https://highlightjs.org/) | Code syntax highlighting |
| 🔎 [MiniSearch](https://github.com/lucaong/minisearch) | Full-text note search in the main process |
| 🧪 [Vitest](https://vitest.dev/) | Unit tests for the workspace, search, settings and task parsing |
| 📦 [electron-builder](https://www.electron.build/) | Installers for Windows, macOS and Linux |

## 🗂️ Project layout

```text
src/main/       Electron main process: workspace, notes, search, attachments, settings
src/preload/    Context-isolated bridge exposed to the renderer
src/renderer/   Editor, preview, palette and the workspace UI
src/shared/     Task-line parsing shared by main and renderer
landing/        Static marketing site
tests/          Vitest unit tests
build/          Installer icons and macOS entitlements
```

## 📄 License

[MIT](LICENSE) © [Ali Sher](https://github.com/alimaandev)
