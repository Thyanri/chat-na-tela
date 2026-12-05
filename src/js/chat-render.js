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

  /** Fonts offered from Google Fonts (downloaded when chosen). */
  const GOOGLE_FONTS = [
    'Inter', 'Poppins', 'Nunito', 'Montserrat', 'Roboto', 'Rubik', 'Outfit', 'Lexend', 'Quicksand',
    'Fredoka', 'Comfortaa', 'Baloo 2', 'Kanit', 'Oswald', 'Bebas Neue', 'Lilita One', 'Bangers',
    'Permanent Marker', 'Press Start 2P', 'VT323', 'Silkscreen', 'JetBrains Mono'
  ];
  /** Windows fonts that every PC has. */
  const WINDOWS_FONTS = [
    'Segoe UI', 'Segoe UI Variable', 'Arial', 'Verdana', 'Tahoma', 'Trebuchet MS', 'Georgia', 'Bahnschrift',
    'Calibri', 'Candara', 'Corbel', 'Consolas', 'Cascadia Code', 'Comic Sans MS', 'Impact', 'Segoe Print'
  ];

  const firstFamily = (stack) => String(stack || '').split(',')[0].trim().replace(/^['"]|['"]$/g, '');

  /** Loads a Google Font into this page the first time it is used. */
  function ensureFont(stack) {
    const fam = firstFamily(stack);
    if (!GOOGLE_FONTS.includes(fam) || typeof document === 'undefined') return;
    const id = `gf-${fam.replace(/\s+/g, '-')}`;
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fam).replace(/%20/g, '+')}:wght@400;500;600;700;800&display=swap`;
    document.head.appendChild(link);
  }

  /** Turns a family name into a safe CSS font-family stack. */
  function fontStack(name) {
    const fam = String(name || '').replace(/['";{}<>\\]/g, '').trim();
    if (!fam) return '';
    return `'${fam}', 'Segoe UI', system-ui, sans-serif`;
  }

  /** text-shadow that draws an outline around the letters. */
  function outlineShadow(width, color) {
    const w = Math.max(0, Math.min(4, Number(width) || 0));
    if (!w) return '';
    const parts = [];
    const steps = 16;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      parts.push(`${(Math.cos(a) * w).toFixed(2)}px ${(Math.sin(a) * w).toFixed(2)}px 0 ${color}`);
    }
    return parts.join(', ');
  }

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
    root.style.setProperty('--weight', String(a.fontWeight ?? 500));
    root.style.setProperty('--name-weight', String(a.nameWeight ?? 700));
    root.style.setProperty('--line-height', String(a.lineHeight ?? 1.38));
    root.style.setProperty('--letter-spacing', `${a.letterSpacing ?? 0}em`);
    root.style.setProperty('--emote-size', `${a.emoteSize ?? 1.6}em`);
    const nameFont = a.nameFont ? fontStack(firstFamily(a.nameFont)) || a.nameFont : 'inherit';
    root.style.setProperty('--name-font', nameFont);
    ensureFont(a.fontFamily);
    if (a.nameFont) ensureFont(a.nameFont);
    const outline = outlineShadow(a.outlineWidth, a.outlineColor || '#000000');
    root.style.setProperty('--outline', outline || 'none');
    root.classList.toggle('has-outline', !!outline);
    root.classList.toggle('no-shadow', !a.textShadow);
    root.classList.toggle('align-right', a.align === 'right');
    root.classList.toggle('full-width', !!a.fullWidth);
    for (const anim of ['slide', 'fade', 'pop', 'none']) root.classList.toggle(`anim-${anim}`, (a.animation || 'slide') === anim);
  }

  // ------------------------------------------------------------------ emoji (Twemoji style)
  const EMOJI_RE = /(?:\p{RI}\p{RI}|\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?)*|[#*0-9]\uFE0F\u20E3)/gu;

  function twemojiUrl(emoji) {
    const cps = Array.from(emoji.includes('\u200D') ? emoji : emoji.replace(/\uFE0F/g, ''))
      .map((c) => c.codePointAt(0).toString(16));
    return `https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/${cps.join('-')}.svg`;
  }

  /** Appends text to a node, swapping emoji for Twemoji images when asked. */
  function appendText(parent, text, emojiStyle) {
    if (emojiStyle !== 'twemoji' || !text) {
      parent.appendChild(document.createTextNode(text));
      return;
    }
    let last = 0;
    EMOJI_RE.lastIndex = 0;
    let m;
    while ((m = EMOJI_RE.exec(text))) {
      if (m.index > last) parent.appendChild(document.createTextNode(text.slice(last, m.index)));
      const img = el('img', 'emoji');
      img.src = twemojiUrl(m[0]);
      img.alt = m[0];
      img.decoding = 'async';
      img.draggable = false;
      const fallback = m[0];
      img.onerror = () => img.replaceWith(document.createTextNode(fallback));
      parent.appendChild(img);
      last = m.index + m[0].length;
    }
    if (last < text.length) parent.appendChild(document.createTextNode(text.slice(last)));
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

  /** Channel names typed in the settings ("twitch.tv/thyan", "@thyan", "thyan" -> "thyan"). */
  function channelNames(settings) {
    const out = [];
    for (const raw of Object.values(settings.channels || {})) {
      let v = String(raw || '').trim().toLowerCase();
      if (!v) continue;
      v = v.replace(/^https?:\/\//, '').replace(/^www\./, '');
      const m = /^(?:twitch\.tv|kick\.com|tiktok\.com|youtube\.com|m\.youtube\.com)\/(.+)$/.exec(v);
      if (m) v = m[1];
      v = v.split(/[/?#]/)[0].replace(/^@/, '');
      // YouTube video ids and channel ids are not names people type in chat
      if (v.length >= 3 && v.length <= 30 && !/^uc[\w-]{20,}$/.test(v) && v !== 'watch' && v !== 'live') out.push(v);
    }
    return Array.from(new Set(out));
  }

  /** Words that mark a message: the ones the user typed, or the channel names when the list is empty. */
  function highlightWords(settings) {
    const typed = String(settings.messages.highlightWords || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    return typed.length ? typed : channelNames(settings);
  }

  function isHighlighted(msg, settings) {
    if (!settings.appearance.accentMentions) return false;
    const own = channelNames(settings);
    if (own.includes(String(msg.author.login || msg.author.name || '').toLowerCase())) return false;
    const words = highlightWords(settings);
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
    const firstTime = msg.firstMessage && m.highlightFirst !== false;
    if (firstTime) row.classList.add('first-msg');

    if (msg.systemText) row.appendChild(el('div', 'system', msg.systemText));
    else if (firstTime) row.appendChild(el('div', 'system first-label', 'Primeira mensagem no canal'));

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
    const a = settings.appearance;
    name.style.color = a.nameColorMode === 'single' ? a.nameColor || '#fff' : msg.author.color || '#fff';
    line.appendChild(name);
    if (!msg.action) line.appendChild(el('span', 'colon', ':'));
    if (msg.amount) line.appendChild(el('span', 'amount', msg.amount));

    const body = el('span', 'body');
    if (msg.action) body.style.color = msg.author.color;
    const emojiStyle = a.emojiStyle || 'system';
    const segs = msg.segments || [];
    const isThirdParty = (seg) => seg.source === '7tv' || seg.source === 'bttv' || seg.source === 'ffz';
    const showAsEmote = (seg) =>
      seg.type === 'emote' &&
      m.showEmotes &&
      (!isThirdParty(seg) || m.thirdPartyEmotes) &&
      (seg.source !== 'cheer' || m.cheermotes !== false) &&
      safeUrl(seg.url);
    // Messages made only of emotes can be shown bigger.
    const emoteOnly =
      m.bigEmoteOnly !== false &&
      segs.length > 0 &&
      segs.some((seg) => showAsEmote(seg)) &&
      segs.every((seg) => showAsEmote(seg) || (seg.type === 'text' && !seg.text.trim()));
    if (emoteOnly) row.classList.add('emote-only');

    let budget = Math.max(1, Number(m.maxChars) || 200);
    let truncated = false;
    let lastEmote = null; // last emote node, so zero-width emotes can sit on top of it
    for (const seg of segs) {
      if (budget <= 0) {
        truncated = true;
        break;
      }
      if (showAsEmote(seg)) {
        const img = el('img', 'emote');
        const useStatic = !m.animatedEmotes && seg.staticUrl;
        img.src = useStatic ? seg.staticUrl : emoteOnly && seg.bigUrl && safeUrl(seg.bigUrl) ? seg.bigUrl : seg.url;
        img.alt = seg.name;
        img.title = seg.name;
        img.decoding = 'async';
        img.draggable = false;
        img.referrerPolicy = 'no-referrer';
        img.onerror = () => img.replaceWith(document.createTextNode(seg.name));
        if (!m.animatedEmotes && !useStatic && (seg.animated || seg.source !== 'twitch')) freezeAnimation(img);

        if (seg.zeroWidth && m.zeroWidthEmotes !== false && lastEmote) {
          // put it on top of the previous emote
          let stack = lastEmote.parentNode && lastEmote.parentNode.classList?.contains('emote-stack') ? lastEmote.parentNode : null;
          if (!stack) {
            stack = el('span', 'emote-stack');
            lastEmote.replaceWith(stack);
            stack.appendChild(lastEmote);
          }
          img.classList.add('zw');
          stack.appendChild(img);
          continue;
        }
        if (seg.source === 'cheer') {
          const wrap = el('span', 'cheer');
          wrap.appendChild(img);
          const amt = el('span', 'cheer-amount', String(seg.bits));
          if (seg.color) amt.style.color = seg.color;
          wrap.appendChild(amt);
          body.appendChild(wrap);
          lastEmote = null;
        } else {
          body.appendChild(img);
          lastEmote = img;
        }
        budget -= 1;
      } else {
        const text = seg.type === 'emote' ? seg.name : seg.text;
        if (text && text.trim()) lastEmote = null;
        const chars = Array.from(text || '');
        if (chars.length > budget) {
          appendText(body, chars.slice(0, budget).join(''), emojiStyle);
          budget = 0;
          truncated = true;
          break;
        }
        appendText(body, text, emojiStyle);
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

  window.ChatRender = {
    renderMessage,
    applyTheme,
    channelNames,
    isHighlighted,
    PLATFORM,
    hexToRgba,
    previewMessages,
    GOOGLE_FONTS,
    WINDOWS_FONTS,
    fontStack,
    ensureFont,
    twemojiUrl
  };
})();
