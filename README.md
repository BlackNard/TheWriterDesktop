# TheWriter

An offline Windows desktop writing app for authors. Create a Novel or Blank project, arrange its workspace, and work in English or Arabic. Your data stays on your computer.

Status: early. Projects, workspaces, themes and backups work; the writing modules are placeholders.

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
