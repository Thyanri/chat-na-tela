/* Thin wrapper over the Tauri JS API (window.__TAURI__), with harmless fallbacks
   so the pages still open in a normal browser for previews. */
(function () {
  'use strict';
  const T = window.__TAURI__;
  const isTauri = !!T;

  const noop = async () => {};
  const dpi = (T && (T.dpi || T.window)) || {};

  const host = {
    isTauri,

    /** fetch that is not blocked by CORS (Tauri http plugin), with browser fallback. */
    fetch(url, init) {
      const f = T?.http?.fetch;
      return f ? f(url, init) : window.fetch(url, init);
    },

    emit(event, payload) {
      return T ? T.event.emit(event, payload).catch(() => {}) : Promise.resolve();
    },

    /** Returns a promise of an unlisten function. */
    listen(event, cb) {
      return T ? T.event.listen(event, (e) => cb(e.payload)) : Promise.resolve(() => {});
    },

    invoke(cmd, args) {
      return T ? T.core.invoke(cmd, args) : Promise.reject(new Error('fora do app'));
    },

    currentWindow() {
      return T ? T.window.getCurrentWindow() : null;
    },

    async windowByLabel(label) {
      if (!T) return null;
      const W = T.window.Window;
      const r = W.getByLabel(label);
      return r && typeof r.then === 'function' ? await r : r;
    },

    async monitors() {
      if (!T) return [];
      try {
        return (await T.window.availableMonitors()) || [];
      } catch (_) {
        return [];
      }
    },

    async currentMonitor() {
      if (!T) return null;
      try {
        return await T.window.currentMonitor();
      } catch (_) {
        return null;
      }
    },

    LogicalSize: dpi.LogicalSize,
    PhysicalSize: dpi.PhysicalSize,
    PhysicalPosition: dpi.PhysicalPosition,
    LogicalPosition: dpi.LogicalPosition,

    globalShortcut: T?.globalShortcut || { register: noop, unregisterAll: noop },
    tray: T?.tray || null,
    menu: T?.menu || null,
    app: T?.app || null
  };

  /** Work area (screen minus taskbar) of a monitor, in physical pixels. */
  host.workArea = function (m) {
    if (!m) return null;
    if (m.workArea && m.workArea.size) {
      return { x: m.workArea.position.x, y: m.workArea.position.y, width: m.workArea.size.width, height: m.workArea.size.height };
    }
    const sf = m.scaleFactor || 1;
    return { x: m.position.x, y: m.position.y, width: m.size.width, height: m.size.height - Math.round(48 * sf) };
  };

  window.CNT = window.CNT || {};
  window.CNT.host = host;
})();
