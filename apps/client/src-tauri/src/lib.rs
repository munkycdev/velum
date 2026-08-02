//! The Tauri shell. Thin by design: it supervises the engine, owns native
//! chrome (menus, window materials, theme), and otherwise stays out of the
//! way. All state and all logic live in the engine.

mod engine;
// The menu bar is macOS's convention; on Windows the accelerators live in the
// frontend and a menu bar would be foreign to an app of this shape. Gating the
// module keeps the Windows build free of dead code rather than silencing it.
#[cfg(target_os = "macos")]
mod menu;

use std::sync::Mutex;

use engine::EngineConnection;
use tauri::{Manager, WebviewWindow};

/// The engine check runs at launch (TechnicalDesign.md: "The client checks
/// engine health at launch and starts or repairs it if needed"), and its
/// outcome is held here for the frontend to collect. Doing it at launch
/// rather than on first request means a failure is visible immediately, and
/// the engine is warming while the webview is still loading.
struct EngineState(Mutex<Result<EngineConnection, String>>);

#[tauri::command]
fn engine_connection(state: tauri::State<'_, EngineState>) -> Result<EngineConnection, String> {
    state.0.lock().expect("engine state not poisoned").clone()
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
            let connection = engine::ensure_running().map_err(|error| error.to_string());
            match &connection {
                Ok(found) => eprintln!("[velum] engine ready at {}", found.base_url),
                Err(message) => eprintln!("[velum] engine unavailable: {message}"),
            }
            app.manage(EngineState(Mutex::new(connection)));

            #[cfg(target_os = "macos")]
            app.set_menu(menu::build(app.handle())?)?;

            if let Some(window) = app.get_webview_window("main") {
                apply_material(&window);
            }
            Ok(())
        })
        .on_menu_event(|_app, _event| {
            #[cfg(target_os = "macos")]
            menu::handle(_app, _event.id().as_ref());
        })
        .run(tauri::generate_context!())
        .expect("error while running Velum");
}
