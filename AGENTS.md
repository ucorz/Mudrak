# Agent instructions for Mudrak

These rules apply to every AI coding agent in this repository, whatever the model or tool: Claude (Opus, Sonnet, Haiku), Gemini (Argon, Flash), DeepSeek (Flash, Pro), GPT, Kimi, Qwen or anything else. `CLAUDE.md` and `GEMINI.md` import this file and add install steps for their own tool. Most other tools read this file directly. If yours doesn't, start every session with "Read AGENTS.md first".

The plan is written so that a fast mid-sized model can finish most tasks by following them exactly. Hard tasks are marked tier 3 so you know when to take extra care or hand the task to a stronger model.

- Design (what to build): `docs/superpowers/specs/2026-12-05-mudrak-design.md` ("the spec").
- Plan (how, step by step): `docs/superpowers/plans/2026-12-05-mudrak-00-index.md` ("the index") and one file per milestone.
- Library facts for the Typst engine: `docs/notes/typst-ts-api.md` ("the engine notes").

## 1. Start of every session, in this order

1. Read this file to the end.
2. Check your skills (§3). If superpowers or humanizer is missing, install it, then start a new session.
3. Make sure you are in the repository root: the folder that contains `AGENTS.md` and `.git`. Run every command from there.
4. Check the agent lock. If `.agent-lock` exists and its time is less than 2 hours old, another agent is working in this folder: stop and tell the owner. Otherwise write `.agent-lock` with one line, `<tool> <model> <task-id> <ISO time>`, and delete it when your session ends. The file is gitignored.
5. Find where the project stands:
   - `git status`. It must be clean. If it isn't, read `handoff.md`; if that doesn't explain the changes, stop and ask the owner.
   - `git branch --show-current`. Use the milestone branch named in the plan (§8).
   - `git log --oneline -20`, `handoff.md`, and the last 20 lines of `DECISIONS.md`.
6. Find the next task. Run `git log --oneline | grep -o '\[M[0-9]-T[0-9][0-9]\]' | sort -u`. The next task is the first row of the index's task table whose ID is not in that list. Never redo a task that has a commit.
7. Preflight (from M1-T02 onwards): `{ [ -f node_modules/.package-lock.json ] && [ node_modules/.package-lock.json -nt package-lock.json ]; } || npm ci`, then `npm test && npm run lint && npm run build`. The first part reinstalls only when `node_modules` is missing or older than the lockfile, which keeps OneDrive churn down (§9.12). All checks must pass before you start. If one fails and `handoff.md` doesn't explain why, use `systematic-debugging`. Never start new work on a red build.

## 2. The task loop (every task, no shortcuts)

Each task card in the plan has: Tier, Depends on, Read, Files, Interfaces, Steps, Done when, and Commit.

1. **Read** the whole task card, and only the spec sections and index sections its Read line names. Don't read ahead or start another task.
2. **Brief: plan before you code.** Write a short brief in your reply (not in a file), 5 to 10 lines:
   - the goal;
   - the files you will create or change;
   - the interfaces you will produce, with exact names;
   - the tests you will write;
   - anything unclear.

   Use `brainstorming` only to settle what the card leaves open. Use `writing-plans` only when the card has more than 6 steps, or when you are a smaller model on a tier-3 task. Save that plan to `docs/superpowers/plans/scratch/<task-id>.md` (gitignored). If the card conflicts with the code or the installed library, stop (§6).
3. **Tests first** (`test-driven-development`). Write the tests the card names, with the exact values it gives. Run them and check they fail for the right reason: a missing function or a wrong value, not a typo or a broken import.
4. **Implement** the smallest code that makes the tests pass, in the files the card lists, with the exact names and signatures in its Interfaces block.
5. **Run** the card's test command, then the full checks for the kind of change (§5). Read the output.
6. **Verify** (`verification-before-completion`). Go through the card's "Done when" list item by item, with evidence: command output and test names.
7. **Self-review.** Read `git diff`:
   - only the card's files changed;
   - no debug code, no `any`, no TODO/FIXME;
   - no skipped or weakened tests;
   - every source file under 300 lines.

   For a tier-3 task, also ask a different model for a review (§7).
8. **Record.** Tick the card's checkboxes in the plan file. Add a line to `DECISIONS.md` for every choice you made. Add an entry to `handoff.md` (§10).
9. **Commit** with the card's exact message (§8).

Smaller models: one task per session. Strong models: at most one milestone per session. Always stop after a milestone's release task.

## 3. Skills: install, check, use

**Required**

| Skill | Use it for | Install |
|---|---|---|
| superpowers (`obra/superpowers`) | planning, test-driven development, debugging, verification, code review | by tool, below |
| humanizer (`blader/humanizer`) | prose that people read: README, docs pages, release notes, pull request text | `npx skills add blader/humanizer --global` (any tool), or your tool's plugin (`CLAUDE.md`) |

**Optional**

