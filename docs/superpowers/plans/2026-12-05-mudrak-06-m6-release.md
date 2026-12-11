# Mudrak M6 (v1.0): Hardening, Docs and Release Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to carry out this plan task by task. Steps use checkbox (`- [ ]`) syntax. Without skills, follow AGENTS.md §4. Read `AGENTS.md` and the index first.

**Goal:** Mudrak v1.0: site pages Google's brand verification needs, security and privacy documents, third-party notices, a README the owner can follow, an accessibility and performance pass, the ucorz landing page files and a release checklist.

**Architecture:** Mostly documents and static pages. `about.html` and `privacy.html` are script-free pages in `public/`. The landing page is built in `docs/landing/` for the owner to copy into the separate repository `ucorz/ucorz.github.io`. Repo tests keep the documents in step with the code.

**Tech stack:** index §3.1. No new dependencies.

**Spec:** §3.1, §10 (branding assets, accessibility), §12.2–§12.4, §13, §16 (manual check), §17 (M6 gates), §18, §19.1.

**Branch:** `m6-release`. **Tag at the end:** `v1.0.0`.

## Global constraints

Index §3 applies to every task. M6 adds four rules:
- Prose for people (README, SECURITY.md, PRIVACY.md, about and privacy pages, release notes) goes through the humanizer (AGENTS.md §3). Afterwards, every command, URL, number and path must match the original.
- `README.md` keeps the owner's first two lines exactly: `# Mudrak` and `An online Typst editor that's easy to use. No installation` (DECISIONS O-4).
- Mudrak is described as an independent project, not affiliated with Typst GmbH. Never use Google product logos.
- Static pages (`about.html`, `privacy.html`, the landing page) contain no `<script>` element and no `on*=` attribute.

## Review focus

1. **Pages with scripts blocked:** `about.html` and `privacy.html` work with no script at all and cause no CSP violation (M6-T01 test `site pages have no scripts and no violations`).
2. **Dark scheme contrast:** text and controls meet 4.5:1 and 3:1 in the dark scheme too (M6-T04 test `contrast in both schemes`).
3. **Keyboard only:** create a project, add a file, compile and export a PDF without the mouse (M6-T04 test `keyboard-only flow`).
4. **Long compile on the main thread:** compiling a 10-page document causes no main-thread task over 100 ms (M6-T05 test `no long tasks during compile`).
5. **Missing licence notices:** every runtime dependency and every bundled font is listed in the notices (M6-T02 test `notices list every runtime dependency`).

---

### M6-T01: Site pages and metadata

**Tier:** 1 · **Depends on:** M5 · **Read:** spec §10 (branding assets), §12.4, §18 (Branding step)

**Files:**
- Create: `public/about.html`, `public/privacy.html`, `public/site.css`, `scripts/make-og.mjs` (port), `public/og-image.png` (generated), `tests/e2e/site-pages.spec.ts`
- Modify: `index.html` (description, author, canonical, Open Graph, Twitter card, JSON-LD), `scripts/check-dist.mjs`, `package.json` (script `og`)

**Steps:**
- [x] Brief.
- [x] Write the failing tests in `site-pages.spec.ts`:
  - `site pages have no scripts and no violations`: open `about.html` and `privacy.html`; each has zero `script` elements, its own CSP meta as the first element in `<head>`, no CSP violation (the shared fixture) and no axe violation.
  - `about page has what Google checks`: `about.html` shows the ucorz logo (`brand/ucorz.svg`), the name `Mudrak`, a one-paragraph description, a link to `privacy.html` and an "Open Mudrak" link to `./`, and the sentence that Mudrak isn't affiliated with Typst GmbH.
  - `privacy page has the data table`: `privacy.html` has one row per line of spec §12.4 (six rows), says that Drive access uses the `drive.file` scope, and names packages.typst.org.
  - `index has metadata`: the canonical link is `https://ucorz.github.io/Mudrak/` in a build with `VITE_SITE_URL` set; `og:image` ends with `og-image.png`; one `script[type="application/ld+json"]` holds a `SoftwareApplication` named `Mudrak`.
