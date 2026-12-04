(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const mod = factory(isNode ? require('./base') : root.CNT, root);
  if (isNode) module.exports = mod;
  else Object.assign(root.CNT, mod);
})(typeof self !== 'undefined' ? self : this, function (CNT, root) {
  'use strict';
  const { Connector, colorFromName } = CNT;

/**
 * 7TV, BetterTTV and FrankerFaceZ emotes.
 * Global sets are loaded once; channel sets are loaded per Twitch room id.
 * Later sources win: FFZ < BTTV < 7TV, global < channel.
 */

const https = (u) => (u && u.startsWith('//') ? 'https:' + u : u);

function sevenTvEmotes(list) {
  const out = [];
  for (const e of list || []) {
    const host = e.data?.host;
    if (!host?.url) continue;
    const base = https(host.url);
    out.push({
      name: e.name,
      url: `${base}/2x.webp`,
      animated: !!e.data.animated,
      source: '7tv'
    });
  }
  return out;
}

function bttvEmotes(list) {
  return (list || []).map((e) => ({
    name: e.code,
    url: `https://cdn.betterttv.net/emote/${e.id}/2x`,
    animated: !!e.animated || e.imageType === 'gif',
    source: 'bttv'
  }));
}

function ffzEmotesFromSets(sets, onlyIds) {
  const out = [];
  for (const [id, set] of Object.entries(sets || {})) {
    if (onlyIds && !onlyIds.includes(Number(id))) continue;
    for (const e of set.emoticons || []) {
      const animated = e.animated && (e.animated['2'] || e.animated['1']);
      const still = e.urls && (e.urls['2'] || e.urls['1']);
      if (!still && !animated) continue;
      out.push({ name: e.name, url: https(animated || still), animated: !!animated, source: 'ffz' });
    }
  }
  return out;
}

class ThirdPartyEmotes {
  constructor(fetchFn) {
    this.fetch = fetchFn;
    this.global = new Map();
    this.channels = new Map(); // roomId -> Map
    this._globalLoaded = null;
  }

  async _json(url) {
    try {
      const res = await this.fetch(url, { headers: { Accept: 'application/json' } });
      if (!res.ok) return null;
      return await res.json();
    } catch (_) {
      return null;
    }
  }

  loadGlobal() {
    if (this._globalLoaded) return this._globalLoaded;
    this._globalLoaded = (async () => {
      const [ffz, bttv, stv] = await Promise.all([
        this._json('https://api.frankerfacez.com/v1/set/global'),
        this._json('https://api.betterttv.net/3/cached/emotes/global'),
        this._json('https://7tv.io/v3/emote-sets/global')
      ]);
      const list = [
        ...(ffz ? ffzEmotesFromSets(ffz.sets, ffz.default_sets) : []),
        ...(Array.isArray(bttv) ? bttvEmotes(bttv) : []),
        ...(stv ? sevenTvEmotes(stv.emotes) : [])
      ];
      for (const e of list) this.global.set(e.name, e);
    })();
    return this._globalLoaded;
  }

  async loadChannel(platform, roomId) {
    const key = `${platform}:${roomId}`;
    if (!roomId || this.channels.has(key)) return;
    this.channels.set(key, new Map());
    let list = [];
    if (platform === 'twitch') {
      const [ffz, bttv, stv] = await Promise.all([
        this._json(`https://api.frankerfacez.com/v1/room/id/${roomId}`),
        this._json(`https://api.betterttv.net/3/cached/users/twitch/${roomId}`),
        this._json(`https://7tv.io/v3/users/twitch/${roomId}`)
      ]);
      list = [
        ...(ffz ? ffzEmotesFromSets(ffz.sets) : []),
        ...(bttv ? bttvEmotes([...(bttv.channelEmotes || []), ...(bttv.sharedEmotes || [])]) : []),
        ...(stv ? sevenTvEmotes(stv.emote_set?.emotes) : [])
      ];
    } else if (platform === 'kick') {
      const stv = await this._json(`https://7tv.io/v3/users/kick/${roomId}`);
      list = stv ? sevenTvEmotes(stv.emote_set?.emotes) : [];
    }
    const map = this.channels.get(key);
    for (const e of list) map.set(e.name, e);
  }

  lookup(platform, roomId, word) {
    const ch = this.channels.get(`${platform}:${roomId}`);
    return (ch && ch.get(word)) || this.global.get(word) || null;
  }

  /** Replaces whole-word matches inside text segments with emote segments. */
  apply(segments, platform, roomId) {
    if (!this.global.size && !this.channels.size) return segments;
    const out = [];
    for (const seg of segments) {
      if (seg.type !== 'text') {
        out.push(seg);
        continue;
      }
      const parts = seg.text.split(/(\s+)/);
      let buf = '';
      for (const p of parts) {
        const hit = p && !/^\s+$/.test(p) ? this.lookup(platform, roomId, p) : null;
        if (hit) {
          if (buf) out.push({ type: 'text', text: buf });
          buf = '';
          out.push({ type: 'emote', name: hit.name, url: hit.url, animated: hit.animated, source: hit.source });
        } else {
          buf += p;
        }
      }
      if (buf) out.push({ type: 'text', text: buf });
    }
    return out;
  }
}

return { ThirdPartyEmotes, sevenTvEmotes, bttvEmotes, ffzEmotesFromSets };
});
