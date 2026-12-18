//! Path of Building, embedded.
//!
//! Path of Building (PoB) is the community's build calculator (MIT licence,
//! https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2). It is written in Lua. We run
//! its calculation engine inside the app using LuaJIT, the same Lua that PoB itself uses,
//! compiled into the app by the `mlua` crate. PoB's own files are downloaded on first run and
//! updated on start-up (see `update.rs`).
//!
//! A Lua interpreter can only be used from one thread at a time, so the engine lives on its own
//! thread. Everything else sends it jobs and waits for the answer. Starting PoB takes two or
//! three seconds; after that, loading a build takes under half a second and comparing an item
//! takes a few hundredths of a second.

mod files;
mod update;

use std::{
    collections::hash_map::DefaultHasher,
    hash::{Hash, Hasher},
    io::Read,
    path::PathBuf,
    sync::{Arc, Mutex, mpsc},
    thread,
};

use base64::Engine as _;
use mlua::Lua;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager, State};

const BRIDGE: &str = include_str!("bridge.lua");

/// Where the engine is up to. Sent to both windows as the "pob-status" event.
#[derive(Clone, Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Status {
    /// "starting", "downloading", "ready", "offline" (ready, but could not check for updates)
    /// or "error".
    pub phase: String,
    pub version: Option<String>,
    pub done: usize,
    pub total: usize,
    pub message: Option<String>,
    /// Bumped whenever new PoB files are installed, so the windows know to reload the build.
    pub generation: u32,
}

/// One captured item to place over the build's gear, in PoB's slot naming.
#[derive(Clone, Deserialize, Hash)]
pub struct GearItem {
    pub slot: String,
    pub text: String,
}

type Job = Box<dyn FnOnce(&mut Engine) + Send>;

/// Shared with every command through Tauri's managed state.
pub struct Pob {
    jobs: Mutex<mpsc::Sender<Job>>,
    status: Arc<Mutex<Status>>,
}

/// Lives on the engine thread only.
struct Engine {
    dir: PathBuf,
    lua: Option<Lua>,
    /// Fingerprint of the last build + gear we loaded, and the summary it produced.
    loaded: Option<(u64, String)>,
    /// The captured gear placed over the build in that load.
    gear: Vec<GearItem>,
    /// The passive tree's layout (it only changes when PoB updates).
    tree: Option<String>,
}

impl Engine {
    /// Starts PoB the first time it is needed.
    fn lua(&mut self) -> Result<&Lua, String> {
        if self.lua.is_none() {
            let lua = Lua::new();
            let base = self.dir.to_string_lossy().replace('\\', "/");
            lua.globals().set("AL_BASE", base).map_err(lua_err)?;
            lua.load(BRIDGE).set_name("bridge.lua").exec().map_err(lua_err)?;
            self.lua = Some(lua);
        }
        Ok(self.lua.as_ref().unwrap())
    }

    fn call(&mut self, func: &str, args: impl mlua::IntoLuaMulti) -> Result<String, String> {
        let lua = self.lua()?;
        let f: mlua::Function = lua.globals().get(func).map_err(lua_err)?;
        f.call::<String>(args).map_err(lua_err)
    }
}

fn lua_err(e: mlua::Error) -> String {
    // Lua errors carry a long traceback after the message; keep just the message.
    let text = e.to_string();
    let message = text.split("stack traceback:").next().unwrap_or(&text).trim();
    message.replace("^1", "").replace("^7", "")
}

