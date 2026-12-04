'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { parseIrcLine, privmsgToMessage, buildSegments } = require('../src/js/sources/twitch.js');
const { kickEventToMessage, kickSegments } = require('../src/js/sources/kick.js');
const { resolveInput, parseLiveChatPage, actionToEvent, extractLiveVideoId } = require('../src/js/sources/youtube.js');
const { ThirdPartyEmotes, sevenTvEmotes, bttvEmotes, ffzEmotesFromSets } = require('../src/js/sources/emotes.js');
const { deepMerge, DEFAULTS } = require('../src/js/core/settings.js');

test('twitch: parses PRIVMSG with tags, badges and emotes', () => {
  const line =
    '@badge-info=subscriber/8;badges=moderator/1,subscriber/6;color=#FF4500;display-name=Fulano;emotes=25:0-4,12-16;id=abc-123;tmi-sent-ts=1700000000000;user-id=42 :fulano!fulano@fulano.tmi.twitch.tv PRIVMSG #canal :Kappa olá 🎮 Kappa';
  const irc = parseIrcLine(line);
  assert.equal(irc.command, 'PRIVMSG');
  const msg = privmsgToMessage(irc);
  assert.equal(msg.author.name, 'Fulano');
  assert.equal(msg.author.color, '#FF4500');
  assert.deepEqual(msg.author.badges.map((b) => b.type), ['moderator', 'subscriber']);
  assert.equal(msg.id, 'abc-123');
  // emoji before the 2nd Kappa must not shift the code-point indices
  assert.deepEqual(
    msg.segments.map((s) => s.type + ':' + (s.text ?? s.name)),
    ['emote:Kappa', 'text: olá 🎮 ', 'emote:Kappa']
  );
});

