//! The Tauri shell. Thin by design: it supervises the engine, owns native
//! chrome (menus, window materials, theme), and otherwise stays out of the
//! way. All state and all logic live in the engine.

mod engine;
mod menu;

use engine::EngineConnection;
use tauri::{Manager, WebviewWindow};

/// The frontend asks for its connection once, at startup.
#[tauri::command]
fn engine_connection() -> Result<EngineConnection, String> {
    engine::ensure_running().map_err(|error| error.to_string())
}

/// Materials, used sparingly and consistent with the paper-like identity:
/// Mica on Windows 11, sidebar vibrancy on macOS. Failure is not fatal —
/// an older OS simply gets the flat background, which is a valid look.
fn apply_material(window: &WebviewWindow) {
    #[cfg(target_os = "windows")]
    {
        use window_vibrancy::apply_mica;
        let _ = apply_mica(window, None);
    }
    #[cfg(target_os = "macos")]
    {
        use window_vibrancy::{apply_vibrancy, NSVisualEffectMaterial, NSVisualEffectState};
        let _ = apply_vibrancy(
            window,
            NSVisualEffectMaterial::Sidebar,
            Some(NSVisualEffectState::Active),
            None,
        );
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    let _ = window;
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .invoke_handler(tauri::generate_handler![engine_connection])
        .setup(|app| {
            let handle = app.handle();

            // The menu bar is macOS's; on Windows the accelerators live in the
            // frontend and a menu bar would be foreign to an app of this shape.
            #[cfg(target_os = "macos")]
            {
                app.set_menu(menu::build(handle)?)?;
            }

            if let Some(window) = app.get_webview_window("main") {
                apply_material(&window);
            }
            Ok(())
        })
        .on_menu_event(|app, event| {
            menu::handle(app, event.id().as_ref());
        })
        .run(tauri::generate_context!())
        .expect("error while running Velum");
}
