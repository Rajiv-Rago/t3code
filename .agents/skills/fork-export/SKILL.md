---
name: fork-export
description: Build and install the personal T3 Code fork (`personal` branch) onto this Linux server and publish the custom frontend `.zip` that the official Windows app loads. Use when shipping fork updates.
---

# Export personal fork (Linux install + Windows custom frontend)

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

## 3. Publish the custom frontend `.zip` (Windows)

The Windows laptop runs the official signed app and loads this fork's screens
through **View → Use Custom Frontend…**. Never publish an `.exe`: Smart App
Control blocks unsigned builds, and the repo is public while the T3 Code name
and icons are trademarked (see `TRADEMARK.md`).

Only `apps/web` changes reach Windows this way. Say so if `apps/server` or
`apps/desktop` changed.

Only push to `origin` (`Rajiv-Rago/t3code`) when the user asked to ship or
explicitly approved pushing.

1. Push `personal` to `origin` (if `/fork-sync` recently rebased it, confirm
   before using `--force-with-lease`):
   ```bash
   git push origin personal
   ```
2. Push a tag that names the matching T3 Code version. It triggers
   `.github/workflows/fork-custom-frontend.yml`:
   ```bash
   tag="web-v<ver>-$(date -u +%Y%m%d-%H%M%S)"
   git tag "$tag" personal
   git push origin "$tag"
   gh run list -R Rajiv-Rago/t3code --workflow fork-custom-frontend.yml --limit 3
   ```
3. Give the user the run URL and the release page
   (`https://github.com/Rajiv-Rago/t3code/releases/tag/<tag>`). The Windows app
   must be on `<ver>`. To update, replace the contents of the `t3code-custom`
   folder they already chose; the app reloads when `index.html` changes.
