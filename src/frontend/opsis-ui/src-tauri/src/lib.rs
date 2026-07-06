use std::sync::Mutex;
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, WindowEvent,
};

struct AppState {
    minimise_to_tray: bool,
}

#[tauri::command]
fn set_minimise_to_tray(state: tauri::State<Mutex<AppState>>, enabled: bool) {
    eprintln!("[opsis] set_minimise_to_tray called with enabled={}", enabled);
    state.lock().unwrap().minimise_to_tray = enabled;
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .manage(Mutex::new(AppState { minimise_to_tray: false }))
        .invoke_handler(tauri::generate_handler![set_minimise_to_tray])
        .setup(|app| {
            let show = MenuItemBuilder::with_id("show", "Show Opsis").build(app)?;
            let quit = MenuItemBuilder::with_id("quit", "Quit").build(app)?;
            let menu = MenuBuilder::new(app).items(&[&show, &quit]).build()?;

            let img = image::load_from_memory(include_bytes!("../icons/32x32.png"))
                .expect("failed to decode tray icon");
            let rgba = img.to_rgba8();
            let (width, height) = (rgba.width(), rgba.height());
            let icon = tauri::image::Image::new_owned(rgba.into_raw(), width, height);

            TrayIconBuilder::new()
                .icon(icon)
                .tooltip("Opsis")
                .menu(&menu)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.show();
                            let _ = w.set_focus();
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                let state = window.state::<Mutex<AppState>>();
                let minimise = state.lock().unwrap().minimise_to_tray;
                eprintln!("[opsis] CloseRequested — minimise_to_tray={}", minimise);
                if minimise {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
