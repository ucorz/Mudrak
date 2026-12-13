# Mudrak
An online Typst editor that's easy to use. No installation

Mudrak lets you write [Typst](https://typst.app/docs/) documents in the browser and watch the preview update as you type. You can export them as PDF, PNG or SVG. It runs entirely on your device: the Typst compiler runs in the page as WebAssembly, your projects stay in the browser (or in a folder you pick), and after the first visit it works offline. Google Drive sync is there if you want it, and off if you don't.

Open it at <https://ucorz.github.io/Mudrak/>. More about it: <https://ucorz.github.io/Mudrak/about.html>.

## Features

- An editor with Typst syntax colours, completion and snippets, a symbol picker, an outline, error markers, a command palette, quick open, find in project and a formatter.
- A live preview with zoom, links you can click, and a Present mode for slides.
- Export to PDF, PNG and SVG; share a one-file document as a link.
- Projects with folders, images, bibliographies and fonts; six templates; import from a `.typ` file, a zip or a folder; History and Trash for every file.
- Typst Universe packages, downloaded once and kept for offline use.
- Works offline once loaded, and installs as an app that opens `.typ` and `.zip` files.
- Chrome and Edge: work directly in a folder on your computer.
- Optional Google Drive sync, with a conflict dialog, backups and download onto a new device.

## Privacy

Mudrak has no server of its own, no accounts and no analytics, and it sets no cookies. Google's sign-in script loads only once you connect Drive (and on later visits until you disconnect).

| Data | Where it goes |
|---|---|
| Project files, history, trash | This browser's IndexedDB, or the user's folder in live-folder mode |
| Settings | This browser's localStorage |
| Packages | Downloaded from packages.typst.org on first use, then stored in IndexedDB |
| Google access token | Memory only; gone when the tab closes |
| Synced projects and backups | The user's own Google Drive, in folders this app created |
| Share links | Inside the URL after `#`; never sent to a server, but kept in browser history and wherever the link is pasted |

Drive access uses the `drive.file` scope, so Mudrak can see only the files and folders it created there. The full notice is in [PRIVACY.md](PRIVACY.md) and at <https://ucorz.github.io/Mudrak/privacy.html>. To report a security problem, see [SECURITY.md](SECURITY.md).

## Local development

You need Node 26 (see `.nvmrc`). The fonts Mudrak ships are already in the repository.

```sh
npm install          # dependencies (.npmrc turns off install scripts)
npm run dev          # the dev server at http://localhost:5173
npm test             # unit tests (Vitest)
npm run lint         # oxlint
npm run build        # type checks, then the production build in dist/
npm run check:dist   # size budgets, the Content Security Policy, base-path URLs
npm run preview      # serves dist/ at http://localhost:4173
```

Browser tests use Playwright, which builds the site and serves it at `http://localhost:4173` by itself:

```sh
npx playwright install chromium firefox webkit   # once per machine (on Linux add --with-deps)
npm run test:e2e -- --project=chromium           # one browser
npm run test:e2e                                 # all five: chromium, firefox, webkit, mobile-chrome, mobile-safari
BASE_PATH=/Mudrak/ npm run test:e2e              # as deployed, under /Mudrak/
```

To try Drive sync locally, put your Client ID (see below) in `.env.local`, which git ignores:

```sh
VITE_GOOGLE_CLIENT_ID=123456789012-abc123.apps.googleusercontent.com
```

If the build has no Client ID, you can also paste one into Settings → Google Drive in the running app. A build with its own Client ID, like the deployed site, keeps that field hidden.

## Google Cloud setup

Drive sync needs an OAuth Client ID from a Google Cloud project. It takes about ten minutes, plus a few days for Google to review the branding. Console labels change from time to time: newer consoles group the OAuth pages under **Google Auth Platform**. If a label below doesn't match, look for the nearest one in the live console.

Use the same Google account for every step here, for Google Search Console, and for every ucorz Cloud project, so that one verification of `ucorz.github.io` serves them all.

1. **Create a project** at <https://console.cloud.google.com/>, for example "Mudrak".
2. **Enable the Google Drive API:** APIs & Services → Library → Google Drive API → Enable. Mudrak doesn't use the Google Picker, so the Picker API stays off.
3. **Branding** (Google Auth Platform → Branding):
   - App name: `Mudrak`
   - User support email: your address
   - App logo: the ucorz logo as a square 120×120 PNG
   - Application home page: `https://ucorz.github.io/Mudrak/about.html`
   - Application privacy policy: `https://ucorz.github.io/Mudrak/privacy.html`
   - Application terms of service: `https://ucorz.github.io/Mudrak/terms.html`
   - Authorized domain: `ucorz.github.io`
   - Developer contact email: your address

   Don't use Google product names or logos anywhere in the branding.
4. **Audience:** choose **External**. While you try it out, leave it in **Testing** and add yourself (and anyone else) as a test user. **In production** lets anyone sign in. `drive.file` is a non-sensitive scope, so full app verification isn't needed.

   To show "Mudrak" and the ucorz logo on the consent screen, complete brand verification. Without it, the consent screen shows only the domain.
   - First verify `https://ucorz.github.io/` in Google Search Console with the HTML-file method. The file lives in the landing repository `ucorz/ucorz.github.io`; `docs/landing/README.md` has the steps.
   - Then use **Verify branding** and **Publish branding** on the Branding page. The manual review usually takes 2–3 business days.
5. **Data access:** add the scope `https://www.googleapis.com/auth/drive.file`. Mudrak asks for nothing else.
6. **Client:** Clients → Create client → **Web application**. Under **Authorized JavaScript origins**, add exactly these three, with no path and no trailing slash:
   - `http://localhost:5173` (the dev server)
   - `http://localhost:4173` (preview and the browser tests)
   - `https://ucorz.github.io`

   Leave the redirect URIs empty: Mudrak uses Google's token model, which needs none.
7. **Copy the Client ID.** It looks like `123456789012-abc123.apps.googleusercontent.com`. A Client ID is public by design, so it can go in a repository variable and in the built site. Never create or commit a client secret; Mudrak doesn't need one.

## Deploying to GitHub Pages

The workflow `.github/workflows/deploy.yml` lints, tests, builds, checks the build, runs the browser tests and deploys `dist/` on every push to `main`. For the repository `ucorz/Mudrak`:

1. Repository Settings → Pages → Build and deployment → Source: **GitHub Actions**.
2. If the organisation restricts Actions, allow them in **ucorz** → Settings → Actions → General.
3. Settings → Secrets and variables → Actions → **Variables** → New repository variable: `VITE_GOOGLE_CLIENT_ID`, with the Client ID from above. An organisation-level variable works too. It's a variable, not a secret: the ID ends up in the public site anyway.
4. Push to `main`. When the workflow finishes, the site is at `https://ucorz.github.io/Mudrak/`. The path is case-sensitive: `/Mudrak/` with a capital M.

The workflow takes the base path from the repository's name. A copy deployed under another name or account would need its own Client ID (set the variable, or paste one in Settings → Google Drive) with its own origin added in step 6. Note that the licence below doesn't allow re-hosting Mudrak without written permission.

## Working with AI coding agents

Mudrak was built task by task by AI coding agents, following a written plan. Any agent working here starts with [AGENTS.md](AGENTS.md) (`CLAUDE.md` and `GEMINI.md` import it). The design is in `docs/superpowers/specs/2026-12-05-mudrak-design.md`, the plan in `docs/superpowers/plans/2026-12-05-mudrak-00-index.md` with one file per milestone, choices made along the way in `DECISIONS.md`, and the latest state in `handoff.md`.

## Licence

Copyright (c) 2026 Ujjwal Chowdhury. All rights reserved; see [LICENSE](LICENSE). The source is public for demonstration, portfolio and testing only.

Mudrak bundles open-source packages, fonts and data under their own licences, listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Mudrak is an independent project and is not affiliated with Typst GmbH.
