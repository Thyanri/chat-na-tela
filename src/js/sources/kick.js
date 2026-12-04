/* Kick: opens Kick's own pop-out chat in a hidden window and reads the messages
   from the socket that page already uses. No API key to break when Kick changes it. */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const mod = factory(isNode ? require('./base') : root.CNT, root);
  if (isNode) module.exports = mod;
  else Object.assign(root.CNT, mod);
})(typeof self !== 'undefined' ? self : this, function (CNT, root) {
  'use strict';
  const { Connector, colorFromName } = CNT;

  const EMOTE_RE = /\[emote:(\d+):([^\]]*)\]/g;

  function kickSegments(content) {
    const segments = [];
    let last = 0;
    let m;
    EMOTE_RE.lastIndex = 0;
    while ((m = EMOTE_RE.exec(content))) {
      if (m.index > last) segments.push({ type: 'text', text: content.slice(last, m.index) });
      segments.push({ type: 'emote', name: m[2] || 'emote', url: `https://files.kick.com/emotes/${m[1]}/fullsize`, source: 'kick' });
      last = m.index + m[0].length;
    }
    if (last < content.length) segments.push({ type: 'text', text: content.slice(last) });
    return segments;
  }

  const KICK_BADGES = {
    broadcaster: 'broadcaster',
    moderator: 'moderator',
    vip: 'vip',
    subscriber: 'subscriber',
    founder: 'founder',
    og: 'og',
    verified: 'verified',
    staff: 'staff'
  };

  function kickEventToMessage(data) {
    const sender = data.sender || {};
    const identity = sender.identity || {};
    const name = sender.username || sender.slug || 'kick';
    return {
      id: data.id || `kk-${Date.now()}-${Math.random()}`,
      platform: 'kick',
      author: {
        name,
        login: (sender.slug || name).toLowerCase(),
        userId: String(sender.id || ''),
        color: identity.color || colorFromName(name),
        badges: (identity.badges || [])
          .map((b) => KICK_BADGES[b.type] && { type: KICK_BADGES[b.type], version: String(b.count || '') })
          .filter(Boolean)
      },
      segments: kickSegments(String(data.content || '')),
      action: false,
      kind: 'chat',
      ts: Date.parse(data.created_at) || Date.now()
    };
  }

  function parseData(frame) {
    try {
      return typeof frame.data === 'string' ? JSON.parse(frame.data) : frame.data || {};
    } catch (_) {
      return {};
    }
  }

  class KickChat extends Connector {
    constructor(channel) {
      super('kick');
      this.slug = String(channel || '')
        .trim()
        .replace(/^https?:\/\/(www\.)?kick\.com\//i, '')
        .replace(/^popout\//, '')
        .split(/[/?#]/)[0]
        .toLowerCase();
      this.label = 'scrape-kick';
      this._seen = new Set();
      this._unlisten = null;
      this._health = null;
      this._watch = null;
      this.lastAlive = 0;
    }

    get host() {
      return root.CNT.host;
    }

    async start() {
      if (!this.slug) return this.setStatus('idle');
      this.stopped = false;
      const un = await this.host.listen('scraped', (p) => this._onScraped(p));
      if (this.stopped) return un();
      this._unlisten = un;
      this._open();
      clearInterval(this._health);
      this._health = setInterval(() => {
        // The hidden page stopped answering (crashed, logged out, captcha…): reopen it.
        if (!this.stopped && this.lastAlive && Date.now() - this.lastAlive > 75000) this._open();
      }, 30000);
    }

    async _open() {
      this.setStatus('connecting', `abrindo o chat de ${this.slug}…`);
      this.lastAlive = Date.now();
      try {
        await this.host.invoke('open_scraper', {
          label: this.label,
          url: `https://kick.com/popout/${encodeURIComponent(this.slug)}/chat`,
          script: root.CNT.scraperScripts.kick(this.label)
        });
      } catch (err) {
        this.setStatus('error', `Não consegui abrir a Kick (${err}). Tentando de novo…`);
        return this.scheduleRetry(() => this._open(), 30000);
      }
      clearTimeout(this._watch);
      this._watch = setTimeout(() => {
        if (!this.stopped && this.state.state !== 'connected') {
          this.setStatus('waiting', 'A Kick está demorando para responder. Confira o nome do canal; vou tentar de novo.');
          this.scheduleRetry(() => this._open(), 30000);
        }
      }, 45000);
    }

    _onScraped(p) {
      if (!p || p.label !== this.label || this.stopped) return;
      this.lastAlive = Date.now();
      if (p.kind === 'frame') {
        let frame;
        try {
          frame = JSON.parse(p.data);
        } catch (_) {
          return;
        }
        this.handleFrame(frame);
      }
    }

    handleFrame(frame) {
      switch (frame.event) {
        case 'pusher_internal:subscription_succeeded':
          if (this.state.state !== 'connected') {
            this.resetBackoff();
            this.setStatus('connected', this.slug);
          }
          break;
        case 'App\\Events\\ChatMessageEvent': {
          const d = parseData(frame);
          if (this.state.state !== 'connected') this.setStatus('connected', this.slug);
          if (d.id) {
            if (this._seen.has(d.id)) return;
            this._seen.add(d.id);
            if (this._seen.size > 3000) this._seen = new Set(Array.from(this._seen).slice(-800));
          }
          this.emit('message', kickEventToMessage(d));
          break;
        }
        case 'App\\Events\\MessageDeletedEvent': {
          const d = parseData(frame);
          if (d?.message?.id) this.emit('delete', { platform: 'kick', id: d.message.id });
          break;
        }
        case 'App\\Events\\UserBannedEvent': {
          const d = parseData(frame);
          const u = d?.user?.slug || d?.user?.username;
          if (u) this.emit('delete', { platform: 'kick', user: String(u).toLowerCase() });
          break;
        }
        case 'App\\Events\\ChatroomClearEvent':
          this.emit('clear', { platform: 'kick' });
          break;
        default:
          break;
      }
    }

    stop() {
      super.stop();
      clearInterval(this._health);
      clearTimeout(this._watch);
      this._unlisten?.();
      this._unlisten = null;
      this.host?.invoke('close_scraper', { label: this.label }).catch(() => {});
    }
  }

  return { KickChat, kickSegments, kickEventToMessage };
});
