// Chat na Tela: quase tudo roda no frontend (src/). O Rust só cuida de:
// - abrir/fechar as janelas ocultas que leem o chat da Kick e do TikTok
// - repassar o que essas páginas leem para o overlay
// - fechar o app pela bandeja
// - listar as fontes instaladas no Windows
// - manter o chat por cima de jogos em tela cheia (opcional)
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

/// Ligado pelo usuário em "Ficar por cima de jogos em tela cheia".
static PIN_TOPMOST: AtomicBool = AtomicBool::new(false);

/// Chamado pelas páginas da Kick/TikTok (via script injetado) com cada mensagem lida.
#[tauri::command]
fn scraper_emit(app: AppHandle, payload: serde_json::Value) {
    let _ = app.emit_to("overlay", "scraped", payload);
}

fn host_allowed(host: &str) -> bool {
    host == "kick.com"
        || host.ends_with(".kick.com")
        || host == "tiktok.com"
        || host.ends_with(".tiktok.com")
}

/// Abre (ou reabre) uma janela fora da tela que carrega o chat da plataforma.
#[tauri::command]
async fn open_scraper(
    app: AppHandle,
    label: String,
    url: String,
    script: String,
) -> Result<(), String> {
    if !label.starts_with("scrape-") {
        return Err("nome de janela inválido".into());
    }
    let parsed = url.parse::<tauri::Url>().map_err(|e| e.to_string())?;
    if !host_allowed(parsed.host_str().unwrap_or("")) {
        return Err("site não permitido".into());
    }
    if let Some(old) = app.get_webview_window(&label) {
        let _ = old.destroy();
    }
    WebviewWindowBuilder::new(&app, label.as_str(), WebviewUrl::External(parsed))
        .title("Chat na Tela - conexão")
        .initialization_script(script.as_str())
        .inner_size(420.0, 720.0)
        .position(-32000.0, -32000.0)
        .skip_taskbar(true)
        .decorations(false)
        .focused(false)
        .build()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn close_scraper(app: AppHandle, label: String) {
    if let Some(w) = app.get_webview_window(&label) {
        let _ = w.destroy();
    }
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

/// Abre a página de downloads do GitHub no navegador padrão. O endereço é fixo.
#[tauri::command]
fn open_download_page() {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;
        let _ = std::process::Command::new("rundll32")
            .args([
                "url.dll,FileProtocolHandler",
                "https://github.com/Thyanri/chat-na-tela/releases/latest",
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
    }
}

/// Liga ou desliga o reforço de "sempre por cima".
#[tauri::command]
fn set_fullscreen_pin(app: AppHandle, enabled: bool) {
    PIN_TOPMOST.store(enabled, Ordering::Relaxed);
    #[cfg(windows)]
    {
        remember_overlay_hwnd(&app);
        if enabled {
            pin_overlay();
        }
    }
    #[cfg(not(windows))]
    let _ = app;
}

/// Tira o estilo do nome que o Windows guarda no registro:
/// "Segoe UI Semibold Italic (TrueType)" vira "Segoe UI".
fn font_family_from_registry_name(raw: &str) -> Vec<String> {
    let mut base = raw.to_string();
    if let Some(i) = base.find(" (") {
        base.truncate(i);
    }
    const STYLES: [&str; 22] = [
        "Regular", "Bold", "Italic", "Oblique", "Light", "Semilight", "SemiLight", "Semibold",
        "SemiBold", "Demibold", "Medium", "Black", "Heavy", "Thin", "ExtraLight", "UltraLight",
        "ExtraBold", "UltraBold", "Condensed", "SemiCondensed", "Narrow", "Book",
    ];
    let mut out = Vec::new();
    for part in base.split(" & ") {
        let mut words: Vec<&str> = part.split_whitespace().collect();
        while words.len() > 1 && STYLES.iter().any(|s| s.eq_ignore_ascii_case(words[words.len() - 1])) {
            words.pop();
        }
        let name = words.join(" ");
        if !name.is_empty() && !name.starts_with('@') {
            out.push(name);
        }
    }
    out
}

/// Lista as famílias de fonte instaladas (para todos os usuários e só para o usuário atual).
#[tauri::command]
fn list_fonts() -> Vec<String> {
    let mut names: Vec<String> = Vec::new();
    #[cfg(windows)]
    {
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
        use winreg::RegKey;
        const PATH: &str = "SOFTWARE\\Microsoft\\Windows NT\\CurrentVersion\\Fonts";
        for hive in [HKEY_LOCAL_MACHINE, HKEY_CURRENT_USER] {
            if let Ok(key) = RegKey::predef(hive).open_subkey(PATH) {
                for item in key.enum_values() {
                    if let Ok((name, _)) = item {
                        names.extend(font_family_from_registry_name(&name));
                    }
                }
            }
        }
    }
    names.sort_by_key(|n| n.to_lowercase());
    names.dedup_by(|a, b| a.eq_ignore_ascii_case(b));
    names
}

/// HWND do overlay (guardado como número para poder ser lido de qualquer thread).
#[cfg(windows)]
static OVERLAY_HWND: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);

#[cfg(windows)]
fn remember_overlay_hwnd(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("overlay") {
        if let Ok(h) = w.hwnd() {
            OVERLAY_HWND.store(h.0 as isize, Ordering::Relaxed);
        }
    }
}

/// Coloca o overlay no topo, sem pegar o foco do jogo.
#[cfg(windows)]
fn pin_overlay() {
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        SetWindowPos, HWND_TOPMOST, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE, SWP_NOMOVE,
        SWP_NOOWNERZORDER, SWP_NOSIZE,
    };
    let raw = OVERLAY_HWND.load(Ordering::Relaxed);
    if raw == 0 {
        return;
    }
    unsafe {
        SetWindowPos(
            raw as windows_sys::Win32::Foundation::HWND,
            HWND_TOPMOST,
            0,
            0,
            0,
            0,
            SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER | SWP_ASYNCWINDOWPOS,
        );
    }
}

/// Diz se alguma janela visível está por cima do overlay e cobrindo uma parte dele.
#[cfg(windows)]
fn overlay_is_covered() -> bool {
    use windows_sys::Win32::Foundation::RECT;
    use windows_sys::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DWMWA_CLOAKED};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetWindow, GetWindowRect, IsWindowVisible, GW_HWNDPREV,
    };
    let raw = OVERLAY_HWND.load(Ordering::Relaxed);
    if raw == 0 {
        return false;
    }
    let me = raw as windows_sys::Win32::Foundation::HWND;
    unsafe {
        if IsWindowVisible(me) == 0 {
            return false;
        }
        let mut mine: RECT = std::mem::zeroed();
        if GetWindowRect(me, &mut mine) == 0 {
            return false;
        }
        let mut above = GetWindow(me, GW_HWNDPREV);
        let mut guard = 0;
        while !above.is_null() && guard < 64 {
            guard += 1;
            // janelas "escondidas" pelo Windows (apps da loja suspensos etc.) não contam
            let mut cloaked: u32 = 0;
            let _ = DwmGetWindowAttribute(
                above,
                DWMWA_CLOAKED as u32,
                &mut cloaked as *mut u32 as *mut core::ffi::c_void,
                4,
            );
            if IsWindowVisible(above) != 0 && cloaked == 0 {
                let mut r: RECT = std::mem::zeroed();
                if GetWindowRect(above, &mut r) != 0
                    && r.left < mine.right
                    && r.right > mine.left
                    && r.top < mine.bottom
                    && r.bottom > mine.top
                {
                    return true;
                }
            }
            above = GetWindow(above, GW_HWNDPREV);
        }
    }
    false
}

