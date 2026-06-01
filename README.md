# inray-cc-statusline

> A curated [Claude Code](https://claude.com/claude-code) statusline + config you
> can share with anyone. One command copies it safely into their `~/.claude`.

The hero is a compact, information-dense statusline:

```
 Opus 4.8  · ███░░ 42% (427k/1000k) · █░░░░ 35% (7pm) · ███░░ 72% (sat)
⌂ my-project   feature/login · v2.0.1
  ↳ https://github.com/me/repo/pull/123 OPEN
```

- **Line 1** — model badge · context-window usage bar · 5-hour rate-limit bar (with reset time) · weekly rate-limit bar (with reset day).
- **Line 2** — current directory · git branch · Claude Code version.
- **Line 3** *(only when a PR exists)* — the PR URL and its state (OPEN / MERGED / CLOSED), refreshed in the background so it never slows the prompt.

## Quick start

```bash
# Statusline only (asks for confirmation first):
npx inray-cc-statusline

# Statusline + extras, no prompt:
npx inray-cc-statusline --all --yes

# Preview without writing anything:
npx inray-cc-statusline --dry-run
```

Then restart Claude Code (or open a new session) to see it.

## What it installs

| Component    | Default | What it adds |
|--------------|:-------:|--------------|
| `statusline` |   ✅    | `scripts/statusline.sh` + `scripts/update-pr-cache.sh`, and points `settings.json` → `statusLine` at it. |
| `hooks`      |         | `scripts/prettier-format.sh` + a `PostToolUse` hook that auto-formats edited JS/TS/CSS/HTML with Prettier. |
| `sound`      |         | `scripts/notify-sound.sh` + a chime asset + a `Notification` hook (cross-platform audio). |
| `guidelines` |         | `guidelines/coding-guidelines.md` — a standalone set of coding guidelines you can `@import` from your own `CLAUDE.md`. |

Pick extras with `--with`:

```bash
npx inray-cc-statusline --with hooks,sound      # statusline + those two
npx inray-cc-statusline --all                   # everything
npx inray-cc-statusline --minimal               # statusline only (same as default)
```

## Requirements

| Tool | Needed for | Install |
|------|------------|---------|
| `jq` | **required** — parses the statusline JSON | `brew install jq` / `apt install jq` |
| `git` | **required** — current branch | usually preinstalled |
| `gh` | optional — the PR line | [cli.github.com](https://cli.github.com) |
| A [Nerd Font](https://www.nerdfonts.com/) | optional — the  folder /  branch glyphs | set it as your terminal font |

Run `npx inray-cc-statusline doctor` to check these at any time.

Works on **macOS and Linux** (the scripts auto-detect BSD vs GNU `date`, and
`shasum` vs `sha1sum`).

## It treats your `~/.claude` with care

This writes into a directory you care about, so it is conservative by design:

- **Backs up first.** Every file it would overwrite — including `settings.json` —
  is copied to `~/.claude/.inray-cc-statusline/backups/<timestamp>/` before any change.
- **Merges, never clobbers.** In `settings.json` it only sets `statusLine` and adds
  its own hook entries. Your `permissions`, `enabledPlugins`, `env`, `theme`, and
  everything else are left exactly as they were. It refuses to touch a `settings.json`
  that isn't valid JSON.
- **Idempotent.** Re-running won't duplicate hooks.
- **Reversible.** `npx inray-cc-statusline uninstall` deletes the files it created,
  restores the ones it overwrote, and surgically removes only its own keys from
  `settings.json` — keeping any edits you made afterward.
- **Preview-able.** `--dry-run` prints the full plan and writes nothing.
- **Non-interactive safe.** In a non-TTY shell it refuses to run without `--yes`.

## Commands & options

```
npx inray-cc-statusline [command] [options]

Commands:
  install        Install components into ~/.claude (default)
  uninstall      Remove what was installed and restore backups
  doctor         Check required dependencies
  help           Show help

Options:
  --with <ids>          Comma-separated extra components (e.g. hooks,sound)
  --all                 Install every component
  --minimal             Statusline only
  --dry-run             Show the plan, write nothing
  -y, --yes             Skip the confirmation prompt
  --claude-dir <path>   Target a custom config dir (default: ~/.claude)
  -v, --version         Print version
```

## Uninstall

```bash
npx inray-cc-statusline uninstall          # or add --dry-run to preview
```

Your install-time backups stay under `~/.claude/.inray-cc-statusline/backups/`
in case you want to restore anything by hand.

## Customizing the statusline

After install, edit `~/.claude/scripts/statusline.sh` directly — colors, the
progress-bar width (currently 5 blocks), and which segments show are all plain
Bash. Claude Code pipes a JSON blob to the script on stdin; the top of the file
documents every field it reads.

## For the author — publishing

```bash
npm pack            # inspect the tarball contents first
npm publish         # publish to npm (bump version in package.json first)
```

Only `bin/`, `lib/`, `payload/`, `README.md`, and `LICENSE` are published
(see the `files` field in `package.json`). No secrets, history, or
machine-specific config is bundled.

## License

MIT © Ray Lu