- [x] Run them and see them fail.
- [x] Implement:
  - Both pages are plain HTML using `public/site.css` (the gati-chitra tokens copied in, dark mode from `prefers-color-scheme`, no web fonts beyond the system stack). Their CSP meta: `default-src 'none'; img-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'`.
  - `privacy.html` holds the spec §12.4 data table, what Google Drive access can and can't see (`drive.file`), that there are no analytics or cookies, that package downloads reveal the package name and IP address to packages.typst.org, and how to delete data (Settings → Storage, or the browser's site data).
  - `index.html` metadata follows gati-chitra's, using `%VITE_SITE_URL%`: `og:title` `Mudrak · Ujjwal Chowdhury`, `og:site_name` `Ujjwal Chowdhury`, author `Ujjwal Chowdhury`, description from the manifest. The JSON-LD block is data, not script; `check-dist.mjs` allows exactly that one inline `<script type="application/ld+json">`.
  - Port `make-og.mjs` (Vite preview plus Playwright screenshot, 1200×630, the template compiled) and run `npm run og`.
  - `check-dist.mjs`: `dist/about.html` and `dist/privacy.html` exist, contain no `<script` and link each other as required; `dist/og-image.png` is 1200×630.
- [x] Run the humanizer on the visible text of both pages, then restore any changed URL or name.
- [x] Checks (all five). Record, then commit: `feat(site): about and privacy pages, metadata and social image [M6-T01]`

**Done when:** the tests pass; both pages render the same in Chromium, Firefox and WebKit.

---

### M6-T02: Security policy, privacy and notices

**Tier:** 2 · **Depends on:** M5 · **Read:** spec §12 (all), §17 (M6 notices list); gati-chitra's `SECURITY.md` and `RELEASE_CHECKLIST.md`

**Files:**
- Create: `SECURITY.md`, `PRIVACY.md`, `THIRD_PARTY_NOTICES.md`, `scripts/third-party.mjs`, `scripts/third-party.test.ts`, `RELEASE_CHECKLIST.md`
- Modify: `src/repo.test.ts`, `package.json` (script `notices`)

**Interfaces:** `scripts/third-party.mjs` exports `collectNotices(root: string): { name: string; version: string; license: string; source: string }[]`, reading the runtime `dependencies` in `package.json` and each package's own `package.json`.

**Steps:**
- [x] Brief.
- [x] Write the failing tests:
  - `scripts/third-party.test.ts`, test `notices list every runtime dependency`: every key of `dependencies` in `package.json` appears in `THIRD_PARTY_NOTICES.md` with its exact version; the file also names Libertinus Serif (SIL OFL 1.1), New Computer Modern (GUST Font License), DejaVu (Bitstream Vera licence), Noto Sans SC, Noto Serif SC and Noto Color Emoji (SIL OFL 1.1), Lato (SIL OFL 1.1, through `@fontsource/lato`), typst.ts (Apache-2.0) and codex (Apache-2.0).
  - `src/repo.test.ts`, test `security docs exist`: `SECURITY.md` has the sections "Reporting a vulnerability", "Supported versions", "How Mudrak treats your data", "What's in scope", "Built-in defences" and "Known limits"; `PRIVACY.md` has the six data rows of spec §12.4; `RELEASE_CHECKLIST.md` has the headings "Automated", "Manual" and "Google".