| Skill | Use it for | Install |
|---|---|---|
| webapp-testing (`anthropics/skills`) | screenshots and console logs of the running app, when you need to see the UI | `npx skills add anthropics/skills --skill webapp-testing --global`. Needs Python and `pip install playwright`. |

**Install superpowers by tool.** Do this once per machine, then start a new session.
- Claude Code: see `CLAUDE.md`.
- Gemini CLI: see `GEMINI.md`.
- Antigravity: `agy plugin install https://github.com/obra/superpowers`
- Codex CLI: open `/plugins`, search `superpowers`, choose Install Plugin. Codex App and Cursor: `/add-plugin superpowers`.
- OpenCode (often used with DeepSeek): tell it "Fetch and follow instructions from https://raw.githubusercontent.com/obra/superpowers/refs/heads/main/.opencode/INSTALL.md". OpenCode needs its own install even if another tool already has superpowers.
- GitHub Copilot CLI: `copilot plugin marketplace add obra/superpowers-marketplace`, then `copilot plugin install superpowers@superpowers-marketplace`.
- Any other tool (Kilo Code, Cline, Roo and others): follow https://github.com/obra/superpowers for your tool. If your tool can't load skills at all, use the fallback rules in §4 and add a line to `DECISIONS.md` saying so.

**Check.** Ask "Which skills can you use?" and confirm that these appear: `brainstorming`, `writing-plans`, `executing-plans`, `test-driven-development`, `systematic-debugging`, `verification-before-completion`, `requesting-code-review` and `humanizer`.

**When to use each skill**

| Moment | Skill |
|---|---|
| The card leaves a real choice open | `brainstorming`, kept short: the design is already done |
| Expanding a task into steps, or changing the plan | `writing-plans` |
| Running a milestone | `executing-plans` (any tool), or `subagent-driven-development` where the tool can start sub-agents |
| Every code change | `test-driven-development` |
| Any failing test, error or surprise | `systematic-debugging`, before you change any code |
| Before you say "done", "fixed" or "passing" | `verification-before-completion` |
| End of a tier-3 task, and at each milestone release | `requesting-code-review`; when you receive comments, `receiving-code-review` |
| Isolated parallel work (optional, §8) | `using-git-worktrees`; worktrees go in `.worktrees/` |
| A milestone branch is finished | `finishing-a-development-branch`, but never merge or push yourself (§8) |
| README, docs pages, release notes | `humanizer` |

If a skill and the plan disagree, the index's Global constraints and the card's Interfaces block win. Add a line to `DECISIONS.md`.

**Humanizer, step by step**
1. Write the draft with every fact, number and command correct.
2. Run the skill on the file. In Claude Code: `/humanizer:humanizer README.md`. Elsewhere: "Humanize the prose in README.md".
3. Read the result. If it changed a command, number, path, version or code block, restore the original.

Never run it on code, tests, configuration files, the plan, the spec, licences or quoted error messages.

## 4. If your tool can't use skills (fallback rules)

- **TDD:** no production code without a failing test first. Watch it fail, write the minimal code, and refactor only while the tests are green.
- **Debugging:** reproduce the problem, read the full error, form one hypothesis, check it with a command, fix it with a test, then verify. After two failed attempts, form a new hypothesis instead of trying variations.
- **Verification:** never claim success without running the command and quoting its result.
- **Planning:** write the brief (§2.2) before any code.
- **Review:** read the card's "Done when" list against `git diff`, line by line.

## 5. Commands and when to run them

| Command | What it does | When |
|---|---|---|
| `npm test` | unit tests (Vitest) | every task |
| `npm run lint` | oxlint: no `any`, no unused code | every task |
| `npm run build` | type checks for the app, workers and service worker, then the production build | every task |
| `npm run check:dist` | budgets, base path, CSP, no inline scripts | tasks that touch `src/app`, `src/sw`, `public`, `index.html`, `scripts` or `vite.config.ts` |
| `npm run test:e2e -- --project=chromium` | browser tests in one browser | tasks that change the page |
| `npm run test:e2e` | all five browser projects | milestone release tasks |

- Never run a command that doesn't exit by itself: `npm run dev`, `npm run preview` or `vite`. Playwright starts and stops its own server. E2E runs can take minutes, so wait for the summary.
- First time on a machine: `npx playwright install chromium firefox webkit`. On Linux, add `--with-deps`.
- Write project scripts in Node (`.mjs`), not shell scripts, so they run on macOS and on Linux CI. Don't use `sed -i`, because macOS and Linux disagree on its flags; edit files with your tool's edit function.

## 6. Stop and ask the owner

