// Chat na Tela: quase tudo roda no frontend (src/). O Rust só cuida de:
// - abrir/fechar as janelas ocultas que leem o chat da Kick e do TikTok
// - repassar o que essas páginas leem para o overlay
// - fechar o app pela bandeja
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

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
            quit_app
        ])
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
