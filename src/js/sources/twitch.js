/* Twitch: anonymous IRC over WebSocket. */
(function (root, factory) {
  const isNode = typeof module === 'object' && module.exports;
  const mod = factory(isNode ? require('./base') : root.CNT, root);
  if (isNode) module.exports = mod;
  else Object.assign(root.CNT, mod);
})(typeof self !== 'undefined' ? self : this, function (CNT, root) {
  'use strict';
  const { Connector, colorFromName } = CNT;

const TWITCH_IRC = 'wss://irc-ws.chat.twitch.tv:443';

function unescapeTag(v) {
  return String(v).replace(/\\(.)/g, (_, c) => ({ s: ' ', ':': ';', '\\': '\\', r: '\r', n: '\n' }[c] ?? c));
}

/** Parses one raw IRC line into { tags, prefix, command, params, trailing }. */
function parseIrcLine(line) {
  let rest = line;
  const msg = { tags: {}, prefix: '', command: '', params: [], trailing: null };
  if (rest.startsWith('@')) {
    const sp = rest.indexOf(' ');
    for (const pair of rest.slice(1, sp).split(';')) {
      const eq = pair.indexOf('=');
      if (eq === -1) msg.tags[pair] = '';
      else msg.tags[pair.slice(0, eq)] = unescapeTag(pair.slice(eq + 1));
    }
    rest = rest.slice(sp + 1);
  }
  if (rest.startsWith(':')) {
    const sp = rest.indexOf(' ');
    msg.prefix = rest.slice(1, sp);
    rest = rest.slice(sp + 1);
  }
  const t = rest.indexOf(' :');
  if (t !== -1) {
    msg.trailing = rest.slice(t + 2);
    rest = rest.slice(0, t);
  }
  const parts = rest.split(' ').filter(Boolean);
  msg.command = parts.shift() || '';
  msg.params = parts;
  return msg;
}

const BADGE_MAP = {
  broadcaster: 'broadcaster',
  moderator: 'moderator',
  vip: 'vip',
  subscriber: 'subscriber',
  founder: 'founder',
  partner: 'verified',
  staff: 'staff',
  'artist-badge': 'artist'
};

function parseBadges(tag) {
  if (!tag) return [];
  const out = [];
  for (const b of tag.split(',')) {
    const [name, version] = b.split('/');
    const type = BADGE_MAP[name];
    if (type) out.push({ type, version });
  }
  return out;
}

/**
 * Splits a message into text/emote segments using the `emotes` tag.
 * Twitch positions are in Unicode code points, so we index Array.from(text).
 */
function buildSegments(text, emotesTag) {
  const chars = Array.from(text);
  const ranges = [];
  if (emotesTag) {
    for (const group of emotesTag.split('/')) {
      const [id, positions] = group.split(':');
      if (!positions) continue;
      for (const p of positions.split(',')) {
        const [s, e] = p.split('-').map(Number);
        if (Number.isFinite(s) && Number.isFinite(e)) ranges.push({ id, s, e });
      }
    }
  }
  ranges.sort((a, b) => a.s - b.s);
  const segments = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.s < cursor) continue;
    if (r.s > cursor) segments.push({ type: 'text', text: chars.slice(cursor, r.s).join('') });
    const name = chars.slice(r.s, r.e + 1).join('');
    segments.push({
      type: 'emote',
      name,
      url: `https://static-cdn.jtvnw.net/emoticons/v2/${r.id}/default/dark/2.0`,
      staticUrl: `https://static-cdn.jtvnw.net/emoticons/v2/${r.id}/static/dark/2.0`,
      source: 'twitch'
    });
    cursor = r.e + 1;
  }
  if (cursor < chars.length) segments.push({ type: 'text', text: chars.slice(cursor).join('') });
  return segments;
}

