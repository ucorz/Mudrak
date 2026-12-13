# Release checklist

Tick every box before the release tag. Write the evidence (the command and what it printed, or what you saw) in `handoff.md`.

## Automated

Run these from a clean checkout of the release branch.

- [x] `npm ci` succeeds.
- [x] `npm test` passes.
- [x] `npm run lint` passes.
- [x] `npm run build` passes with no type errors.
- [x] `npm run check:dist` passes, and again after `BASE_PATH=/Mudrak/ npm run build` with `BASE_PATH=/Mudrak/ npm run check:dist`.
- [x] `BASE_PATH=/Mudrak/ npm run test:e2e` passes in all five projects (chromium, firefox, webkit, mobile-chrome, mobile-safari).
- [x] `npm audit --omit=dev --audit-level=high` exits 0.
- [x] `git status` is clean; every task has its own commit; `DECISIONS.md` is reviewed. (v1.0.0: true of the clean checkout made from the per-task patches; the owner's commits make it true of the repository.)

## Manual

On the deployed site, <https://ucorz.github.io/Mudrak/>, in Chrome (or Edge), Safari and Firefox unless an item names one browser.

- [ ] M1: every template in the gallery compiles; Export → PDF downloads a file that opens; the browser console shows no Content Security Policy message.
- [ ] M2: import a zip with folders, an image and a `.bib` file; a document using `#import`, `#include`, `#image()` and `#bibliography()` compiles. Import a zip with a `../` path: it is refused and the report says why.
- [ ] M3: load the site, wait for "Offline ready", use a package (for example `@preview/cetz`), then go offline and reload: the project still compiles and exports a PDF.
- [ ] M3: deploy a change with a tab open: "A new version is ready." appears, and Reload brings it in.
- [ ] M4: autocomplete, the symbol picker, the outline, the command palette, quick open, find in project and the formatter each work; PNG and SVG export open; Present mode steps through pages; a share link opens the same document in a new tab.
- [ ] M4, Chrome only: open a local folder, edit a file in Mudrak and see the change on disk, then edit on disk and see it in Mudrak. In Firefox and Safari the folder option isn't offered.
- [ ] M4, Chrome only: install the app; opening a `.typ` file with it opens the file.
- [ ] M6: `about.html`, `privacy.html` and `terms.html` open with working links and no console errors; pasting the site's URL into a messaging app shows the 1200 × 630 card.
- [ ] M6: with the keyboard alone, create a project, add a file, type, compile (Mod+Enter) and export a PDF (Mod+Shift+E).
- [ ] On a real phone (Android Chrome and iPhone Safari): the phone layout works, a document compiles and its PDF downloads.

## Google

These need the real Google Cloud project and a real Google account (spec §16, §18).

- [ ] The repository variable `VITE_GOOGLE_CLIENT_ID` is set, and the deployed site's Settings → Google Drive shows the built-in Client ID.
- [ ] Real-account check: connect Drive and sync a project. In a second browser, connect and Download it from "On Drive". Edit the same file in both and sync both: the conflict dialog appears; try Keep local, Keep Drive version and Keep both. Create a backup and restore it.
- [ ] In Drive, Mudrak's folder holds the project with the expected file names, and each file's `sha256Checksum` is filled in (Drive's file details or the API explorer). Write the format you saw in `DECISIONS.md`.
- [ ] "Disconnect" removes Mudrak from Google Account → Security → third-party access. Unticking Drive on Google's consent screen leaves Mudrak not connected, with a message.
- [ ] Brand verification: Google Auth Platform → Branding shows the branding verified and published, the audience is "In production", and the consent screen shows "Mudrak" and the ucorz logo.
- [ ] Landing page: <https://ucorz.github.io/> shows the ucorz page, `google<token>.html` sits at its root, and the property is verified in Google Search Console. The browser console shows no Content Security Policy message on it.

## Release

- [ ] Private vulnerability reporting is on: repository Settings → Code security → Private vulnerability reporting (GitHub leaves it off; `SECURITY.md` relies on it).
- [ ] The version in `package.json` is the release version, and the tag `v<version>` exists on the release commit.
- [ ] The deploy workflow ran on `main` and the site above serves the new version.
