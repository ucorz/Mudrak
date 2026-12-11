# Handoff

The newest entry goes at the top. See AGENTS.md §10 for the format.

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

## 2026-12-11 M5-T10 — Claude Code / Opus 5.5
- Done: the M5 release task except its commit and tag, which are the owner's: gates checked, version 0.5.0, the final five-browser run. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m5/11-M5-T10.patch` (after 10), message `release: v0.5.0 Google Drive [M5-T10]`, then `git tag v0.5.0` on that commit. All of M5 is patches 02–11 on `7f1eb67` (README in `patches-m5/`).
- Files: package.json, package-lock.json; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (897 passed), lint ok, build ok, check:dist ok (also `BASE_PATH=/Mudrak/`; initial JS 148.8 of 155 KB, M4 147.9 KB); `BASE_PATH=/Mudrak/` e2e all five: 644 passed, 31 skipped, 0 failed.
- Gate, every `decide` row in `src/sync/sync-engine.test.ts`: none (`none: a second pass with no changes writes nothing`), push, pull, adopt, compare-content, create-remote, create-local, trash-remote, trash-local, drop-record (each `<row>: …`), and conflict-content, conflict-deleted-here, conflict-deleted-remote (`the three conflicts change nothing on either side and are listed`).
- Gate, Review focus: (1) token expiry: `sync-engine.test.ts` and `drive-sync.spec.ts` › `token expiry mid-sync recovers without duplicates`, `sync-controller.test.ts` › `a token that expires between passes asks for Reconnect`; (2) two tabs: `drive-sync.spec.ts` › `only the leader tab syncs`, `sync-controller.test.ts` › `two tabs editing two synced projects both sync, one pass at a time`; (3) `sync-engine.test.ts` › `lost create response makes no duplicate`; (4) `backups.spec.ts` › `restore rejects a corrupted backup`, `backups.test.ts` › `a damaged backup is refused…`; (5) `network.spec.ts` › `no Google request before Connect`, plus `…in safe mode…` and `…when framed…`.
- Decisions: one `M5-T10` line.
- For the owner, in order: (1) commit patches 02–11 (README) and `git tag v0.5.0` on 11; (2) a cross-family review of M5 (index prompt 2.5.1; M5-T06 and the token handling above all), and the ones still owed for M4, M1-T07, M1-T08, M1, M3-T01, M2, M3; (3) the wording listed in the M5-T04, M5-T06 and M5-T08 entries; (4) push the branch, merge and push `main` with the tag.
- Manual checks (need a real Google Cloud project; spec §18 until M6-T03 writes the README steps): set the repository variable `VITE_GOOGLE_CLIENT_ID` (or paste the ID into Settings → Google Drive on the deployed site; its origin `https://ucorz.github.io` must be an authorised JavaScript origin of that ID), merge, push and wait for the deploy; on `https://ucorz.github.io/Mudrak/`, connect a real Google account and sync a project; open the site in a second browser, connect and Download the project from "On Drive"; edit the same file in both and sync both to make a conflict, then resolve it; create a backup and restore it; check in Drive that the files have the expected names and that `sha256Checksum` is filled (Drive's file details or the API explorer), and write what you saw in `DECISIONS.md`. Also worth a look with the real account: that unticking Drive on Google's consent screen shows the sign-in message and stays not connected (M5-R), and that Disconnect ends the grant (Google account → Security → third-party access).

## 2026-12-10 M5-R — Claude Code / Opus 5.5
- Done: a milestone review of all of M5 (index prompt 2.5.1, by a fresh Claude agent: the same family, so the cross-family review is still owed) and fixes for 1 critical, 4 important and 4 of 5 minor findings: a pulled open file put back by the editor; the sync lock held for a tab's life (now per pass); byte-order marks in live folders; Drive names the store refuses; Keep both overwriting a copy; folder records shared between projects; duplicate files on download; revoke after expiry; a declined Drive scope; and tests for framed pages and safe mode. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m5/10-M5-R.patch` (after 09), message `fix: address review of M5 [M5-R]`.
- Files: src/app/{sync-controller.ts,sync-controller.test.ts}, src/storage/{locks.ts,locks.test.ts,folder-store.ts,folder-store.test.ts}, src/sync/{sync-engine.ts,sync-steps.ts,sync-folders.ts,remote-projects.ts,resolve.ts,tokens.ts,tokens.test.ts,sync-review.test.ts}, tests/e2e/network.spec.ts; DECISIONS.md, handoff.md.
- Checks: npm test (897 passed), lint ok, build ok, check:dist ok (initial JS 148.8 KB); `BASE_PATH=/Mudrak/` e2e all five: 643 passed, 31 skipped, 1 failed (`editor.spec.ts` › `shows and jumps to an error` in WebKit, then 10 of 10 alone).
- Decisions: six `M5-R` lines.
- Open / next: M5-T10 (release: version 0.5.0).

## 2026-12-10 M5-T09 — Claude Code / Opus 5.5
- Done: projects on a new device. `src/sync/remote-projects.ts` lists the projects in Drive and downloads one as the same project (same ids, records, sync on); the Sync tab shows them under "On Drive" with Download. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m5/09-M5-T09.patch` (after 08), message `feat(sync): download Drive projects on a new device [M5-T09]`.
- Files: src/sync/{remote-projects.ts,remote-projects.test.ts}, src/app/explorer/sync-view.ts, tests/e2e/{drive-new-device.spec.ts,drive-connect.spec.ts}; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (886 passed), lint ok, build ok, check:dist ok (initial JS 148.9 KB); `BASE_PATH=/Mudrak/` e2e all five: 638 passed, 31 skipped, 0 failed.
- Decisions: one `M5-T09` line.
- Open / next: M5-T10 (release).

## 2026-12-10 M5-T08 — Claude Code / Opus 5.5
- Done: snapshot backups. `src/sync/backup-format.ts` (names, retention, `verifyBackup`) and `src/sync/backups.ts` (build a zip of a project or all projects with `backup.json`; upload to `Backups/<slug>/` or `Backups/_all/`; list; restore as new projects after every hash checks; delete; retention after confirmation). `dialog-backups` from the Sync tab's "Backups…"; Settings → Backups for retention. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m5/08-M5-T08.patch` (after 07), message `feat(sync): snapshot backups with restore and retention [M5-T08]`.
- Files: src/sync/{backup-format.ts,backup-format.test.ts,backups.ts,backups.test.ts}, src/app/dialogs/{backups.ts,settings-drive.ts,settings-sections.ts}, src/app/explorer/sync-view.ts, src/app/project-ui.ts, src/app/download.ts, src/core/{slug.ts,messages.ts}, tests/e2e/backups.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (883 passed), lint ok, build ok, check:dist ok (initial JS 148.9 KB); `BASE_PATH=/Mudrak/` e2e all five: 635 passed, 31 skipped, 0 failed.
- Decisions: four `M5-T08` lines. **For the owner:** wording not in `MSG`: "Backups…", "Create backup", "Download backup", "Back up: This project / All projects", "Connect Google Drive above to keep backups there. Download works without it."
- Open / next: M5-T09 (projects on a new device).

## 2026-12-10 M5-T07 — Claude Code / Opus 5.5
- Done: Drive conflicts. A pass that finds conflicts opens `dialog-conflicts` (other side "Drive"; text diffs, image thumbnails, else sizes and dates); Keep local, Keep Drive version and Keep both are carried out by `resolveConflict` (`src/sync/resolve.ts`) as the card's table says, then another pass runs. Drive copies are named `<name> (Drive copy YYYY-MM-DD HHmm).<ext>` (`src/sync/conflict-names.ts`). **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m5/07-M5-T07.patch` (after 06), message `feat(sync): conflict dialog and resolutions [M5-T07]`.
- Files: src/sync/{conflict-names.ts,conflict-names.test.ts,resolve.ts,resolve.test.ts,sync-steps.ts,sync-engine.ts,sync-engine-safety.test.ts}, src/app/{sync-conflicts.ts,sync-controller.ts}, src/app/dialogs/{conflicts.ts,conflicts.css}, tests/support/drive-ui.ts, tests/e2e/drive-conflicts.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (869 passed), lint ok, build ok, check:dist ok (initial JS 148.8 KB); `BASE_PATH=/Mudrak/` e2e all five: 623 passed, 31 skipped, 0 failed.
- Decisions: three `M5-T07` lines.
- Open / next: M5-T08 (backups).

## 2026-12-10 M5-T06 — Claude Code / Opus 5.5
- Done: the sync engine (`src/sync/sync-engine.ts`, `sync-steps.ts`, `sync-folders.ts`): one pass per project decides every file three ways and pushes, pulls, creates, trashes or lists a conflict, then moves, folders, and the manifest last; the sync records store; the controller (`src/app/sync-controller.ts`: the per-project switch, Sync now, Mod+S, auto-sync after edits, online and focus, the `mudrak:sync` leader with takeover, status over the channel) and the dock pill. Reviewed by a fresh Claude agent: 2 critical and 6 important problems, all fixed with tests that failed first. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m5/06-M5-T06.patch` (after 05), message `feat(sync): sync engine with status and triggers [M5-T06]`.
- Files: src/storage/{sync-records.ts,sync-records.test.ts,locks.ts,locks.test.ts}, src/sync/{sync-engine.ts,sync-steps.ts,sync-folders.ts,sync-engine.test.ts,sync-engine-safety.test.ts}, src/app/{sync-controller.ts,sync-controller.test.ts,sync-pill.ts,file-events.ts,file-events.test.ts,drive-connect.ts,project-ui.ts,storage-banners.ts,main.ts}, src/app/explorer/{sync-view.ts,sync-view.css}, src/app/dialogs/settings-drive.ts, src/core/messages.ts, tests/support/{sync-fixture.ts,fake-locks.ts}, tests/e2e/drive-sync.spec.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (854 passed), lint ok, build ok, check:dist ok (initial JS 148.8 of 155 KB); `BASE_PATH=/Mudrak/` e2e all five: 617 passed, 31 skipped, 0 failed (run alone; an earlier run with unit tests alongside flaked `autocomplete.spec.ts` › `completes a snippet` and `present.spec.ts` › `invert pages…`, both 5 of 5 alone).
- Decisions: five `M5-T06` lines. **For the owner:** one `mudrak:sync` lock for the origin means two tabs with two different synced projects take turns (a per-project lock name would change spec §8.5); wording not in `MSG`: "Sync this project to Drive", "Sync now", "Last synced …", "A project opened from a link can't sync. Duplicate it to sync a copy.", "Sync automatically".
- Open / next: the card's last step waits on a cross-family review (tier 3). Then M5-T07 (conflicts).

## 2026-12-10 M5-T05 — Claude Code / Opus 5.5
- Done: the Drive layout (`src/sync/layout.ts`): `ensureLayout` (Mudrak, Projects, Backups by `tsRole`), `ensureProjectFolder` (by `tsProject`, renamed back to the project's name), `ensureFolderPath` (folders inside a project, looked up before they are made), `writeManifest` / `readManifest`; and `remotePaths` (Drive id → project path). **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m5/05-M5-T05.patch` (after 04), message `feat(sync): Drive folder layout and project manifest [M5-T05]`.
- Files: src/sync/{layout.ts,layout.test.ts,remote-paths.ts,remote-paths.test.ts}; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (814 passed; 11 new, each failing first against stubs), lint ok, build ok. No page change.
- Decisions: one `M5-T05` line.
- Open / next: M5-T06 (sync engine, tier 3).

## 2026-12-10 M5-T04 — Claude Code / Opus 5.5
- Done: Google sign-in for Drive. The Sync tab (`explorer-mode-sync`) now holds the connection: Connect loads Google's script on the first click, Continue with Google opens the popup on the second, the account shows, Disconnect revokes and forgets; someone who connected before gets the script once the page is idle and reconnects with one click. The token stays in memory (`src/sync/tokens.ts`). Settings → Google Drive: the Client ID override (checked against `CLIENT_ID_RE`), the page's origin with Copy and `MSG.addOrigin`, and `MSG.clientIdChange` before an ID in use changes. Framed pages and safe mode say why Drive is off and never load the script. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m5/04-M5-T04.patch` (after 03), message `feat(sync): Google sign-in, token manager and settings [M5-T04]`.
- Files: src/sync/{tokens.ts,tokens.test.ts}, src/app/{gis-loader.ts,drive-connect.ts,settings.ts,settings.test.ts,settings-ui.ts,project-ui.ts,main.ts}, src/app/explorer/{sync-view.ts,sync-view.css,explorer.ts}, src/app/dialogs/{settings-drive.ts,settings-sections.ts}, src/core/messages.ts, tests/e2e/{drive-connect.spec.ts,network.spec.ts}; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (803 passed), lint ok, build ok, check:dist ok (also `BASE_PATH=/Mudrak/`; initial JS 148.3 of 155 KB, +0.4 KB; the Sync tab is a 3.3 KB lazy chunk); `BASE_PATH=/Mudrak/` e2e all five: 605 passed, 31 skipped, 0 failed.
- Decisions: five `M5-T04` lines. **For the owner:** the Sync tab's wording that isn't in `MSG` ("Connected", "Open Settings", "Disconnect", the note under the buttons) and Settings' "OAuth Client ID", "Change Client ID", "Copy"/"Copied".
- Open / next: M5-T05 (Drive layout). No real Client ID is needed until the manual check with a real Google account (spec §16); `.env` keeps `VITE_GOOGLE_CLIENT_ID` empty, so the deployed site asks for one in Settings.

## 2026-12-10 M5-T03 — Claude Code / Opus 5.5
- Done: `tests/support/fake-drive.ts`, an in-memory Drive for the spec §11.3 calls (per-file revisions, sha256/md5, `appProperties` queries, pages, multipart and resumable uploads, trash through parents, partial `fields`, `failNext`, `expireToken`, `route(page)` with CORS), and `tests/support/fake-gis.ts` (stub `google.accounts.oauth2`). Vitest now also runs `tests/support/**/*.test.ts`. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m5/03-M5-T03.patch` (after 02), message `test(sync): fake Drive and fake Google sign-in [M5-T03]`.
- Files: tests/support/{fake-drive.ts,fake-drive.test.ts,fake-gis.ts}, vite.config.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (792 passed; 13 new), lint ok, build ok. A throwaway e2e probe (deleted) used `route()` from the app page in Chromium, Firefox and WebKit: 3 passed.
- Decisions: four `M5-T03` lines, and one `M5-T02` line: WebKit hides a `Blob` request body from Playwright, so the client now sends multipart bodies as bytes (folded into patch 02, which was re-exported).
- Open / next: M5-T04 (sign-in and settings).

## 2026-12-10 M5-T02 — Claude Code / Opus 5.5
- Done: the Drive REST client (`createDriveClient`, over `fetch` alone) and its pure helpers (`drive-http.ts`): bearer token per request, minimal `fields`, page following, multipart and resumable uploads, multipart bodies sent as bytes (WebKit hides a Blob body from Playwright, found in M5-T03), retries with full-jitter backoff (creates only on rate limits), `DriveAuthError` on 401 or no token, no token in any error. **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m5/02-M5-T02.patch` (on `7f1eb67`, the owner's M5-T01 commit), message `feat(sync): Drive REST client with retries [M5-T02]`.
- Files: src/sync/{drive-http.ts,drive-http.test.ts,drive-client.ts,drive-client.test.ts}; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (779 passed; 28 new, each failing first against stubs with no logic), lint ok, build ok. No page change.
- Decisions: three `M5-T02` lines.
- Open / next: M5-T03 (fake Drive and fake sign-in).

## 2026-12-10 M5-T01 — Claude Code / Opus 5.5
- Done: `decide(base, local, remote)` in `src/sync/decide.ts`, the pure three-way decision of spec §11.4, with the card's 17-row table and the case-insensitive sha256 test. M5 starts on branch `m5-google-drive`, made from `main` at `5d37da2`. M4 is done: the owner committed patches 15–17, tagged `v0.4.0`, merged into `main` and pushed; CI and the deploy passed and the live site serves 0.4.0 (the M4 entries below that say "Not committed" are history). **Not committed.** Patch `docs/superpowers/plans/scratch/patches-m5/01-M5-T01.patch` (on `5d37da2`), message `feat(sync): three-way decision table [M5-T01]`.
- Files: src/sync/decide.ts, src/sync/decide.test.ts; plan checkboxes, DECISIONS.md, handoff.md.
- Checks: npm test (751 passed; 18 new, each failing first against a `decide` with no logic), lint ok, build ok. No page change, so no check:dist or e2e.
- Decisions: two `M5-T01` lines (a local `deleted` with no record counts as `absent`; a local file with no hash, when content must be compared, gives `compare-content`).
- Open / next: M5-T02 (Drive client, tier 2).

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
