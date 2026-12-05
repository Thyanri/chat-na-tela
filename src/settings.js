(function () {
  'use strict';

  const api = window.lchat;
  const { renderMessage, applyTheme, PLATFORM } = window.ChatRender;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  let settings = null;
  let editMode = false;
  const statuses = {};

  // ------------------------------------------------------------ helpers
  const getPath = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  function patchFor(path, value) {
    const keys = path.split('.');
    const root = {};
    let cur = root;
    keys.forEach((k, i) => {
      if (i === keys.length - 1) cur[k] = value;
      else cur = cur[k] = {};
    });
    return root;
  }
  const pretty = (a) =>
    String(a || '')
      .replace('CommandOrControl', api.platform === 'darwin' ? 'Cmd' : 'Ctrl')
      .replace(/\+/g, ' + ');

  // ------------------------------------------------------------ preview
  function renderPreview() {
    const box = $('#preview-chat');
    applyTheme(box, settings);
    box.replaceChildren();
    const active = Math.max(2, ['twitch', 'youtube', 'kick', 'tiktok'].filter((p) => settings.channels[p]).length);
    window.ChatRender.previewMessages().forEach((msg) => {
      const node = renderMessage(msg, settings, { activePlatforms: active });
      if (node) box.appendChild(node);
    });
    if (settings.appearance.newestOnTop) Array.from(box.children).reverse().forEach((n) => box.append(n));
  }

  // ------------------------------------------------------------ fonts
  const DEFAULT_FONT = 'Segoe UI, Inter, system-ui, sans-serif';
  let installedFonts = [];

  function fillFontSelect(sel, current, withSame) {
    const { GOOGLE_FONTS, WINDOWS_FONTS, fontStack } = window.ChatRender;
    sel.replaceChildren();
    const opt = (value, text, family) => {
      const o = document.createElement('option');
      o.value = value;
      o.textContent = text;
      if (family) o.style.fontFamily = family;
      return o;
    };
    const group = (label, names) => {
      if (!names.length) return;
      const g = document.createElement('optgroup');
      g.label = label;
      for (const n of names) g.appendChild(opt(fontStack(n), n, fontStack(n)));
      sel.appendChild(g);
    };
    if (withSame) sel.appendChild(opt('', 'Igual à do texto'));
    else sel.appendChild(opt(DEFAULT_FONT, 'Padrão (Segoe UI)'));
    group('Do Windows', WINDOWS_FONTS);
    group('Google Fonts', GOOGLE_FONTS);
    const known = new Set([...WINDOWS_FONTS, ...GOOGLE_FONTS].map((n) => n.toLowerCase()));
    group('Instaladas no seu PC', installedFonts.filter((n) => !known.has(n.toLowerCase())));
    // keep a value saved by an older version or a font that was uninstalled
    if (current && !Array.from(sel.options).some((o) => o.value === current)) {
      sel.appendChild(opt(current, current.split(',')[0].replace(/'/g, '')));
    }
    sel.value = current ?? '';
  }

  function renderFontSelects() {
    if (!settings) return;
    fillFontSelect($('#font-select'), settings.appearance.fontFamily, false);
    fillFontSelect($('#name-font-select'), settings.appearance.nameFont, true);
  }
  Promise.resolve(api.listFonts ? api.listFonts() : [])
    .then((list) => {
      installedFonts = Array.isArray(list) ? list : [];
      renderFontSelects();
    })
    .catch(() => {});

  // ------------------------------------------------------------ binding
  const pending = new Map();
  function commit(path, value, debounce) {
    clearTimeout(pending.get(path));
    const run = () => {
      pending.delete(path);
      api.setSettings(patchFor(path, value));
    };
    if (debounce) pending.set(path, setTimeout(run, 600));
    else run();
  }

  function readControl(elm) {
    if (elm.type === 'checkbox') return elm.checked;
    if (elm.hasAttribute('data-num')) return Number(elm.value);
    return elm.value;
  }

  function writeControls() {
    for (const elm of $$('[data-key]')) {
      if (elm === document.activeElement && elm.type !== 'checkbox' && elm.type !== 'range') continue;
      const v = getPath(settings, elm.dataset.key);
      if (elm.type === 'checkbox') elm.checked = !!v;
      else if (elm.classList.contains('accel')) elm.value = pretty(v);
      else elm.value = v ?? '';
    }
    for (const out of $$('output[data-out]')) {
      const v = getPath(settings, out.dataset.out);
      if (out.hasAttribute('data-pct')) out.textContent = `${Math.round(v * 100)}%`;
      else if (out.hasAttribute('data-sec')) out.textContent = v ? `${v}s` : 'nunca';
      else if (out.hasAttribute('data-px')) out.textContent = `${v}px`;
      else out.textContent = v;
    }
    renderIcons();
    renderPreview();
    $('#visible-toggle').textContent = settings.overlay.visible ? 'Ocultar chat' : 'Mostrar chat';
  }

  for (const elm of $$('[data-key]')) {
    if (elm.classList.contains('accel')) continue;
    const evt = elm.type === 'checkbox' || elm.tagName === 'SELECT' || elm.type === 'color' ? 'change' : 'input';
    elm.addEventListener(evt, () => {
      const path = elm.dataset.key;
      let value = readControl(elm);
      if (elm.type === 'number') {
        value = Math.max(Number(elm.min) || 0, Math.min(Number(elm.max) || 1e9, value || 0));
      }
      // instant local feedback for the preview, then persist
      const local = JSON.parse(JSON.stringify(settings));
      const keys = path.split('.');
      keys.slice(0, -1).reduce((o, k) => o[k], local)[keys[keys.length - 1]] = value;
      settings = local;
      for (const twin of $$(`[data-key="${path}"]`)) if (twin !== elm) twin.value = value;
      const out = $(`output[data-out="${path}"]`);
      if (out) {
        if (out.hasAttribute('data-pct')) out.textContent = `${Math.round(value * 100)}%`;
        else if (out.hasAttribute('data-sec')) out.textContent = value ? `${value}s` : 'nunca';
        else if (out.hasAttribute('data-px')) out.textContent = `${value}px`;
        else out.textContent = value;
      }
      renderPreview();
      commit(path, value, elm.hasAttribute('data-debounce') || elm.type === 'range' || elm.type === 'number');
    });
    if (elm.hasAttribute('data-debounce')) {
      elm.addEventListener('blur', () => {
        if (pending.has(elm.dataset.key)) commit(elm.dataset.key, readControl(elm), false);
      });
    }
  }

  // ------------------------------------------------------------ icons
  function renderIcons() {
    for (const row of $$('.icon-row')) {
      const p = row.dataset.icon;
      const prev = $('.icon-preview', row);
      const custom = settings.icons.custom?.[p];
      prev.replaceChildren();
      if (custom) {
        const img = document.createElement('img');
        img.src = custom;
        img.alt = '';
        prev.appendChild(img);
        prev.style.background = 'transparent';
      } else {
        prev.textContent = PLATFORM[p].letter;
        prev.style.background = PLATFORM[p].bg;
        prev.style.color = PLATFORM[p].fg;
      }
    }
  }
  for (const b of $$('[data-pick]')) {
    b.addEventListener('click', async () => {
      const data = await api.pickImage();
      if (data) api.setSettings({ icons: { custom: { [b.dataset.pick]: data } } });
    });
  }
  for (const b of $$('[data-default]')) {
    b.addEventListener('click', () => api.setSettings({ icons: { custom: { [b.dataset.default]: null } } }));
  }

  // ------------------------------------------------------------ shortcuts recorder
  const KEYMAP = { ' ': 'Space', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Escape: 'Esc' };
  for (const input of $$('.accel')) {
    input.addEventListener('focus', () => {
      input.classList.add('recording');
      input.value = 'Aperte as teclas…';
    });
    input.addEventListener('blur', () => {
      input.classList.remove('recording');
      input.value = pretty(getPath(settings, input.dataset.key));
    });
    input.addEventListener('keydown', (e) => {
      e.preventDefault();
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
      if (e.key === 'Escape' && !e.ctrlKey && !e.altKey && !e.shiftKey) return input.blur();
      if (e.key === 'Backspace' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        commit(input.dataset.key, '', false);
        return input.blur();
      }
      const mods = [];
      if (e.ctrlKey || e.metaKey) mods.push('CommandOrControl');
      if (e.altKey) mods.push('Alt');
      if (e.shiftKey) mods.push('Shift');
      if (!mods.length) return; // require at least one modifier so we never steal plain game keys
      let key = KEYMAP[e.key] || (e.key.length === 1 ? e.key.toUpperCase() : e.key);
      if (/^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
      if (/^Digit\d$/.test(e.code)) key = e.code.slice(5);
      const accel = [...mods, key].join('+');
      settings.shortcuts[input.dataset.key.split('.')[1]] = accel;
      commit(input.dataset.key, accel, false);
      input.blur();
    });
  }
  api.onShortcutsFailed((failed) => {
    const w = $('#shortcut-warn');
    w.hidden = !failed.length;
    w.textContent = failed.length
      ? `Não deu para registrar: ${failed.map(pretty).join(', ')}. Outro programa já usa essa combinação.`
      : '';
  });

  // ------------------------------------------------------------ status
  const LABEL = { twitch: 'Twitch', youtube: 'YouTube', kick: 'Kick', tiktok: 'TikTok' };
  const STATE_TEXT = {
    connected: 'Conectado',
    connecting: 'Conectando…',
    waiting: 'Aguardando',
    error: 'Erro',
    idle: ''
  };
  function renderStatus() {
    const chips = $('#status-chips');
    chips.replaceChildren();
    for (const p of ['twitch', 'youtube', 'kick', 'tiktok']) {
      const st = statuses[p] || { state: 'idle' };
      const line = $(`[data-status="${p}"]`);
      line.className = `conn ${st.state}`;
      line.textContent = st.state === 'idle' ? '' : `${STATE_TEXT[st.state]}${st.detail ? ` • ${st.detail}` : ''}`;
      if (!settings?.channels[p] && st.state === 'idle') continue;
      const chip = document.createElement('span');
      chip.className = `chip ${st.state}`;
      chip.textContent = LABEL[p];
      chip.title = line.textContent;
      chips.appendChild(chip);
    }
  }
  api.onStatus((st) => {
    statuses[st.platform] = st;
    renderStatus();
  });

  // ------------------------------------------------------------ buttons
  $('#edit-toggle').addEventListener('click', () => api.toggleEdit());
  api.onEditMode((on) => {
    editMode = on;
    $('#edit-toggle').textContent = on ? 'Sair do modo edição' : 'Modo edição rápida';
  });
  $('#visible-toggle').addEventListener('click', () => api.setVisible(!settings.overlay.visible));
  $('#reset-pos').addEventListener('click', () => api.resetPosition());
  $('#clear-chat').addEventListener('click', () => api.clearChat());
  $('#reconnect').addEventListener('click', () => api.reconnect());
  $('#reset').addEventListener('click', () => api.resetSettings());
  $('#done').addEventListener('click', () => {
    if (editMode) api.toggleEdit();
    for (const [path] of pending) {
      const elm = $(`[data-key="${path}"]`);
      if (elm) commit(path, readControl(elm), false);
    }
    api.closeSettings();
  });

  // ------------------------------------------------------------ size & position
  const winW = $('#win-w');
  const winH = $('#win-h');
  const displaySel = $('#display-select');
  function showBounds(b) {
    if (!b) return;
    if (document.activeElement !== winW) winW.value = b.width;
    if (document.activeElement !== winH) winH.value = b.height;
  }
  let sizeTimer = null;
  for (const inp of [winW, winH]) {
    inp.addEventListener('input', () => {
      clearTimeout(sizeTimer);
      sizeTimer = setTimeout(() => {
        const w = Number(winW.value);
        const h = Number(winH.value);
        if (w >= 160 && h >= 100) api.setOverlaySize({ width: w, height: h });
      }, 350);
    });
  }
  for (const b of $$('[data-size]')) {
    b.addEventListener('click', () => {
      const [w, h] = b.dataset.size.split('x').map(Number);
      api.setOverlaySize({ width: w, height: h });
    });
  }
  async function loadDisplays() {
    const list = await api.getDisplays();
    displaySel.replaceChildren();
    for (const d of list) {
      const o = document.createElement('option');
      o.value = d.id;
      o.textContent = d.label;
      if (d.current) o.selected = true;
      displaySel.appendChild(o);
    }
    displaySel.closest('.setting').hidden = list.length < 2;
  }
  displaySel.addEventListener('change', () => api.snapOverlay('bottom-right', Number(displaySel.value)));
  for (const b of $$('[data-snap]')) {
    b.addEventListener('click', () => {
      const id = displaySel.value === '' ? undefined : Number(displaySel.value);
      api.snapOverlay(b.dataset.snap, id);
      // a chat glued to the right edge reads better aligned to the right
      if (b.dataset.snap.endsWith('right') && settings.appearance.align !== 'right') {
        api.setSettings({ appearance: { align: 'right' } });
      } else if (b.dataset.snap.endsWith('left') && settings.appearance.align !== 'left') {
        api.setSettings({ appearance: { align: 'left' } });
      }
    });
  }
  api.onBounds(showBounds);
  api.getOverlaySize().then(showBounds);
  loadDisplays();
  window.addEventListener('focus', loadDisplays);

  // ------------------------------------------------------------ diagnostics
  const logBox = $('#log');
  const logLines = [];
  api.onLog?.((line) => {
    if (logLines[logLines.length - 1] === line) return;
    logLines.push(line);
    if (logLines.length > 80) logLines.shift();
    logBox.textContent = logLines.join('\n');
    logBox.scrollTop = logBox.scrollHeight;
  });
  $('#quit').addEventListener('click', () => api.quit?.());

  // ------------------------------------------------------------ version and updates
  function showUpdate(u) {
    if (!u) return;
    $('#update-title').textContent = `Versão ${u.version} disponível`;
    $('#update-bar').hidden = false;
  }
  $('#update-download').addEventListener('click', () => api.openDownload?.());
  api.onUpdate?.(showUpdate);
  api.getVersion?.().then((v) => {
    if (!v) return;
    $('#app-version').textContent = ` Versão ${v}.`;
    showUpdate(window.CNT.Update?.savedUpdate(v));
  });

  // ------------------------------------------------------------ boot
  api.onSettings((s) => {
    settings = s;
    writeControls();
    renderStatus();
  });
  Promise.all([api.getSettings(), api.getStatus(), api.getEditMode()]).then(([s, st, edit]) => {
    settings = s;
    renderFontSelects();
    for (const x of st) statuses[x.platform] = x;
    editMode = edit;
    $('#edit-toggle').textContent = edit ? 'Sair do modo edição' : 'Modo edição rápida';
    writeControls();
    renderStatus();
  });
})();
