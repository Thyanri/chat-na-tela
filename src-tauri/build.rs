fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(&[
            "scraper_emit",
            "open_scraper",
            "close_scraper",
            "quit_app",
            "set_fullscreen_pin",
            "list_fonts",
        ])),
    )
    .expect("falha ao rodar o tauri-build");
}
