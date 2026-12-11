import type { GisOAuth2 } from '../sync/tokens';

// Google's sign-in script (spec §11.1), added to the page only when Drive is wanted: on the first
// Connect click, or once the page is idle for someone who connected before. Never at startup
// otherwise, never when framed or in safe mode (the callers check). The CSP allows this exact path.
const GIS_SRC = 'https://accounts.google.com/gsi/client';

type GisWindow = Window & { google?: { accounts?: { oauth2?: GisOAuth2 } } };

let loading: Promise<GisOAuth2> | null = null;

// Injects the script once and resolves window.google.accounts.oauth2. A failed load (offline,
// blocked) removes the script, so the next call tries again.
export function loadGis(doc: Document): Promise<GisOAuth2> {
  loading ??= new Promise<GisOAuth2>((resolve, reject) => {
    const oauth2 = () => (doc.defaultView as GisWindow | null)?.google?.accounts?.oauth2;
    const ready = oauth2();
    if (ready) return resolve(ready);
    const script = doc.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.addEventListener('load', () => {
      const loaded = oauth2();
      if (loaded) resolve(loaded);
      else reject(new Error('Google sign-in did not start'));
    });
    script.addEventListener('error', () => {
      script.remove();
      reject(new Error("Google sign-in couldn't be loaded"));
    });
    doc.head.append(script);
  });
  loading.catch(() => { loading = null; });
  return loading;
}