function privmsgToMessage(irc) {
  let text = irc.trailing || '';
  let action = false;
  const m = /^\u0001ACTION (.*)\u0001$/.exec(text);
  if (m) {
    text = m[1];
    action = true;
  }
  const tags = irc.tags;
  const login = tags.login || irc.prefix.split('!')[0];
  const name = tags['display-name'] || login;
  return {
    id: tags.id || `tw-${Date.now()}-${Math.random()}`,
    platform: 'twitch',
    author: {
      name,
      login,
      userId: tags['user-id'] || '',
      color: tags.color || colorFromName(login),
      badges: parseBadges(tags.badges)
    },
    segments: buildSegments(text, tags.emotes),
    action,
    firstMessage: tags['first-msg'] === '1',
    kind: tags.bits ? 'cheer' : 'chat',
    amount: tags.bits ? `${tags.bits} bits` : '',
    ts: Number(tags['tmi-sent-ts']) || Date.now()
  };
}

class TwitchChat extends Connector {
  constructor(channel) {
    super('twitch');
    this.channel = String(channel || '')
      .trim()
      .replace(/^https?:\/\/(www\.)?twitch\.tv\//i, '')
      .replace(/^#/, '')
      .split(/[/?]/)[0]
      .toLowerCase();
    this.ws = null;
    this.roomId = null;
  }

  start() {
    if (!this.channel) return this.setStatus('idle');
    this.stopped = false;
    this._connect();
  }

  _connect() {
    this.setStatus('connecting', `#${this.channel}`);
    const ws = new WebSocket(TWITCH_IRC);
    this.ws = ws;
    ws.onopen = () => {
      ws.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      ws.send('PASS SCHMOOPIIE');
      ws.send(`NICK justinfan${Math.floor(10000 + Math.random() * 89999)}`);
      ws.send(`JOIN #${this.channel}`);
    };
    ws.onmessage = (ev) => {
      for (const line of String(ev.data).split('\r\n')) {
        if (line) this._handle(parseIrcLine(line));
      }
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      if (this.ws !== ws || this.stopped) return;
      this.setStatus('connecting', 'reconectando…');
      this.scheduleRetry(() => this._connect());
    };
  }

  _handle(irc) {
    switch (irc.command) {
      case 'PING':
        this.ws?.send(`PONG :${irc.trailing || 'tmi.twitch.tv'}`);
        break;
      case 'JOIN':
      case '366':
        this.resetBackoff();
        this.setStatus('connected', `#${this.channel}`);
        break;
      case 'ROOMSTATE':
        if (irc.tags['room-id'] && irc.tags['room-id'] !== this.roomId) {
          this.roomId = irc.tags['room-id'];
          this.emit('room', { platform: 'twitch', roomId: this.roomId, channel: this.channel });
        }
        break;
      case 'PRIVMSG':
        this.emit('message', privmsgToMessage(irc));
        break;
      case 'USERNOTICE': {
        // subs, resubs, gift subs, raids: show the system text as a highlighted message
        const sys = irc.tags['system-msg'];
        if (!sys) break;
        const msg = privmsgToMessage({ ...irc, trailing: irc.trailing || '' });
        msg.kind = 'event';
        msg.systemText = sys;
        this.emit('message', msg);
        break;
      }
      case 'CLEARMSG':
        if (irc.tags['target-msg-id']) this.emit('delete', { platform: 'twitch', id: irc.tags['target-msg-id'] });
        break;
      case 'CLEARCHAT':
        if (irc.trailing) this.emit('delete', { platform: 'twitch', user: irc.trailing.toLowerCase() });
        else this.emit('clear', { platform: 'twitch' });
        break;
      case 'RECONNECT':
        this.ws?.close();
        break;
      case 'NOTICE':
        if (/suspended|does not exist|banned/i.test(irc.trailing || '')) {
          this.setStatus('error', irc.trailing);
        }
        break;
      default:
        break;
    }
  }

  stop() {
    super.stop();
    const ws = this.ws;
    this.ws = null;
    try { ws?.close(); } catch (_) {}
  }
}

return { TwitchChat, parseIrcLine, buildSegments, privmsgToMessage, parseBadges };
});
