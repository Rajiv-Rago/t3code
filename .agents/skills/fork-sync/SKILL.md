---
name: fork-sync
description: Sync this personal T3 Code fork (`personal` branch) onto a new upstream `pingdotgg/t3code` release tag, resolve conflicts, verify, and prepare to re-export. Use when upstream T3 Code releases an update.
---

# Sync fork with upstream T3 Code

Keep `personal` as a clean stack of fork commits rebased directly onto the
target upstream release tag.

## 1. Fetch upstream and pick the target tag

```bash
git fetch upstream --tags
ls -d ~/.t3/runtime/versions/*
git tag -l 'v*.*.*' --sort=-v:refname | grep -Ev 'nightly|preview' | head -n 10
git describe --tags --abbrev=0 --match 'v*.*.*' personal
```

- Default target: the tag matching the **currently installed local T3 runtime**
  (e.g. `v0.1.18`), so the rebuilt UI matches the running server's wire
  contracts.
- If the user asks for a newer upstream tag than what is installed locally,
  proceed with the rebase and remind them to update the local `t3` runtime
  before installing the new `client/` bundle.
- Inspect the fork commits that will be replayed:
  ```bash
  git log --oneline <current-base-tag>..personal
  ```

## 2. Rebase safely in a sibling worktree

Do not rebase directly in a dirty main checkout (especially with `/init`'s
local `.gitignore` edits). Create a sibling worktree instead:

```bash
git worktree add ../t3code-sync-<target-tag> -b sync-<target-tag> personal
cd ../t3code-sync-<target-tag>
git rebase --onto <target-tag> <current-base-tag> sync-<target-tag>
```

While resolving conflicts:
- Check whether upstream already implemented or superseded any fork commit;
  drop redundant commits (`git rebase --skip`) and report that to the user.
- Keep `.github/workflows/fork-windows-exe.yml` aligned with any changes in
  upstream `.github/workflows/release-desktop.yml` or
  `scripts/build-desktop-artifact.ts`.

## 3. Verify the rebased stack

Put Node 24 and `$PWD/node_modules/.bin` on `PATH` and install updated deps:

```bash
export PATH="$HOME/.nvm/versions/node/v24.13.1/bin:$PWD/node_modules/.bin:$PATH"
vp i
```

Then verify every file touched by the fork commits (`git diff --name-only <target-tag>..HEAD`):
- Lint: `effect-tsgo vp lint <changed-ts-tsx-files>`
- Typecheck touched packages: e.g. `(cd apps/web && effect-tsgo tsrs --noEmit)`
- Targeted tests: `vp test run <relevant-test-files>`
- Translations (if any web strings exist in the fork): `node scripts/i18n-check.ts`

## 4. Update `personal` and clean up

1. Save a local backup ref before moving `personal`:
   ```bash
   git branch -f "personal-backup-$(date -u +%Y%m%d)" personal
   ```
2. Update `personal` cleanly in the main repo (stash `.gitignore` if needed,
   `git reset --hard sync-<target-tag>`, pop stash).
3. Remove the temporary worktree and sync branch:
   ```bash
   git worktree remove ../t3code-sync-<target-tag>
   git branch -d sync-<target-tag>
   ```
4. Remind the user that pushing a rebased `personal` branch requires explicit
   approval for `git push --force-with-lease origin personal`.
5. Suggest running `/fork-export` to install the updated UI locally and build
   a matching Windows `.exe`.
