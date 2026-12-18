//! The live link to the Path of Building app.
//!
//! Path of Building saves each build as an .xml file, by default in
//! `Documents\Path of Building (PoE2)\Builds`. (You can move that folder in PoB's options; PoB
//! then records the new place as `buildPath` in its `Settings.xml`, which we read too.) The app
//! lists those files so you can link one to a profile, and notices when PoB saves it again by
//! checking the file's "last modified" time.
//!
//! We only ever read these files, never write them.

use std::{
    fs,
    path::{Path, PathBuf},
    time::UNIX_EPOCH,
};

use serde::Serialize;

const POB_USER_FOLDER: &str = "Path of Building (PoE2)";
/// A build file bigger than this is not a build file.
const MAX_BUILD_BYTES: u64 = 20 * 1024 * 1024;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildsFolder {
    pub folder: String,
    pub exists: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildFile {
    pub path: String,
    /// The name PoB shows: the path inside the builds folder, without ".xml".
    pub name: String,
    /// Last saved, in milliseconds since 1970.
    pub modified: u64,
}

/// Where PoB keeps its builds: its own setting if you changed it, otherwise the default.
pub fn builds_folder(documents: &Path) -> PathBuf {
    let user = documents.join(POB_USER_FOLDER);
    if let Ok(text) = fs::read_to_string(user.join("Settings.xml")) {
        if let Ok(doc) = roxmltree::Document::parse(&text) {
            if let Some(custom) = doc
                .descendants()
                .find(|n| n.has_tag_name("Misc"))
                .and_then(|n| n.attribute("buildPath"))
                .filter(|p| !p.trim().is_empty())
            {
                return PathBuf::from(custom);
            }
        }
    }
    user.join("Builds")
}

pub fn modified_ms(path: &Path) -> Option<u64> {
    let time = fs::metadata(path).ok()?.modified().ok()?;
    Some(time.duration_since(UNIX_EPOCH).ok()?.as_millis() as u64)
}

/// Every .xml build under `folder` (PoB allows sub-folders), newest first.
pub fn list_builds(folder: &Path) -> Vec<BuildFile> {
    fn walk(root: &Path, dir: &Path, depth: u32, out: &mut Vec<BuildFile>) {
        let Ok(entries) = fs::read_dir(dir) else { return };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                if depth < 5 {
                    walk(root, &path, depth + 1, out);
                }
            } else if is_build_file(&path) {
                let name = path
                    .strip_prefix(root)
                    .unwrap_or(&path)
                    .with_extension("")
                    .to_string_lossy()
                    .replace('\\', "/");
                out.push(BuildFile {
                    modified: modified_ms(&path).unwrap_or(0),
                    path: path.to_string_lossy().into_owned(),
                    name,
                });
            }
        }
    }
    let mut out = Vec::new();
    walk(folder, folder, 0, &mut out);
    out.sort_by(|a, b| b.modified.cmp(&a.modified).then(a.name.cmp(&b.name)));
    out
}

fn is_build_file(path: &Path) -> bool {
    path.extension().is_some_and(|e| e.eq_ignore_ascii_case("xml"))
}

/// Reads a linked build. Only .xml files of a sensible size are accepted.
pub fn read_build(path: &str) -> Result<String, String> {
    let path = Path::new(path);
    if !is_build_file(path) {
        return Err("Only Path of Building .xml build files can be linked.".into());
    }
    let size = fs::metadata(path)
        .map_err(|_| format!("The linked build file is missing: {}", path.display()))?
        .len();
    if size > MAX_BUILD_BYTES {
        return Err("That file is too large to be a build.".into());
    }
    let text = fs::read_to_string(path).map_err(|e| format!("Could not read {}: {e}", path.display()))?;
    if !text.contains("<PathOfBuilding") {
        return Err("That file isn't a Path of Building build.".into());
    }
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_lists_and_reads_builds() {
        let docs = std::env::temp_dir().join(format!("affix-ledger-docs-{}", std::process::id()));
        let _ = fs::remove_dir_all(&docs);
        let builds = docs.join(POB_USER_FOLDER).join("Builds");
        fs::create_dir_all(builds.join("Hardcore")).unwrap();
        assert_eq!(builds_folder(&docs), builds);

        fs::write(builds.join("Witch.xml"), "<PathOfBuilding2></PathOfBuilding2>").unwrap();
        fs::write(builds.join("Hardcore").join("Warrior.xml"), "<PathOfBuilding2/>").unwrap();
        fs::write(builds.join("notes.txt"), "x").unwrap();
        let mut names: Vec<_> = list_builds(&builds).into_iter().map(|b| b.name).collect();
        names.sort();
        assert_eq!(names, ["Hardcore/Warrior", "Witch"]);

        assert!(read_build(builds.join("Witch.xml").to_str().unwrap()).is_ok());
        assert!(read_build(builds.join("notes.txt").to_str().unwrap()).is_err());
        assert!(read_build(builds.join("Gone.xml").to_str().unwrap()).is_err());

        // A custom folder set in PoB's options wins.
        fs::write(
            docs.join(POB_USER_FOLDER).join("Settings.xml"),
            r#"<PathOfBuilding><Misc buildPath="D:/My Builds/" /></PathOfBuilding>"#,
        )
        .unwrap();
        assert_eq!(builds_folder(&docs), PathBuf::from("D:/My Builds/"));
        let _ = fs::remove_dir_all(&docs);
    }
}
