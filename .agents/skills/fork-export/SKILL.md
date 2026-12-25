---
name: fork-export
description: Build and install the personal T3 Code fork (`personal` branch) onto this Linux server and trigger a GitHub Actions build for the Windows `.exe` installer. Use when shipping fork updates.
---

# Export personal fork (Linux install + Windows `.exe`)

Ship the current `personal` branch to both this Linux host and the Windows
laptop via GitHub Actions.

## 1. Pre-flight checks

```bash
git status -sb
git log --oneline -n 5 personal
ls -d ~/.t3/runtime/versions/*
git describe --tags --abbrev=0 --match 'v*.*.*' personal
```

- Confirm `personal` is clean of unintended edits (local `/init` edits to
  `.gitignore` and untracked `.dockerignore` stay uncommitted).
- Confirm `personal`'s base tag matches the installed local T3 version
  (`<ver>`, e.g. `0.1.17`). If not, stop and suggest `/fork-sync`.
- Put Node 24 on `PATH`:
  ```bash
  export PATH="$HOME/.nvm/versions/node/v24.13.1/bin:$PATH"
  ```
- Inspect what changed since the base tag:
  `git diff --stat <base-tag>..personal`
  If `apps/server` or `packages/contracts` changed (not just `apps/web`),
  inform the user that swapping `client/` alone won't update the running
  Linux server binary and confirm how they want to handle the Linux server.

## 2. Install web UI locally on Linux

1. Ensure dependencies match `pnpm-lock.yaml` (`vp i` if needed; wait if
   `.t3/setup-running` has a live PID).
2. Build the production web bundle with `VITE_HTTP_URL` and `VITE_WS_URL`
   explicitly unset, and `APP_VERSION` set to `<ver>` (the release tag's
   `package.json` still holds the previous version, so the app would show that):
   ```bash
   env -u VITE_HTTP_URL -u VITE_WS_URL APP_VERSION="<ver>" bash -c 'cd apps/web && ../../node_modules/.bin/vp build'
   ```
3. Atomically install into `~/.t3/runtime/versions/<ver>/client`:
   - If `~/.t3/runtime/versions/<ver>/client.orig` does not exist yet, back up
     the original once (`cp -a client client.orig`). Never overwrite `client.orig`.
   - Stage `apps/web/dist` into `client.next`, remove `*.map` files, then swap:
     ```bash
     ver="<ver>"
     base="$HOME/.t3/runtime/versions/$ver"
     [ -d "$base/client.orig" ] || cp -a "$base/client" "$base/client.orig"
     rm -rf "$base/client.next" "$base/client.prev"
     cp -a apps/web/dist "$base/client.next"
     find "$base/client.next" -name '*.map' -delete
     mv "$base/client" "$base/client.prev" && mv "$base/client.next" "$base/client"
     rm -rf "$base/client.prev"
     ```
4. Verify the live server serves the new bundle (no restart required):
   `curl -fsS http://127.0.0.1:3773/ | head -n 5` and check for an expected
   marker in the built asset chunk.

## 3. Build Windows `.exe` via GitHub Actions

Only push to `origin` (`Rajiv-Rago/t3code`) when the user asked to export/ship
a `.exe` or explicitly approved pushing.

1. Push `personal` to `origin`:
   ```bash
   git push origin personal
   ```
   (If `personal` was recently rebased by `/fork-sync`, confirm before using
   `--force-with-lease`.)
2. Trigger `.github/workflows/fork-windows-exe.yml`:
   - Push a lightweight `build-win-*` tag on `personal` (works regardless of
     whether `main` or `personal` is the repo's default branch):
     ```bash
     tag="build-win-$(date -u +%Y%m%d-%H%M%S)"
     git tag "$tag" personal
     git push origin "$tag"
     ```
   - Alternatively, if `fork-windows-exe.yml` is registered on the default
     branch, `gh workflow run fork-windows-exe.yml --ref personal -f arch=x64 -f publish_release=true` works too.
3. Fetch the triggered run link:
   ```bash
   gh run list -R Rajiv-Rago/t3code --workflow fork-windows-exe.yml --limit 3 --json databaseId,status,conclusion,headBranch,url,createdAt
   ```
4. Give the user:
   - The GitHub Actions run URL to track progress.
   - Where the direct `.exe` download will appear when complete: the
     GitHub Pre-Release for that tag (`https://github.com/Rajiv-Rago/t3code/releases/tag/<tag>`)
     and the workflow run's Artifacts section.
   - Reminder that unsigned Windows builds may show SmartScreen
     (**More info → Run anyway**).

## 4. Optional fast UI-only shortcut (Windows Custom Frontend)

If the user only changed `apps/web` and doesn't want to wait for a `.exe`
build, they can point Windows T3 Desktop once at a local folder via
**View → Use Custom Frontend…** and sync `apps/web/dist` into it over Tailscale
(`scp` / `tailscale file cp`). T3 Desktop auto-reloads when `index.html` updates.