impl Pob {
    /// Starts the engine thread and the update check. Call once from Tauri's setup.
    pub fn start(app: &AppHandle) -> Result<Pob, String> {
        let data = app.path().app_data_dir().map_err(|e| e.to_string())?;
        let dir = update::pob_dir(data);
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;

        let (tx, rx) = mpsc::channel::<Job>();
        let engine_dir = dir.clone();
        thread::Builder::new()
            .name("path-of-building".into())
            // PoB's calculations recurse deeply; give the thread plenty of stack.
            .stack_size(64 * 1024 * 1024)
            .spawn(move || {
                let mut engine = Engine { dir: engine_dir, lua: None, loaded: None, gear: Vec::new(), tree: None };
                for job in rx {
                    job(&mut engine);
                }
            })
            .map_err(|e| e.to_string())?;

        let pob = Pob {
            jobs: Mutex::new(tx),
            status: Arc::new(Mutex::new(Status { phase: "starting".into(), ..Default::default() })),
        };
        pob.check_for_updates(app.clone(), dir);
        Ok(pob)
    }

    fn set_status(app: &AppHandle, status: &Arc<Mutex<Status>>, change: impl FnOnce(&mut Status)) {
        let snapshot = {
            let mut s = status.lock().unwrap();
            change(&mut s);
            s.clone()
        };
        let _ = app.emit("pob-status", snapshot);
    }

    /// Fetches PoB's file list and downloads anything new, on a background thread.
    fn check_for_updates(&self, app: AppHandle, dir: PathBuf) {
        let status = self.status.clone();
        let jobs = self.sender();
        thread::spawn(move || {
            let progress = |done: usize, total: usize| {
                Pob::set_status(&app, &status, |s| {
                    s.phase = "downloading".into();
                    s.done = done;
                    s.total = total;
                });
            };
            let result = update::update(&dir, &progress);
            let (phase, version, message, reload) = match result {
                Ok(update::Outcome::UpToDate(v)) => ("ready", Some(v), None, false),
                Ok(update::Outcome::Updated(v)) => ("ready", Some(v), None, true),
                Ok(update::Outcome::Offline(v)) => (
                    "offline",
                    Some(v),
                    Some("Could not reach GitHub to check for a newer Path of Building; using the copy already downloaded.".to_string()),
                    false,
                ),
                Err(e) => ("error", None, Some(e), false),
            };
            if reload {
                // Throw away the running engine so the next request starts the new version.
                let _ = jobs.send(Box::new(|engine: &mut Engine| {
                    engine.lua = None;
                    engine.loaded = None;
                    engine.tree = None;
                }));
            }
            Pob::set_status(&app, &status, |s| {
                s.phase = phase.into();
                s.version = version;
                s.message = message;
                if reload {
                    s.generation += 1;
                }
            });
        });
    }

    fn sender(&self) -> mpsc::Sender<Job> {
        self.jobs.lock().unwrap().clone()
    }

    fn ready(&self) -> Result<(), String> {
        let s = self.status.lock().unwrap();
        match s.phase.as_str() {
            "ready" | "offline" => Ok(()),
            "error" => Err(s.message.clone().unwrap_or_else(|| "Path of Building is unavailable".into())),
            _ => Err("Path of Building is still downloading".into()),
        }
    }
}