test('twitch: /me action and escaped tags', () => {
  const irc = parseIrcLine('@display-name=A\\sB;color= :ab!ab@ab PRIVMSG #c :\u0001ACTION dança\u0001');
  const msg = privmsgToMessage(irc);
  assert.equal(msg.author.name, 'A B');
  assert.equal(msg.action, true);
  assert.equal(msg.segments[0].text, 'dança');
  assert.match(msg.author.color, /^#/);
});

test('twitch: PING and CLEARCHAT parse', () => {
  assert.equal(parseIrcLine('PING :tmi.twitch.tv').command, 'PING');
  const c = parseIrcLine('@room-id=1;target-user-id=2 :tmi.twitch.tv CLEARCHAT #canal :chato');
  assert.equal(c.command, 'CLEARCHAT');
  assert.equal(c.trailing, 'chato');
  assert.deepEqual(buildSegments('oi', ''), [{ type: 'text', text: 'oi' }]);
});

test('kick: chat event with emotes and badges', () => {
  const msg = kickEventToMessage({
    id: 'k1',
    content: 'bom dia [emote:37226:KEKW] pessoal',
    created_at: '2026-12-03T14:00:00+00:00',
    sender: { id: 9, username: 'Ana', slug: 'ana', identity: { color: '#00FF00', badges: [{ type: 'moderator', text: 'Moderator' }, { type: 'xyz' }] } }
  });
  assert.equal(msg.platform, 'kick');
  assert.equal(msg.author.color, '#00FF00');
  assert.deepEqual(msg.author.badges.map((b) => b.type), ['moderator']);
  assert.deepEqual(msg.segments.map((s) => s.type), ['text', 'emote', 'text']);
  assert.equal(msg.segments[1].url, 'https://files.kick.com/emotes/37226/fullsize');
  assert.equal(kickSegments('').length, 0);
});

test('youtube: resolves the many ways people paste a channel', () => {
  assert.deepEqual(resolveInput('https://www.youtube.com/watch?v=dQw4w9WgXcQ'), { videoId: 'dQw4w9WgXcQ' });
  assert.deepEqual(resolveInput('https://youtu.be/dQw4w9WgXcQ'), { videoId: 'dQw4w9WgXcQ' });
  assert.deepEqual(resolveInput('https://www.youtube.com/live/dQw4w9WgXcQ?si=x'), { videoId: 'dQw4w9WgXcQ' });
  assert.deepEqual(resolveInput('@meucanal'), { livePage: 'https://www.youtube.com/@meucanal/live' });
  assert.deepEqual(resolveInput('https://www.youtube.com/@Meu.Canal/videos'), {
    livePage: 'https://www.youtube.com/@Meu.Canal/live'
  });
  assert.deepEqual(resolveInput('UCabcdefghijklmnopqrstuv'), {
    livePage: 'https://www.youtube.com/channel/UCabcdefghijklmnopqrstuv/live'
  });
  assert.deepEqual(resolveInput('meucanalbr'), { livePage: 'https://www.youtube.com/@meucanalbr/live' });
  assert.equal(resolveInput(''), null);
});

test('youtube: finds the live video id on the /live page', () => {
  const live = '<link rel="canonical" href="https://www.youtube.com/watch?v=AbCdEfGhIjK"> "isLive":true';
  assert.equal(extractLiveVideoId(live), 'AbCdEfGhIjK');
  const offline = '<link rel="canonical" href="https://www.youtube.com/watch?v=AbCdEfGhIjK"> "isLiveNow":false';
  assert.equal(extractLiveVideoId(offline), null);
  assert.equal(extractLiveVideoId('<link rel="canonical" href="https://www.youtube.com/@x">'), null);
});

test('youtube: parses the live_chat popout page', () => {
  const data = {
    contents: {
      liveChatRenderer: {
        continuations: [{ invalidationContinuationData: { continuation: 'TOKEN123', timeoutMs: 10000 } }]
      }
    }
  };
  const html = `<script>window["ytInitialData"] = ${JSON.stringify(data)};</script>"INNERTUBE_API_KEY":"KEY1","INNERTUBE_CLIENT_VERSION":"2.20261201.01.00"`;
  assert.deepEqual(parseLiveChatPage(html), { apiKey: 'KEY1', clientVersion: '2.20261201.01.00', continuation: 'TOKEN123' });
  assert.equal(parseLiveChatPage('<html>nada</html>'), null);
});

test('youtube: converts chat actions (text, emoji, superchat, delete)', () => {
  const text = actionToEvent({
    addChatItemAction: {
      item: {
        liveChatTextMessageRenderer: {
          id: 'y1',
          authorName: { simpleText: '@Maria' },
          authorExternalChannelId: 'UCx',
          timestampUsec: '1700000000000000',
          authorBadges: [{ liveChatAuthorBadgeRenderer: { icon: { iconType: 'MODERATOR' } } }],
          message: {
            runs: [
              { text: 'oi ' },
              { emoji: { emojiId: '😀', isCustomEmoji: false, shortcuts: [':grin:'] } },
              { emoji: { emojiId: 'UCx/abc', isCustomEmoji: true, shortcuts: [':_hype:'], image: { thumbnails: [{ url: '//yt3.ggpht.com/a' }, { url: 'https://yt3.ggpht.com/b' }] } } }
            ]
          }
        }
      }
    }
  });
  assert.equal(text.type, 'message');
  const m = text.message;
  assert.equal(m.author.name, 'Maria');
  assert.equal(m.author.badges[0].type, 'moderator');
  assert.equal(m.ts, 1700000000000);
  assert.deepEqual(m.segments.map((s) => s.type), ['text', 'text', 'emote']);
  assert.equal(m.segments[1].text, '😀');
  assert.equal(m.segments[2].url, 'https://yt3.ggpht.com/b');

  const sc = actionToEvent({
    addChatItemAction: {
      item: {
        liveChatPaidMessageRenderer: {
          id: 'y2',
          authorName: { simpleText: 'João' },
          purchaseAmountText: { simpleText: 'R$ 20,00' },
          message: { runs: [{ text: 'valeu!' }] }
        }
      }
    }
  });
  assert.equal(sc.message.kind, 'superchat');
  assert.equal(sc.message.amount, 'R$ 20,00');

  assert.deepEqual(actionToEvent({ markChatItemAsDeletedAction: { targetItemId: 'y1' } }), { type: 'delete', id: 'y1' });
  assert.equal(actionToEvent({ addLiveChatTickerItemAction: {} }), null);
});

test('third-party emotes: normalizes providers and replaces whole words only', () => {
  const stv = sevenTvEmotes([{ name: 'catJAM', data: { animated: true, host: { url: '//cdn.7tv.app/emote/1' } } }]);
  assert.equal(stv[0].url, 'https://cdn.7tv.app/emote/1/2x.webp');
  const bttv = bttvEmotes([{ id: 'b1', code: 'monkaS', imageType: 'png' }]);
  assert.equal(bttv[0].url, 'https://cdn.betterttv.net/emote/b1/2x');
  const ffz = ffzEmotesFromSets({ 3: { emoticons: [{ name: 'LULW', urls: { 1: '//cdn.ffz/1', 2: '//cdn.ffz/2' } }] }, 4: { emoticons: [{ name: 'X', urls: { 1: 'u' } }] } }, [3]);
  assert.deepEqual(ffz.map((e) => e.name), ['LULW']);

  const em = new ThirdPartyEmotes(async () => ({ ok: false }));
  em.global.set('catJAM', stv[0]);
  const out = em.apply([{ type: 'text', text: 'olha catJAM catJAMs catJAM' }], 'twitch', '1');
  assert.deepEqual(out.map((s) => s.type + ':' + (s.text ?? s.name)), [
    'text:olha ',
    'emote:catJAM',
    'text: catJAMs ',
    'emote:catJAM'
  ]);
});

test('settings: deep merge keeps defaults for missing keys', () => {
  const merged = deepMerge(JSON.parse(JSON.stringify(DEFAULTS)), { messages: { showTime: true }, channels: { twitch: 'x' } });
  assert.equal(merged.messages.showTime, true);
  assert.equal(merged.messages.maxChars, 200);
  assert.equal(merged.channels.twitch, 'x');
  assert.equal(merged.channels.kick, '');
});

const { KickChat } = require('../src/js/sources/kick.js');
const { normalizeUser, tiktokPayloadToMessage } = require('../src/js/sources/tiktok.js');
const { scraperScripts } = require('../src/js/sources/scripts.js');
const vm = require('node:vm');

test('kick: frames read from the hidden page become messages (deduped)', () => {
  const k = new KickChat('https://kick.com/Gaules');
  assert.equal(k.slug, 'gaules');
  const got = [];
  const statuses = [];
  k.on('message', (m) => got.push(m));
  k.on('status', (s) => statuses.push(s.state));
  const frame = {
    event: 'App\\Events\\ChatMessageEvent',
    data: JSON.stringify({ id: 'a1', content: 'oi [emote:1:LUL]', sender: { username: 'Bia', slug: 'bia', identity: { color: '#f00', badges: [] } } })
  };
  k.handleFrame(frame);
  k.handleFrame(frame);
  assert.equal(got.length, 1);
  assert.equal(got[0].author.name, 'Bia');
  assert.deepEqual(statuses, ['connected']);
  const dels = [];
  k.on('delete', (d) => dels.push(d));
  k.handleFrame({ event: 'App\\Events\\MessageDeletedEvent', data: JSON.stringify({ message: { id: 'a1' } }) });
  assert.deepEqual(dels, [{ platform: 'kick', id: 'a1' }]);
});

test('tiktok: user parsing and message shape', () => {
  assert.equal(normalizeUser('https://www.tiktok.com/@Thyan.Live/live'), 'thyan.live');
  assert.equal(normalizeUser('@thyan'), 'thyan');
  const m = tiktokPayloadToMessage({ id: 'x', user: 'Ana', text: 'oi' });
  assert.equal(m.platform, 'tiktok');
  assert.equal(m.segments[0].text, 'oi');
});

test('scraper scripts are valid JS, hook WebSocket and forward chat frames', () => {
  const sent = [];
  class FakeWS {
    constructor(url) {
      this.url = url;
      this.l = {};
    }
    addEventListener(t, fn) {
      (this.l[t] = this.l[t] || []).push(fn);
    }
  }
  const win = {
    WebSocket: FakeWS,
    __TAURI_INTERNALS__: { invoke: (cmd, args) => sent.push([cmd, args.payload]) },
    location: { href: 'https://kick.com/popout/x/chat' }
  };
  const ctx = vm.createContext({ window: win, HTMLMediaElement: function () {}, setInterval: () => 0, location: win.location });
  ctx.HTMLMediaElement.prototype.play = () => {};
  vm.runInContext(scraperScripts.kick('scrape-kick'), ctx);
  const ws = new win.WebSocket('wss://ws-us2.pusher.com/app/abc');
  ws.l.message[0]({ data: '{"event":"App\\\\Events\\\\ChatMessageEvent","data":"{}"}' });
  ws.l.message[0]({ data: '{"event":"pusher:pong"}' });
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], 'scraper_emit');
  assert.equal(sent[0][1].label, 'scrape-kick');
  assert.equal(sent[0][1].kind, 'frame');
  // the tiktok script must at least parse
  new vm.Script(scraperScripts.tiktok('scrape-tiktok'));
});
