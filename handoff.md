# Handoff

The newest entry goes at the top. See AGENTS.md §10 for the format.

## 2026-12-13 M6-U9 — Claude Code / Opus 5.5
- Done: UX pass, task 9. The cursor scrolls into view above the editor's corner buttons, not under them. **Not committed.** Patch `patches-ux/10-M6-U9.patch` (after 09), message `fix(editor): keep the cursor clear of the corner buttons [M6-U9]`.
- Files: src/app/editor/corner-margin.ts (new), src/app/editor/editor.ts, tests/e2e/editor.spec.ts; DECISIONS.md, handoff.md.
- Checks: npm test (920 passed), lint ok, build ok, check:dist ok, e2e chromium (249 passed, 4 skipped); the clearance test 15 times under load in three browsers, and it fails without the margin; editor, tabs, autocomplete, history specs in chromium, firefox, webkit (75 passed); mobile.spec on both phones (10 passed).
- Decisions: one `M6-U9` line.

## 2026-12-13 M6-UR — Claude Code / Opus 5.5
- Done: fixes from the review of M6-U1…U8 (fresh Claude agent; cross-family review still owed): the narrow dock header is a non-wrapping grid (buttons right, pill and title give way); New project draws Blank once and appends the templates (no focus loss, no double create), shows errors inside the dialog, keeps the old storage wording; on a phone a file opened to read focuses its tab, not the editor; badge tooltip; Blank's description. **Not committed.** Patch `patches-ux/09-M6-UR.patch` (after 08), message `fix: address review of the UX pass [M6-UR]`.
- Files: src/app/shell.css, src/app/dialogs/templates.ts, src/app/explorer/explorer.css, src/app/project-ui.ts, src/app/open-file.ts, src/app/open-file.test.ts, src/app/main.ts, src/app/preview/preview.ts, tests/e2e/{layout,explorer,mobile,editor}.spec.ts; DECISIONS.md, handoff.md.
- Checks: npm test (920 passed), lint ok, build ok, check:dist ok, e2e chromium (248 passed, 4 skipped); layout, a11y, drive-sync, explorer, templates, dialogs-axe specs in chromium, firefox, webkit; mobile.spec on both phones (10 passed).
- Decisions: three `M6-UR` lines.

## 2026-12-13 M6-U8 — Claude Code / Opus 5.5
- Done: UX pass, task 8. On a phone, Files and Preview fill the screen (no empty third below the preview); the editor keeps its fixed 60dvh. **Not committed.** Patch `patches-ux/08-M6-U8.patch` (after 07), message `style(phone): files and preview fill the screen [M6-U8]`.
- Files: src/app/shell.css, tests/e2e/mobile.spec.ts; DECISIONS.md, handoff.md.
- Checks: npm test (917 passed), lint ok, build ok, check:dist ok, e2e chromium (245 passed, 4 skipped); mobile.spec on both phones (10 passed); a11y and layout specs in webkit (17 passed).
- Decisions: one `M6-U8` line.

## 2026-12-13 M6-U7 — Claude Code / Opus 5.5
- Done: UX pass, task 7. New project opens a "New project" dialog: Blank project first, then the templates (also in the palette). **Not committed.** Patch `patches-ux/07-M6-U7.patch` (after 06), message `feat(projects): New project asks how to start [M6-U7]`.
- Files: src/app/dialogs/templates.ts, src/app/project-ui.ts, tests/e2e/explorer.spec.ts, tests/e2e/a11y.spec.ts, tests/e2e/dialogs-axe.spec.ts; DECISIONS.md, handoff.md.
- Checks: npm test (917 passed), lint ok, build ok, check:dist ok (initial JS 149.3 KB), e2e chromium (245 passed, 4 skipped); explorer, templates, dialogs-axe, a11y, outline, present and palette specs in chromium, firefox, webkit (160 passed, 2 skipped).
- Decisions: one `M6-U7` line.

## 2026-12-13 M6-U6 — Claude Code / Opus 5.5
- Done: UX pass, task 6. Help links to the Typst tutorial, the reference and Typst Universe. **Not committed.** Patch `patches-ux/06-M6-U6.patch` (after 05), message `feat(help): links to learn Typst [M6-U6]`.
- Files: src/app/help.ts, tests/e2e/help.spec.ts; DECISIONS.md, handoff.md.
- Checks: npm test (917 passed), lint ok, build ok, check:dist ok, e2e chromium (245 passed, 4 skipped); help, dialogs-axe and security specs in chromium, firefox, webkit (42 passed).
- Decisions: one `M6-U6` line.

