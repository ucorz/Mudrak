# Gemini CLI instructions for Mudrak

@./AGENTS.md

The line above imports the shared instructions. Run `/memory show` to confirm that the content of `AGENTS.md` is loaded. If it isn't, run `/memory reload`, or open `AGENTS.md` and read it before you do anything else. Don't also list `AGENTS.md` in the `context.fileName` setting: it would load twice.

## Install the skills

Run these once per machine in a terminal, then start a new Gemini CLI session in the repository folder.

- superpowers (Gemini CLI): `gemini extensions install https://github.com/obra/superpowers`. Update later with `gemini extensions update superpowers`.
- superpowers (Antigravity instead of Gemini CLI): `agy plugin install https://github.com/obra/superpowers`.
- humanizer: `npx skills add blader/humanizer --global`. Add `--agent '*'` to install it for every tool the installer supports.
- Optional, webapp-testing: `npx skills add anthropics/skills --skill webapp-testing --global`.

Check: ask "Which skills can you use?" and confirm that `brainstorming`, `writing-plans`, `executing-plans`, `test-driven-development` and `humanizer` appear.

## Using them here

- Use the superpowers `executing-plans` skill. Do at most one milestone per session; on Flash-class models, do one task per session.
- Give tier-3 tasks to the strongest Gemini model you can use (for example Gemini 4 Argon), or to another strong model.
- Before you commit README or docs pages, ask: "Humanize the prose in README.md." Keep commands, numbers and code blocks exactly as written.
- At the end of every session that changed files, update `handoff.md` and delete `.agent-lock`.
- Keep this file short. Shared rules belong in `AGENTS.md`.
