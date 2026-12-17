//! Downloads Path of Building's program files and keeps them up to date.
//!
//! Path of Building (PoB) updates itself from a "manifest": an XML list of every file in a
//! release with its SHA-1 fingerprint, published at a fixed address on GitHub. We use the very
//! same list. On each start we fetch it, and download only the files whose fingerprint differs
//! from what we already have. Every downloaded file is checked against its fingerprint before it
//! is saved, so a broken or tampered download is refused.
//!
//! We only take what the calculations need: the Lua program and data, the newest passive tree,
//! and PoB's small pure-Lua libraries. Images, fonts, older trees and PoB's Windows programs are
//! skipped, which brings about 2,000 files down to about 1,300 (roughly 40 MB).

use std::{
    collections::BTreeMap,
    fs,
    io::Read,
    path::{Path, PathBuf},
    sync::{
        Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    thread,
    time::Duration,
};

use serde::{Deserialize, Serialize};
use sha1::{Digest, Sha1};

/// The released ("master") branch of Path of Building for PoE2.
const RAW: &str = "https://raw.githubusercontent.com/PathOfBuildingCommunity/PathOfBuilding-PoE2/master/";

/// Files we need that are not in the manifest. PoB's graphics stand-ins for running without a
/// window ship in the repository but not in releases, so we fetch them from the same branch.
const EXTRAS: &[&str] = &["_SimpleGraphic.def.lua"];

/// What we have installed: the PoB version and each file's fingerprint.
#[derive(Default, Serialize, Deserialize)]
pub struct Installed {
    pub version: String,
    pub tree: String,
    pub files: BTreeMap<String, String>,
}

impl Installed {
    pub fn read(dir: &Path) -> Option<Installed> {
        let text = fs::read_to_string(dir.join("installed.json")).ok()?;
        serde_json::from_str(&text).ok()
    }
    fn write(&self, dir: &Path) -> Result<(), String> {
        let text = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        fs::write(dir.join("installed.json"), text).map_err(|e| e.to_string())
    }
}

/// One file from the manifest that we want.
struct Wanted {
    name: String,
    sha1: String,
    /// Where it comes from, relative to RAW.
    url_path: String,
    /// Where it goes, relative to our PoB folder.
    local_path: String,
}

/// Progress reports while downloading: (files done, files to do).
pub type Progress<'a> = &'a (dyn Fn(usize, usize) + Sync);

/// Outcome of an update check.
pub enum Outcome {
    /// We already had the newest files.
    UpToDate(String),
    /// New files were downloaded.
    Updated(String),
    /// GitHub could not be reached; the files we already have are used.
    Offline(String),
}

fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(60)))
        .user_agent("affix-ledger")
        .build()
        .into()
}

fn fetch(agent: &ureq::Agent, url: &str) -> Result<Vec<u8>, String> {
    let mut resp = agent.get(url).call().map_err(|e| format!("{url}: {e}"))?;
    let mut bytes = Vec::new();
    resp.body_mut()
        .as_reader()
        .take(200 * 1024 * 1024)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("{url}: {e}"))?;
    Ok(bytes)
}

fn sha1_hex(bytes: &[u8]) -> String {
    Sha1::digest(bytes).iter().map(|b| format!("{b:02x}")).collect()
}

/// PoB fingerprints files with Windows line endings, so a file is good if either its bytes or
/// its bytes with \n turned into \r\n match. (PoB's own updater makes the same allowance.)
fn matches_sha1(bytes: &[u8], expected: &str) -> bool {
    if sha1_hex(bytes) == expected {
        return true;
    }
    let mut crlf = Vec::with_capacity(bytes.len() + bytes.len() / 20);
    for &b in bytes {
        if b == b'\n' {
            crlf.push(b'\r');
        }
        crlf.push(b);
    }
    sha1_hex(&crlf) == expected
}

/// Refuses names that could write outside our folder ("../", "C:", "/etc").
fn safe_name(name: &str) -> bool {
    !name.is_empty()
        && !name.starts_with('/')
        && !name.starts_with('\\')
        && !name.contains(':')
        && !name.split(['/', '\\']).any(|part| part == ".." || part.is_empty())
}

