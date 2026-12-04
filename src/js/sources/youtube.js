/* YouTube: live chat via the same internal API the pop-out chat uses. */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const mod = factory(isNode ? require('./base') : root.CNT, root);
  if (isNode) module.exports = mod;
  else Object.assign(root.CNT, mod);
})(typeof self !== 'undefined' ? self : this, function (CNT, root) {
  'use strict';
  const { Connector, colorFromName } = CNT;

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const HEADERS = {
  'User-Agent': UA,
  'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8',
  Cookie: 'CONSENT=YES+cb; SOCS=CAI'
};

/** Turns whatever the user typed into either { videoId } or { livePage }. */
function resolveInput(input) {
  const s = String(input || '').trim();
  if (!s) return null;
  // A bare 11-char token is a video id; all-lowercase words are more likely a channel handle.
  if (/^[\w-]{11}$/.test(s) && /[A-Z0-9_-]/.test(s)) return { videoId: s };
  const vid =
    /[?&]v=([\w-]{11})/.exec(s) ||
    /youtu\.be\/([\w-]{11})/.exec(s) ||
    /youtube\.com\/(?:live|shorts|embed)\/([\w-]{11})/.exec(s);
  if (vid) return { videoId: vid[1] };
  const chan = /(UC[\w-]{22})/.exec(s);
  if (chan) return { livePage: `https://www.youtube.com/channel/${chan[1]}/live` };
  const handle = /@([\w.\-]+)/.exec(s);
  if (handle) return { livePage: `https://www.youtube.com/@${handle[1]}/live` };
  const custom = /youtube\.com\/(?:c\/|user\/)?([\w.\-]+)/.exec(s);
  if (custom) return { livePage: `https://www.youtube.com/@${custom[1]}/live` };
  return { livePage: `https://www.youtube.com/@${s.replace(/^@/, '')}/live` };
}

function extractLiveVideoId(html) {
  const canon = /<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([\w-]{11})"/.exec(html);
  if (!canon) return null;
  // The /live page of an offline channel can canonicalise to an upcoming or past stream.
  if (/"isLiveNow":\s*false/.test(html) && !/"isLive":\s*true/.test(html)) return null;
  return canon[1];
}

function extractJsonAfter(html, marker) {
  const start = html.indexOf(marker);
  if (start === -1) return null;
  let i = html.indexOf('{', start);
  if (i === -1) return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let j = i; j < html.length; j++) {
    const c = html[j];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}') {
      depth--;
      if (depth === 0) {
        try {
          return JSON.parse(html.slice(i, j + 1));
        } catch (_) {
          return null;
        }
      }
    }
  }
  return null;
}

function pickContinuation(list) {
  const c = Array.isArray(list) ? list[0] : null;
  if (!c) return null;
  const inner =
    c.invalidationContinuationData || c.timedContinuationData || c.reloadContinuationData || c.liveChatReplayContinuationData;
  if (!inner?.continuation) return null;
  return { token: inner.continuation, timeoutMs: inner.timeoutMs || 5000 };
}

function parseLiveChatPage(html) {
  const data =
    extractJsonAfter(html, 'window["ytInitialData"]') || extractJsonAfter(html, 'var ytInitialData');
  const apiKey = (/"INNERTUBE_API_KEY":"([^"]+)"/.exec(html) || [])[1] || '';
  const clientVersion = (/"INNERTUBE_CLIENT_VERSION":"([^"]+)"/.exec(html) ||
    /"clientVersion":"([\d.]+)"/.exec(html) || [])[1] || '2.20241201.00.00';
  const renderer = data?.contents?.liveChatRenderer;
  if (!renderer) return null;
  const cont = pickContinuation(renderer.continuations);
  return cont ? { apiKey, clientVersion, continuation: cont.token } : null;
}

function bestThumb(thumbs) {
  if (!Array.isArray(thumbs) || !thumbs.length) return '';
  const t = thumbs[thumbs.length - 1].url || '';
  return t.startsWith('//') ? 'https:' + t : t;
}

