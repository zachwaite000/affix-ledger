//! Keeping memory down while the app sits in the background.
//!
//! Each window is a WebView2 (Edge) page, and Edge keeps caches and spare memory around for
//! speed. WebView2 lets an app say "this page is in the background, keep memory low": it then
//! trims what it can, and puts it back when the page is used again. We do that whenever a
//! window loses focus (you went back to the game, or the popup closed), and undo it on focus.

use tauri::{Manager, WebviewWindow, WindowEvent};

pub fn watch(app: &tauri::App) {
    for label in ["main", "overlay"] {
        if let Some(window) = app.get_webview_window(label) {
            let w = window.clone();
            window.on_window_event(move |event| {
                if let WindowEvent::Focused(focused) = event {
                    set_low(&w, !focused);
                }
            });
        }
    }
}

#[cfg(windows)]
fn set_low(window: &WebviewWindow, low: bool) {
    let _ = window.with_webview(move |webview| unsafe {
        use webview2_com::Microsoft::Web::WebView2::Win32::{
            ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
        };
        use windows::core::Interface;
        // Older WebView2 runtimes lack this setting; then there is simply nothing to do.
        if let Ok(core) = webview.controller().CoreWebView2() {
            if let Ok(wv) = core.cast::<ICoreWebView2_19>() {
                let level = if low { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL };
                let _ = wv.SetMemoryUsageTargetLevel(level);
            }
        }
    });
}

#[cfg(not(windows))]
fn set_low(_window: &WebviewWindow, _low: bool) {}