const SKIP_EXT: &[&str] = &[".png", ".jpg", ".jpeg", ".webp", ".zst", ".dds", ".ttf", ".dll", ".exe", ".ico"];

/// Reads the manifest and picks the files we want. Returns (version, newest tree, files).
fn plan(manifest: &str) -> Result<(String, String, Vec<Wanted>), String> {
    let doc = roxmltree::Document::parse(manifest).map_err(|e| format!("manifest: {e}"))?;
    let version = doc
        .descendants()
        .find(|n| n.has_tag_name("Version"))
        .and_then(|n| n.attribute("number"))
        .ok_or("manifest has no version")?
        .to_string();

    let files: Vec<(String, String, String)> = doc
        .descendants()
        .filter(|n| n.has_tag_name("File"))
        .filter_map(|n| {
            Some((
                n.attribute("name")?.to_string(),
                n.attribute("part")?.to_string(),
                n.attribute("sha1")?.to_lowercase(),
            ))
        })
        .collect();

    // The newest passive tree is the highest TreeData/<major>_<minor>/tree.lua.
    let tree = files
        .iter()
        .filter_map(|(name, _, _)| name.strip_prefix("TreeData/")?.strip_suffix("/tree.lua"))
        .filter_map(|v| {
            let (a, b) = v.split_once('_')?;
            Some(((a.parse::<u32>().ok()?, b.parse::<u32>().ok()?), v.to_string()))
        })
        .max()
        .map(|(_, v)| v)
        .ok_or("manifest has no passive tree")?;

    let mut wanted = Vec::new();
    for (name, part, sha1) in files {
        if !safe_name(&name) {
            continue;
        }
        let lower = name.to_lowercase();
        if SKIP_EXT.iter().any(|ext| lower.ends_with(ext)) {
            continue;
        }
        let (url_path, local_path) = match part.as_str() {
            "program" | "tree" => {
                if name.starts_with("Assets/") || name.starts_with("Export/") {
                    continue;
                }
                if let Some(rest) = name.strip_prefix("TreeData/") {
                    let dir = rest.split('/').next().unwrap_or("");
                    if rest.contains('/') && dir != tree && dir != "legion" {
                        continue;
                    }
                }
                (format!("src/{name}"), format!("src/{name}"))
            }
            // PoB's runtime folder: we only want its pure-Lua libraries.
            "runtime" if name.starts_with("lua/") && lower.ends_with(".lua") => {
                (format!("runtime/{name}"), name.clone())
            }
            "default" if name == "LICENSE.md" => (name.clone(), name.clone()),
            _ => continue,
        };
        wanted.push(Wanted { name, sha1, url_path, local_path });
    }
    Ok((version, tree, wanted))
}

