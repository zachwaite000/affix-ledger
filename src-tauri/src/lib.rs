//! The native side of Affix Ledger.
//!
//! Almost all of the app is TypeScript running in the window. This Rust part does only what a
//! web page cannot: listen for a key press anywhere in Windows, press Ctrl+Alt+C on your behalf,
//! read the clipboard, and show a small always-on-top popup near the mouse.
//!
//! One key press = one action, as GGG's tool policy asks: nothing here runs on a timer, and the
//! clipboard is read in the half second after you press the hotkey, and, when the main window
//! gets focus, checked for a shared build code or link (nothing else is passed on).

mod focus;
mod memory;
mod pob;
mod settings;

use std::{thread, time::Duration};

use enigo::{Direction, Enigo, Key, Keyboard, Settings};
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition};
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_global_shortcut::ShortcutState;

/// What the popup should do with the copied text; becomes the event name sent to the page.
#[derive(Clone, Copy)]
enum Action {
    Evaluate,
    Equip,
    Stash,
}

impl Action {
    fn event(self) -> &'static str {
        match self {
            Action::Evaluate => "item-copied",
            Action::Equip => "item-equipped",
            Action::Stash => "item-stashed",
        }
    }
}

/// Item text from the game always starts with this line.
const ITEM_PREFIX: &str = "Item Class:";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() != ShortcutState::Pressed {
                        return;
                    }
                    // Which of your hotkeys was it? (They can be changed in Settings.)
                    let Some(hotkey) = app.state::<settings::SettingsState>().get().action_for(shortcut) else {
                        return;
                    };
                    let action = match hotkey {
                        settings::Hotkey::Evaluate => Action::Evaluate,
                        settings::Hotkey::Equip => Action::Equip,
                        settings::Hotkey::Stash => Action::Stash,
                        settings::Hotkey::Quick => {
                            // Vendor/loot mode: no item to copy, just tell the windows.
                            focus::remember_game();
                            let _ = app.emit("toggle-quick-mode", ());
                            return;
                        }
                    };
                    // Work off the hotkey thread so Windows isn't kept waiting.
                    let app = app.clone();
                    thread::spawn(move || capture_and_show(&app, action));
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![
            pob::pob_status,
            pob::pob_load,
            pob::pob_compare,
            pob::pob_builds_folder,
            pob::pob_list_builds,
            pob::pob_file_modified,
            pob::pob_tree,
            pob::pob_spec,
            pob::pob_tree_action,
            pob::pob_preview,
            pob::pob_build_info,
            pob::clipboard_build,
            focus::hide_popup,
            settings::get_settings,
            settings::save_settings
        ])
        .setup(|app| {
            let engine = pob::Pob::start(app.handle())?;
            app.manage(engine);
            let settings = settings::SettingsState::load(app.handle())?;
            let current = settings.get();
            app.manage(settings);
            // A hotkey another program already holds shouldn't stop the app from starting;
            // the Settings page shows the problem and lets you pick another.
            if let Err(e) = settings::register(app.handle(), &current) {
                eprintln!("{e}");
            }
            settings::apply_popup_size(app.handle(), &current);
            memory::watch(app);
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

/// The whole hotkey action: copy the hovered item, read it, put the clipboard back, show the popup.
fn capture_and_show(app: &AppHandle, action: Action) {
    focus::remember_game();
    let clipboard = app.clipboard();

    // 1. Remember what was on the clipboard, then clear it, so we can tell when the game has
    //    written the item (and so we don't mistake an old copy for the hovered item).
    let previous = clipboard.read_text().ok();
    let _ = clipboard.write_text(String::new());

    // 2. Ask the game to copy the item under the mouse, with the advanced (tier) details.
    if let Err(e) = press_advanced_copy() {
        eprintln!("could not send Ctrl+Alt+C: {e}");
        return;
    }

    // 3. Wait up to ~600 ms for the game to fill the clipboard.
    let mut item_text = None;
    for _ in 0..30 {
        thread::sleep(Duration::from_millis(20));
        if let Ok(text) = clipboard.read_text() {
            if text.starts_with(ITEM_PREFIX) {
                item_text = Some(text);
                break;
            }
        }
    }

    // 4. Put back whatever you had copied before.
    if let Some(prev) = previous {
        let _ = clipboard.write_text(prev);
    }

    // 5. Nothing under the mouse (or the game isn't in front): do nothing.
    let Some(text) = item_text else { return };

    // 6. Hand the text to both windows (the main window keeps the equipped list up to date),
    //    then show the popup beside the mouse.
    let _ = app.emit(action.event(), text);
    let position = app.state::<settings::SettingsState>().get().popup_position;
    if let Some(popup) = app.get_webview_window("overlay") {
        if position != "cursor" {
            // Fixed corner of the screen the mouse is on.
            if let Ok(cursor) = app.cursor_position() {
                if let Ok(Some(monitor)) = app.monitor_from_point(cursor.x, cursor.y) {
                    let size = popup.outer_size().unwrap_or_default();
                    let x = if position == "top-left" {
                        monitor.position().x + 16
                    } else {
                        monitor.position().x + monitor.size().width as i32 - size.width as i32 - 16
                    };
                    let _ = popup.set_position(PhysicalPosition::new(x, monitor.position().y + 16));
                }
            }
        } else if let Ok(cursor) = app.cursor_position() {
            let size = popup.outer_size().unwrap_or_default();
            let (mut x, mut y) = (cursor.x as i32 + 24, cursor.y as i32 - 40);
            // Keep the popup on the screen the mouse is on.
            if let Ok(Some(monitor)) = app.monitor_from_point(cursor.x, cursor.y) {
                let (mx, my) = (monitor.position().x, monitor.position().y);
                let (mw, mh) = (monitor.size().width as i32, monitor.size().height as i32);
                if x + size.width as i32 > mx + mw {
                    x = cursor.x as i32 - size.width as i32 - 24; // flip to the left of the mouse
                }
                x = x.clamp(mx, (mx + mw - size.width as i32).max(mx));
                y = y.clamp(my, (my + mh - size.height as i32).max(my));
            }
            let _ = popup.set_position(PhysicalPosition::new(x, y));
        }
        let _ = popup.show();
        let _ = popup.set_focus();
    }
}

/// Presses Ctrl+Alt+C. You may still be holding Ctrl from the hotkey; pressing it again is
/// harmless. We release every key we pressed, so nothing is left stuck down.
fn press_advanced_copy() -> Result<(), String> {
    let mut enigo = Enigo::new(&Settings::default()).map_err(|e| e.to_string())?;
    // Give your finger a moment to leave D, or the game may see Ctrl+Alt+D+C.
    thread::sleep(Duration::from_millis(30));
    let keys = |enigo: &mut Enigo| -> Result<(), enigo::InputError> {
        // Ctrl+Shift+D leaves Shift held; the game ignores Ctrl+Alt+Shift+C, so let Shift go.
        enigo.key(Key::Shift, Direction::Release)?;
        enigo.key(Key::Control, Direction::Press)?;
        enigo.key(Key::Alt, Direction::Press)?;
        enigo.key(Key::Unicode('c'), Direction::Click)?;
        Ok(())
    };
    let result = keys(&mut enigo);
    // Always release, even if a press failed halfway.
    let _ = enigo.key(Key::Alt, Direction::Release);
    let _ = enigo.key(Key::Control, Direction::Release);
    result.map_err(|e| e.to_string())
}