function runsToSegments(runs) {
  const segments = [];
  for (const r of runs || []) {
    if (r.text != null) segments.push({ type: 'text', text: r.text });
    else if (r.emoji) {
      const e = r.emoji;
      if (!e.isCustomEmoji && e.emojiId && !/\//.test(e.emojiId)) {
        segments.push({ type: 'text', text: e.emojiId });
      } else {
        const name = (e.shortcuts && e.shortcuts[0]) || e.searchTerms?.[0] || ':emoji:';
        segments.push({ type: 'emote', name, url: bestThumb(e.image?.thumbnails), source: 'youtube' });
      }
    }
  }
  return segments;
}

function parseAuthorBadges(list) {
  const badges = [];
  for (const b of list || []) {
    const r = b.liveChatAuthorBadgeRenderer;
    if (!r) continue;
    const icon = r.icon?.iconType;
    if (icon === 'OWNER') badges.push({ type: 'broadcaster' });
    else if (icon === 'MODERATOR') badges.push({ type: 'moderator' });
    else if (icon === 'VERIFIED') badges.push({ type: 'verified' });
    else if (r.customThumbnail) badges.push({ type: 'subscriber', image: bestThumb(r.customThumbnail.thumbnails) });
  }
  return badges;
}

function authorColor(name, badges) {
  const types = badges.map((b) => b.type);
  if (types.includes('broadcaster')) return '#FFD600';
  if (types.includes('moderator')) return '#5E84F1';
  if (types.includes('subscriber')) return '#2BA640';
  return colorFromName(name);
}

/** Converts one innertube chat action into our message format (or a delete event). */
function actionToEvent(action) {
  const del = action.markChatItemAsDeletedAction || action.markChatItemsByAuthorAsDeletedAction;
  if (action.markChatItemAsDeletedAction) return { type: 'delete', id: del.targetItemId };
  if (action.markChatItemsByAuthorAsDeletedAction) return { type: 'deleteAuthor', channelId: del.externalChannelId };

  const item = action.addChatItemAction?.item;
  if (!item) return null;
  const r =
    item.liveChatTextMessageRenderer ||
    item.liveChatPaidMessageRenderer ||
    item.liveChatMembershipItemRenderer ||
    item.liveChatPaidStickerRenderer;
  if (!r) return null;

  const name = (r.authorName?.simpleText || 'YouTube').replace(/^@/, '');
  const badges = parseAuthorBadges(r.authorBadges);
  const msg = {
    id: r.id,
    platform: 'youtube',
    author: {
      name,
      login: name.toLowerCase(),
      userId: r.authorExternalChannelId || '',
      color: authorColor(name, badges),
      badges
    },
    segments: runsToSegments(r.message?.runs),
    action: false,
    kind: 'chat',
    ts: r.timestampUsec ? Math.floor(Number(r.timestampUsec) / 1000) : Date.now()
  };
  if (item.liveChatPaidMessageRenderer || item.liveChatPaidStickerRenderer) {
    msg.kind = 'superchat';
    msg.amount = r.purchaseAmountText?.simpleText || '';
  } else if (item.liveChatMembershipItemRenderer) {
    msg.kind = 'event';
    msg.systemText = (r.headerSubtext?.runs || []).map((x) => x.text || '').join('') || 'Novo membro!';
  }
  return { type: 'message', message: msg };
}

/** Finds the channel id (UC...) in a YouTube page, used to load 7TV/BTTV emotes. */
function extractChannelId(html) {
  const m =
    /<meta itemprop="(?:channelId|identifier)" content="(UC[\w-]{22})"/.exec(html) ||
    /"externalId":"(UC[\w-]{22})"/.exec(html) ||
    /"channelId":"(UC[\w-]{22})"/.exec(html) ||
    /"browseId":"(UC[\w-]{22})"/.exec(html);
  return m ? m[1] : null;
}

class YouTubeChat extends Connector {
  constructor(input, fetchFn) {
    super('youtube');
    this.input = input;
    this.target = resolveInput(input);
    this.fetch = fetchFn;
    this.session = null;
    this._poll = null;
    this.authorById = new Map();
  }