/// Turns what you pasted into PoB's build XML. Accepts a PoB export code, a pobb.in link, or
/// the XML itself.
///
/// A PoB code is the build's XML, squeezed with zlib (the same compression as .zip files) and
/// then written as "URL-safe base64": text using only letters, digits, '-' and '_'.
fn decode_build(input: &str) -> Result<String, String> {
    let input = input.trim();
    if input.is_empty() {
        return Ok(String::new());
    }
    if input.starts_with('<') {
        return Ok(input.to_string());
    }
    let code = if let Some(id) = input
        .strip_prefix("https://pobb.in/")
        .or_else(|| input.strip_prefix("http://pobb.in/"))
        .or_else(|| input.strip_prefix("pobb.in/"))
    {
        let id = id.trim_end_matches('/').trim_end_matches("/raw");
        if id.is_empty() || !id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_') {
            return Err("That pobb.in link doesn't look right.".into());
        }
        let mut body = String::new();
        ureq::get(&format!("https://pobb.in/{id}/raw"))
            .call()
            .map_err(|e| format!("Could not fetch the pobb.in build: {e}"))?
            .body_mut()
            .as_reader()
            .take(10 * 1024 * 1024)
            .read_to_string(&mut body)
            .map_err(|e| e.to_string())?;
        body
    } else {
        input.to_string()
    };
    let cleaned: String = code
        .chars()
        .filter(|c| !c.is_whitespace())
        .map(|c| match c {
            '-' => '+',
            '_' => '/',
            c => c,
        })
        .collect();
    let compressed = base64::engine::general_purpose::STANDARD
        .decode(cleaned.trim_end_matches('='))
        .or_else(|_| base64::engine::general_purpose::STANDARD_NO_PAD.decode(cleaned.trim_end_matches('=')))
        .map_err(|_| "That doesn't look like a Path of Building code. In PoB, use Import/Export Build, then Generate, then Copy.".to_string())?;
    let mut xml = String::new();
    flate2::read::ZlibDecoder::new(&compressed[..])
        .take(50 * 1024 * 1024)
        .read_to_string(&mut xml)
        .map_err(|_| "That Path of Building code is damaged or incomplete.".to_string())?;
    if !xml.trim_start().starts_with('<') {
        return Err("That Path of Building code didn't contain a build.".into());
    }
    Ok(xml)
}

/// Identifies a build + gear combination, so loading the same one twice can be skipped.
fn build_key(xml: &String, gear: &Vec<GearItem>) -> u64 {
    let mut hasher = DefaultHasher::new();
    (xml, gear).hash(&mut hasher);
    hasher.finish()
}

/// Turns build XML into a PoB build code: zlib compression, then URL-safe base64.
/// (The reverse of `decode_build`, and what PoB's own Export button produces.)
fn encode_build(xml: &str) -> Result<String, String> {
    use std::io::Write;
    let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::best());
    z.write_all(xml.as_bytes()).map_err(|e| e.to_string())?;
    Ok(base64::engine::general_purpose::URL_SAFE.encode(z.finish().map_err(|e| e.to_string())?))
}

/// Runs a job on the engine thread and waits for its answer. Blocks, so call it from a
/// background thread (`spawn_blocking`), never from the window's own thread.
fn run<T: Send + 'static>(jobs: &mpsc::Sender<Job>, job: impl FnOnce(&mut Engine) -> T + Send + 'static) -> Result<T, String> {
    let (tx, rx) = mpsc::channel();
    jobs.send(Box::new(move |engine| {
        let _ = tx.send(job(engine));
    }))
    .map_err(|_| "the Path of Building engine has stopped".to_string())?;
    rx.recv().map_err(|_| "the Path of Building engine has stopped".to_string())
}

/// Runs blocking work off the async runtime's threads and flattens the errors.
async fn blocking<T: Send + 'static>(f: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|e| e.to_string())?
}

// ------------------------------------------------------------------------------------------------
// Commands the windows can call.

#[tauri::command]
pub fn pob_status(pob: State<'_, Pob>) -> Status {
    pob.status.lock().unwrap().clone()
}

/// Where Path of Building saves its builds on this PC. `custom` overrides it when you have
/// moved PoB's builds somewhere it doesn't record (a portable copy of PoB, say).
#[tauri::command]
pub fn pob_builds_folder(app: AppHandle, custom: Option<String>) -> Result<files::BuildsFolder, String> {
    let folder = match custom.filter(|c| !c.trim().is_empty()) {
        Some(c) => PathBuf::from(c.trim()),
        None => files::builds_folder(&app.path().document_dir().map_err(|e| e.to_string())?),
    };
    Ok(files::BuildsFolder { exists: folder.is_dir(), folder: folder.to_string_lossy().into_owned() })
}

/// The builds in that folder, newest first.
#[tauri::command]
pub async fn pob_list_builds(folder: String) -> Result<Vec<files::BuildFile>, String> {
    blocking(move || Ok(files::list_builds(std::path::Path::new(&folder)))).await
}

