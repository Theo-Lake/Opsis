use std::{
    os::windows::process::CommandExt,
    path::PathBuf,
    process::Command,
    sync::Mutex,
};
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    Manager, RunEvent, WindowEvent,
};
use tauri_plugin_shell::{process::CommandChild, ShellExt};

struct AppState {
    minimise_to_tray: bool,
    scorer: Option<CommandChild>,
    backend: Option<CommandChild>,
}

// The release build has no console, so a plain spawn makes Windows allocate one.
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

// The PyInstaller --onefile scorer runs the real server as a child of its bootloader, so
// killing the sidecar process alone leaves the server running and its port bound.
fn kill_tree(child: CommandChild) {
    let killed = Command::new("taskkill")
        .args(["/F", "/T", "/PID", &child.pid().to_string()])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .is_ok_and(|status| status.success());
    if !killed {
        let _ = child.kill();
    }
}

impl AppState {
    fn stop_sidecars(&mut self) {
        if let Some(child) = self.backend.take() {
            kill_tree(child);
        }
        if let Some(child) = self.scorer.take() {
            kill_tree(child);
        }
    }
}

fn stop_sidecars(app: &tauri::AppHandle) {
    app.state::<Mutex<AppState>>()
        .lock()
        .unwrap()
        .stop_sidecars();
}

fn schtasks() -> Command {
    let mut command = Command::new("schtasks");
    command.creation_flags(CREATE_NO_WINDOW);
    command
}

fn opsis_data_dir() -> Result<PathBuf, String> {
    let local_app_data = std::env::var_os("LOCALAPPDATA")
        .ok_or_else(|| "LOCALAPPDATA is not set".to_string())?;
    let path = PathBuf::from(local_app_data).join("Opsis");
    std::fs::create_dir_all(&path)
        .map_err(|error| format!("failed to create {}: {error}", path.display()))?;
    Ok(path)
}

#[tauri::command]
fn set_minimise_to_tray(state: tauri::State<Mutex<AppState>>, enabled: bool) {
    state.lock().unwrap().minimise_to_tray = enabled;
}

#[tauri::command]
fn set_autostart(enabled: bool) -> Result<(), String> {
    let status = if enabled {
        let executable = std::env::current_exe()
            .map_err(|error| format!("failed to locate Opsis.exe: {error}"))?;
        // schtasks /Create defaults are hostile to a login app: no start on battery, kill on
        // AC unplug, a 72-hour run limit, and below-normal CPU priority. None of them can be
        // disabled from the CLI, so the task is registered from an explicit XML definition.
        let user = format!(
            "{}\\{}",
            std::env::var("USERDOMAIN").map_err(|_| "USERDOMAIN is not set".to_string())?,
            std::env::var("USERNAME").map_err(|_| "USERNAME is not set".to_string())?,
        );
        // schtasks /XML only accepts UTF-16; a UTF-8 file is rejected as "task XML is malformed".
        let xml = format!(
            r#"<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Triggers>
    <LogonTrigger><Enabled>true</Enabled></LogonTrigger>
  </Triggers>
  <Principals>
    <Principal id="Author">
      <UserId>{user}</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>HighestAvailable</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <ExecutionTimeLimit>PT0S</ExecutionTimeLimit>
    <Priority>5</Priority>
  </Settings>
  <Actions Context="Author">
    <Exec>
      <Command>"{}"</Command>
    </Exec>
  </Actions>
</Task>
"#,
            executable.display()
        );
        // UTF-16 little endian, BOM first - schtasks sniffs the BOM to pick the decoder.
        let mut encoded = vec![0xFF, 0xFE];
        for unit in xml.encode_utf16() {
            encoded.extend_from_slice(&unit.to_le_bytes());
        }
        let xml_path = std::env::temp_dir().join("opsis-autostart.xml");
        std::fs::write(&xml_path, &encoded)
            .map_err(|error| format!("failed to write task definition: {error}"))?;
        let status = schtasks()
            .args(["/Create", "/TN", "Opsis", "/XML"])
            .arg(&xml_path)
            .arg("/F")
            .status();
        let _ = std::fs::remove_file(&xml_path);
        status
    } else {
        schtasks()
            .args(["/Delete", "/TN", "Opsis", "/F"])
            .status()
    }
    .map_err(|error| format!("failed to run schtasks: {error}"))?;

    if status.success() {
        Ok(())
    } else {
        Err(format!("schtasks exited with {status}"))
    }
}

#[tauri::command]
fn is_autostart_enabled() -> bool {
    schtasks()
        .args(["/Query", "/TN", "Opsis"])
        .status()
        .is_ok_and(|status| status.success())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default()
        // This must be registered first so duplicate launches never reach sidecar setup.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.show();
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_notification::init())
        .manage(Mutex::new(AppState {
            minimise_to_tray: false,
            scorer: None,
            backend: None,
        }))
        .invoke_handler(tauri::generate_handler![
            set_minimise_to_tray,
            set_autostart,
            is_autostart_enabled
        ])
        .setup(|app| {
            let data_dir = opsis_data_dir()?;
            let data_dir_value = data_dir.to_string_lossy().into_owned();

            let (_, scorer) = app
                .shell()
                .sidecar("opsis-scorer")?
                .env("OPSIS_DATA_DIR", &data_dir_value)
                .current_dir(&data_dir)
                .spawn()?;
            let (_, backend) = match app
                .shell()
                .sidecar("opsis-backend")?
                .env("OPSIS_DATA_DIR", &data_dir_value)
                .current_dir(&data_dir)
                .spawn()
            {
                Ok(child) => child,
                Err(error) => {
                    kill_tree(scorer);
                    return Err(error.into());
                }
            };
            {
                let state = app.state::<Mutex<AppState>>();
                let mut state = state.lock().unwrap();
                state.scorer = Some(scorer);
                state.backend = Some(backend);
            }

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
                // Left click restores the window (handled below); the menu stays on right click.
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
                        }
                    }
                    "quit" => {
                        stop_sidecars(app);
                        app.exit(0);
                    }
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
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.unminimize();
                            let _ = window.set_focus();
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
                if minimise {
                    api.prevent_close();
                    let _ = window.hide();
                }
            }
        });

    let app = builder
        .build(tauri::generate_context!())
        .expect("error while building Tauri application");
    app.run(|app, event| {
        if matches!(event, RunEvent::ExitRequested { .. } | RunEvent::Exit) {
            stop_sidecars(app);
        }
    });
}
