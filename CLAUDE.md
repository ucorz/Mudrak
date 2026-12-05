# Claude Code instructions for Mudrak

@AGENTS.md

The line above imports the shared instructions. If your session doesn't show them, open `AGENTS.md` and read it before you do anything else.

## Install the skills in Claude Code

Run these once per machine inside a Claude Code session, then start a new session so the skills load.

- superpowers: `/plugin install superpowers@claude-plugins-official`. Alternative: `/plugin marketplace add obra/superpowers-marketplace`, then `/plugin install superpowers@superpowers-marketplace`.
- humanizer: `/plugin marketplace add blader/humanizer`, then `/plugin install humanizer@humanizer` (needs Claude Code 2.1.142 or later). Without the plugin system: `npx skills add blader/humanizer --global`.
- Optional, webapp-testing: `npx skills add anthropics/skills --skill webapp-testing --global`.

Check: run `/plugin` and confirm both plugins are listed, or ask "Which skills can you use?"

## Using them here

- Milestones: use `superpowers:subagent-driven-development` (a fresh sub-agent per task, then a review), or `superpowers:executing-plans`.
- On Sonnet or Haiku, do tier-3 tasks one per session, write the scratch plan first (AGENTS.md §2.2), and ask for a review of the diff by a stronger model or by a model from another family.
- Prose: run `/humanizer:humanizer <file>` before you commit README or docs pages.
- At the end of every session that changed files, update `handoff.md` and delete `.agent-lock`.
- Keep this file short. Shared rules belong in `AGENTS.md`.
