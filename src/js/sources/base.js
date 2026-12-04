/* Shared base for chat sources. Works in the browser (window.CNT) and in Node (tests). */
(function (root, factory) {
  const mod = factory();
  if (typeof module === 'object' && module.exports) module.exports = mod;
  else {
    root.CNT = root.CNT || {};
    Object.assign(root.CNT, mod);
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  class Emitter {
    constructor() {
      this._h = new Map();
    }
    on(ev, fn) {
      if (!this._h.has(ev)) this._h.set(ev, new Set());
      this._h.get(ev).add(fn);
      return () => this.off(ev, fn);
    }
    off(ev, fn) {
      this._h.get(ev)?.delete(fn);
    }
    emit(ev, payload) {
      for (const fn of Array.from(this._h.get(ev) || [])) {
        try {
          fn(payload);
        } catch (err) {
          console.error(`[${ev}]`, err);
        }
      }
    }
    removeAllListeners() {
      this._h.clear();
    }
  }

  // Fallback colours for users that never picked one (same palette Twitch uses).
  const NAME_COLORS = [
    '#FF4A4A', '#4A7BFF', '#3BD16F', '#B22222', '#FF7F50', '#9ACD32', '#FF4500',
    '#2E8B57', '#DAA520', '#D2691E', '#5F9EA0', '#1E90FF', '#FF69B4', '#8A2BE2', '#00FF7F'
  ];

  function colorFromName(name) {
    let h = 0;
    for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0;
    return NAME_COLORS[h % NAME_COLORS.length];
  }

  /**
   * Base class for every chat source.
   * Events: 'message' (msg), 'delete' ({id}|{user}), 'clear', 'status' ({platform,state,detail}), 'room'.
   * state: idle | connecting | connected | waiting | error
   */
  class Connector extends Emitter {
    constructor(platform) {
      super();
      this.platform = platform;
      this.stopped = true;
      this._retryTimer = null;
      this._retryDelay = 1000;
      this.state = { state: 'idle', detail: '' };
    }
    setStatus(state, detail = '') {
      this.state = { state, detail };
      this.emit('status', { platform: this.platform, state, detail });
    }
    scheduleRetry(fn, delay) {
      if (this.stopped) return;
      clearTimeout(this._retryTimer);
      const wait = delay ?? this._retryDelay;
      this._retryDelay = Math.min(this._retryDelay * 2, 30000);
      this._retryTimer = setTimeout(() => {
        if (!this.stopped) fn();
      }, wait);
    }
    resetBackoff() {
      this._retryDelay = 1000;
    }
    stop() {
      this.stopped = true;
      clearTimeout(this._retryTimer);
      this.setStatus('idle');
    }
  }

  return { Emitter, Connector, colorFromName };
});