Stop when one of these happens. Write `<task-id>: blocked: <what failed, the command, the error>` in `DECISIONS.md`, update `handoff.md`, delete `.agent-lock` and end the session.
1. A test still fails after two rounds of `systematic-debugging`.
2. An installed library behaves differently from the card or the engine notes.
3. The task needs a dependency, network origin, permission or budget that the plan doesn't list.
4. You would have to change any of these: the CSP, Google scopes, the storage schema version, cache names, the security rules (spec §12), or another task's Interfaces.
5. The card is ambiguous in a way that changes what gets built.
6. You are a smaller model on a tier-3 task and anything behaves differently from the card.

Never work around a blocker by weakening a test, skipping a check, adding `any` or disabling a lint rule.

## 7. Model tiers and cross-review

- **Tier 1:** mechanical and fully specified. Any model.
- **Tier 2:** normal feature work with exact interfaces and tests. Any capable model; follow the steps exactly.
- **Tier 3:** risky or hard to verify: the engine worker, the preview, service-worker caches, the package registry, the import pipeline, the sync engine and live folders. Use the strongest model you have. A smaller model may take one only if it writes the scratch plan first (§2.2) and stops at the first surprise (§6.6).

**Cross-review.** After every tier-3 task, and at every milestone release, a model from a different family reviews the diff against the task cards and spec §12. The reviewer reports; the implementer fixes with `receiving-code-review`. The prompts are in the index (§2.5).

## 8. Git rules

- Work on the milestone branch the plan names (`m1-foundation`, `m2-projects-import`, and so on). If it doesn't exist, create it from `main`: `git switch -c <branch> main`.
- Make one commit per task, with the card's exact message. If the owner says not to commit, leave the changes in the working tree and say so in `handoff.md`.
- Before you commit, run `git status`. Only the card's files may appear, plus ticked plan checkboxes, `DECISIONS.md` and `handoff.md`.
- Never push, merge, rebase, force-push, amend a commit that is already pushed, delete a branch or tag, or open a pull request. Create tags only in release tasks, and only locally. The owner merges and pushes.
- Never commit secrets. `.env` holds public defaults only; `.env.local` is ignored.
- If you create a new kind of generated or local file, add it to `.gitignore` in the same commit.
- **Parallel work (optional, owner's choice):** one agent per working folder. A second agent uses `using-git-worktrees`, with the worktree in `.worktrees/<task-id>` and a branch named `<milestone-branch>--<task-id>`. Only tasks the index marks as parallel may run at the same time. The owner merges.

## 9. Project rules (every task)

1. Copy exact values from the plan and the spec, character for character: constants, messages, regular expressions, names, versions and commit messages.
2. **Layer rules.** `src/core` holds types, constants, messages and pure functions. `src/engine`, `src/storage`, `src/import`, `src/sync` and `src/sw` never use `document` or `window`. DOM code lives only in `src/app`.
3. typst.ts runs only in `src/engine/engine.worker.ts` and the `src/engine/` modules it imports. Page code imports typst.ts types only (`import type`).
4. Files stay under 300 lines. No `any`. No TODO/FIXME in `src/`. A repo test enforces all three.
5. Dependency versions are exact and come from index §3. A new dependency is a stop condition (§6.3) unless the card adds it.
6. No runtime network requests outside the CSP allowlist (spec §12.2): no CDNs, analytics or trackers.
7. Never rely on your memory of a library. Check `node_modules/<package>` (for example `grep -rn "<name>" node_modules/<package>/dist`) and the engine notes.
8. Don't edit the spec, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md` or `README.md` unless a task says so. In plan files, only tick checkboxes. `README.md` belongs to the owner until M6-T03 rewrites it.
9. macOS disks are usually case-insensitive. Never create two files whose paths differ only by letter case. Build case-only test cases in memory, not on disk.
10. Comments explain why, not what. No emoji. Docs use short, concrete sentences.
11. Prose that people read goes through the humanizer before you commit it (§3).
12. **The repo lives in the owner's OneDrive** (kept on the device). OneDrive syncs every file in it, so:
    - Work from one Mac only. Never run agents on this repo from a second machine: OneDrive would sync `.git` between them and can corrupt it.
    - Don't delete and reinstall `node_modules`, `dist/` or browser caches without a reason; each rebuild re-syncs thousands of files. Use the preflight rule in §1.7.
    - If git says a lock file already exists (`index.lock`, `HEAD.lock`) and no git command is running, wait 10 seconds and retry once. If it still fails, stop and tell the owner (§6). Never delete anything inside `.git` yourself.
    - If a second copy of a file appears with the Mac's name or a number added to its name, that's an OneDrive conflict copy. Don't commit or edit it; stop and tell the owner.

## 10. handoff.md

Add a new entry at the top for every session that changed files. Keep the file under 200 lines by summarising old entries.

```
## <YYYY-MM-DD> <task-id> — <tool> / <model>
- Done: <one or two lines>
- Files: <paths>
- Checks: npm test (<n> passed), lint ok, build ok, check:dist ok, e2e chromium (<n> passed)
- Decisions: <DECISIONS.md lines added, or "none">
- Open / next: <next task id, and anything the next agent must know>
```
