# Safe database upgrades

Issue 6. Approved by the owner.

## Behaviour
1. All pending migrations run in one transaction. If any fails, the library stays at its old version.
2. Foreign key enforcement is off during the upgrade, so a parent table can be rebuilt without cascading deletes. Before commit, every referenced table must exist and `PRAGMA foreign_key_check` must pass; otherwise the upgrade is cancelled. Enforcement is turned back on afterwards.
3. Because cascades do not fire during an upgrade, a migration that deletes parent rows must delete their children itself.
4. Pre-migration backups: for each starting version the oldest and the newest are kept, for the five most recently backed up starting versions, so the copy just made is always kept. Pruning also runs after each pre-migration backup, so retries do not pile up.
5. Migration versions must be unique and run 1, 2, 3 without gaps.
6. `src/main/db/fixtures/schema-1.sql` is a frozen copy of schema 1 with sample data. It is never edited; each later schema is tested by upgrading it.

## Rejected
Committing each migration separately and resuming later: it can leave a half-upgraded library that no app version is built for.
