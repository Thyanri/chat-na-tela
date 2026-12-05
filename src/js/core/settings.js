/* Settings kept in localStorage (shared by the overlay and the settings window). */
(function (root, factory) {
  const mod = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else {
    root.CNT = root.CNT || {};
    Object.assign(root.CNT, mod);
  }
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  const KEY = 'cnt.settings.v2';

  const DEFAULTS = Object.freeze({
    channels: { twitch: '', youtube: '', kick: '', tiktok: '' },
    appearance: {
      fontSize: 15,
      fontFamily: 'Segoe UI, Inter, system-ui, sans-serif',
      textColor: '#ffffff',
      bubbleColor: '#16131f',
      bubbleOpacity: 0.6,
      textShadow: true,
      newestOnTop: false,
      accentMentions: true,
      windowOpacity: 1,
      align: 'left',
      spacing: 6,
      radius: 12,
      padding: 8,
      fullWidth: false,
      fontWeight: 500,
      nameFont: '',
      nameWeight: 700,
      lineHeight: 1.38,
      letterSpacing: 0,
      outlineWidth: 0,
      outlineColor: '#000000',
      nameColorMode: 'user',
      nameColor: '#ffffff',
      animation: 'slide',
      emoteSize: 1.6,
      emojiStyle: 'system'
    },
    messages: {
      showEmotes: true,
      thirdPartyEmotes: true,
      animatedEmotes: true,
      showTime: false,
      showBadges: true,
      maxChars: 200,
      maxMessages: 25,
      lifetimeSec: 0,
      hideCommands: true,
      hiddenUsers: 'nightbot, streamelements, moobot, streamlabs, botrix',
      highlightWords: '',
      bigEmoteOnly: true,
      zeroWidthEmotes: true,
      cheermotes: true,
      highlightFirst: true
    },
    icons: { mode: 'always', custom: { twitch: null, youtube: null, kick: null, tiktok: null } },
    overlay: { hideFromCapture: true, visible: true, pinOnTop: false, idleHideSec: 0, idleOpacity: 0, checkUpdates: true },
    shortcuts: {
      edit: 'CommandOrControl+Shift+L',
      toggle: 'CommandOrControl+Shift+H',
      settings: 'CommandOrControl+Shift+O',
      clear: 'CommandOrControl+Shift+K'
    },
    sampleMessages: false
  });

  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const clone = (v) => JSON.parse(JSON.stringify(v));

  function deepMerge(base, patch) {
    const out = Array.isArray(base) ? base.slice() : { ...base };
    if (!isObj(patch)) return out;
    for (const [k, v] of Object.entries(patch)) {
      if (isObj(v) && isObj(out[k])) out[k] = deepMerge(out[k], v);
      else out[k] = v;
    }
    return out;
  }

  function storage() {
    try {
      return root.localStorage || null;
    } catch (_) {
      return null;
    }
  }

  function load() {
    const ls = storage();
    let saved = null;
    try {
      saved = ls ? JSON.parse(ls.getItem(KEY) || 'null') : null;
    } catch (_) {}
    return deepMerge(clone(DEFAULTS), saved || {});
  }

  function save(s) {
    try {
      storage()?.setItem(KEY, JSON.stringify(s));
    } catch (_) {}
    return s;
  }

  const listeners = new Set();
  function notify(s) {
    for (const fn of listeners) fn(s);
  }

  /** Merges, saves and tells the other window. */
  function patch(partial) {
    const next = save(deepMerge(load(), partial || {}));
    notify(next);
    root.CNT?.host?.emit('settings-changed', null);
    return next;
  }

  function reset() {
    const cur = load();
    const next = save(deepMerge(clone(DEFAULTS), { channels: cur.channels }));
    notify(next);
    root.CNT?.host?.emit('settings-changed', null);
    return next;
  }

  /** Called when this window or the other one changed something. */
  function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  if (root.addEventListener) {
    root.addEventListener('storage', (e) => {
      if (e.key === KEY) notify(load());
    });
  }
  let wired = false;
  function wireHost() {
    if (wired || !root.CNT?.host?.isTauri) return;
    wired = true;
    root.CNT.host.listen('settings-changed', () => notify(load()));
  }

  const Settings = { KEY, DEFAULTS, load, save, patch, reset, onChange, wireHost, deepMerge };
  return { Settings, DEFAULTS, deepMerge };
});
