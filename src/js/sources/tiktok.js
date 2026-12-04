/* TikTok LIVE: opens the live page in a hidden window and reads the chat list.
   TikTok has no public chat API, so this is the same approach browser tools use. */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const mod = factory(isNode ? require('./base') : root.CNT, root);
  if (isNode) module.exports = mod;
  else Object.assign(root.CNT, mod);
})(typeof self !== 'undefined' ? self : this, function (CNT, root) {
  'use strict';
  const { Connector, colorFromName } = CNT;

  function normalizeUser(input) {
    const s = String(input || '').trim();
    const m = /tiktok\.com\/@([\w.\-]+)/i.exec(s);
    return (m ? m[1] : s.replace(/^@/, '').split(/[/?#\s]/)[0]).toLowerCase();
  }

  function tiktokPayloadToMessage(p) {
    const name = String(p.user || 'TikTok').slice(0, 60);
    return {
      id: p.id || `tt-${Date.now()}-${Math.random()}`,
      platform: 'tiktok',
      author: { name, login: name.toLowerCase(), userId: '', color: colorFromName(name), badges: [] },
      segments: [{ type: 'text', text: String(p.text || '') }],
      action: false,
      kind: 'chat',
      ts: Date.now()
    };
  }

  class TikTokChat extends Connector {
    constructor(user) {
      super('tiktok');
      this.user = normalizeUser(user);
      this.label = 'scrape-tiktok';
      this._unlisten = null;
      this._noChat = 0;
      this._health = null;
      this.lastAlive = 0;
    }

    get host() {
      return root.CNT.host;
    }

    async start() {
      if (!this.user) return this.setStatus('idle');
      this.stopped = false;
      const un = await this.host.listen('scraped', (p) => this._onScraped(p));
      if (this.stopped) return un();
      this._unlisten = un;
      this._open();
      clearInterval(this._health);
      this._health = setInterval(() => {
        if (this.stopped) return;
        if (this.lastAlive && Date.now() - this.lastAlive > 60000) this._open();
      }, 30000);
    }

    async _open() {
      this.setStatus('connecting', `abrindo a live de @${this.user}…`);
      this.lastAlive = Date.now();
      this._noChat = 0;
      try {
        await this.host.invoke('open_scraper', {
          label: this.label,
          url: `https://www.tiktok.com/@${encodeURIComponent(this.user)}/live`,
          script: root.CNT.scraperScripts.tiktok(this.label)
        });
      } catch (err) {
        this.setStatus('error', `Não consegui abrir o TikTok (${err}). Tentando de novo…`);
        this.scheduleRetry(() => this._open(), 30000);
      }
    }

    _onScraped(p) {
      if (!p || p.label !== this.label || this.stopped) return;
      this.lastAlive = Date.now();
      if (p.kind === 'chat') {
        if (this.state.state !== 'connected') this.setStatus('connected', `@${this.user}`);
        this._noChat = 0;
        this.emit('message', tiktokPayloadToMessage(p));
      } else if (p.kind === 'alive') {
        if (p.hasChat) {
          this._noChat = 0;
          if (this.state.state !== 'connected') this.setStatus('connected', `@${this.user}`);
        } else if (++this._noChat >= 3) {
          // ~30s without a chat on the page: probably offline. Reload every 2 minutes.
          this.setStatus('waiting', `@${this.user} não parece estar ao vivo agora. Vou conferir de novo a cada 2 minutos.`);
          this._noChat = -9; // next reload in ~2 minutes of alive pings
          this.scheduleRetry(() => this._open(), 120000);
        }
      }
    }

    stop() {
      super.stop();
      clearInterval(this._health);
      this._unlisten?.();
      this._unlisten = null;
      this.host?.invoke('close_scraper', { label: this.label }).catch(() => {});
    }
  }

  return { TikTokChat, normalizeUser, tiktokPayloadToMessage };
});
