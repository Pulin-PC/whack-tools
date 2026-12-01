# whack-tools 🍫

**Make every commit count. Make every repository unique.**
wHACKiest 2026, Brownie Challenge 1: *Intelligent Commit Classification & Personalized README Generation*.

Two tools you can drop into any Git repository:

| | What it does | Runs |
|---|---|---|
| **Commit hook** | Reads your staged changes, picks the wHACKiest prefix, writes the message, and lets you accept, edit or change it before the commit happens | On your machine, every `git commit` |
| **README Action** | Works out what the project *is* (AI/ML, fintech, web app, dev tool, agent, game, IoT…) and writes the README sections that kind of project needs, without touching what humans wrote | On GitHub, every push to `main` |

## Install (any repo, one command)

```bash
git clone https://github.com/Pulin-PC/whack-tools
node whack-tools/bin/whack.js install /path/to/your-repo
```

This adds:
- `.whack/`: a copy of the tool, so teammates and GitHub Actions run the same version
- the Git hooks `prepare-commit-msg` and `commit-msg` (an existing hook is kept and still runs first)
- `.github/workflows/whack-readme.yml`
- `.whack/node_modules/` in `.gitignore`

Teammates run `node .whack/bin/whack.js install` once after pulling, because Git hooks are not shared through the repo.
For AI in the Action, add the repository secret `ANTHROPIC_API_KEY`.

## The commit convention

| Prefix | Purpose | | Prefix | Purpose |
|---|---|---|---|---|
| `whack` | New features | | `blueprint` | Architecture and refactoring |
| `unbreak` | Bug fixes | | `scribble` | Documentation |
| `polish` | UI/UX improvements | | `tune` | Performance improvements |
| `brainwave` | AI/ML implementations | | `checkpoint` | Testing and validation |
| `experiment` | Experiments and prototypes | | | |

Format: `<prefix>: <description>`, e.g. `unbreak: resolve API timeout issue`.

## How the commit hook behaves

```text
$ git commit -m "make total safe"

🍫 whack suggestion from claude code (claude-opus-5-5), 1 file
   yours: make total safe
   unbreak: guard cart total against missing prices
   Enter accept · e edit · 1-9 change prefix · k keep yours · q cancel
   1 whack  2 unbreak  3 polish  4 brainwave  5 experiment  6 blueprint  7 scribble  8 tune  9 checkpoint
   >
```

| You run | What happens |
|---|---|
| `git commit -m "..."` in a terminal | The prompt above. Enter accepts, `e` edits in place, `1`-`9` swaps the prefix, `k` keeps your words (with a prefix added), `q` cancels the commit |
| `git commit` (editor) | The editor opens with the suggestion filled in, with notes as `#` comments: mixed change, split advice, list of prefixes |
| IDE / AI agent / CI (no terminal) | Your message is kept and the right prefix is added in front: `write the guide` becomes `scribble: write the guide` |
| Message already in the format | Left exactly as typed |
| Merge, revert, `--amend`, squash | Left alone |

**Mixed changes.** If a commit holds more than one kind of change (say a feature plus its tests), the main purpose sets the prefix and the rest goes in a trailer: `Also-touches: checkpoint`. When the files are clearly unrelated, the hook shows which files belong to which change, so you can unstage some and commit them separately.

**Where the intelligence comes from**, in order:
1. `ANTHROPIC_API_KEY`: Claude API (model `claude-opus-5-5`, change with `WHACK_MODEL`)
2. the `claude` command (Claude Code) with your own login: no API key needed
3. offline rules: file types, git status (new / renamed / deleted), and what the added lines contain (new functions, null guards, caching, model code…). Always available, under a second.

If the AI is slow or unavailable, the hook falls back to the rules. A failure inside the hook never blocks a commit.

**Strict mode.** `node .whack/bin/whack.js install --strict` (or `"strict": true` in `.whack/config.json`) makes `commit-msg` reject messages that are not in the format. Bypass once with `git commit --no-verify`. Off by default, when the hook only warns.

## How the README Action behaves

1. **Scan.** Files, languages, dependencies (`package.json`, `requirements.txt`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `pubspec.yaml`, …), scripts, CI, Docker, docs, entry-point source files, and the **problem statement** (`PROBLEM_STATEMENT.md` or `.whack/problem.md`).
2. **Classify.** It picks one of 11 profiles; each has its own sections:

| Profile | Sections it aims for |
|---|---|
| AI / ML | Model & Approach, Datasets, Training, Evaluation & Metrics, Inference, Results |
| AI assistant / agent | What It Can Do, How It Works, Tools & Integrations, Safety & Guardrails |
| Fintech | Financial Use Case, Transaction Workflow, Security & Compliance, Payment Integrations |
| Web app | Features, Architecture, Installation, Usage, Deployment, API Endpoints |
| Developer tool | Installation, Quick Start, Commands, Configuration, Integrations |
| Mobile / desktop · Library · Game · IoT · Data · Web3 | their own sets (see `lib/readme/profiles.js`) |

3. **Write.** Claude writes only what the facts support (no invented metrics or URLs) and skips sections the human README already covers. Without AI, it writes the sections it can fill from facts alone.
4. **Preserve.** Everything generated lives between `<!-- whack:readme:start -->` and `<!-- whack:readme:end -->`. Text outside the markers is never changed. A fingerprint of the project facts sits in the marker, so the README is only regenerated when something relevant changes. No churn on every push.
5. **Commit.** It commits as `scribble: refresh project guide in README [skip whack]`.

Run it locally: `node .whack/bin/whack.js readme` (preview), `--write` to save, `--force` to regenerate, `--offline` for no AI.
Use without installing: `uses: Pulin-PC/whack-tools@v1` with `anthropic-api-key: ${{ secrets.ANTHROPIC_API_KEY }}` (see `action.yml`).
With the [pre-commit](https://pre-commit.com) framework: see `.pre-commit-hooks.yaml`.

## Commands

```bash
node .whack/bin/whack.js suggest            # what would the hook say about what's staged?
node .whack/bin/whack.js check "fix: x"     # is this message in the format?
node .whack/bin/whack.js readme [--write]   # README preview / update
node .whack/bin/whack.js uninstall          # remove the hooks
```

| Setting | Effect |
|---|---|
| `WHACK_PROVIDER` | `auto` (default), `api`, `cli`, `rules` / `off` |
| `WHACK_MODEL` / `WHACK_EFFORT` | Claude model (default `claude-opus-5-5`) and effort (`low` for commits, `medium` for READMEs) |
| `WHACK_STRICT=1` | Reject commit messages that are not in the format |
| `WHACK_SKIP=1` | Turn the hooks off for one command |

## Works on

macOS, Linux and Windows (Git for Windows runs the hooks; the prompt uses the Windows console). Needs Node 20+. No dependencies except the Claude SDK, which is optional.

## Tests

```bash
npm test
```

14 tests cover the format check, the classification rules (docs, tests, features, fixes, AI code, renames, mixed changes), README profiles, keeping human text, idempotency, and the real hook inside a temporary Git repo.