/// When the linked build was last saved (milliseconds), or nothing if the file is gone. The
/// windows ask every two seconds, which is how a save in PoB shows up here.
#[tauri::command]
pub fn pob_file_modified(path: String) -> Option<u64> {
    files::modified_ms(std::path::Path::new(&path))
}

/// Loads your build (from a linked PoB file or a PoB code) with your captured gear on top. Returns a JSON summary.
/// Loading the same build and gear twice is free: the second call returns the saved summary.
#[tauri::command]
pub async fn pob_load(
    pob: State<'_, Pob>,
    code: String,
    file: Option<String>,
    gear: Vec<GearItem>,
) -> Result<serde_json::Value, String> {
    pob.ready()?;
    let jobs = pob.sender();
    let text = blocking(move || {
        // A linked PoB build file wins over a pasted code.
        let xml = match file.filter(|f| !f.trim().is_empty()) {
            Some(path) => files::read_build(&path)?,
            None => decode_build(&code)?,
        };
        let key = build_key(&xml, &gear);
        let gear_json = serde_json::to_string(
            &gear.iter().map(|g| serde_json::json!({ "slot": g.slot, "text": g.text })).collect::<Vec<_>>(),
        )
        .map_err(|e| e.to_string())?;
        run(&jobs, move |engine| {
            if let Some((k, summary)) = &engine.loaded {
                if *k == key {
                    return Ok(summary.clone());
                }
            }
            let summary = engine.call("AL_load", (xml, gear_json))?;
            engine.loaded = Some((key, summary.clone()));
            engine.gear = gear;
            Ok(summary)
        })?
    })
    .await?;
    serde_json::from_str(&text).map_err(|e| e.to_string())
}

/// What wearing this item would change, for each slot it fits. Needs a build loaded first.
#[tauri::command]
pub async fn pob_compare(pob: State<'_, Pob>, item: String) -> Result<serde_json::Value, String> {
    pob.ready()?;
    let jobs = pob.sender();
    let text = blocking(move || {
        run(&jobs, move |engine| {
            if engine.loaded.is_none() {
                return Err("No build loaded".to_string());
            }
            engine.call("AL_compare", item)
        })?
    })
    .await?;
    serde_json::from_str(&text).map_err(|e| e.to_string())
}

/// The passive tree's layout: every passive's position, name and stats, and the lines between them.
#[tauri::command]
pub async fn pob_tree(pob: State<'_, Pob>) -> Result<serde_json::Value, String> {
    pob.ready()?;
    let jobs = pob.sender();
    let text = blocking(move || {
        run(&jobs, |engine| {
            if engine.loaded.is_none() {
                return Err("No build loaded".to_string());
            }
            if engine.tree.is_none() {
                engine.tree = Some(engine.call("AL_tree", ())?);
            }
            Ok(engine.tree.clone().unwrap())
        })?
    })
    .await?;
    serde_json::from_str(&text).map_err(|e| e.to_string())
}

/// Which passives are allocated now, and the points spent.
#[tauri::command]
pub async fn pob_spec(pob: State<'_, Pob>) -> Result<serde_json::Value, String> {
    pob.ready()?;
    let jobs = pob.sender();
    let text = blocking(move || {
        run(&jobs, |engine| {
            if engine.loaded.is_none() {
                return Err("No build loaded".to_string());
            }
            engine.call("AL_spec", ())
        })?
    })
    .await?;
    serde_json::from_str(&text).map_err(|e| e.to_string())
}