  start() {
    if (!this.target) return this.setStatus('idle');
    this.stopped = false;
    this._begin();
  }

  async _get(url) {
    const res = await this.fetch(url, { headers: HEADERS });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
  }

  async _begin() {
    this.setStatus('connecting', String(this.input));
    try {
      let videoId = this.target.videoId;
      if (!videoId) {
        const livePage = await this._get(this.target.livePage);
        this._announceChannel(extractChannelId(livePage));
        videoId = extractLiveVideoId(livePage);
        if (!videoId) {
          this.setStatus('waiting', 'O canal não está ao vivo agora. Tento de novo a cada 1 minuto.');
          return this.scheduleRetry(() => this._begin(), 60000);
        }
      }
      if (this.stopped) return;
      const page = await this._get(`https://www.youtube.com/live_chat?is_popout=1&v=${videoId}`);
      if (!this.channelId) this._announceChannel(extractChannelId(page));
      const session = parseLiveChatPage(page);
      if (!session) {
        this.setStatus('waiting', 'Chat ao vivo indisponível (live encerrada ou chat desligado). Tentando de novo…');
        return this.scheduleRetry(() => this._begin(), 60000);
      }
      this.session = { ...session, videoId };
      this.resetBackoff();
      this.setStatus('connected', `vídeo ${videoId}`);
      this._schedulePoll(1000);
    } catch (err) {
      if (this.stopped) return;
      this.setStatus('error', `Falha ao abrir o chat do YouTube (${err.message}). Tentando de novo…`);
      this.scheduleRetry(() => this._begin());
    }
  }

  _announceChannel(id) {
    if (!id || id === this.channelId) return;
    this.channelId = id;
    this.emit('room', { platform: 'youtube', roomId: id });
  }

  _schedulePoll(ms) {
    clearTimeout(this._poll);
    this._poll = setTimeout(() => this._pollOnce(), Math.max(1000, Math.min(ms, 8000)));
  }

  async _pollOnce() {
    if (this.stopped || !this.session) return;
    const { apiKey, clientVersion, continuation } = this.session;
    try {
      const res = await this.fetch(
        `https://www.youtube.com/youtubei/v1/live_chat/get_live_chat?prettyPrint=false${apiKey ? `&key=${apiKey}` : ''}`,
        {
          method: 'POST',
          headers: { ...HEADERS, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            context: { client: { clientName: 'WEB', clientVersion, hl: 'pt', gl: 'BR' } },
            continuation
          })
        }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      const lcc = json?.continuationContents?.liveChatContinuation;
      if (!lcc) {
        this.session = null;
        this.setStatus('waiting', 'A live terminou. Procurando a próxima…');
        return this.scheduleRetry(() => this._begin(), 30000);
      }
      for (const action of lcc.actions || []) this._dispatch(action);
      const next = pickContinuation(lcc.continuations);
      if (!next) {
        this.session = null;
        return this.scheduleRetry(() => this._begin(), 15000);
      }
      this.session.continuation = next.token;
      this._schedulePoll(next.timeoutMs);
    } catch (err) {
      if (this.stopped) return;
      this.setStatus('connecting', `instável (${err.message}), tentando de novo…`);
      this._schedulePoll(5000);
    }
  }

  _dispatch(action) {
    const ev = actionToEvent(action);
    if (!ev) return;
    if (ev.type === 'message') {
      if (ev.message.author.userId) this.authorById.set(ev.message.author.userId, ev.message.author.login);
      if (this.authorById.size > 5000) this.authorById.clear();
      this.emit('message', ev.message);
    } else if (ev.type === 'delete') {
      this.emit('delete', { platform: 'youtube', id: ev.id });
    } else if (ev.type === 'deleteAuthor') {
      const login = this.authorById.get(ev.channelId);
      if (login) this.emit('delete', { platform: 'youtube', user: login });
    }
  }

  stop() {
    super.stop();
    clearTimeout(this._poll);
    this.session = null;
  }
}

return { YouTubeChat, resolveInput, extractLiveVideoId, extractChannelId, parseLiveChatPage, actionToEvent, runsToSegments };
});