- [x] Run them and see them fail.
- [x] Write the documents:
  - `SECURITY.md`: adapt gati-chitra's. Reporting through GitHub's private reporting, or `u77w41+mudrak@gmail.com` (gati-chitra's address pattern; the owner confirms it in M6-T07). Supported versions: the live site `https://ucorz.github.io/Mudrak/` and `main`. The data table of spec §12.4. Scope. Built-in defences: the CSP, the preview hardening, the link guard, never navigating to user content, import and package limits, token handling, frame-busting, namespacing, supply-chain rules. Known limits: every item of spec §12.3.
  - `PRIVACY.md`: the same facts as `privacy.html`, in Markdown.
  - `THIRD_PARTY_NOTICES.md`: generated by `npm run notices` (from `collectNotices`), plus a hand-written section for fonts and codex. The bundled licence texts are under `public/fonts/LICENSES/`, `public/font-packs/LICENSES/` and `public/LICENSES/`.
  - `RELEASE_CHECKLIST.md`: port gati-chitra's structure. Automated: `npm ci`, `npm test`, `npm run lint`, `npm run build`, `npm run check:dist` (also with `BASE_PATH=/Mudrak/`), `npm run test:e2e`, `npm audit --omit=dev --audit-level=high`, `git status` clean. Manual: each spec §17 gate tried by hand on the deployed site in Chrome, Safari and Firefox, the offline check, a live folder in Chrome. Google: the real-account check from spec §16, brand verification status, and the landing page's Search Console file.
- [x] Run the humanizer on `SECURITY.md` and `PRIVACY.md`; restore any changed fact.
- [x] Checks: `npm run lint && npm test && npm run build`
- [x] Record, then commit: `docs: security policy and third-party notices [M6-T02]`

**Done when:** the tests pass; `npm audit --omit=dev --audit-level=high` exits 0.

---

### M6-T03: README

**Tier:** 1 · **Depends on:** M6-T01, T02 · **Read:** spec §18 (README), §12.4, §19.1; `DECISIONS.md`

**Files:**
- Modify: `README.md`, `src/repo.test.ts`

**Steps:**
- [x] Brief.
- [x] Write the failing test in `src/repo.test.ts`, `README covers setup`: the first line is `# Mudrak`; the second is `An online Typst editor that's easy to use. No installation`; it contains `https://ucorz.github.io/Mudrak/`, `https://ucorz.github.io/Mudrak/about.html`, `https://ucorz.github.io/Mudrak/privacy.html`, `http://localhost:5173`, `http://localhost:4173`, `https://ucorz.github.io`, `drive.file`, `VITE_GOOGLE_CLIENT_ID`, `npm run dev` and `not affiliated with Typst GmbH`; it doesn't contain `/mudrak/` in lowercase.
- [x] Run it and see it fail.
- [x] Write the README, keeping the two first lines as they are:
  1. What Mudrak does, in one paragraph, and a link to the live site.
  2. Features, as a short list.
  3. Privacy: the spec §12.4 table and a link to `PRIVACY.md`.
  4. Local development: `npm install`, `npm run dev`, `npm test`, `npm run build`, `npm run preview`, and the e2e commands.
  5. Google Cloud setup, step by step, from spec §18, with these values: app name `Mudrak`; the ucorz logo as a square 120×120 PNG; home page `https://ucorz.github.io/Mudrak/about.html`; privacy policy `https://ucorz.github.io/Mudrak/privacy.html`; authorized domain `ucorz.github.io`; Search Console verification of `https://ucorz.github.io/` through the landing repo; data access `https://www.googleapis.com/auth/drive.file`; Authorized JavaScript origins `http://localhost:5173`, `http://localhost:4173` and `https://ucorz.github.io` (no path, no trailing slash); no client secret, ever. Note that console labels change and the owner should check them against the live console.
  6. GitHub Pages deployment for `ucorz/Mudrak`: Pages source GitHub Actions; allowing Actions in the ucorz organisation if needed; the repository variable `VITE_GOOGLE_CLIENT_ID`; the site appears at `https://ucorz.github.io/Mudrak/` (the path is case-sensitive). For a fork: set your own variable or paste a Client ID in Settings.
  7. Working with AI coding agents: point to `AGENTS.md` and the plan index.
  8. Licence (see `LICENSE`), third-party notices, and the sentence that Mudrak is an independent project, not affiliated with Typst GmbH.
- [x] Run the humanizer on the README; restore every command, URL, number and path it changed, and the first two lines.
- [x] Checks: `npm run lint && npm test && npm run build`
- [x] Record, then commit: `docs: README with setup, Google Cloud and deploy guides [M6-T03]`

**Done when:** the test passes; a reader can follow the Google Cloud steps without opening the spec.

---

### M6-T04: Accessibility pass

**Tier:** 2 · **Depends on:** M5 · **Read:** spec §10 (Accessibility)

**Files:**
- Create: `tests/support/contrast.ts` (port), `tests/e2e/a11y.spec.ts`
- Modify: any `src/app` file needed to fix what the tests find

**Steps:**
- [x] Brief.
- [x] Write the tests in `a11y.spec.ts` (each with `@axe-core/playwright`, tags `wcag2a` and `wcag2aa`, expecting zero violations unless noted):
  - axe in each state: the empty project, editing with errors, every dialog open in turn (`dialog-export`, `dialog-templates`, `dialog-help`, `dialog-settings`, `dialog-import-report`, `dialog-name-conflict`, `dialog-conflicts`, `dialog-backups`, `dialog-storage`, `dialog-palette`, `dialog-symbols`, `dialog-history`, `dialog-trash`, `dialog-fonts`), the phone layout (390×844) and the dark scheme;
  - `contrast in both schemes`: with the ported `contrast.ts`, body text, muted text, the accent button, links and the sync pill reach 4.5:1 (text) or 3:1 (UI) in light and dark;
  - `keyboard-only flow`: with only the keyboard, create a project (switcher), add a file (Explorer), type in it, compile (Mod+Enter) and export a PDF (Mod+Shift+E); a download starts;
  - `dialogs trap and return focus`: open each dialog from a button with Enter; Tab stays inside; Esc closes it; focus returns to the button;
  - `status is announced`: `dock-message` and `sync-pill` sit in `aria-live="polite"` regions;
  - `reduced motion`: with `reducedMotion: 'reduce'`, no element has a running CSS animation or transition longer than 0.01 s.
- [x] Run them. Fix each failure in the app, not in the test, with `systematic-debugging` where the cause isn't obvious.
- [x] Checks (all five, e2e in Chromium, then `a11y.spec.ts` in Firefox and WebKit). Record, then commit: `test(a11y): accessibility pass [M6-T04]`

**Done when:** `a11y.spec.ts` passes in all desktop projects and `mobile.spec.ts` passes in both mobile projects.

---

### M6-T05: Performance pass

**Tier:** 2 · **Depends on:** M5 · **Read:** spec §13

**Files:**
- Create: `tests/fixtures/docs/ten-pages.typ`
- Modify: `tests/e2e/perf.spec.ts`, any file needed to meet a budget, `DECISIONS.md`

**Steps:**
- [ ] Brief.
- [ ] `ten-pages.typ`: `#set page(paper: "a4")`, then `#for i in range(10) [ = Section #i  #lorem(400) #pagebreak(weak: true) ]`, so it fills ten pages.
- [ ] Add to `perf.spec.ts` (Chromium):
  - `edit to preview p95 under 500 ms`: with `ten-pages.typ` open, make 20 edits (one character each, 1 s apart); for each, measure from the keystroke plus `TIMING.compileDebounceMs` to the next changed page SVG; the 95th percentile is at most 500 ms.
  - `no long tasks during compile`: a `PerformanceObserver` for `longtask` sees no entry over 100 ms during 5 compiles of `ten-pages.typ`.
  - The two M1 tests (`editor ready under 1000 ms`, `first preview under 4000 ms`) still pass.
- [ ] Run them. If one fails, find the cause with `systematic-debugging` and fix it (lazy-load more, move work to a worker, avoid layout thrash). If a timing is only flaky, record the median in `DECISIONS.md` and set the budget to 1.5× the median (spec §13). Never delete a check.
- [ ] Run `npm run check:dist` and record the current sizes of every budget item in `DECISIONS.md`.
- [ ] Checks (all five). Record, then commit: `perf: performance pass against budgets [M6-T05]`

**Done when:** the tests pass and the sizes are recorded.

---

### M6-T06: Landing page files

**Tier:** 1 · **Depends on:** M5 · **Read:** spec §3.1, §18 (landing repo)

**Files:**
- Create: `docs/landing/index.html`, `docs/landing/style.css`, `docs/landing/ucorz.svg` (a copy of `public/brand/ucorz.svg`), `docs/landing/.nojekyll` (empty), `docs/landing/README.md`, `scripts/landing.test.ts`, `tests/e2e/landing.spec.ts`

**Steps:**
- [ ] Brief.
- [ ] Write the failing tests:
  - `scripts/landing.test.ts`:
    - `index.html` has no `<script` and no `on*=` attribute;
    - its CSP meta, the first element in `<head>`, is exactly `default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'`;
    - it links `https://ucorz.github.io/Mudrak/` and `https://ucorz.github.io/Mudrak/privacy.html`;
    - `.nojekyll` exists; `style.css` holds a `prefers-color-scheme: dark` block and no `@import` or `url(http`.
  - `tests/e2e/landing.spec.ts` (Chromium): open `docs/landing/index.html` with a `file://` URL; no console error, no CSP violation, axe clean.
- [ ] Run them and see them fail.
- [ ] Write the page: the ucorz logo, the heading "ucorz", one line on what ucorz apps share (they run in the browser, need no account and work offline), and a list of apps with Mudrak first: its name, its one-line description from the manifest, an "Open" link and a "Privacy" link. No storage, no service worker, no web fonts.
- [ ] `docs/landing/README.md`, for the owner:
  1. Create the public repository `ucorz/ucorz.github.io`.
  2. Copy every file from `docs/landing/` (including `.nojekyll`) to its root, commit and push to `main`.
  3. Settings → Pages → Source: "Deploy from a branch", branch `main`, folder `/ (root)`.
  4. In Google Search Console, add the URL-prefix property `https://ucorz.github.io/`, choose the HTML file method, download `google<token>.html`, add it to the root of that repository, push, then click Verify.
  5. Use the same Google account for Search Console and every ucorz Cloud project.
  6. Never add scripts or a service worker to this repository (spec §3.1).
- [ ] Run the humanizer on `docs/landing/README.md` and the page text; restore any changed URL or step.
- [ ] Checks: `npm run lint && npm test && npm run build && npm run test:e2e -- --project=chromium`
- [ ] Record, then commit: `feat(landing): ucorz landing page files [M6-T06]`

**Done when:** the tests pass.

---

### M6-T07: v1.0 release

**Tier:** 2 · **Depends on:** all M6 tasks · **Read:** spec §17 (M6 gates); `RELEASE_CHECKLIST.md`; this file's Review focus

**Files:**
- Modify: `RELEASE_CHECKLIST.md` (tick the automated items), `package.json` (version `1.0.0`), `DECISIONS.md`, `handoff.md`

**Steps:**
- [ ] Brief.
- [ ] From a clean checkout of the branch, run every Automated item of `RELEASE_CHECKLIST.md` and tick it with the evidence (command and result) in `handoff.md`. `BASE_PATH=/Mudrak/ npm run test:e2e` runs all five projects.
- [ ] Confirm each Review focus item of every milestone (M1–M6) still has a passing test, and list them in `handoff.md`.
- [ ] Get a final cross-review of the whole repository against spec §12 and §17 (index prompt 2.5.1, with "the whole repository" as the scope), and fix the findings (2.5.2).
- [ ] Set the version to `1.0.0`. Commit: `release: v1.0.0 [M6-T07]`. Tag it: `git tag v1.0.0`.
- [ ] Stop and give the owner this list:
  1. Merge `m6-release` into `main` and push with tags; check the deploy.
  2. Do the Manual and Google sections of `RELEASE_CHECKLIST.md` on `https://ucorz.github.io/Mudrak/`.
  3. Set up `ucorz/ucorz.github.io` with `docs/landing/README.md`, and verify the domain in Search Console.
  4. Upload the real ucorz logo: replace `public/brand/ucorz.svg` and `docs/landing/ucorz.svg`, and make the 120×120 PNG for Google.
  5. In Google Auth Platform → Branding, fill in the values from the README, then Verify branding and Publish branding (a manual review usually takes 2–3 business days). Move the audience to "In production".
  6. Confirm or change the security contact address in `SECURITY.md`.
  7. Optional: add Mudrak to "My Other Tools" in gati-chitra, Diff Checker and ANURUP (outside this repository).

**Done when:** every automated item is ticked; the tag exists; the owner has the list.