/// Changes the tree through PoB's own rules. `action` is "alloc", "dealloc", "class",
/// "ascendancy" or "reset". Returns the new tree state, the build summary, and the build as a
/// PoB code for the profile to keep.
#[tauri::command]
pub async fn pob_tree_action(
    pob: State<'_, Pob>,
    action: String,
    id: Option<i64>,
    attribute: Option<i64>,
    weapon_set: Option<i64>,
) -> Result<serde_json::Value, String> {
    pob.ready()?;
    let jobs = pob.sender();
    blocking(move || {
        run(&jobs, move |engine| {
            if engine.loaded.is_none() {
                return Err("No build loaded".to_string());
            }
            let text = engine.call("AL_treeAction", (action, id, attribute, weapon_set))?;
            let mut result: serde_json::Value = serde_json::from_str(&text).map_err(|e| e.to_string())?;
            let xml = result["xml"].as_str().unwrap_or_default().to_string();
            let code = encode_build(&xml)?;
            // The engine already holds this build, so when the window saves the new code and
            // asks to load it, the engine can answer from memory instead of reloading.
            let summary = serde_json::to_string(&result["summary"]).map_err(|e| e.to_string())?;
            engine.loaded = Some((build_key(&xml, &engine.gear), summary));
            let obj = result.as_object_mut().unwrap();
            obj.remove("xml");
            obj.insert("code".into(), code.into());
            Ok(result)
        })?
    })
    .await
}

