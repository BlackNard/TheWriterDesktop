# In-app updates (stage 17, issue 152)

## Decisions
- Releases are the GitHub releases of this repository, which the owner chose to make public. No key is stored in the app.
- `electron-updater` (MIT) reads `latest.yml` and checks the download against its SHA-512.
- Nothing is automatic: the app contacts GitHub only when the writer presses a button. No check on start, no download or install on quit, no downgrade, no prerelease.
- Before installing, the open writing is flushed and a manual backup is taken. Either failure stops the install.
- Only a copy installed by the setup file updates itself. Portable test builds and development runs say so.

## Data
The setup file installs the program only. The library stays in the user-data folder, `deleteAppDataOnUninstall` stays off, and migrations take a backup first as before.

## Limits
- Installers are unsigned, so there is no publisher check: whoever can publish a release in this repository can ship code to installed copies. Keep the GitHub account protected with two-factor sign-in.
- A real download and install cannot be run by the tests. It is proven by hand with the release after the first.
