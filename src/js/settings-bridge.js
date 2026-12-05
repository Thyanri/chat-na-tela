/* window.lchat for the settings window: talks to the overlay through Tauri events
   and reads/writes settings straight from localStorage. */
(function () {
  'use strict';
  const { host, Settings } = window.CNT;
  const cmd = (type, extra) => host.emit('cmd', { type, ...(extra || {}) });

  Settings.wireHost();

  window.lchat = {
    platform: 'win32',
    getSettings: async () => Settings.load(),
    setSettings: async (patch) => Settings.patch(patch),
    resetSettings: async () => Settings.reset(),
    getStatus: async () => {
      host.emit('status:request', null);
      return [];
    },
    getEditMode: async () => false,
    listFonts: () => host.invoke('list_fonts').catch(() => []),
    getOverlaySize: async () => null,
    getDisplays: async () => {
      const mons = await host.monitors();
      const cur = await host.currentMonitor();
      return mons.map((m, i) => ({
        id: i,
        label: `Monitor ${i + 1} (${m.size.width}x${m.size.height})`,
        current: !!cur && cur.name === m.name
      }));
    },
    pickImage: () =>
      new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'image/png,image/jpeg,image/gif,image/webp,image/svg+xml';
        input.onchange = () => {
          const f = input.files && input.files[0];
          if (!f) return resolve(null);
          if (f.size > 2 * 1024 * 1024) {
            alert('Imagem muito grande. Use uma de até 2 MB.');
            return resolve(null);
          }
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.onerror = () => resolve(null);
          r.readAsDataURL(f);
        };
        input.click();
      }),
    toggleEdit: () => cmd('toggleEdit'),
    setVisible: (v) => cmd('setVisible', { value: !!v }),
    clearChat: () => cmd('clear'),
    resetPosition: () => cmd('resetPosition'),
    setOverlaySize: (s) => cmd('setSize', { width: s.width, height: s.height }),
    snapOverlay: (preset, display) => cmd('snap', { preset, display: Number.isInteger(display) ? display : undefined }),
    openSettings: () => {},
    closeSettings: () => host.currentWindow()?.hide(),
    reconnect: () => cmd('reconnect'),
    quit: () => cmd('quit'),
    onSettings: (cb) => Settings.onChange(cb),
    onMessage: () => () => {},
    onDelete: () => () => {},
    onClear: () => () => {},
    onStatus: (cb) => {
      host.listen('status', cb);
    },
    onEditMode: (cb) => {
      host.listen('edit-mode', cb);
    },
    onBounds: (cb) => {
      host.listen('bounds', cb);
    },
    onShortcutsFailed: (cb) => {
      host.listen('shortcuts-failed', cb);
    },
    onLog: (cb) => {
      host.listen('log', cb);
    },
    onUpdate: (cb) => {
      host.listen('update', cb);
    },
    getVersion: async () => {
      try {
        return host.app ? await host.app.getVersion() : '';
      } catch (_) {
        return '';
      }
    },
    openDownload: () => host.invoke('open_download_page').catch(() => cmd('openDownload'))
  };

  // Ask the overlay for its current state whenever this window is shown again.
  window.addEventListener('focus', () => host.emit('status:request', null));
})();
