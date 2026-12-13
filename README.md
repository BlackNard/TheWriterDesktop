# TheWriter

An offline Windows desktop writing app for authors: manuscript and editor, story bible, plot planner, idea board, writing goals, export and music, in English or Arabic. Your data stays on your computer.

## Install

Download the setup file from the [latest release](https://github.com/BlackNard/TheWriterDesktop/releases/latest) and run it. It is not signed, so Windows may warn: choose **More info**, then **Run anyway**. Later versions install from **Settings**, **Check for updates**.

The code is public to read. No licence to reuse it is given.

## Develop

Node 24 or newer and PowerShell 7.

```powershell
npm ci
npm run dev
```

Before opening a pull request:

```powershell
pwsh -NoProfile -File ./scripts/verify.ps1
```

See [CLAUDE.md](CLAUDE.md) for the workflow and [docs/superpowers](docs/superpowers) for the design and plans.
