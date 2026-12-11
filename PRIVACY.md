# Privacy

Mudrak runs in your browser. It has no server of its own, no accounts and no analytics, and it sets no cookies. Your documents stay on your device unless you choose to sync them to your own Google Drive.

The same notice is on the site at <https://ucorz.github.io/Mudrak/privacy.html>.

## Where your data goes

| Data | Where it goes |
|---|---|
| Project files, history, trash | This browser's IndexedDB, or the user's folder in live-folder mode |
| Settings | This browser's localStorage |
| Packages | Downloaded from packages.typst.org on first use, then stored in IndexedDB |
| Google access token | Memory only; gone when the tab closes |
| Synced projects and backups | The user's own Google Drive, in folders this app created |
| Share links | Inside the URL after `#`; never sent to a server, but kept in browser history and wherever the link is pasted |

## Google Drive

Drive sync is optional and off until you click "Connect Google Drive". Google's sign-in script loads only after that click. Once you have connected, it also loads on each later visit, so that reconnecting takes one click, until you click "Disconnect"; it then runs under Google's own privacy policy. Mudrak asks Google for one permission, the `drive.file` scope. With it, Mudrak can see and change only the files and folders it created in your Drive. It can't see anything else in your Drive. To show which account is connected, it reads your Google account's name and email address; they stay in memory and appear only in the Sync tab.

Mudrak keeps the access token Google gives it in memory and sends it only to Google. It never writes the token to storage, and the token is gone when you close the tab. Your files travel straight between your browser and Google; no other server sees them. "Disconnect" in the Sync tab ends Mudrak's access, and you can also remove it on your Google Account's third-party access page.

Mudrak's use of information received from Google APIs adheres to the [Google API Services User Data Policy](https://developers.google.com/terms/api-services-user-data-policy), including the Limited Use requirements.

## Packages

When a document imports a package such as `@preview/cetz`, Mudrak downloads it from packages.typst.org, run by Typst GmbH, and keeps a copy in this browser. As with any download, that server sees the package's name and your IP address. Documents that use no packages make no such request.

## Hosting

The site is served by GitHub Pages. Each time your browser loads the page while online, GitHub receives the usual request details, such as your IP address. Mudrak's other files come from your browser's cache after the first visit.

## Deleting your data

- "Delete project", in the project's menu in the Explorer, moves it to the trash. Empty the trash in Settings → Storage to remove it for good.
- To remove everything at once, clear this site's data in your browser's settings. That deletes all projects, history, packages and settings. It also deletes the data of any other ucorz app you use, because they all share the site `ucorz.github.io`.
- Synced projects and backups stay in your Google Drive until you delete them there.

Questions: open an issue at <https://github.com/ucorz/Mudrak/issues>. Last updated 11 December 2026.
