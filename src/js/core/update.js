/* Checks GitHub for a newer release of the app. Pure helpers are exported for tests. */
(function (root, factory) {
  const mod = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else {
    root.CNT = root.CNT || {};
    Object.assign(root.CNT, mod);
  }
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  const LATEST_API = 'https://api.github.com/repos/Thyanri/chat-na-tela/releases/latest';
  const STORE_KEY = 'cnt.update.v1';

  /** "v2.1.0" -> [2, 1, 0]. Anything that is not a plain version gives null. */
  function parseVersion(v) {
    const m = /^v?(\d+)\.(\d+)(?:\.(\d+))?$/.exec(String(v || '').trim());
    return m ? [Number(m[1]), Number(m[2]), Number(m[3] || 0)] : null;
  }

  /** 1 when a is newer than b, -1 when older, 0 when equal or not comparable. */
  function compareVersions(a, b) {
    const x = parseVersion(a);
    const y = parseVersion(b);
    if (!x || !y) return 0;
    for (let i = 0; i < 3; i++) {
      if (x[i] !== y[i]) return x[i] > y[i] ? 1 : -1;
    }
    return 0;
  }

  /** Reads the GitHub "latest release" answer. Drafts and pre-releases are ignored. */
  function parseLatest(json) {
    if (!json || json.draft || json.prerelease) return null;
    const version = String(json.tag_name || '').replace(/^v/, '');
    if (!parseVersion(version)) return null;
    return { version, url: String(json.html_url || '') };
  }

  /** Returns { version, url } when GitHub has a newer version than `current`, otherwise null. */
  async function checkForUpdate(fetchFn, current) {
    const res = await fetchFn(LATEST_API, { method: 'GET', headers: { Accept: 'application/vnd.github+json' } });
    if (!res || !res.ok) return null;
    const latest = parseLatest(await res.json());
    if (!latest || compareVersions(latest.version, current) <= 0) return null;
    return latest;
  }

  function storage() {
    try {
      return root.localStorage || null;
    } catch (_) {
      return null;
    }
  }

  /** Last newer version found, kept so the settings window can show it when opened later. */
  function savedUpdate(current) {
    try {
      const u = JSON.parse(storage()?.getItem(STORE_KEY) || 'null');
      return u && compareVersions(u.version, current) > 0 ? u : null;
    } catch (_) {
      return null;
    }
  }

  function saveUpdate(u) {
    try {
      storage()?.setItem(STORE_KEY, JSON.stringify(u));
    } catch (_) {}
  }

  const Update = { LATEST_API, parseVersion, compareVersions, parseLatest, checkForUpdate, savedUpdate, saveUpdate };
  return { Update };
});
