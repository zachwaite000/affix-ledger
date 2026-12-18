//! Your settings: the hotkeys and how the popup appears.
//!
//! The hotkeys have to be known to the Rust side (it registers them with Windows when the app
//! starts), so settings live here, in a small JSON file in the app's config folder, rather
//! than in the window's localStorage.

use std::{fs, path::PathBuf, str::FromStr, sync::Mutex};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, LogicalSize, Manager, State};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut};

#[derive(Clone, Serialize, Deserialize, PartialEq, Debug)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    /// Popup with the evaluation of the hovered item.
    pub evaluate_key: String,
    /// Save the hovered item as equipped.
    pub equip_key: String,
    /// Add the hovered item to the stash sweep.
    pub stash_key: String,
    /// Turn vendor/loot mode on or off.
    pub quick_key: String,
    pub popup_width: u32,
    pub popup_height: u32,
    /// "cursor" (beside the mouse), "top-left" or "top-right" of the screen.
    pub popup_position: String,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            evaluate_key: "Ctrl+D".into(),
            equip_key: "Ctrl+Shift+D".into(),
            stash_key: "Ctrl+Shift+S".into(),
            quick_key: "Ctrl+Shift+Q".into(),
            popup_width: 560,
            popup_height: 660,
            popup_position: "cursor".into(),
        }
    }
}

/// What a hotkey does.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Hotkey {
    Evaluate,
    Equip,
    Stash,
    Quick,
}

impl Settings {
    fn keys(&self) -> [(Hotkey, &str); 4] {
        [
            (Hotkey::Evaluate, &self.evaluate_key),
            (Hotkey::Equip, &self.equip_key),
            (Hotkey::Stash, &self.stash_key),
            (Hotkey::Quick, &self.quick_key),
        ]
    }

    /// Every hotkey, parsed. Fails with a readable message on a typo or a duplicate.
    pub fn shortcuts(&self) -> Result<Vec<(Hotkey, Shortcut)>, String> {
        let mut out: Vec<(Hotkey, Shortcut)> = Vec::new();
        for (hotkey, text) in self.keys() {
            let shortcut = Shortcut::from_str(text.trim())
                .map_err(|_| format!("\"{text}\" isn't a key combination I understand. Try something like Ctrl+Shift+D."))?;
            if out.iter().any(|(_, s)| *s == shortcut) {
                return Err(format!("{text} is used twice."));
            }
            out.push((hotkey, shortcut));
        }
        Ok(out)
    }

    /// Which action a pressed shortcut belongs to.
    pub fn action_for(&self, pressed: &Shortcut) -> Option<Hotkey> {
        self.shortcuts().ok()?.into_iter().find(|(_, s)| s == pressed).map(|(h, _)| h)
    }

    fn clamp(mut self) -> Self {
        self.popup_width = self.popup_width.clamp(360, 1200);
        self.popup_height = self.popup_height.clamp(300, 1400);
        if !["cursor", "top-left", "top-right"].contains(&self.popup_position.as_str()) {
            self.popup_position = "cursor".into();
        }
        self
    }
}

pub struct SettingsState {
    pub current: Mutex<Settings>,
    path: PathBuf,
}

impl SettingsState {
    pub fn load(app: &AppHandle) -> Result<SettingsState, String> {
        let dir = app.path().app_config_dir().map_err(|e| e.to_string())?;
        fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let path = dir.join("settings.json");
        let settings = fs::read_to_string(&path)
            .ok()
            .and_then(|t| serde_json::from_str::<Settings>(&t).ok())
            .filter(|s| s.shortcuts().is_ok())
            .unwrap_or_default()
            .clamp();
        Ok(SettingsState { current: Mutex::new(settings), path })
    }

    pub fn get(&self) -> Settings {
        self.current.lock().unwrap().clone()
    }
}

/// Registers the hotkeys with Windows, replacing any registered before.
pub fn register(app: &AppHandle, settings: &Settings) -> Result<(), String> {
    let shortcuts = settings.shortcuts()?;
    let gs = app.global_shortcut();
    gs.unregister_all().map_err(|e| e.to_string())?;
    for (_, s) in shortcuts {
        gs.register(s).map_err(|e| format!("Could not register {s:?}: {e}. Another program may already use it."))?;
    }
    Ok(())
}

pub fn apply_popup_size(app: &AppHandle, settings: &Settings) {
    if let Some(popup) = app.get_webview_window("overlay") {
        let _ = popup.set_size(LogicalSize::new(settings.popup_width, settings.popup_height));
    }
}

#[tauri::command]
pub fn get_settings(state: State<'_, SettingsState>) -> Settings {
    state.get()
}

/// Saves new settings and puts them into effect. If the new hotkeys can't be registered, the
/// old ones are restored and nothing is saved.
#[tauri::command]
pub fn save_settings(app: AppHandle, state: State<'_, SettingsState>, settings: Settings) -> Result<Settings, String> {
    let settings = settings.clamp();
    let old = state.get();
    if let Err(e) = register(&app, &settings) {
        let _ = register(&app, &old);
        return Err(e);
    }
    apply_popup_size(&app, &settings);
    let text = serde_json::to_string_pretty(&settings).map_err(|e| e.to_string())?;
    fs::write(&state.path, text).map_err(|e| e.to_string())?;
    *state.current.lock().unwrap() = settings.clone();
    Ok(settings)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_hotkeys_parse_and_differ() {
        let s = Settings::default();
        let keys = s.shortcuts().unwrap();
        assert_eq!(keys.len(), 4);
        assert_eq!(s.action_for(&keys[1].1), Some(Hotkey::Equip));
    }

    #[test]
    fn bad_or_duplicate_hotkeys_are_refused() {
        let mut s = Settings::default();
        s.stash_key = "Ctrl+D".into();
        assert!(s.shortcuts().unwrap_err().contains("twice"));
        s.stash_key = "Ctrl+Banana".into();
        assert!(s.shortcuts().is_err());
        s.stash_key = "Alt+F2".into();
        assert!(s.shortcuts().is_ok());
    }

    #[test]
    fn popup_numbers_are_kept_sensible() {
        let s = Settings { popup_width: 5, popup_height: 99999, popup_position: "middle".into(), ..Default::default() }.clamp();
        assert_eq!((s.popup_width, s.popup_height, s.popup_position.as_str()), (360, 1400, "cursor"));
    }
}