## 2026-12-13 M6-U5 — Claude Code / Opus 5.5
- Done: UX pass, task 5. Import has its own icon (upload), no longer Export's. **Not committed.** Patch `patches-ux/05-M6-U5.patch` (after 04), message `style(explorer): an upload icon for Import [M6-U5]`.
- Files: src/app/explorer/explorer.ts, tests/e2e/explorer.spec.ts; DECISIONS.md, handoff.md.
- Checks: npm test (917 passed), lint ok, build ok, check:dist ok, e2e chromium (245 passed, 4 skipped); explorer and import specs in chromium and webkit (46 passed).
- Decisions: one `M6-U5` line.

## 2026-12-13 M6-U4 — Claude Code / Opus 5.5
- Done: UX pass, task 4. A narrow dock gives its message a full-width row (no more 7-line column at 1024px or on phones). **Not committed.** Patch `patches-ux/04-M6-U4.patch` (after 03), message `style(dock): readable messages in a narrow dock [M6-U4]`.
- Files: src/app/shell.css, tests/e2e/layout.spec.ts; DECISIONS.md, handoff.md.
- Checks: npm test (917 passed), lint ok, build ok, check:dist ok, e2e chromium (244 passed, 4 skipped); a11y and layout specs in webkit and firefox (34 passed); mobile.spec on both phones (8 passed).
- Decisions: one `M6-U4` line.

## 2026-12-13 M6-U3 — Claude Code / Opus 5.5
- Done: UX pass, task 3. No backup reminder for a project unchanged since it was created (the first visit no longer nags). **Not committed.** Patch `patches-ux/03-M6-U3.patch` (after 02), message `fix(notices): no backup reminder before the first change [M6-U3]`.
- Files: src/core/notices.ts, src/core/notices.test.ts, src/app/notices-ui.ts, tests/e2e/notices.spec.ts; DECISIONS.md, handoff.md.
- Checks: npm test (917 passed), lint ok, build ok, check:dist ok, e2e chromium (243 passed, 4 skipped); notices.spec in chromium, firefox, webkit (7 passed, 2 skipped).
- Decisions: one `M6-U3` line.

## 2026-12-13 M6-U2 — Claude Code / Opus 5.5
- Done: UX pass, task 2. On a phone, opening a file, heading, search hit or error brings the editor forward; the "N errors" badge goes to the first error. `openFile` moved to `open-file.ts` to keep `main.ts` under the line limit. **Not committed.** Patch `patches-ux/02-M6-U2.patch` (after 01), message `feat(editor): opening a file or error shows the editor [M6-U2]`.
- Files: src/app/open-file.ts (new), src/app/open-file.test.ts (new), src/app/main.ts, src/app/preview/preview.ts, tests/e2e/editor.spec.ts, tests/e2e/mobile.spec.ts; DECISIONS.md, handoff.md.
- Checks: npm test (915 passed), lint ok, build ok, check:dist ok, e2e chromium (242 passed, 4 skipped); mobile.spec on both phones (8 passed); editor, outline, palette and tabs specs in chromium and webkit (65 passed).
- Decisions: one `M6-U2` line.

## 2026-12-13 M6-U1 — Claude Code / Opus 5.5
- Done: UX pass, task 1 (owner asleep; patches only). A click on an error in another file opens that file at the error. Branch `m6-ux`. **Not committed.** Patch `patches-ux/01-M6-U1.patch`, message `fix(editor): open the file of a clicked error [M6-U1]`.
- Files: src/app/main.ts, tests/e2e/editor.spec.ts; DECISIONS.md, handoff.md.
- Checks: npm test (910 passed), lint ok, build ok, check:dist ok, e2e chromium (241 passed, 4 skipped); editor.spec in chromium, firefox, webkit (21 passed); the old code failed the new test.
- Decisions: one `M6-U1` line.