/// Lembra onde o chat estava antes de um jogo mudar a resolução (ex.: CS2 em 4:3),
/// para devolver ao lugar quando a resolução voltar.
#[cfg(windows)]
struct Placement {
    last_good: Option<(windows_sys::Win32::Foundation::RECT, windows_sys::Win32::Foundation::RECT)>,
    moved_from: Option<windows_sys::Win32::Foundation::RECT>,
    moved_to: Option<windows_sys::Win32::Foundation::RECT>,
}

#[cfg(windows)]
fn same_rect(a: &windows_sys::Win32::Foundation::RECT, b: &windows_sys::Win32::Foundation::RECT) -> bool {
    a.left == b.left && a.top == b.top && a.right == b.right && a.bottom == b.bottom
}

/// Se a resolução mudou e o chat ficou (quase todo) fora da tela, leva ele para o
/// mesmo canto da tela nova. Quando a resolução volta, devolve ao lugar de antes.
#[cfg(windows)]
fn keep_on_screen(state: &mut Placement) {
    use windows_sys::Win32::Foundation::RECT;
    use windows_sys::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromRect, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
        MONITOR_DEFAULTTONULL,
    };
    use windows_sys::Win32::UI::Input::KeyboardAndMouse::{GetAsyncKeyState, VK_LBUTTON};
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetWindowRect, IsWindowVisible, SetWindowPos, SWP_ASYNCWINDOWPOS, SWP_NOACTIVATE,
        SWP_NOSIZE, SWP_NOZORDER,
    };
    let raw = OVERLAY_HWND.load(Ordering::Relaxed);
    if raw == 0 {
        return;
    }
    let me = raw as windows_sys::Win32::Foundation::HWND;
    unsafe {
        if IsWindowVisible(me) == 0 {
            return;
        }
        // não mexe enquanto a pessoa está arrastando o chat
        if (GetAsyncKeyState(VK_LBUTTON as i32) as u16 & 0x8000) != 0 {
            return;
        }
        let mut r: RECT = std::mem::zeroed();
        if GetWindowRect(me, &mut r) == 0 {
            return;
        }
        let mon = MonitorFromWindow(me, MONITOR_DEFAULTTONEAREST);
        let mut mi: MONITORINFO = std::mem::zeroed();
        mi.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
        if GetMonitorInfoW(mon, &mut mi) == 0 {
            return;
        }
        let m = mi.rcMonitor;
        let w = r.right - r.left;
        let h = r.bottom - r.top;
        if w <= 0 || h <= 0 {
            return;
        }
        let vis_w = (r.right.min(m.right) - r.left.max(m.left)).max(0) as i64;
        let vis_h = (r.bottom.min(m.bottom) - r.top.max(m.top)).max(0) as i64;
        let visible = (vis_w * vis_h) as f64 / ((w as i64 * h as i64) as f64);

        // a resolução voltou: devolve o chat ao lugar original
        if let (Some(from), Some(to)) = (state.moved_from, state.moved_to) {
            if !same_rect(&r, &to) {
                // a pessoa moveu o chat depois: respeita a escolha dela
                state.moved_from = None;
                state.moved_to = None;
            } else if !MonitorFromRect(&from, MONITOR_DEFAULTTONULL).is_null() {
                let fm = MonitorFromRect(&from, MONITOR_DEFAULTTONEAREST);
                let mut fi: MONITORINFO = std::mem::zeroed();
                fi.cbSize = std::mem::size_of::<MONITORINFO>() as u32;
                if GetMonitorInfoW(fm, &mut fi) != 0
                    && from.left >= fi.rcMonitor.left
                    && from.right <= fi.rcMonitor.right
                    && from.top >= fi.rcMonitor.top
                    && from.bottom <= fi.rcMonitor.bottom
                {
                    SetWindowPos(me, std::ptr::null_mut(), from.left, from.top, 0, 0,
                        SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS);
                    state.moved_from = None;
                    state.moved_to = None;
                }
                return;
            } else {
                return;
            }
        }

        if visible >= 0.6 {
            if state.moved_from.is_none() {
                state.last_good = Some((r, m));
            }
            return;
        }

        // ficou fora da tela: mesmo canto, mesma distância das bordas
        let (gap_l, gap_r, gap_t, gap_b) = match state.last_good {
            Some((g, gm)) => (g.left - gm.left, gm.right - g.right, g.top - gm.top, gm.bottom - g.bottom),
            None => (0, 0, 0, 0),
        };
        let mut x = if gap_r <= gap_l { m.right - gap_r.max(0) - w } else { m.left + gap_l.max(0) };
        let mut y = if gap_b <= gap_t { m.bottom - gap_b.max(0) - h } else { m.top + gap_t.max(0) };
        x = x.max(m.left).min((m.right - w).max(m.left));
        y = y.max(m.top).min((m.bottom - h).max(m.top));
        SetWindowPos(me, std::ptr::null_mut(), x, y, 0, 0,
            SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_ASYNCWINDOWPOS);
        state.moved_from = Some(r);
        state.moved_to = Some(RECT { left: x, top: y, right: x + w, bottom: y + h });
    }
}

