/* Shared by the overlay and the settings preview. Exposes window.ChatRender. */
(function () {
  'use strict';

  const PLATFORM = {
    twitch: { letter: 'T', bg: '#9146FF', fg: '#ffffff', label: 'Twitch' },
    youtube: { letter: 'Y', bg: '#FF0033', fg: '#ffffff', label: 'YouTube' },
    kick: { letter: 'K', bg: '#53FC18', fg: '#0b0b0b', label: 'Kick' },
    tiktok: { letter: '♪', bg: '#111111', fg: '#25F4EE', label: 'TikTok' }
  };

  const BADGE = {
    broadcaster: { bg: '#E91916', title: 'Streamer', svg: '<path d="M3 5.5h6.5v5H3z"/><path d="M10 7l3-1.8v5.6L10 9z"/>' },
    moderator: { bg: '#00AD03', title: 'Moderador', svg: '<path d="M11.5 2.5l2 2-6 6-1 .5-1.5 1.5-1-1 1.5-1.5.5-1z"/><path d="M3 10.5l2.5 2.5-1 1L2 11.5z"/>' },
    vip: { bg: '#E005B9', title: 'VIP', svg: '<path d="M8 13.5L2.5 6.5 4.5 3h7l2 3.5z"/>' },
    subscriber: { bg: '#8205B4', title: 'Inscrito', svg: '<path d="M8 2l1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3 4.3 13.3l.8-4.1L2 6.3l4.2-.5z"/>' },
    founder: { bg: '#B9A3E3', title: 'Fundador', svg: '<path d="M8 2l1.8 3.8 4.2.5-3.1 2.9.8 4.1L8 11.3 4.3 13.3l.8-4.1L2 6.3l4.2-.5z"/>' },
    verified: { bg: '#5C16C5', title: 'Verificado', svg: '<path d="M6.6 11.6L3 8l1.2-1.2 2.4 2.4 5.2-5.2L13 5.2z"/>' },
    staff: { bg: '#2C2C2C', title: 'Staff', svg: '<path d="M4 4h8v8H4z"/>' },
    artist: { bg: '#1E69FF', title: 'Artista', svg: '<path d="M4 12l1-4 6-6 3 3-6 6z"/>' },
    og: { bg: '#E8A317', title: 'OG', text: 'OG' }
  };

  function hexToRgba(hex, alpha) {
    const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(hex || '');
    if (!m) return `rgba(20,18,28,${alpha})`;
    return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${alpha})`;
  }

  function safeUrl(u) {
    return typeof u === 'string' && /^(https:|data:image\/)/i.test(u) ? u : '';
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /** Applies appearance settings as CSS variables on a root element. */
  function applyTheme(root, settings) {
    const a = settings.appearance;
    root.style.setProperty('--font-size', `${a.fontSize}px`);
    root.style.setProperty('--font-family', a.fontFamily);
    root.style.setProperty('--text', a.textColor);
    root.style.setProperty('--bubble', hexToRgba(a.bubbleColor, a.bubbleOpacity));
    root.style.setProperty('--gap', `${a.spacing ?? 6}px`);
    root.style.setProperty('--radius', `${a.radius ?? 12}px`);
    root.style.setProperty('--pad', `${a.padding ?? 8}px`);
    root.classList.toggle('no-shadow', !a.textShadow);
    root.classList.toggle('align-right', a.align === 'right');
    root.classList.toggle('full-width', !!a.fullWidth);
  }

  function shouldHide(msg, settings) {
    if (msg.sample) return false;
    const m = settings.messages;
    if (m.hideCommands) {
      const first = msg.segments.find((s) => s.type === 'text');
      if (first && /^\s*!/.test(first.text) && msg.segments[0] === first) return true;
    }
    const hidden = String(m.hiddenUsers || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (hidden.includes(String(msg.author.login || msg.author.name).toLowerCase())) return true;
    return false;
  }

  function isHighlighted(msg, settings) {
    if (!settings.appearance.accentMentions) return false;
    const words = String(settings.messages.highlightWords || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    if (!words.length) return false;
    const text = msg.segments
      .filter((s) => s.type === 'text')
      .map((s) => s.text)
      .join('')
      .toLowerCase();
    return words.some((w) => text.includes(w));
  }

  function freezeAnimation(img) {
    // Draws the first frame into a canvas so GIF/WebP emotes stop moving.
    const swap = () => {
      try {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth || 28;
        c.height = img.naturalHeight || 28;
        c.getContext('2d').drawImage(img, 0, 0);
        c.className = img.className;
        c.title = img.title;
        c.style.width = `${(img.naturalWidth / img.naturalHeight) * 1.6}em`;
        img.replaceWith(c);
      } catch (_) {
        /* leave the image as is */
      }
    };
    if (img.complete && img.naturalWidth) swap();
    else img.addEventListener('load', swap, { once: true });
  }

  function platformIcon(platform, settings) {
    const custom = safeUrl(settings.icons.custom?.[platform]);
    if (custom) {
      const img = el('img', 'pf-icon pf-img');
      img.src = custom;
      img.alt = PLATFORM[platform].label;
      return img;
    }
    const p = PLATFORM[platform];
    const span = el('span', 'pf-icon', p.letter);
    span.style.background = p.bg;
    span.style.color = p.fg;
    span.title = p.label;
    return span;
  }

  function badgeEl(b) {
    if (b.image && safeUrl(b.image)) {
      const img = el('img', 'badge badge-img');
      img.src = b.image;
      img.alt = '';
      return img;
    }
    const def = BADGE[b.type];
    if (!def) return null;
    const span = el('span', 'badge');
    span.style.background = def.bg;
    span.title = def.title;
    if (def.text) {
      span.textContent = def.text;
      span.classList.add('badge-text');
    } else {
      span.innerHTML = `<svg viewBox="0 0 16 16" fill="#fff" aria-hidden="true">${def.svg}</svg>`;
    }
    return span;
  }

  function formatTime(ts) {
    const d = new Date(ts || Date.now());
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  /**
   * Builds the DOM node for one chat message. Returns null when the message is filtered.
   * ctx.activePlatforms: number of platforms currently configured (for icon mode "multi").
   */
  function renderMessage(msg, settings, ctx = {}) {
    if (shouldHide(msg, settings)) return null;
    const m = settings.messages;
    const row = el('div', `msg pf-${msg.platform}`);
    row.dataset.id = msg.id;
    row.dataset.platform = msg.platform;
    row.dataset.user = String(msg.author.login || msg.author.name).toLowerCase();
    if (msg.sample) row.dataset.sample = '1';
    if (msg.kind && msg.kind !== 'chat') row.classList.add(`kind-${msg.kind}`);
    if (isHighlighted(msg, settings)) row.classList.add('highlight');

    if (msg.systemText) row.appendChild(el('div', 'system', msg.systemText));

    const line = el('div', 'line');
    if (m.showTime) line.appendChild(el('span', 'time', formatTime(msg.ts)));

    const mode = settings.icons.mode;
    if (mode === 'always' || (mode === 'multi' && (ctx.activePlatforms || 0) > 1)) {
      line.appendChild(platformIcon(msg.platform, settings));
    }
    if (m.showBadges) {
      for (const b of msg.author.badges || []) {
        const n = badgeEl(b);
        if (n) line.appendChild(n);
      }
    }

    const name = el('span', 'name', msg.author.name);
    name.style.color = msg.author.color || '#fff';
    line.appendChild(name);
    if (!msg.action) line.appendChild(el('span', 'colon', ':'));
    if (msg.amount) line.appendChild(el('span', 'amount', msg.amount));

    const body = el('span', 'body');
    if (msg.action) body.style.color = msg.author.color;
    let budget = Math.max(1, Number(m.maxChars) || 200);
    let truncated = false;
    for (const seg of msg.segments || []) {
      if (budget <= 0) {
        truncated = true;
        break;
      }
      const thirdParty = seg.source === '7tv' || seg.source === 'bttv' || seg.source === 'ffz';
      const asEmote = seg.type === 'emote' && m.showEmotes && (!thirdParty || m.thirdPartyEmotes) && safeUrl(seg.url);
      if (asEmote) {
        const img = el('img', 'emote');
        const useStatic = !m.animatedEmotes && seg.staticUrl;
        img.src = useStatic ? seg.staticUrl : seg.url;
        img.alt = seg.name;
        img.title = seg.name;
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        img.onerror = () => img.replaceWith(document.createTextNode(seg.name));
        if (!m.animatedEmotes && !useStatic && (seg.animated || seg.source !== 'twitch')) freezeAnimation(img);
        body.appendChild(img);
        budget -= 1;
      } else {
        const text = seg.type === 'emote' ? seg.name : seg.text;
        const chars = Array.from(text || '');
        if (chars.length > budget) {
          body.appendChild(document.createTextNode(chars.slice(0, budget).join('')));
          budget = 0;
          truncated = true;
          break;
        }
        body.appendChild(document.createTextNode(text));
        budget -= chars.length;
      }
    }
    if (truncated) body.appendChild(document.createTextNode('…'));
    line.appendChild(body);
    row.appendChild(line);
    return row;
  }

  /** Example messages used by the settings preview and by edit mode when the chat is empty. */
  const PREVIEW = [
    {
      platform: 'twitch',
      author: { name: 'Thyan', color: '#ff5fa2', badges: [{ type: 'broadcaster' }] },
      segments: [{ type: 'text', text: 'Bem-vindo ao Chat na Tela! Isto é uma prévia' }]
    },
    {
      platform: 'youtube',
      author: { name: 'PixelPanda', color: '#FF7F50', badges: [] },
      segments: [
        { type: 'text', text: 'que jogada absurda ' },
        { type: 'emote', name: 'LUL', url: 'https://static-cdn.jtvnw.net/emoticons/v2/425618/default/dark/2.0', source: 'twitch' }
      ]
    },
    {
      platform: 'kick',
      author: { name: 'ana_gamer', color: '#FF69B4', badges: [{ type: 'subscriber' }] },
      segments: [{ type: 'text', text: '@thyan agora dá pra ler o chat sem alt-tab 💜' }]
    }
  ];

  function previewMessages() {
    return PREVIEW.map((p, i) => ({
      id: `preview-${i}`,
      sample: true,
      kind: 'chat',
      ts: Date.now() - (PREVIEW.length - i) * 60000,
      ...p,
      author: { login: p.author.name.toLowerCase(), ...p.author }
    }));
  }

  window.ChatRender = { renderMessage, applyTheme, PLATFORM, hexToRgba, previewMessages };
})();
