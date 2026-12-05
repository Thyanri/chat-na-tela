/* Runs inside the overlay window: connections, tray, global shortcuts and window control.
   Exposes window.lchat with the same API the overlay UI already uses. */
(function () {
  'use strict';

  const CNT = window.CNT;
  const host = CNT.host;
  const { Settings, Emitter } = CNT;
  const PLATFORMS = ['twitch', 'youtube', 'kick', 'tiktok'];
  const LABEL = { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick', tiktok: 'TikTok' };
  const BOUNDS_KEY = 'cnt.bounds.v2';

  const bus = new Emitter();
  const win = host.currentWindow();
  let settings = Settings.load();
  let editMode = false;
  let tray = null;
  let trayMenu = null;
  let sampleTimer = null;
  const connectors = {};
  const lastKey = {};
  const statuses = Object.fromEntries(PLATFORMS.map((p) => [p, { platform: p, state: 'idle', detail: '' }]));
  const emotes = new CNT.ThirdPartyEmotes((u, i) => host.fetch(u, i));
  const rooms = {};
  const logLines = [];

  function log(msg) {
    const line = `${new Date().toLocaleTimeString('pt-BR')} ${msg}`;
    logLines.push(line);
    if (logLines.length > 60) logLines.shift();
    host.emit('log', line);
    console.log('[cnt]', msg);
  }
  window.addEventListener('error', (e) => log(`erro: ${e.message}`));
  window.addEventListener('unhandledrejection', (e) => log(`erro: ${e.reason?.message || e.reason}`));

  // ------------------------------------------------------------------ window helpers
  async function safe(label, fn) {
    try {
      return await fn();
    } catch (err) {
      log(`${label}: ${err?.message || err}`);
      return null;
    }
  }

  async function logicalBounds() {
    if (!win) return { x: 0, y: 0, width: 400, height: 520 };
    const [pos, size, sf] = await Promise.all([win.outerPosition(), win.innerSize(), win.scaleFactor()]);
    return {
      x: Math.round(pos.x / sf),
      y: Math.round(pos.y / sf),
      width: Math.round(size.width / sf),
      height: Math.round(size.height / sf),
      px: pos.x,
      py: pos.y,
      pw: size.width,
      ph: size.height,
      sf
    };
  }

  async function broadcastBounds() {
    const b = await safe('bounds', logicalBounds);
    if (b) {
      bus.emit('bounds', b);
      host.emit('bounds', b);
    }
  }

  async function saveBounds() {
    const b = await safe('bounds', logicalBounds);
    if (b) localStorage.setItem(BOUNDS_KEY, JSON.stringify({ x: b.px, y: b.py, width: b.width, height: b.height }));
  }

  async function restoreBounds() {
    if (!win) return;
    let saved = null;
    try {
      saved = JSON.parse(localStorage.getItem(BOUNDS_KEY) || 'null');
    } catch (_) {}
    const mons = await host.monitors();
    if (saved && mons.some((m) => insideMonitor(saved, m))) {
      await safe('size', () => win.setSize(new host.LogicalSize(saved.width, saved.height)));
      await safe('pos', () => win.setPosition(new host.PhysicalPosition(saved.x, saved.y)));
    } else {
      await snap('bottom-right');
    }
  }

  function insideMonitor(b, m) {
    return b.x >= m.position.x - 50 && b.x < m.position.x + m.size.width - 60 && b.y >= m.position.y - 20 && b.y < m.position.y + m.size.height - 60;
  }

  async function monitorFor(index) {
    const mons = await host.monitors();
    if (Number.isInteger(index) && mons[index]) return mons[index];
    return (await host.currentMonitor()) || mons[0] || null;
  }

  async function snap(preset, displayIndex) {
    if (!win) return;
    const m = await monitorFor(displayIndex);
    const wa = host.workArea(m);
    if (!wa) return;
    const sf = m.scaleFactor || 1;
    const b = await logicalBounds();
    const M = Math.round(16 * sf);
    const w = Math.min(Math.round(b.width * sf), wa.width - 2 * M);
    const h = Math.min(Math.round(b.height * sf), wa.height - 2 * M);
    const fullH = wa.height - 2 * M;
    const P = {
      'side-right': [wa.x + wa.width - w - M, wa.y + M, w, fullH],
      'side-left': [wa.x + M, wa.y + M, w, fullH],
      'bottom-right': [wa.x + wa.width - w - M, wa.y + wa.height - h - M, w, h],
      'top-right': [wa.x + wa.width - w - M, wa.y + M, w, h],
      'bottom-left': [wa.x + M, wa.y + wa.height - h - M, w, h],
      'top-left': [wa.x + M, wa.y + M, w, h]
    }[preset];
    if (!P) return;
    await safe('snap', () => win.setSize(new host.PhysicalSize(P[2], P[3])));
    await safe('snap', () => win.setPosition(new host.PhysicalPosition(P[0], P[1])));
    if (!settings.overlay.visible) setVisible(true);
    await saveBounds();
    broadcastBounds();
  }

  async function setSize(width, height) {
    if (!win) return;
    const b = await logicalBounds();
    const m = await host.currentMonitor();
    const wa = host.workArea(m);
    const sf = b.sf;
    const w = Math.max(220, Math.round(width ?? b.width));
    const h = Math.max(140, Math.round(height ?? b.height));
    let x = b.px;
    let y = b.py;
    if (wa) {
      // keep the window glued to the side of the screen it is on
      if (b.px + b.pw / 2 > wa.x + wa.width / 2) x = b.px + b.pw - Math.round(w * sf);
      if (b.py + b.ph / 2 > wa.y + wa.height / 2) y = b.py + b.ph - Math.round(h * sf);
      x = Math.max(wa.x, Math.min(x, wa.x + wa.width - Math.round(w * sf)));
      y = Math.max(wa.y, Math.min(y, wa.y + wa.height - Math.round(h * sf)));
    }
    await safe('size', () => win.setSize(new host.LogicalSize(w, h)));
    await safe('pos', () => win.setPosition(new host.PhysicalPosition(x, y)));
    await saveBounds();
    broadcastBounds();
  }

  async function nudge({ dx = 0, dy = 0, dw = 0, dh = 0 } = {}) {
    if (!win) return;
    const b = await logicalBounds();
    if (dw || dh) {
      await safe('size', () => win.setSize(new host.LogicalSize(Math.max(220, b.width + dw), Math.max(140, b.height + dh))));
    }
    if (dx || dy) {
      await safe('pos', () => win.setPosition(new host.PhysicalPosition(b.px + Math.round(dx * b.sf), b.py + Math.round(dy * b.sf))));
    }
    await saveBounds();
    broadcastBounds();
  }

  // Glue to screen edges after the user drops the window near one.
  let magnetTimer = null;
  async function magnetize() {
    if (!editMode || !win) return;
    const b = await logicalBounds();
    const wa = host.workArea(await host.currentMonitor());
    if (!wa) return;
    const SNAP = Math.round(40 * b.sf);
    const M = Math.round(16 * b.sf);
    let { px: x, py: y } = b;
    if (Math.abs(b.px - wa.x) < SNAP) x = wa.x + M;
    if (Math.abs(wa.x + wa.width - (b.px + b.pw)) < SNAP) x = wa.x + wa.width - b.pw - M;
    if (Math.abs(b.py - wa.y) < SNAP) y = wa.y + M;
    if (Math.abs(wa.y + wa.height - (b.py + b.ph)) < SNAP) y = wa.y + wa.height - b.ph - M;
    if (x !== b.px || y !== b.py) await safe('magnet', () => win.setPosition(new host.PhysicalPosition(x, y)));
  }

  async function setEdit(on) {
    editMode = !!on;
    if (editMode && !settings.overlay.visible) await setVisible(true);
    if (win) {
      await safe('cursor', () => win.setIgnoreCursorEvents(!editMode));
      if (editMode) await safe('focus', () => win.setFocus());
    }
    bus.emit('edit-mode', editMode);
    host.emit('edit-mode', editMode);
  }

  async function setVisible(v) {
    if (!v && editMode) await setEdit(false);
    if (win) await safe('visible', () => (v ? win.show() : win.hide()));
    if (settings.overlay.visible !== !!v) Settings.patch({ overlay: { visible: !!v } });
  }

  async function showSettings() {
    const w = await host.windowByLabel('settings');
    if (!w) return;
    await safe('settings', () => w.show());
    await safe('settings', () => w.unminimize());
    await safe('settings', () => w.setFocus());
  }

  // ------------------------------------------------------------------ connections
  function onMessage(msg) {
    if (msg.platform === 'twitch' && msg.kind === 'cheer') {
      msg.segments = CNT.applyCheermotes(msg.segments);
    }
    msg.segments = emotes.apply(msg.segments, msg.platform, rooms[msg.platform]);
    bus.emit('message', msg);
  }

  function makeConnector(platform, value) {
    switch (platform) {
      case 'twitch':
        return new CNT.TwitchChat(value);
      case 'youtube':
        return new CNT.YouTubeChat(value, (u, i) => host.fetch(u, i));
      case 'kick':
        return new CNT.KickChat(value);
      case 'tiktok':
        return new CNT.TikTokChat(value);
      default:
        return null;
    }
  }

  function syncConnectors(force = false) {
    for (const p of PLATFORMS) {
      const value = (settings.channels[p] || '').trim();
      if (!force && lastKey[p] === value) continue;
      lastKey[p] = value;
      const old = connectors[p];
      if (old) {
        old.removeAllListeners();
        old.stop();
      }
      connectors[p] = null;
      delete rooms[p];
      statuses[p] = { platform: p, state: 'idle', detail: '' };
      host.emit('status', statuses[p]);
      if (!value) continue;
      const c = makeConnector(p, value);
      c.on('message', onMessage);
      c.on('delete', (d) => bus.emit('delete', d));
      c.on('clear', (d) => bus.emit('clear', d));
      c.on('status', (st) => {
        statuses[st.platform] = st;
        host.emit('status', st);
        if (st.state === 'error') log(`${LABEL[st.platform]}: ${st.detail}`);
        updateTray();
      });
      c.on('room', ({ platform, roomId }) => {
        rooms[platform] = roomId;
        emotes.loadChannel(platform, roomId);
      });
      connectors[p] = c;
      Promise.resolve(c.start()).catch((err) => log(`${LABEL[p]}: ${err?.message || err}`));
    }
    updateTray();
  }

  function syncSamples() {
    if (settings.sampleMessages && !sampleTimer) {
      for (const m of CNT.sampleBatch(3)) bus.emit('message', m);
      sampleTimer = setInterval(() => bus.emit('message', CNT.nextSample()), 2200);
    } else if (!settings.sampleMessages && sampleTimer) {
      clearInterval(sampleTimer);
      sampleTimer = null;
      bus.emit('clear', { samplesOnly: true });
    }
  }

  // ------------------------------------------------------------------ tray & shortcuts
  function statusLine() {
    const icon = { connected: '●', connecting: '◌', waiting: '◌', error: '✕', idle: '○' };
    return PLATFORMS.filter((p) => settings.channels[p])
      .map((p) => `${icon[statuses[p].state] || '○'} ${LABEL[p]}`)
      .join('  ');
  }

  function updateTray() {
    if (!tray) return;
    const line = statusLine();
    const extra = update ? `\nVersão ${update.version} disponível` : '';
    tray.setTooltip(`Chat na Tela${line ? '\n' + line : ''}${extra}`).catch(() => {});
  }

  async function setupTray() {
    if (!host.tray || !host.menu) return;
    const { Menu } = host.menu;
    const menu = await Menu.new({
      items: [
        { id: 'settings', text: 'Configurações', action: () => showSettings() },
        { id: 'edit', text: 'Modo edição (mover e tamanho)', action: () => setEdit(!editMode) },
        { id: 'toggle', text: 'Mostrar / ocultar o chat', action: () => setVisible(!settings.overlay.visible) },
        { id: 'clear', text: 'Limpar mensagens', action: () => bus.emit('clear', {}) },
        { id: 'corner', text: 'Voltar pro canto padrão', action: () => snap('bottom-right') },
        { item: 'Separator' },
        { id: 'quit', text: 'Sair', action: () => host.invoke('quit_app').catch(() => {}) }
      ]
    });
    trayMenu = menu;
    const icon = host.app ? await host.app.defaultWindowIcon() : null;
    tray = await host.tray.TrayIcon.new({
      id: 'chat-na-tela',
      icon,
      menu,
      tooltip: 'Chat na Tela',
      menuOnLeftClick: false,
      showMenuOnLeftClick: false,
      action: (e) => {
        if (e.type === 'DoubleClick') setEdit(!editMode);
        else if (e.type === 'Click' && e.button === 'Left' && e.buttonState === 'Up') showSettings();
      }
    });
  }

  async function registerShortcuts() {
    const gs = host.globalShortcut;
    await safe('atalhos', () => gs.unregisterAll());
    const failed = [];
    const map = [
      [settings.shortcuts.edit, () => setEdit(!editMode), 'Modo edição'],
      [settings.shortcuts.toggle, () => setVisible(!settings.overlay.visible), 'Mostrar/ocultar'],
      [settings.shortcuts.settings, () => showSettings(), 'Configurações'],
      [settings.shortcuts.clear, () => bus.emit('clear', {}), 'Limpar']
    ];
    for (const [accel, fn, name] of map) {
      if (!accel) continue;
      try {
        await gs.register(accel, (ev) => {
          if (!ev || ev.state === undefined || ev.state === 'Pressed') fn();
        });
      } catch (err) {
        failed.push(`${name} (${accel})`);
      }
    }
    host.emit('shortcuts-failed', failed);
  }

  // ------------------------------------------------------------------ settings changes
  let applied = null;
  async function applySettings(next) {
    const prev = applied;
    settings = next;
    applied = next;
    if (!prev || prev.overlay.hideFromCapture !== next.overlay.hideFromCapture) {
      if (win) await safe('captura', () => win.setContentProtected(!!next.overlay.hideFromCapture));
    }
    if (prev && JSON.stringify(prev.shortcuts) !== JSON.stringify(next.shortcuts)) registerShortcuts();
    if (!prev || prev.sampleMessages !== next.sampleMessages) syncSamples();
    if (!prev || prev.overlay.pinOnTop !== next.overlay.pinOnTop) {
      host.invoke('set_fullscreen_pin', { enabled: !!next.overlay.pinOnTop }).catch(() => {});
      if (prev) log(next.overlay.pinOnTop ? 'Modo tela cheia ligado' : 'Modo tela cheia desligado');
    }
    if (next.messages.thirdPartyEmotes) emotes.loadGlobal();
    if (prev && prev.overlay.visible !== next.overlay.visible && win) {
      await safe('visible', () => (next.overlay.visible ? win.show() : win.hide()));
    }
    syncConnectors(!prev);
    bus.emit('settings', next);
  }

  // ------------------------------------------------------------------ commands from the settings window
  function wireCommands() {
    host.listen('cmd', (c) => {
      if (!c) return;
      switch (c.type) {
        case 'toggleEdit':
          return setEdit(!editMode);
        case 'setVisible':
          return setVisible(!!c.value);
        case 'clear':
          return bus.emit('clear', {});
        case 'resetPosition':
          return snap('bottom-right');
        case 'setSize':
          return setSize(c.width, c.height);
        case 'snap':
          return snap(c.preset, c.display);
        case 'reconnect':
          return syncConnectors(true);
        case 'openDownload':
          return openDownloadPage();
        case 'quit':
          return host.invoke('quit_app').catch(() => {});
        default:
          return null;
      }
    });
    host.listen('status:request', () => {
      for (const p of PLATFORMS) host.emit('status', statuses[p]);
      host.emit('edit-mode', editMode);
      if (update) host.emit('update', update);
      broadcastBounds();
      for (const l of logLines) host.emit('log', l);
    });
  }

  // ------------------------------------------------------------------ new version check
  let update = null;
  async function appVersion() {
    try {
      return host.app ? await host.app.getVersion() : '';
    } catch (_) {
      return '';
    }
  }

  async function checkUpdates() {
    if (settings.overlay.checkUpdates === false) return;
    const current = await appVersion();
    if (!current) return;
    const found = await safe('versão nova', () => CNT.Update.checkForUpdate((u, i) => host.fetch(u, i), current));
    if (!found) return;
    const seenBefore = CNT.Update.savedUpdate(current);
    CNT.Update.saveUpdate(found);
    update = found;
    log(`Versão ${found.version} disponível`);
    host.emit('update', found);
    if (!seenBefore || seenBefore.version !== found.version) bus.emit('update', found);
    if (trayMenu) {
      await safe('bandeja', () =>
        trayMenu.insert({ id: 'update', text: `Baixar a versão ${found.version}`, action: () => openDownloadPage() }, 0)
      );
    }
    updateTray();
  }

  function openDownloadPage() {
    host.invoke('open_download_page').catch((e) => log(`download: ${e?.message || e}`));
  }

  // ------------------------------------------------------------------ public API used by overlay.js
  window.lchat = {
    platform: 'win32',
    getSettings: async () => Settings.load(),
    setSettings: async (patch) => Settings.patch(patch),
    resetSettings: async () => Settings.reset(),
    getStatus: async () => Object.values(statuses),
    getEditMode: async () => editMode,
    getOverlaySize: () => logicalBounds(),
    toggleEdit: () => setEdit(!editMode),
    setVisible: (v) => setVisible(v),
    clearChat: () => bus.emit('clear', {}),
    resetPosition: () => snap('bottom-right'),
    setOverlaySize: (s) => setSize(s.width, s.height),
    nudgeOverlay: (d) => nudge(d),
    snapOverlay: (preset, display) => snap(preset, display),
    startDrag: () => win && safe('drag', () => win.startDragging()),
    startResize: (dir) => win && safe('resize', () => win.startResizeDragging(dir)),
    openSettings: () => showSettings(),
    reconnect: () => syncConnectors(true),
    onSettings: (cb) => bus.on('settings', cb),
    onMessage: (cb) => bus.on('message', cb),
    onDelete: (cb) => bus.on('delete', cb),
    onClear: (cb) => bus.on('clear', cb),
    onStatus: () => () => {},
    onEditMode: (cb) => bus.on('edit-mode', cb),
    onBounds: (cb) => bus.on('bounds', cb),
    onShortcutsFailed: () => () => {},
    onUpdate: (cb) => bus.on('update', cb)
  };

  // ------------------------------------------------------------------ boot
  async function boot() {
    Settings.wireHost();
    Settings.onChange((s) => applySettings(s));
    wireCommands();
    if (win) {
      await safe('cursor', () => win.setIgnoreCursorEvents(true));
      await safe('topo', () => win.setAlwaysOnTop(true));
      await restoreBounds();
      let saveTimer = null;
      const moved = () => {
        clearTimeout(saveTimer);
        saveTimer = setTimeout(saveBounds, 400);
        clearTimeout(magnetTimer);
        magnetTimer = setTimeout(magnetize, 450);
        broadcastBounds();
      };
      win.onMoved(moved).catch(() => {});
      win.onResized(moved).catch(() => {});
      // Games sometimes take the top-most slot: quietly reclaim it.
      setInterval(() => {
        if (!editMode && settings.overlay.visible) win.setAlwaysOnTop(true).catch(() => {});
      }, 5000);
    }
    await applySettings(Settings.load());
    if (!settings.overlay.visible && win) await safe('visible', () => win.hide());
    await safe('bandeja', setupTray);
    await registerShortcuts();
    updateTray();
    log('Chat na Tela iniciado');
    if (PLATFORMS.every((p) => !settings.channels[p])) showSettings();
    setTimeout(checkUpdates, 8000);
  }

  window.CNT.controller = { boot, log };
})();