/// Quando outra janela (o jogo) vira a janela ativa, o Windows avisa na hora.
#[cfg(windows)]
unsafe extern "system" fn on_foreground_change(
    _hook: windows_sys::Win32::UI::Accessibility::HWINEVENTHOOK,
    _event: u32,
    hwnd: windows_sys::Win32::Foundation::HWND,
    _id_object: i32,
    _id_child: i32,
    _thread: u32,
    _time: u32,
) {
    if PIN_TOPMOST.load(Ordering::Relaxed) && hwnd as isize != OVERLAY_HWND.load(Ordering::Relaxed) {
        pin_overlay();
    }
}

/// Mantém o overlay por cima de jogos em "tela cheia" (os que usam as otimizações
/// de tela cheia do Windows). Reage na hora quando o jogo ganha o foco e confere
/// a cada 100 ms se algo cobriu o chat; só age quando precisa.
/// Jogos em tela cheia exclusiva de verdade não deixam nenhuma janela por cima.
#[cfg(windows)]
fn start_topmost_pin(app: &AppHandle) {
    use windows_sys::Win32::UI::Accessibility::SetWinEventHook;
    use windows_sys::Win32::UI::WindowsAndMessaging::{EVENT_SYSTEM_FOREGROUND, WINEVENT_OUTOFCONTEXT};

    remember_overlay_hwnd(app);
    // roda na thread principal, que já tem o loop de mensagens que o Windows usa para avisar
    unsafe {
        SetWinEventHook(
            EVENT_SYSTEM_FOREGROUND,
            EVENT_SYSTEM_FOREGROUND,
            std::ptr::null_mut(),
            Some(on_foreground_change),
            0,
            0,
            WINEVENT_OUTOFCONTEXT,
        );
    }
    std::thread::spawn(|| {
        let mut placement = Placement { last_good: None, moved_from: None, moved_to: None };
        let mut tick: u32 = 0;
        loop {
            std::thread::sleep(std::time::Duration::from_millis(100));
            if PIN_TOPMOST.load(Ordering::Relaxed) && overlay_is_covered() {
                pin_overlay();
            }
            // a posição é conferida a cada 0,5 s (mudança de resolução não é tão rápida)
            tick = tick.wrapping_add(1);
            if tick % 5 == 0 {
                keep_on_screen(&mut placement);
            }
        }
    });
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(w) = app.get_webview_window("settings") {
                let _ = w.show();
                let _ = w.unminimize();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_http::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            scraper_emit,
            open_scraper,
            close_scraper,
            quit_app,
            set_fullscreen_pin,
            list_fonts,
            open_download_page
        ])
        .setup(|_app| {
            #[cfg(windows)]
            start_topmost_pin(_app.handle());
            Ok(())
        })
        .on_window_event(|window, event| {
            // Fechar a janela de configurações só esconde; o app segue na bandeja.
            if window.label() == "settings" {
                if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o Chat na Tela");
}
