//! The Tauri shell. Thin by design: it supervises the engine, owns native
//! chrome (menus, window materials, theme), and otherwise stays out of the
//! way. All state and all logic live in the engine.

mod engine;
// The menu bar is macOS's convention; on Windows the accelerators live in the
// frontend and a menu bar would be foreign to an app of this shape. Gating the
// module keeps the Windows build free of dead code rather than silencing it.
#[cfg(target_os = "macos")]
mod menu;

use std::sync::{Condvar, Mutex};
use std::time::Duration;

use engine::EngineConnection;
use tauri::{Manager, WebviewWindow};

/// How long the frontend's request waits for a still-starting engine.
const CONNECTION_WAIT: Duration = Duration::from_secs(30);

/// The engine check runs at launch (TechnicalDesign.md: "The client checks
/// engine health at launch and starts or repairs it if needed") but on a
/// worker thread, never on the path to showing the window: a cold start that
/// has to spawn the engine must not delay first paint. The window comes up
/// immediately and the frontend collects the outcome when it is ready.
#[derive(Default)]
struct EngineState {
    outcome: Mutex<Option<Result<EngineConnection, String>>>,
    resolved: Condvar,
}

impl EngineState {
    fn set(&self, outcome: Result<EngineConnection, String>) {
        *self.outcome.lock().expect("engine state not poisoned") = Some(outcome);
        self.resolved.notify_all();
    }

    fn get(&self) -> Result<EngineConnection, String> {
        let guard = self.outcome.lock().expect("engine state not poisoned");
        let (guard, timeout) = self
            .resolved
            .wait_timeout_while(guard, CONNECTION_WAIT, |outcome| outcome.is_none())
            .expect("engine state not poisoned");
        if timeout.timed_out() {
            return Err("the engine is still starting".to_string());
        }
        guard.clone().expect("resolved outcome present")
    }
}

#[tauri::command]
fn engine_connection(state: tauri::State<'_, EngineState>) -> Result<EngineConnection, String> {
    state.get()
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
            app.manage(EngineState::default());
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let connection = engine::ensure_running().map_err(|error| error.to_string());
                match &connection {
                    Ok(found) => eprintln!("[velum] engine ready at {}", found.base_url),
                    Err(message) => eprintln!("[velum] engine unavailable: {message}"),
                }
                handle.state::<EngineState>().set(connection);
            });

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
