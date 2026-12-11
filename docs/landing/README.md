# The ucorz landing page

These files are the home page of `https://ucorz.github.io/`. They live in Mudrak's repository only so they can be tested here. The page itself belongs in its own repository, `ucorz/ucorz.github.io`. Google needs that page for two things: Search Console verification of `https://ucorz.github.io/`, and then brand verification of Mudrak's consent screen (see Mudrak's README, "Google Cloud setup").

## Setting it up

1. Create the public repository `ucorz/ucorz.github.io` in the ucorz organisation. The name must be exactly that.
2. Copy every file from this folder to the root of that repository: `index.html`, `style.css`, `ucorz.svg` and `.nojekyll`. The `.nojekyll` file is empty and starts with a dot, so check that it came along. You can leave this README out. Commit and push to `main`.
3. In that repository: Settings → Pages → Build and deployment → Source: **Deploy from a branch**, branch `main`, folder `/ (root)`. After a minute or two, `https://ucorz.github.io/` shows the page.
4. In Google Search Console (<https://search.google.com/search-console>), add a property of the **URL prefix** type for `https://ucorz.github.io/`. Choose the **HTML file** method and download the file it offers, named `google<token>.html`. Add that file to the root of `ucorz/ucorz.github.io` without changing it, push, wait until `https://ucorz.github.io/google<token>.html` opens, then click **Verify**. Keep the file there for good: Google checks it again from time to time.
5. Use the same Google account for Search Console and for every ucorz Google Cloud project, Mudrak's included. Then one verification of `ucorz.github.io` serves all of them.
6. Never add a script or a service worker to this repository, and never make the page store anything in the browser (spec §3.1). Every ucorz app shares the `ucorz.github.io` origin, so anything that runs here could reach their data. The page's own policy (the first `<meta>` in `index.html`) blocks scripts anyway; keep it as it is.

## Adding another app later

Copy the `<li class="app">` block in `index.html`, change the name, the one-line description and both links, and keep Mudrak first. Replace `ucorz.svg` when the real ucorz logo is ready, and replace `public/brand/ucorz.svg` in Mudrak with the same file.
