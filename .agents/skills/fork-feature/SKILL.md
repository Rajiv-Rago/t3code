---
name: fork-feature
description: Start, verify, and land a new personal-fork feature on this T3 Code fork (`personal` branch). Use when beginning development on a fork-only feature or UI tweak.
---

# Develop a fork-only feature

Keep the personal fork thin: one `personal` branch containing a small stack of
commits on top of the currently installed upstream T3 Code release tag.

## 1. Check version alignment

Compare the installed local T3 runtime version with `personal`'s base tag:

```bash
ls -d ~/.t3/runtime/versions/*
git describe --tags --abbrev=0 --match 'v*.*.*' personal
```

If `personal` is behind the installed runtime version, warn the user and
recommend running `/fork-sync` first so client and server wire contracts match.

## 2. Create a sibling worktree

Always develop in a sibling worktree next to this repo (never in `/tmp`):

```bash
git worktree add ../t3code-<slug> -b feat/<slug> personal
```

Do not touch or run anything against `~/.t3/userdata`.

## 3. Use Node 24 and install dependencies

The default shell `node` on this machine may be v22, which fails on `.ts`
scripts and pre-commit hooks. Put Node 24 first on `PATH` for all build, test,
lint, and commit commands:

```bash
export PATH="$HOME/.nvm/versions/node/v24.13.1/bin:$PWD/node_modules/.bin:$PATH"
```

If `.t3/setup-running` names a live PID, wait for it; otherwise run `vp i` in
the worktree.

## 4. Implement for clean upstream rebases

- Keep changes minimal and self-contained.
- Gate machine-specific or optional behavior behind per-project or
  per-environment settings so both Linux and Windows can share one `personal`
  branch.
- Follow [AGENTS.md](../../../AGENTS.md):
  - Never set `VITE_HTTP_URL` or `VITE_WS_URL`.
  - Keep `apps/web/src/components/ui` styles intact (`shadcn/no-restyle`).
  - If you add user-facing copy in `apps/web`, update translations
    (`vp --cwd apps/web run i18n:generate` + populate all locales) and verify
    with `node scripts/i18n-check.ts`.
  - Do not commit personal paths, Tailscale IPs, hostnames, or `.t3-learning/`
    files (the fork repo is public).

## 5. Verify before landing

Run checks from the worktree with Node 24 and `$PWD/node_modules/.bin` on `PATH`:

- Targeted tests: `vp test run <files>`
- Lint changed TS/TSX files: `effect-tsgo vp lint <files>` (plain `vp lint`
  fails without `effect-tsgo`)
- Typecheck owning package (e.g. `apps/web`): `(cd apps/web && effect-tsgo tsrs --noEmit)`
- Translations (if changed): `node scripts/i18n-check.ts`
- User-visible web UI changes: do one integrated pass with `test-t3-app`
  against an isolated `vp run dev` server. When done, close the preview tab,
  stop the dev task, and confirm no child Vite/server PIDs from your worktree
  remain via `ss -H -ltnp` + `/proc/<pid>/cwd`.

## 6. Land on `personal` and clean up

1. Commit with a conventional commit message (with Node 24 on `PATH` so the
   pre-commit hook succeeds).
2. Switch back to the main checkout on `personal`
   and fast-forward (`git merge --ff-only feat/<slug>`).
3. Remove the temporary worktree and feature branch:
   ```bash
   git worktree remove ../t3code-<slug>
   git branch -d feat/<slug>
   ```
4. Do **not** push or open a PR unless the user asks. Suggest `/fork-export`
   when they are ready to install locally and publish the Windows custom frontend `.zip`.