/// Checks GitHub for a newer Path of Building and downloads what changed into `dir`.
pub fn update(dir: &Path, progress: Progress) -> Result<Outcome, String> {
    let installed = Installed::read(dir);
    let agent = agent();

    let manifest = match fetch(&agent, &format!("{RAW}manifest.xml")) {
        Ok(bytes) => String::from_utf8_lossy(&bytes).into_owned(),
        Err(e) => {
            return match installed {
                Some(i) if !i.files.is_empty() => Ok(Outcome::Offline(i.version)),
                _ => Err(format!("Could not download Path of Building: {e}")),
            };
        }
    };
    let (version, tree, wanted) = plan(&manifest)?;
    let mut have = installed.unwrap_or_default();
    let complete = || EXTRAS.iter().all(|x| dir.join("src").join(x).exists());

    let todo: Vec<&Wanted> = wanted
        .iter()
        .filter(|w| have.files.get(&w.name) != Some(&w.sha1) || !dir.join(&w.local_path).exists())
        .collect();
    if todo.is_empty() && have.version == version && complete() {
        return Ok(Outcome::UpToDate(version));
    }

    // Download eight files at a time.
    let total = todo.len() + EXTRAS.len();
    let done = AtomicUsize::new(0);
    let next = AtomicUsize::new(0);
    let fetched = Mutex::new(Vec::<(String, String)>::new());
    let first_error = Mutex::new(None::<String>);
    thread::scope(|s| {
        for _ in 0..8 {
            s.spawn(|| {
                loop {
                    let i = next.fetch_add(1, Ordering::SeqCst);
                    let Some(w) = todo.get(i) else { break };
                    if first_error.lock().unwrap().is_some() {
                        break;
                    }
                    let result = fetch(&agent, &format!("{RAW}{}", w.url_path)).and_then(|bytes| {
                        if !matches_sha1(&bytes, &w.sha1) {
                            return Err(format!("{} did not match its fingerprint", w.name));
                        }
                        let path = dir.join(&w.local_path);
                        if let Some(parent) = path.parent() {
                            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
                        }
                        fs::write(&path, bytes).map_err(|e| format!("{}: {e}", path.display()))
                    });
                    match result {
                        Ok(()) => fetched.lock().unwrap().push((w.name.clone(), w.sha1.clone())),
                        Err(e) => {
                            first_error.lock().unwrap().get_or_insert(e);
                        }
                    }
                    progress(done.fetch_add(1, Ordering::SeqCst) + 1, total);
                }
            });
        }
    });

    // Record what succeeded even if something failed, so the next try resumes.
    for (name, sha1) in fetched.into_inner().unwrap() {
        have.files.insert(name, sha1);
    }
    if let Some(e) = first_error.into_inner().unwrap() {
        have.write(dir)?;
        return Err(format!("Path of Building download stopped: {e}"));
    }

    for extra in EXTRAS {
        let bytes = fetch(&agent, &format!("{RAW}src/{extra}"))?;
        fs::write(dir.join("src").join(extra), bytes).map_err(|e| e.to_string())?;
        progress(done.fetch_add(1, Ordering::SeqCst) + 1, total);
    }
    fs::create_dir_all(dir.join("user")).map_err(|e| e.to_string())?;

    have.version = version.clone();
    have.tree = tree;
    have.write(dir)?;
    Ok(Outcome::Updated(version))
}

/// The folder PoB lives in, inside the app's own data folder.
pub fn pob_dir(app_data: PathBuf) -> PathBuf {
    app_data.join("path-of-building")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crlf_fingerprints_match() {
        let lf = b"a\nb\n";
        let crlf_sha = sha1_hex(b"a\r\nb\r\n");
        assert!(matches_sha1(lf, &crlf_sha));
        assert!(matches_sha1(lf, &sha1_hex(lf)));
        assert!(!matches_sha1(b"x", &crlf_sha));
    }

    #[test]
    fn unsafe_names_are_refused() {
        assert!(safe_name("Data/Gems.lua"));
        assert!(!safe_name("../evil.lua"));
        assert!(!safe_name("Data/../../evil.lua"));
        assert!(!safe_name("C:/Windows/evil.lua"));
        assert!(!safe_name("/etc/passwd"));
    }

    #[test]
    fn plan_keeps_only_what_the_engine_needs() {
        let xml = r#"<?xml version="1.0"?><PoBVersion><Version number="0.26.0" />
            <File name="LICENSE.md" part="default" sha1="AA" />
            <File name="Launch.lua" part="program" sha1="a1" />
            <File name="Assets/x.png" part="program" sha1="a2" />
            <File name="Data/Gems.lua" part="program" sha1="a3" />
            <File name="TreeData/0_4/tree.lua" part="tree" sha1="b1" />
            <File name="TreeData/1_0/tree.lua" part="tree" sha1="b2" />
            <File name="TreeData/1_0/skills.webp" part="tree" sha1="b3" />
            <File name="TreeData/legion/tree-legion.lua" part="tree" sha1="b4" />
            <File name="lua/dkjson.lua" part="runtime" sha1="c1" />
            <File name="lua51.dll" part="runtime" sha1="c2" />
            <File name="../escape.lua" part="program" sha1="d1" />
        </PoBVersion>"#;
        let (version, tree, wanted) = plan(xml).unwrap();
        assert_eq!(version, "0.26.0");
        assert_eq!(tree, "1_0");
        let names: Vec<_> = wanted.iter().map(|w| w.local_path.as_str()).collect();
        assert_eq!(
            names,
            [
                "LICENSE.md",
                "src/Launch.lua",
                "src/Data/Gems.lua",
                "src/TreeData/1_0/tree.lua",
                "src/TreeData/legion/tree-legion.lua",
                "lua/dkjson.lua"
            ]
        );
        assert_eq!(wanted[0].sha1, "aa");
    }
}
