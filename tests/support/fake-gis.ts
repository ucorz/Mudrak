import type { Page } from '@playwright/test';

// Google Identity Services for tests (spec §16, Fake Google): the part of
// google.accounts.oauth2 the app uses. Tokens are 'fake-token-<n>', n counting up. Each load of
// the script starts 1000 further on, so a reloaded page never gets a token the fake Drive has
// already seen and expired. window.__fakeGis records the prompts asked for, the tokens revoked and
// the Client ID of each token client the app sets up.

function gisScript(fail: string | null, firstToken: number): string {
  return `(() => {
  let n = ${firstToken - 1};
  const fail = ${JSON.stringify(fail)};
  const record = (window.__fakeGis = { prompts: [], revoked: [], clientIds: [] });
  const google = (window.google = window.google || {});
  google.accounts = google.accounts || {};
  google.accounts.oauth2 = {
    initTokenClient(cfg) {
      record.clientIds.push(cfg.client_id);
      return {
        requestAccessToken(options) {
          record.prompts.push(options && options.prompt !== undefined ? options.prompt : null);
          setTimeout(() => {
            if (fail) {
              if (cfg.error_callback) cfg.error_callback({ type: fail });
              return;
            }
            n += 1;
            cfg.callback({ access_token: 'fake-token-' + n, expires_in: 3600 });
          }, 10);
        },
      };
    },
    revoke(token, done) {
      record.revoked.push(token);
      setTimeout(() => { if (done) done(); }, 0);
    },
  };
})();
`;
}

export const FAKE_GIS_SCRIPT: string = gisScript(null, 1);

export async function routeFakeGis(page: Page, opts: { fail?: 'popup_closed' } = {}): Promise<void> {
  let loads = 0;
  await page.route('https://accounts.google.com/gsi/client', route =>
    route.fulfill({ status: 200, contentType: 'text/javascript', body: gisScript(opts.fail ?? null, 1 + 1000 * loads++) }));
}