## 2026-12-13 M6-H4 — Claude Code / Opus 5.5
- Done: the owner committed and pushed M6-H3 (`329393c`); CI passed and the live site has the built-in Client ID. Then, at the owner's request, Settings → Google Drive hides the Client ID field, origin and Google Cloud hint when the build has its own ID, unless one is already stored; "Sync automatically" stays. The licence stays all rights reserved (owner's decision). Local branch `m6-hide-client-id` (from `main`). **Not committed.** Message `feat(settings): hide the Client ID when the site has one built in [M6-H4]`.
- Files: src/app/dialogs/settings-drive.ts, tests/e2e/drive-connect.spec.ts, README.md (one sentence; the humanizer skill wasn't run on it), spec §11.1 (one bullet, at the owner's request); DECISIONS.md, handoff.md.
- Checks: npm test (910 passed), lint ok, build ok, check:dist ok (also under `/Mudrak/` with an ID), e2e chromium (240 passed, 4 skipped); as CI runs it (prebuilt `/Mudrak/` dist with an ID, `CI=1`), drive-connect, dialogs-axe and a11y in chromium, firefox and webkit: 72 passed, 3 skipped; two mutations each failed a test.
- Decisions: one `M6-H4` line.
- For the owner: commit on `m6-hide-client-id`, merge into `main`, push; after the deploy, Settings → Google Drive on the live site shows only "Sync automatically".

## 2026-12-13 M6-H3 — Claude Code / Opus 5.5
- Done: the owner committed and pushed M6-H2 (`2db4040`; the terms page is live), created the Google Client ID and set the repository variable `VITE_GOOGLE_CLIENT_ID`. The manual deploy then failed `client id settings` (it assumes a build without an ID). Fixed the tests, not the app: `client id settings` runs when the build has no ID, the new `built-in client id` when it has one, and the workflow gives the e2e step the variable. Local branch `m6-ci-client-id` (from `main`). **Not committed.** Message `test(drive): client id settings with and without a built-in ID [M6-H3]`.
- Files: tests/e2e/drive-connect.spec.ts, tests/support/fake-gis.ts, .github/workflows/deploy.yml; DECISIONS.md, handoff.md.
- Checks: npm test (910 passed), lint ok, build ok, check:dist ok, e2e chromium (240 passed, 3 skipped); `drive-connect.spec.ts` with an ID, without one, and as CI runs it (prebuilt `/Mudrak/` dist with the ID, `CI=1`, chromium, firefox, webkit: 18 passed, 3 skipped); two mutations of the app each failed the new test.
- Decisions: one `M6-H3` line.
- For the owner: commit on `m6-ci-client-id`, merge into `main`, push; that push deploys with the built-in ID (no manual run needed). Then Settings → Google Drive on the live site shows the ID, and Connect works for the test users listed under Audience.

## 2026-12-13 M6-H2 — Claude Code / Opus 5.5
- Done: the owner committed and pushed M6-H1 (`66589f5`); CI passed and the site serves 1.0.0. Then, at the owner's request, a Terms of Service page for Google's Branding page: `public/terms.html` (provider Ujjwal Chowdhury, laws of India), linked from Help and the about and privacy pages, enforced by `check-dist`. A plain-language draft, not legal advice. Local branch `m6-terms` (from `main`). **Not committed.** Message `feat(site): terms of service page [M6-H2]`.
- Files: public/terms.html (new), public/{about.html,privacy.html,site.css}, src/app/help.ts, scripts/check-dist.mjs, src/repo.test.ts, tests/e2e/{site-pages,help}.spec.ts, README.md, RELEASE_CHECKLIST.md; DECISIONS.md, handoff.md.
- Checks: npm test (910 passed), lint ok, build ok, check:dist ok (also under `/Mudrak/`), e2e chromium (240 passed, 2 skipped); three mutations of the built pages each failed `check-dist`.
- Decisions: one `M6-H2` line (also records the six OneDrive-restored scratch files moved to `docs/superpowers/plans/scratch/stray/`).
- For the owner: commit on `m6-terms`, merge into `main`, push; once deployed, use `https://ucorz.github.io/Mudrak/terms.html` as the Branding page's terms of service link. The rest of the M6-T07 list still stands.

