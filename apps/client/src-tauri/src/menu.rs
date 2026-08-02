//! The native menu bar.
//!
//! macOS gets real native menus with the standard App/File/Edit/View/Window/
//! Help structure and standard shortcuts — a webview app without them reads
//! as foreign immediately. Windows uses the same accelerators without a menu
//! bar, which is that platform's convention for an app of this shape.

use tauri::menu::{
    AboutMetadata, Menu, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder,
};
use tauri::{AppHandle, Emitter, Manager, Runtime};

/// Menu item ids the frontend reacts to, emitted as `menu://<id>`.
pub const NEW_ENTRY: &str = "new-entry";
pub const SETTINGS: &str = "settings";
pub const JOURNAL: &str = "journal";
pub const WIKI: &str = "wiki";
pub const REVIEW: &str = "review";

pub fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let new_entry = MenuItemBuilder::with_id(NEW_ENTRY, "New Journal Entry")
        .accelerator("CmdOrCtrl+N")
        .build(app)?;
    let settings = MenuItemBuilder::with_id(SETTINGS, "Settings…")
        .accelerator("CmdOrCtrl+,")
        .build(app)?;
    let journal = MenuItemBuilder::with_id(JOURNAL, "Journal")
        .accelerator("CmdOrCtrl+1")
        .build(app)?;
    let wiki = MenuItemBuilder::with_id(WIKI, "Wiki")
        .accelerator("CmdOrCtrl+2")
        .build(app)?;
    let review = MenuItemBuilder::with_id(REVIEW, "Review")
        .accelerator("CmdOrCtrl+3")
        .build(app)?;

    let app_menu = SubmenuBuilder::new(app, "Velum")
        .item(&PredefinedMenuItem::about(
            app,
            Some("About Velum"),
            Some(AboutMetadata::default()),
        )?)
        .separator()
        .item(&settings)
        .separator()
        .item(&PredefinedMenuItem::hide(app, None)?)
        .item(&PredefinedMenuItem::hide_others(app, None)?)
        .item(&PredefinedMenuItem::show_all(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::quit(app, None)?)
        .build()?;

    let file_menu = SubmenuBuilder::new(app, "File")
        .item(&new_entry)
        .separator()
        .item(&PredefinedMenuItem::close_window(app, None)?)
        .build()?;

    // Standard edit items are required for cut/copy/paste and IME to behave
    // natively in a webview on macOS.
    let edit_menu = SubmenuBuilder::new(app, "Edit")
        .item(&PredefinedMenuItem::undo(app, None)?)
        .item(&PredefinedMenuItem::redo(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::cut(app, None)?)
        .item(&PredefinedMenuItem::copy(app, None)?)
        .item(&PredefinedMenuItem::paste(app, None)?)
        .item(&PredefinedMenuItem::select_all(app, None)?)
        .build()?;

    let view_menu = SubmenuBuilder::new(app, "View")
        .item(&journal)
        .item(&wiki)
        .item(&review)
        .separator()
        .item(&PredefinedMenuItem::fullscreen(app, None)?)
        .build()?;

    let window_menu = SubmenuBuilder::new(app, "Window")
        .item(&PredefinedMenuItem::minimize(app, None)?)
        .item(&PredefinedMenuItem::maximize(app, None)?)
        .separator()
        .item(&PredefinedMenuItem::close_window(app, None)?)
        .build()?;

    let help_menu = SubmenuBuilder::new(app, "Help").build()?;

    Menu::with_items(
        app,
        &[
            &app_menu,
            &file_menu,
            &edit_menu,
            &view_menu,
            &window_menu,
            &help_menu,
        ],
    )
}

/// Forward menu activations to the frontend, which owns navigation.
pub fn handle<R: Runtime>(app: &AppHandle<R>, id: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.emit("menu", id.to_string());
    }
}
