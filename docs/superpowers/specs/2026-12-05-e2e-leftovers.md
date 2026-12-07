# End-to-end runs clean up after themselves

During stage 2 the Playwright worker process crashed twice in full runs (code 3221226505). A crashed worker cannot close the app it started, so a headless Electron stayed running and locked `node_modules`.

Every run now has its own temporary folder. A global teardown, which runs in the surviving runner process, stops any Electron whose command line points inside that folder, then removes it. Copies of TheWriter started any other way never match.

`verify.ps1` sets `PW_RUNNER_DEBUG` so that whatever a crashing worker writes reaches the log.

Not covered: a run whose runner process itself dies still leaves its processes behind.

Stage 3: the crash came back once (first #66 run, in the library test). The log showed the leftovers were stopped, but deleting the run folder right after failed with EPERM and the teardown threw. Removing the folder is now best effort: a failure is printed and never fails the run. The crash itself is still unexplained; it is a Playwright worker exit with no Windows crash event for node or Electron, and the app was not involved.
