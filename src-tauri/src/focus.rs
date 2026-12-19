//! Handing the keyboard back to the game.
//!
//! When the popup appears it takes focus (so Esc can close it). Without help, closing it leaves
//! Windows' focus nowhere useful, and you'd have to click the game again. So when a hotkey fires
//! we note which window was in front (the game), and when the popup closes itself (Esc, Equip,
//! Save to stash, the automatic close) we bring that window back to the front.
//! Windows allows this because our popup is the active window at that moment.

use tauri::{AppHandle, Manager};

#[cfg(windows)]
static GAME: std::sync::atomic::AtomicIsize = std::sync::atomic::AtomicIsize::new(0);

/// Notes the window in front right now. Called when a hotkey is pressed.
pub fn remember_game() {
    #[cfg(windows)]
    unsafe {
        let hwnd = windows::Win32::UI::WindowsAndMessaging::GetForegroundWindow();
        GAME.store(hwnd.0 as isize, std::sync::atomic::Ordering::SeqCst);
    }
}

/// Hides the popup and puts the game back in front.
#[tauri::command]
pub fn hide_popup(app: AppHandle) {
    if let Some(popup) = app.get_webview_window("overlay") {
        let _ = popup.hide();
    }
    #[cfg(windows)]
    unsafe {
        use windows::Win32::{Foundation::HWND, UI::WindowsAndMessaging::{IsWindow, SetForegroundWindow}};
        let raw = GAME.load(std::sync::atomic::Ordering::SeqCst);
        if raw != 0 {
            let hwnd = HWND(raw as *mut core::ffi::c_void);
            if IsWindow(Some(hwnd)).as_bool() {
                let _ = SetForegroundWindow(hwnd);
            }
        }
    }
}
