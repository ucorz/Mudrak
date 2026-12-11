# Security policy

Mudrak is a Typst editor that runs in your browser. It has no server of its own, no accounts and no analytics. Your documents are compiled on your own machine; they leave it only if you connect your own Google Drive.

## Reporting a vulnerability

Please don't open a public issue for a security bug.

Use GitHub's private reporting instead: **Security → Report a vulnerability** on this repository. If that isn't available to you, email u77w41+mudrak@gmail.com with "Mudrak security" in the subject.

It helps to include:

- what an attacker can do, and what the victim has to do (open a link, import a file or zip, use a package, connect Drive)
- steps to reproduce, ideally a share link, a small project zip or a `.typ` file
- the browser and version you tested in

I'll reply within 7 days and aim to ship a fix for anything High or Critical within 30. I'm happy to credit you in the release notes, or to leave you out if you'd rather.

## Supported versions

Only the live site at <https://ucorz.github.io/Mudrak/> and the `main` branch get fixes. The app works offline after the first visit, so an old copy can stay cached for a while. When a new version is out, the app says "A new version is ready.", and a reload brings it in.

## How Mudrak treats your data

| Data | Where it goes |
|---|---|
| Project files, history, trash | This browser's IndexedDB, or the user's folder in live-folder mode |
| Settings | This browser's localStorage |
| Packages | Downloaded from packages.typst.org on first use, then stored in IndexedDB |
| Google access token | Memory only; gone when the tab closes |
| Synced projects and backups | The user's own Google Drive, in folders this app created |
| Share links | Inside the URL after `#`; never sent to a server, but kept in browser history and wherever the link is pasted |

The [privacy notice](PRIVACY.md) says the same in more detail. Google Drive access uses the `drive.file` scope: Mudrak can see only the files and folders it created in your Drive.

## What's in scope

- anything that runs script on the `ucorz.github.io` origin: through the preview, an imported project, a share link, a package, a font or an SVG image, or by getting round the Content Security Policy
- a project, zip, share link or package that writes outside its project, escapes the path rules, or gets past the size limits below
- anything that leaks your documents or your Google access token off the device, or to anyone other than Google when you sync
- Drive access beyond the files Mudrak created, or a sync bug that loses or overwrites your work without a conflict, a History entry or a copy
- framing tricks that get a destructive action or a Drive request to run inside another site
- a crafted input that freezes or crashes the tab well beyond what its size explains
- weaknesses in the build and deploy pipeline (npm dependencies, GitHub Actions)

Bugs in Typst itself belong with the Typst project; bugs in typst.ts with typst.ts. Tell me too if they affect Mudrak.

## Built-in defences

- **Content Security Policy.** The production page carries a strict policy as the first element in `<head>`. Scripts load only from this site and from Google's sign-in library at `https://accounts.google.com/gsi/client`. There's no `'unsafe-inline'` or `'unsafe-eval'` for scripts, so inline handlers and `javascript:` URLs can't run. Network requests may go only to this site, packages.typst.org, Google's two API hosts (`www.googleapis.com`, `oauth2.googleapis.com`) and the sign-in path `https://accounts.google.com/gsi/`. The build check (`npm run check:dist`) fails on any change to the policy, any inline script or any `on*=` attribute, and the browser tests fail on any policy violation. The about and privacy pages have a stricter policy still, and no script at all.
- **Preview hardening.** The preview renders Typst's SVG output without its script part (`data_selection` stays off). Links in the preview go through one guard: `http`, `https` and `mailto` open in a new tab with no opener, links inside the document jump within it, and everything else is blocked. A test proves that `#link("javascript:alert(1)")` and an SVG image with `<script>` and `onload` run nothing.
- **Never navigating to user content.** Mudrak never opens a `blob:` or `data:` URL made from your files, because such a URL would run as the app. Images show only through `<img>`, and a user file downloads as `application/octet-stream`.
- **Import and package limits.** A file may be at most 50 MiB, an editable text file 5 MiB, a project 500 MiB and 5,000 files. Paths must be relative, with no `.` or `..` segments, no control characters, at most 240 characters, 32 levels and 120 characters per name. A zip may hold at most 5,000 entries and 500 MiB, and an entry larger than 1 MiB that would expand more than 200 times is refused from its declared sizes, before anything is inflated. That stops zip bombs. A package may be at most 30 MiB, with at most 50 packages and 200 MiB of them per project. A share link may be at most 32,000 characters and expand to at most 1 MiB.
- **Token handling.** Drive sync is off until you click "Connect Google Drive"; Google's library isn't even loaded before that. After a first connection it loads on later visits too, so that reconnecting takes one click, until you click "Disconnect"; never in a framed page or in safe mode. Mudrak asks for the single `drive.file` scope. The access token lives in memory only, never in storage, logs or error messages. Mudrak sends it only to `www.googleapis.com`, in the `Authorization` header; Google's own library sends it to Google to revoke it. There's no refresh token and no client secret. "Disconnect" revokes the token.
- **Frame-busting.** GitHub Pages can't send `frame-ancestors`, so when the page finds itself inside a frame it shows a warning, opens read-only (no editing, no file actions, no History, Trash or emptying the trash, and it never takes a project from another tab), turns off PDF export and Drive, and doesn't load Google's library.
- **Namespacing.** Other ucorz apps may share the `ucorz.github.io` origin, so everything Mudrak stores is named for it: the IndexedDB database `mudrak`, `localStorage` keys `mudrak:v1:*`, caches `mudrak-*`, and lock and channel names `mudrak:*`. The one exception is deliberate: the light or dark choice, `StackColorScheme`, is shared with the other apps so they all follow it.
- **No remote code or tracking.** No CDNs, analytics, cookies or remote error reporting. The interface font, the default fonts, the WebAssembly and every library are bundled. "Copy diagnostic info" puts versions, the browser and the last error on your clipboard, for you to paste into an issue if you choose.
- **Supply chain.** Exact dependency versions, a committed lockfile and `npm ci`. `.npmrc` sets `ignore-scripts=true`, so packages can't run install scripts. CI runs `npm audit --omit=dev --audit-level=high`. Dependabot proposes npm and GitHub Actions updates weekly. Every Action is pinned to a full commit SHA, and the workflow's token can only read, except on the deploy job, which gets `pages: write` and `id-token: write`.

## Known limits

- **No `frame-ancestors` and no CSP reporting.** GitHub Pages can't send HTTP headers, and a `<meta>` policy can't set either. Frame-busting is a mitigation, not a guarantee.
- **Inline styles are allowed** (`style-src 'unsafe-inline'`). typst.ts's SVG output and the CodeMirror editor both inject styles. Scripts never get the same exception.
- **A shared origin.** Future ucorz apps will share Mudrak's origin, `ucorz.github.io`, so a bug in any of them could reach Mudrak's IndexedDB and its Google sign-in origin. The defence is that every ucorz app follows the same rules: the same strict policy, no third-party scripts, and its own names for everything it stores.
- **Google's library is third-party code.** Once you connect Drive, Google's sign-in library runs in the page.
- **Workers have no CSP.** Same-origin workers don't inherit the page's `<meta>` policy, and GitHub Pages can't send a header for them. So the engine worker runs only Mudrak's own bundled code, and reaches the network only through the same allowlisted helpers.
