(function () {
  'use strict';

  const api = window.lchat;
  const { renderMessage, applyTheme } = window.ChatRender;
  const chat = document.getElementById('chat');
  const body = document.body;

  let settings = null;
  const fadeTimers = new Map();

  // ---- the whole chat fades out when nobody talks for a while, and comes back on the next message
  let idleTimer = null;
  function wake() {
    clearTimeout(idleTimer);
    body.classList.remove('idle');
    const sec = Number(settings && settings.overlay.idleHideSec) || 0;
    if (sec > 0 && !editing) idleTimer = setTimeout(() => body.classList.add('idle'), sec * 1000);
  }

  function activePlatforms() {
    if (!settings) return 0;
    return ['twitch', 'youtube', 'kick', 'tiktok'].filter((p) => (settings.channels[p] || '').trim()).length;
  }

  function updateEmpty() {
    body.classList.toggle('empty', chat.childElementCount === 0);
  }

  function removeNode(node, animate = true) {
    if (!node || !node.isConnected) return;
    clearTimeout(fadeTimers.get(node));
    fadeTimers.delete(node);
    if (!animate) {
      node.remove();
      updateEmpty();
      return;
    }
    node.classList.add('fading');
    setTimeout(() => {
      node.remove();
      updateEmpty();
    }, 820);
  }

  function trim() {
    const max = Math.max(1, Number(settings.messages.maxMessages) || 25);
    const newestTop = settings.appearance.newestOnTop;
    while (chat.childElementCount > max) {
      removeNode(newestTop ? chat.lastElementChild : chat.firstElementChild, false);
    }
    // Also drop messages that scrolled out of view (they are masked anyway).
    const box = chat.getBoundingClientRect();
    if (!newestTop) {
      while (chat.childElementCount > 1 && chat.firstElementChild.getBoundingClientRect().bottom < box.top) {
        removeNode(chat.firstElementChild, false);
      }
    } else {
      while (chat.childElementCount > 1 && chat.lastElementChild.getBoundingClientRect().top > box.bottom) {
        removeNode(chat.lastElementChild, false);
      }
    }
  }

  function scheduleFade(node) {
    const sec = Number(settings.messages.lifetimeSec) || 0;
    if (sec <= 0) return;
    fadeTimers.set(
      node,
      setTimeout(() => removeNode(node), sec * 1000)
    );
  }

  function addMessage(msg) {
    if (!settings) return;
    const node = renderMessage(msg, settings, { activePlatforms: activePlatforms() });
    if (!node) return;
    clearGhosts();
    if (settings.appearance.newestOnTop) chat.prepend(node);
    else chat.append(node);
    scheduleFade(node);
    trim();
    updateEmpty();
    wake();
  }

  function applySettings(s) {
    const prev = settings;
    settings = s;
    applyTheme(chat, s);
    document.getElementById('frame').style.opacity = String(Math.max(0.1, Math.min(1, Number(s.appearance.windowOpacity) || 1)));
    body.classList.toggle('newest-top', !!s.appearance.newestOnTop);
    const idleOpacity = Math.max(0, Math.min(0.9, Number(s.overlay.idleOpacity) || 0));
    document.documentElement.style.setProperty('--idle-opacity', String(idleOpacity));
    if (!prev || prev.overlay.idleHideSec !== s.overlay.idleHideSec) wake();
    if (prev && prev.appearance.newestOnTop !== s.appearance.newestOnTop) {
      // reverse current order so the newest message stays on the right side
      Array.from(chat.children).reverse().forEach((n) => chat.append(n));
    }
    if (editing) {
      clearGhosts();
      showGhosts();
      updateQuickValues();
    }
    if (prev && (prev.messages.lifetimeSec !== s.messages.lifetimeSec)) {
      for (const n of chat.children) {
        clearTimeout(fadeTimers.get(n));
        scheduleFade(n);
      }
    }
  }

  // ---- quick edit mode
  const sizeLabel = document.getElementById('size-label');
  let editing = false;

  function showGhosts() {
    if (!settings || chat.querySelector('.msg:not([data-ghost])')) return;
    for (const m of window.ChatRender.previewMessages()) {
      const node = renderMessage(m, settings, { activePlatforms: 3 });
      if (!node) continue;
      node.dataset.ghost = '1';
      chat.append(node);
    }
  }
  function clearGhosts() {
    for (const n of chat.querySelectorAll('[data-ghost]')) n.remove();
  }

  function updateQuickValues() {
    if (!settings) return;
    document.getElementById('font-val').textContent = settings.appearance.fontSize;
    document.getElementById('bg-val').textContent = `${Math.round(settings.appearance.bubbleOpacity * 100)}%`;
  }

  function showSize(b) {
    if (b) sizeLabel.textContent = `${b.width} × ${b.height}`;
  }

  function setEdit(on) {
    editing = !!on;
    body.classList.toggle('edit', editing);
    if (editing) {
      showGhosts();
      api.getOverlaySize().then(showSize);
      window.focus();
    } else {
      clearGhosts();
    }
    if (settings) wake();
    updateQuickValues();
    updateEmpty();
  }

  document.getElementById('done').addEventListener('click', () => api.toggleEdit());
  document.getElementById('panel-toggle').addEventListener('click', () => body.classList.toggle('panel-hidden'));

  const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
  function changeFont(delta) {
    const v = clamp(settings.appearance.fontSize + delta, 10, 40);
    api.setSettings({ appearance: { fontSize: v } });
  }
  function changeBg(delta) {
    const v = Math.round(clamp(settings.appearance.bubbleOpacity + delta, 0, 1) * 100) / 100;
    api.setSettings({ appearance: { bubbleOpacity: v } });
  }

  for (const b of document.querySelectorAll('[data-size]')) {
    b.addEventListener('click', () => {
      const [w, h] = b.dataset.size.split('x').map(Number);
      api.setOverlaySize({ width: w, height: h });
    });
  }
  for (const b of document.querySelectorAll('[data-grow]')) {
    b.addEventListener('click', () => {
      const d = Number(b.dataset.grow);
      api.nudgeOverlay({ dw: d, dh: d });
    });
  }
  for (const b of document.querySelectorAll('[data-snap]')) {
    b.addEventListener('click', () => {
      api.snapOverlay(b.dataset.snap);
      const align = b.dataset.snap.endsWith('right') ? 'right' : 'left';
      if (settings.appearance.align !== align) api.setSettings({ appearance: { align } });
    });
  }
  for (const b of document.querySelectorAll('[data-font]')) b.addEventListener('click', () => changeFont(Number(b.dataset.font)));
  for (const b of document.querySelectorAll('[data-bg]')) b.addEventListener('click', () => changeBg(Number(b.dataset.bg)));

  // Native move and resize (Tauri): drag from anywhere, resize from edges/corners.
  const EDGE_DIR = {
    n: 'North', s: 'South', e: 'East', w: 'West',
    ne: 'NorthEast', nw: 'NorthWest', se: 'SouthEast', sw: 'SouthWest'
  };
  for (const h of document.querySelectorAll('.handle')) {
    h.addEventListener('mousedown', (e) => {
      if (!editing || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      api.startResize(EDGE_DIR[h.dataset.edge]);
    });
  }
  document.getElementById('frame').addEventListener('mousedown', (e) => {
    if (!editing || e.button !== 0) return;
    if (e.target.closest('button, .handle, #quick-panel')) return;
    e.preventDefault();
    api.startDrag();
  });

  // Keyboard shortcuts while editing
  window.addEventListener('keydown', (e) => {
    if (!editing) return;
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (arrows[e.key]) {
      e.preventDefault();
      const [ax, ay] = arrows[e.key];
      const step = e.shiftKey ? 1 : 10;
      if (e.ctrlKey || e.metaKey) api.nudgeOverlay({ dw: ax * step, dh: ay * step });
      else api.nudgeOverlay({ dx: ax * step, dy: ay * step });
    } else if (e.key === '+' || e.key === '=') {
      changeFont(1);
    } else if (e.key === '-' || e.key === '_') {
      changeFont(-1);
    } else if (e.key === 'Enter' || e.key === 'Escape') {
      api.toggleEdit();
    }
  });

  api.onBounds(showSize);

  // ---- short notice when a newer version exists (shown once per version)
  const notice = document.getElementById('notice');
  api.onUpdate?.((u) => {
    if (!u || !notice) return;
    notice.textContent = `Chat na Tela ${u.version} disponível. Baixe em Configurações.`;
    body.classList.add('has-notice');
    wake();
    setTimeout(() => body.classList.remove('has-notice'), 12000);
  });

  // ---- wiring
  api.onSettings(applySettings);
  api.onMessage(addMessage);
  api.onEditMode(setEdit);
  api.onDelete((d) => {
    for (const n of Array.from(chat.children)) {
      if (n.dataset.platform !== d.platform) continue;
      if ((d.id && n.dataset.id === d.id) || (d.user && n.dataset.user === d.user)) removeNode(n);
    }
  });
  api.onClear((d) => {
    for (const n of Array.from(chat.children)) {
      if (d && d.samplesOnly && !n.dataset.sample) continue;
      if (d && d.platform && n.dataset.platform !== d.platform) continue;
      removeNode(n, false);
    }
  });

  Promise.all([api.getSettings(), api.getEditMode()]).then(([s, edit]) => {
    applySettings(s);
    setEdit(edit);
    updateEmpty();
    window.CNT?.controller?.boot();
  });
})();
