/* Scripts injected into the hidden Kick/TikTok pages. They run inside those sites,
   read the chat and hand each message to the app through the `scraper_emit` command.
   Written as real functions so they get syntax-checked; sent as text. */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const mod = factory();
  if (isNode) module.exports = mod;
  else Object.assign(root.CNT, mod);
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- Kick: listen to the page's own realtime socket ---------- */
  function kickHook(LABEL) {
    if (window.__cntHooked) return;
    window.__cntHooked = true;

    function send(p) {
      p.label = LABEL;
      try {
        var t = window.__TAURI_INTERNALS__;
        if (t && t.invoke) t.invoke('scraper_emit', { payload: p });
      } catch (e) {}
    }

    // Never play sound from the hidden page.
    try {
      var play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        this.muted = true;
        this.volume = 0;
        return play.apply(this, arguments);
      };
    } catch (e) {}

    var INTERESTING = /ChatMessageEvent|MessageDeletedEvent|UserBannedEvent|ChatroomClearEvent|subscription_succeeded/;
    var Native = window.WebSocket;
    function Hooked(url, protocols) {
      var ws = protocols === undefined ? new Native(url) : new Native(url, protocols);
      try {
        ws.addEventListener('open', function () {
          send({ kind: 'socket', url: String(url) });
        });
        ws.addEventListener('message', function (ev) {
          if (typeof ev.data === 'string' && INTERESTING.test(ev.data)) send({ kind: 'frame', data: ev.data });
        });
      } catch (e) {}
      return ws;
    }
    Hooked.prototype = Native.prototype;
    ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(function (k) {
      Hooked[k] = Native[k];
    });
    window.WebSocket = Hooked;

    setInterval(function () {
      send({ kind: 'alive', url: location.href });
    }, 15000);
  }

  /* ---------- TikTok: watch the chat list on the live page ---------- */
  function tiktokHook(LABEL) {
    if (window.__cntHooked) return;
    window.__cntHooked = true;

    function send(p) {
      p.label = LABEL;
      try {
        var t = window.__TAURI_INTERNALS__;
        if (t && t.invoke) t.invoke('scraper_emit', { payload: p });
      } catch (e) {}
    }

    try {
      var play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        this.muted = true;
        this.volume = 0;
        return play.apply(this, arguments);
      };
    } catch (e) {}

    var SEL = '[data-e2e="chat-message"]';
    var seen = new WeakSet();
    var counter = 0;
    function textOf(el) {
      return ((el && (el.innerText || el.textContent)) || '').replace(/\s+/g, ' ').trim();
    }

    function read(el) {
      if (seen.has(el)) return;
      seen.add(el);
      var nameEl = el.querySelector('[data-e2e="message-owner-name"]');
      var name = textOf(nameEl);
      var full = textOf(el);
      var text = full;
      if (name && full.indexOf(name) === 0) text = full.slice(name.length);
      text = text.replace(/^\s*[:：]\s*/, '').trim();
      if (!name && !text) return;
      var img = el.querySelector('img');
      send({
        kind: 'chat',
        id: LABEL + '-' + Date.now() + '-' + ++counter,
        user: name || 'TikTok',
        text: text,
        avatar: img ? img.src : ''
      });
    }

    function scan(node) {
      if (!node || node.nodeType !== 1) return;
      if (node.matches && node.matches(SEL)) read(node);
      if (node.querySelectorAll) node.querySelectorAll(SEL).forEach(read);
    }

    function start() {
      // Ignore what was already on screen when the page opened.
      document.querySelectorAll(SEL).forEach(function (el) {
        seen.add(el);
      });
      new MutationObserver(function (muts) {
        muts.forEach(function (m) {
          m.addedNodes.forEach(scan);
        });
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();

    setInterval(function () {
      var hasChat = !!document.querySelector(SEL + ', [data-e2e="chat-room"], [class*="ChatRoom"], [class*="chatroom"]');
      var ended = /LIVE has ended|A LIVE terminou|LIVE encerrada|is not LIVE/i.test(textOf(document.body).slice(0, 4000));
      send({ kind: 'alive', hasChat: hasChat && !ended, url: location.href });
    }, 10000);
  }

  function wrap(fn, label) {
    return '(' + fn.toString() + ')(' + JSON.stringify(label) + ');';
  }

  return {
    scraperScripts: {
      kick: (label) => wrap(kickHook, label),
      tiktok: (label) => wrap(tiktokHook, label)
    }
  };
});