## 2026-12-11 M6-H1 — Claude Code / Opus 5.5
- Done: the owner committed M5 and M6 (tags `v0.5.0`, `v1.0.0`), merged into `main` (`57f477a`) and pushed. CI then failed one test, `no long tasks during compile` (115–142 ms on GitHub's runner), so the deploy didn't run and the site still serves 0.4.0. Cause traced (DECISIONS M6-H1): Chromium styling typst.ts's SVG on a slow runner, not Mudrak's code. The owner chose a 250 ms ceiling on CI only; spec §13's 100 ms holds on real machines. Test-only change on local branch `m6-hotfix` (from `main`). **Not committed.** Message `test(perf): long-task ceiling for CI runners [M6-H1]`.
- Files: tests/e2e/perf.spec.ts; DECISIONS.md, handoff.md.
- Checks: npm test (910 passed), lint ok, build ok, check:dist ok; perf.spec chromium 3 passed, both normally (no long tasks, edit p95 48 ms) and with `CI=1` on a prebuilt `/Mudrak/` dist as CI runs it.
- Decisions: one `M6-H1` line.
- For the owner: commit on `m6-hotfix`, merge into `main`, push, and check that CI passes and the deploy serves 1.0.0. The rest of the M6-T07 list below still stands from step (2).

## 2026-12-11 M6-T07 — Claude Code / Opus 5.5
- Done: the v1.0 release task except its commit and tag, which are the owner's: version 1.0.0, the final review's fixes (M6-R), and every Automated item of `RELEASE_CHECKLIST.md` run from a clean checkout and ticked. The release run caught a flaky test with a real cause, fixed here: the diagnostics list was rebuilt after every compile, even an unchanged one, so a click on an entry could be lost and keyboard focus on it was dropped; it now stays when nothing changed (`diagnostics-view.ts`, test `an unchanged compile keeps the diagnostics list and its focus`). **Not committed.** Patch `patches-m6/08-M6-T07.patch` (after 07), message `release: v1.0.0 [M6-T07]`, then `git tag v1.0.0`.
- Files: package.json, package-lock.json, src/app/diagnostics-view.ts, tests/e2e/editor.spec.ts, RELEASE_CHECKLIST.md; plan checkboxes, DECISIONS.md, handoff.md.
- Evidence, from a clean clone of the release commit in the scratchpad (outside OneDrive): `npm ci` ok; `npm test` 910 passed; `npm run lint` exit 0; `npm run build` ok; `npm run check:dist` ok, and again after `BASE_PATH=/Mudrak/ npm run build` (initial JS 149.1 KB, worker 31.1, largest lazy chunk 38.8, CSS 10.8, sw.js 3.0); `BASE_PATH=/Mudrak/ npm run test:e2e`, all five projects: 692 passed, 37 skipped, 0 failed; `npm audit --omit=dev --audit-level=high` exit 0; `git status` clean afterwards.
- Review focus, every milestone, each with its passing test. M1: subpath (the whole suite under `/Mudrak/`), CSP (the `csp.ts` fixture in every spec), `types while engine loads`, `blocks javascript links`, `keeps at most 12 pages rendered`. M2: `hostile import is safe`, `plan.test.ts` › `skips the huge entry as too-large without reading it` (M2-T15), `import is atomic on quota error`, `renames by case only`, `second tab is read-only`, `deleting the main file asks for a new one`. M3: `offline reload compiles a project with a cached package`, `only the shell id changes when only app code changes`, `offline before the engine is cached`, `runaway document trips the watchdog`, `rejects a package with an unsafe path`. M4: `rejects oversized share payloads`, `conflict when both changed`, `format failure keeps the text`, `clamps the scale for huge pages`, `quick open ranks exact names first`. M5: `token expiry mid-sync recovers without duplicates`, `only the leader tab syncs`, `lost create response makes no duplicate`, `restore rejects a corrupted backup`, `no Google request before Connect`. M6: `site pages have no scripts and no violations`, `contrast in both schemes`, `keyboard-only flow`, `no long tasks during compile`, `notices list every runtime dependency`.
- Decisions: one `M6-T07` line.
- For the owner, in order: (1) commit M5's patches and tag `v0.5.0`, then M6's patches and tag `v1.0.0` (`patches-m6/README.md`); (2) the cross-family reviews still owed (M6 and the whole repository; M5 and M5-T06; M4, M1-T07, M1-T08, M1, M3-T01, M2, M3); (3) merge into `main` and push with tags; check the deploy; (4) the Manual and Google sections of `RELEASE_CHECKLIST.md` on `https://ucorz.github.io/Mudrak/`, and turn on private vulnerability reporting; (5) set up `ucorz/ucorz.github.io` with `docs/landing/README.md` and verify the domain in Search Console; (6) upload the real ucorz logo: replace `public/brand/ucorz.svg` and `docs/landing/ucorz.svg` (the same file; a test checks that), and make the 120×120 PNG for Google; (7) Google Auth Platform → Branding with the README's values, then Verify branding and Publish branding (a manual review usually takes 2–3 business days), and move the audience to "In production"; (8) confirm or change the security contact `u77w41+mudrak@gmail.com` in `SECURITY.md`, and the Limited Use sentence on the privacy page; (9) optional: add Mudrak to "My Other Tools" in gati-chitra, Diff Checker and ANURUP (outside this repository).

## 2026-12-11 M6-R — Claude Code / Opus 5.5
- Done: the final whole-repository review (index prompt 2.5.1, a fresh Claude agent: the same family, so the cross-family review is still owed) and fixes for all 12 findings: a framed copy opens read-only; the privacy wording about Google's script on later visits; notices for the whole production tree with their licence texts shipped in `public/LICENSES/third-party.txt`; two `check-dist` holes; doc wording; Help links to the site pages; the focus trap's Tab order. **Not committed.** Patch `patches-m6/07-M6-R.patch` (after 06), message `fix: address review of M6 [M6-R]`.
- Files: src/app/{main.ts,frame-guard.ts,help.ts,dialog-focus.ts}, scripts/{third-party.mjs,third-party.d.mts,third-party.test.ts,cache-lists.ts,cache-lists.test.ts,check-dist.mjs}, public/{about.html,privacy.html,LICENSES/third-party.txt}, tests/e2e/{security,site-pages,help}.spec.ts, SECURITY.md, PRIVACY.md, README.md, THIRD_PARTY_NOTICES.md, RELEASE_CHECKLIST.md; DECISIONS.md, handoff.md.
- Checks: npm test (910 passed), lint ok, build ok, check:dist ok; security, site-pages, help and a11y specs pass in the browsers run (chromium, webkit, and firefox for security).
- Decisions: two `M6-R` lines (one corrects the M6-T01 note about offline pages).
- Open / next: M6-T07 (version 1.0.0, the Automated checklist from a clean checkout).

## 2026-12-11 M6-T06 — Claude Code / Opus 5.5
- Done: the ucorz landing page files in `docs/landing/` (page, style, logo copy, `.nojekyll`, the owner's README) and their tests. **Not committed.** Patch `patches-m6/06-M6-T06.patch` (after 05), message `feat(landing): ucorz landing page files [M6-T06]`.
- Files: docs/landing/{index.html,style.css,ucorz.svg,.nojekyll,README.md}, scripts/landing.test.ts, tests/e2e/landing.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (907 passed), lint ok, build ok, e2e chromium (237 passed, 2 skipped); screenshots in light and dark look right.
- Decisions: one `M6-T06` line.
- Open / next: M6-T07 (v1.0 release).

## 2026-12-11 M6-T05 — Claude Code / Opus 5.5
- Done: `ten-pages.typ` and two new Chromium tests in `perf.spec.ts` (`edit to preview p95 under 500 ms`: p95 about 47 ms after the debounce; `no long tasks during compile`: none). Every budget met; the sizes are recorded in `DECISIONS.md`. **Not committed.** Patch `patches-m6/05-M6-T05.patch` (after 04), message `perf: performance pass against budgets [M6-T05]`.
- Files: tests/fixtures/docs/ten-pages.typ, tests/e2e/perf.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (903 passed), lint ok, build ok, check:dist ok, e2e chromium (236 passed, 2 skipped).
- Decisions: three `M6-T05` lines (the fixture's line breaks, the measurements, the sizes).
- Open / next: M6-T06 (landing page files).

## 2026-12-11 M6-T04 — Claude Code / Opus 5.5
- Done: `a11y.spec.ts` (axe in every state and dialog, light and dark; contrast; keyboard-only flow; focus in dialogs; live regions; reduced motion) and `tests/support/contrast.ts`; fixed a focus trap for modal dialogs (`dialog-focus.ts`), a live region on the sync pill, and reduced motion everywhere. **Not committed.** Patch `patches-m6/04-M6-T04.patch` (after 03), message `test(a11y): accessibility pass [M6-T04]`.
- Files: tests/e2e/a11y.spec.ts, tests/support/contrast.ts, src/app/{dialog-focus.ts,chrome.ts,sync-pill.ts,style.css}; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (903 passed), lint ok, build ok, check:dist ok (initial JS 149.1 KB), e2e chromium (234 passed, 2 skipped); `a11y.spec.ts` in chromium, firefox and webkit 27 passed; `mobile.spec.ts` in mobile-chrome and mobile-safari 6 passed.
- Decisions: two `M6-T04` lines.
- Open / next: M6-T05 (performance).

## 2026-12-11 M6-T03 — Claude Code / Opus 5.5
- Done: the README (what Mudrak is, features, the privacy table, local development, Google Cloud setup, GitHub Pages deploy, AI agents, licence), keeping the owner's two lines. **Not committed.** Patch `patches-m6/03-M6-T03.patch` (after 02), message `docs: README with setup, Google Cloud and deploy guides [M6-T03]`.
- Files: README.md, src/repo.test.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (903 passed), lint ok, build ok.
- Decisions: one `M6-T03` line.
- Open / next: M6-T04 (accessibility). For the owner: read the Google Cloud steps against the live console once.

## 2026-12-11 M6-T02 — Claude Code / Opus 5.5
- Done: `SECURITY.md`, `PRIVACY.md`, `THIRD_PARTY_NOTICES.md` (with `npm run notices`), `RELEASE_CHECKLIST.md`, and their tests. **Not committed.** Patch `patches-m6/02-M6-T02.patch` (after 01), message `docs: security policy and third-party notices [M6-T02]`.
- Files: SECURITY.md, PRIVACY.md, THIRD_PARTY_NOTICES.md, RELEASE_CHECKLIST.md, scripts/{third-party.mjs,third-party.d.mts,third-party.test.ts}, src/repo.test.ts, package.json (script `notices`); plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (902 passed), lint ok, build ok; `npm audit --omit=dev --audit-level=high` exit 0 (0 vulnerabilities); six mutations of the documents and the script each failed a test.
- Decisions: two `M6-T02` lines.
- Open / next: M6-T03 (README). For the owner: confirm the security contact address in `SECURITY.md`.

## 2026-12-11 M6-T01 — Claude Code / Opus 5.5
- Done: `about.html` (the OAuth home page) and `privacy.html` (the spec §12.4 table, `drive.file`, packages.typst.org, deleting data), `site.css`, the `index.html` metadata (canonical, Open Graph, Twitter card, JSON-LD), `npm run og` and `og-image.png`, and `check-dist` rules for all of them. **Not committed.** M5 isn't committed either, so M6 goes as patches on top of M5's patch 11: `docs/superpowers/plans/scratch/patches-m6/01-M6-T01.patch`, message `feat(site): about and privacy pages, metadata and social image [M6-T01]`.
- Files: public/{about.html,privacy.html,site.css,og-image.png}, scripts/{make-og.mjs,check-dist.mjs}, index.html, package.json (script `og`), tests/e2e/site-pages.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (897 passed), lint ok, build ok, check:dist ok (also `BASE_PATH=/Mudrak/`), e2e chromium (225 passed, 2 skipped); `site-pages.spec.ts` in chromium, firefox and webkit 12 passed; screenshots of both pages in the three browsers, light and dark, phone width, look the same.
- Decisions: three `M6-T01` lines.
- Open / next: M6-T02. For the owner: the Limited Use sentence on the privacy page; the placeholder ucorz logo is dark on the dark page (the real logo replaces it in M6-T07's list).

## 2026-12-10 to 2026-12-11 M5 (summary, condensed 2026-12-11) — Claude Code / Opus 5.5
- Done: Google Drive (v0.5.0): Drive client, fakes, sign-in and settings, folder layout, sync engine with status and triggers, conflicts, backups, new-device download, the milestone review's fixes (M5-R), the release. M5-T01 is the owner's commit `7f1eb67`; M5-T02 to M5-T10 and M5-R are **not committed**: patches `docs/superpowers/plans/scratch/patches-m5/02`–`11` (README there), then `git tag v0.5.0` on 11.
- Reviews: M5-T06 (fresh Claude agent; 2 critical, 6 important, all fixed) and the whole milestone (M5-R; 1 critical, 4 important, 5 minor, fixed). Cross-family reviews still owed: M5-T06 and M5.
- Gates (M5-T10): every `decide` row in `sync-engine.test.ts`; Review focus 1–5 with their named tests; `no Google request before Connect`, plus safe mode and framed. The manual real-account check is in `RELEASE_CHECKLIST.md` → Google.
- For the owner, wording not in `MSG` to look over: the Sync tab ("Connected", "Open Settings", "Disconnect", the note under the buttons, "Sync this project to Drive", "Sync now", "Last synced …", "A project opened from a link can't sync. Duplicate it to sync a copy.", "Sync automatically"); Settings ("OAuth Client ID", "Change Client ID", "Copy"/"Copied"); backups ("Backups…", "Create backup", "Download backup", "Back up: This project / All projects", "Connect Google Drive above to keep backups there. Download works without it.").

## 2026-12-09 to 2026-12-10 M4 (summary, condensed 2026-12-10) — Claude Code / Opus 5.5
- Done: M4-T01 to M4-T11 with M4-H1, M4-B1 (initial JS budget 155 KB), M4-H2, M4-D1, M4-C1 (the tools cache) and the review fixes M4-R (patches 01–17, committed by the owner); `v0.4.0` on `m4-editor-folders`, merged into `main` with `5d37da2` and deployed. Last full run then: npm test 733, e2e all five 584 passed, 31 skipped.
- For the owner to check: the wording of `MSG.imageExportFailed`, `MSG.folderOpenFailed` and `MSG.folderScanFailed`. Initial JS ended 2.2 KB over M3's (the card's guide was 2 KB; the 155 KB budget passes).
- Owner's manual checks, if not yet done: a real folder in Chrome with "Open folder (live)…" (edits reach the disk, outside edits reload, Allow after a browser restart); the installed app opening a `.typ` from the OS with Mudrak closed and open, then a reload makes no second copy; Safari's clipboard for "Copy share link" and "Copy diagnostic info" on the deployed site.
- Cross-family reviews still owed: M4 (M4-C1 and M4-T09 above all), M1-T07, M1-T08, M1, M3-T01, M2, M3. M4-T09's and M4-T11's last plan steps stay unticked until then.
- Left as judgement calls in M4-T09: `listFiles` reads every text file after each compile in a folder project; a folder project made in another tab is routed as a browser project until that tab reloads; a hanging network share delays the start; the several-file conflict dialog has no test yet (M5-T07 brings the first).
- Details: the `M4-*` lines in DECISIONS.md, and git history.

## 2026-12-08 to 2026-12-09 M3 (summary, condensed 2026-12-09) — Claude Code / Opus 5.5
- Done: M3-T02 to M3-T10, the review fixes M3-R and the Linux CI fixes M3-CI (patches 20–29, committed by the owner); `v0.3.0` on `m3-offline-packages`, merged into `main` with `7cdab06`. Last full run then: npm test 553, e2e all five 421 passed, 12 skipped.
- Still open from M3, for the owner: `unpackedBytes` in M3-T04's interface is computed but unused (removing it changes a card's Interfaces); each engine restart requests the renderer `.wasm` again (avoiding it changes spec §5); the worker starts a fresh compiler when a missed package arrives, because typst.ts remembers a miss (M3-T05; the engine notes record why); CI's "upload playwright-report" step finds nothing, since the config sets no HTML reporter.
- Owner's manual checks from M3-T10, if not yet done: offline reload with a cached package on the deployed site; a small deploy downloads no `.wasm` again; in Safari, a dock button works over a long document.
- Don't re-add `aria-labelledby` to the Settings `<section>`s: it crashed Firefox under axe (M3-T06).
- Details: the `M3-*` lines in DECISIONS.md, and git history.

## 2026-12-06 to 2026-12-08 M2 (summary, condensed 2026-12-09) — Claude Code / Opus 5.5
- Done: M2-T01 to M2-T15 and the M2-R review fixes, committed by the owner from patches 03–19 and released as `v0.2.0` on 2026-12-09: the project store, path rules, zip guard and zip worker, the import pipeline and its dialogs, the switcher, file tree and file actions, editor tabs and viewers, project export, five more templates, web locks, history and trash, storage durability. Details are in DECISIONS.md (the `M2-…` lines) and in git history.
- WebKit refuses Blobs in IndexedDB in a private window: the owner chose option 1 (bytes are stored where Blobs are refused and read back as Blobs, `src/storage/blobs.ts`). Packages, fonts and binary history are stored the same way.
- M2 Review focus and its tests: hostile import (`import.spec.ts` › `hostile import is safe` and `a dropped zip bomb is refused with its reason`, `plan.test.ts`, `zip-core.test.ts`); quota mid-import (`run.test.ts` › `import is atomic on quota error`); case-only rename (`idb-store.test.ts` › `renames by case only`); two tabs (`tabs-lock.spec.ts` › `second tab is read-only`); deleting the main file (`file-actions.spec.ts` › `deleting the main file asks for a new one`).
- Owner's manual checks (M2-T15): import a real Typst project folder in Safari and in Chrome; import a zip downloaded from typst.app.
- Owed: a cross-family review of M2 (index §2.5.1).

## 2026-12-06 M3-T01 (done early) and M1-H1 — Claude Code / Opus 5.5
- Done: the engine no longer downloads on every visit in Safari. Measured on the live site: Playwright WebKit transferred the 11 MB (gzip) compiler again on every visit, because WebKit's HTTP cache won't keep a 30 MB file; Chromium kept it. M3-T01 is pulled forward, before M2, with the owner's go-ahead: the worker answers engine and font files from its own caches, and fills them with the warm-up after the first successful compile. Two departures from the card, both measured: a miss goes to the network untouched (a long download through the worker is cut by Firefox after about 60 s and by Chromium after 5 min), and a page request cancels the warm-up's download of the same file (else Chromium failed the page's download with `net::ERR_CACHE_WRITE_FAILURE`). The download text now waits 1 s, so a cached load shows nothing. M1-H1 fixes a flaky CSP test. **Not committed.** Patches and commit steps: `docs/superpowers/plans/scratch/patches/README.md`.
- Files: M3-T01: src/sw/{sw.ts,sw-logic.ts,sw-logic.test.ts}, src/app/{offline-warm.ts,offline-warm.test.ts,main.ts}, src/app/preview/preview.ts, scripts/{check-dist.mjs,cache-lists.test.ts}, tests/e2e/{offline.spec.ts,engine-cache.spec.ts}, tests/support/sw-caches.ts; plan checkboxes (M3 file), DECISIONS.md, handoff.md. M1-H1: tests/e2e/security.spec.ts.
- Checks: npm test (190 passed), lint ok, build ok, check:dist ok (also with BASE_PATH=/Mudrak/), e2e all five projects twice (133 passed, 6 skipped each), the worker specs under BASE_PATH=/Mudrak/ (33 passed). The review's slow-server experiment on the new worker: a 340 s font download completes in Firefox and Chromium (before: cut at 60 s and 313 s). After the second review's fix: Reload during an old warm-up navigates in 0.0–1.0 s in all three browsers (before: 53 s, 71 s, never); worker, security and perf specs 24 passed.
- Decisions: twelve lines dated 2026-12-06, M3-T01 and M1-H1 in DECISIONS.md.
- Open / next: deploy this first (commit the M1-H1 and M3-T01 patches on `hotfix-engine-cache`, merge into `main`, push). Visitors then see "A new version is ready." with Reload. In Safari the compiler (10.9 MB gzip) then downloads three times in that session (the visit under the old version, the page after Reload, and the warm-up), and never again for that engine version; a first visit under this version downloads it twice (page and warm-up). **Known issue, M1 code:** the review found that WebKit can't click the dock's Reload button, because the preview's SVG text layer (`div.tsel` in `#preview-host`) wins the hit test (screenshot: scratchpad `review2/logs/overlap-webkit.png`); Safari users get the update only once every tab is closed. Not fixed. A cross-family review of M3-T01 is still owed (its last checkbox is open). M3-T01's card no longer needs doing. Logs written inside the repo folder make vitest exit 1 (OneDrive); write them elsewhere.

## 2026-12-05 M1-T01 to M1-T13 (summary, condensed 2026-12-08) — Claude Code / Opus 5.5
- Done: milestone M1, committed on `m1-foundation` and merged into `main` as `v0.1.0` (tagged): scaffold, core types and messages, layout and chrome, the typst.ts engine worker (M1-T07), the virtualized SVG preview (M1-T08), the CodeMirror editor with diagnostics (M1-T09), the IndexedDB store and first-run template (M1-T10), PDF export (M1-T11), CSP, dist checks, shell service worker and deploy workflow (M1-T12), and the release checks (M1-T13), plus fixes from same-family reviews (M1-T07-R, M1-T08-R, M1-R).
- Checks at M1-T13: npm test (180 passed), lint ok, build ok, check:dist ok (also with BASE_PATH=/Mudrak/), e2e all five under BASE_PATH=/Mudrak/ (119 passed, 2 skipped).
- Decisions: the M1 lines in DECISIONS.md (read the M1-T08 ones before touching the preview: WebKit link hit-testing goes through `elementsFromPoint`).
- Still owed from M1: cross-family reviews (index §2.5) of M1-T07, M1-T08 and the milestone. The Academic Paper template gives two pages, not three.

## 2026-12-05 setup — owner
- Done: added the agent kit (spec, plan, engine notes, agent rules) on `main`. There is no code yet.
- Files: AGENTS.md, CLAUDE.md, GEMINI.md, .gitignore, DECISIONS.md, handoff.md, docs/
- Checks: none yet (no package.json until M1-T01).
- Decisions: D1–D9 and O-1–O-4 in DECISIONS.md.
- Open / next: M1-T01 on a new branch `m1-foundation` (`git switch -c m1-foundation main`). Skip the AGENTS.md §1.7 preflight until M1-T01 has created package.json.