/// What allocating (or refunding) one passive would change, for the hover box.
#[tauri::command]
pub async fn pob_preview(pob: State<'_, Pob>, id: i64) -> Result<serde_json::Value, String> {
    pob.ready()?;
    let jobs = pob.sender();
    let text = blocking(move || {
        run(&jobs, move |engine| {
            if engine.loaded.is_none() {
                return Err("No build loaded".to_string());
            }
            engine.call("AL_preview", id)
        })?
    })
    .await?;
    serde_json::from_str(&text).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    fn encode(xml: &str) -> String {
        let mut z = flate2::write::ZlibEncoder::new(Vec::new(), flate2::Compression::default());
        z.write_all(xml.as_bytes()).unwrap();
        base64::engine::general_purpose::URL_SAFE.encode(z.finish().unwrap())
    }

    #[test]
    fn decodes_pob_codes() {
        let xml = "<PathOfBuilding2><Build level=\"60\"/></PathOfBuilding2>";
        assert_eq!(decode_build(&encode(xml)).unwrap(), xml);
        assert_eq!(decode_build(&format!("  {}\n", encode(xml))).unwrap(), xml);
        assert_eq!(decode_build(xml).unwrap(), xml);
        assert_eq!(decode_build("").unwrap(), "");
        assert!(decode_build("not a code!").is_err());
        // Our own encoder round-trips exactly, so a saved build matches what the engine holds.
        assert_eq!(decode_build(&encode_build(xml).unwrap()).unwrap(), xml);
    }

    /// The whole path with the real Path of Building: download, start, load a build, compare.
    /// Needs the internet and takes a minute, so it only runs when asked:
    /// `cargo test -- --ignored end_to_end`
    #[test]
    #[ignore]
    fn end_to_end() {
        let dir = std::env::temp_dir().join("affix-ledger-pob-test");
        std::fs::create_dir_all(&dir).unwrap();
        let outcome = update::update(&dir, &|d, t| if d % 200 == 0 || d == t { eprintln!("{d}/{t}") }).unwrap();
        assert!(matches!(outcome, update::Outcome::Updated(_) | update::Outcome::UpToDate(_)));
        // A second check right after finds nothing new.
        assert!(matches!(update::update(&dir, &|_, _| {}).unwrap(), update::Outcome::UpToDate(_)));

        let fixture = |name: &str| std::fs::read_to_string(format!("../src/core/__fixtures__/{name}")).unwrap();
        let mut engine = Engine { dir, lua: None, loaded: None, gear: Vec::new(), tree: None };
        let gear = serde_json::json!([
            { "slot": "Weapon 1", "text": fixture("rare-weapon-hybrid.txt") },
            { "slot": "Body Armour", "text": fixture("rare-body-advanced.txt") },
        ]);
        let summary: serde_json::Value =
            serde_json::from_str(&engine.call("AL_load", (String::new(), gear.to_string())).unwrap()).unwrap();
        eprintln!("{summary}");
        assert_eq!(summary["replaced"].as_array().unwrap().len(), 2);
        engine.loaded = Some((0, String::new()));

        let cmp: serde_json::Value =
            serde_json::from_str(&engine.call("AL_compare", fixture("rare-boots-plain.txt")).unwrap()).unwrap();
        eprintln!("{cmp}");
        let boots = &cmp["slots"][0];
        eprintln!("{}", boots["after"]);
        assert_eq!(boots["slot"], "Boots");
        // The boots add 38% fire resistance and 64 life.
        let fire = |v: &serde_json::Value| v["FireResist"].as_f64().unwrap();
        assert_eq!(fire(&boots["after"]) - fire(&cmp["before"]), 38.0);
        assert!(boots["after"]["Life"].as_f64().unwrap() > cmp["before"]["Life"].as_f64().unwrap() + 60.0);
    }

    /// A real build code with a passive tree: a level 80 Witch with 111 passives, saved by PoB.
    /// Goes through the same decoding as a pasted code. Run after `end_to_end` (it reuses the
    /// download): `cargo test -- --ignored build_code`
    #[test]
    #[ignore]
    fn build_code() {
        let dir = std::env::temp_dir().join("affix-ledger-pob-test");
        update::update(&dir, &|_, _| {}).unwrap();
        let code = encode(include_str!("test-build.xml"));
        let xml = decode_build(&code).unwrap();
        let mut engine = Engine { dir, lua: None, loaded: None, gear: Vec::new(), tree: None };
        let summary: serde_json::Value =
            serde_json::from_str(&engine.call("AL_load", (xml, "[]".to_string())).unwrap()).unwrap();
        assert_eq!(summary["level"], 80);
        assert_eq!(summary["className"], "Witch");
        // Life comes mostly from the tree: without its passives a level 80 Witch has far less.
        assert_eq!(summary["stats"]["Life"].as_f64().unwrap().round(), 1274.0);

        // The tree: layout, then allocate the nearest notable and refund it again.
        let tree: serde_json::Value = serde_json::from_str(&engine.call("AL_tree", ()).unwrap()).unwrap();
        assert!(tree["nodes"].as_array().unwrap().len() > 4000);
        assert_eq!(tree["classes"].as_array().unwrap().len(), 10);
        let spec: serde_json::Value = serde_json::from_str(&engine.call("AL_spec", ()).unwrap()).unwrap();
        let before = spec["alloc"].as_array().unwrap().len();
        let attr = tree["nodes"].as_array().unwrap().iter().find(|n| n["options"].is_array()).unwrap()["id"].as_i64().unwrap();
        let preview: serde_json::Value = serde_json::from_str(&engine.call("AL_preview", attr).unwrap()).unwrap();
        assert!(preview["count"].as_i64().unwrap() >= 1);
        let done: serde_json::Value = serde_json::from_str(
            &engine.call("AL_treeAction", ("alloc", attr, Some(2), Some(0))).unwrap(),
        )
        .unwrap();
        let after = done["spec"]["alloc"].as_array().unwrap().len();
        assert!(after > before, "allocating should add the passive and its path");
        assert_eq!(done["spec"]["attributes"][attr.to_string()], "Dexterity");
        // The saved build round-trips through a PoB code.
        let xml = done["xml"].as_str().unwrap();
        assert_eq!(decode_build(&encode_build(xml).unwrap()).unwrap(), xml);
        let undone: serde_json::Value =
            serde_json::from_str(&engine.call("AL_treeAction", ("dealloc", attr)).unwrap()).unwrap();
        assert!(undone["spec"]["alloc"].as_array().unwrap().len() < after);
    }
}
