use super::*;
use serde::{Deserialize, Serialize};
use std::fs::{self, File, OpenOptions};
#[cfg(unix)]
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt, PermissionsExt};
use std::path::Path;

#[derive(Serialize, Deserialize, Default, Clone, PartialEq, Debug)]
pub struct State {
    pub entries: Vec<Value>,
    pub pending: Option<Question>,
    pub phase: String,
    pub id: String,
    pub revision: String,
    pub project: String,
}
#[derive(Serialize, Deserialize, Clone, PartialEq, Debug)]
pub struct Question {
    pub text: String,
    pub choices: Vec<String>,
}
pub fn unique() -> String {
    uuid::Uuid::new_v4().to_string()
}
impl State {
    pub fn answer(&mut self, revision: &str, text: &str) -> Result<()> {
        ensure(
            self.phase == "waiting" && self.revision == revision && self.pending.is_some(),
            "Question already answered or replaced",
        )?;
        self.enqueue(text)
    }
    pub fn enqueue(&mut self, text: &str) -> Result<()> {
        ensure(
            !text.trim().is_empty() && text.len() <= 16000,
            "Invalid message",
        )?;
        self.entries.push(json!({"role":"user","text":text}));
        self.pending = None;
        self.revision = unique();
        self.phase = "queued".into();
        Ok(())
    }
    pub fn complete(&mut self, output: Value) -> Result<()> {
        let text = output["message"].as_str().ok_or("Missing response")?;
        ensure(
            !text.trim().is_empty() && text.len() <= 32000,
            "Invalid response",
        )?;
        self.phase = match output["kind"].as_str() {
            Some("question") => {
                let choices: Vec<String> = serde_json::from_value(output["choices"].clone())?;
                ensure(
                    text.chars().count() <= 2400
                        && choices.len() <= 5
                        && choices
                            .iter()
                            .all(|c| !c.trim().is_empty() && c.chars().count() <= 70),
                    "Invalid question",
                )?;
                self.pending = Some(Question {
                    text: text.into(),
                    choices,
                });
                "waiting"
            }
            Some("done") => "idle",
            _ => return Err("Unrecognized response".into()),
        }
        .into();
        self.entries.push(json!({"role":"assistant","text":text}));
        Ok(())
    }
}
#[cfg(unix)]
fn default_root() -> Result<PathBuf> {
    Ok(PathBuf::from(env::var("HOME")?).join("Library/Application Support/EpsilonKit Dogfood"))
}
#[cfg(windows)]
fn default_root() -> Result<PathBuf> {
    Ok(PathBuf::from(env::var("LOCALAPPDATA")?).join("EpsilonKit Dogfood"))
}
#[cfg(unix)]
fn create_private_dir(p: &Path) -> Result<()> {
    fs::DirBuilder::new()
        .recursive(true)
        .mode(0o700)
        .create(p)?;
    let meta = p.symlink_metadata()?;
    ensure(
        meta.is_dir() && meta.permissions().mode() & 0o077 == 0,
        "Private state directory required",
    )
}
// Windows has no mode bits: privacy comes from the user-only ACL LOCALAPPDATA passes down, so
// anything outside the user's own profile is refused.
#[cfg(windows)]
fn create_private_dir(p: &Path) -> Result<()> {
    fs::create_dir_all(p)?;
    let profile = fs::canonicalize(env::var("LOCALAPPDATA")?)?;
    ensure(
        p.symlink_metadata()?.is_dir() && fs::canonicalize(p)?.starts_with(profile),
        "Private state directory required",
    )
}
#[cfg(unix)]
fn private_file() -> OpenOptions {
    let mut options = OpenOptions::new();
    options.mode(0o600);
    options
}
#[cfg(windows)]
fn private_file() -> OpenOptions {
    OpenOptions::new()
}
// Makes the rename durable. Windows cannot open a directory as a file, and NTFS journals renames.
#[cfg(unix)]
fn sync_dir(dir: &Path) -> Result<()> {
    Ok(File::open(dir)?.sync_all()?)
}
#[cfg(windows)]
fn sync_dir(_dir: &Path) -> Result<()> {
    Ok(())
}
pub fn root() -> Result<PathBuf> {
    let p = match env::var_os("EPSILONKIT_STATE") {
        Some(state) => PathBuf::from(state),
        None => default_root()?,
    };
    ensure(p.is_absolute(), "State path must be absolute")?;
    create_private_dir(&p)?;
    Ok(p)
}
pub fn lock(name: &str) -> Result<File> {
    Ok(private_file()
        .create(true)
        .truncate(false)
        .read(true)
        .write(true)
        .open(root()?.join(name))?)
}
pub fn transact<T>(f: impl FnOnce(&mut State) -> Result<T>) -> Result<T> {
    let guard = lock("state.lock")?;
    guard.lock()?;
    let dir = root()?;
    let path = dir.join("session.json");
    let original: State = match fs::read(&path) {
        Ok(bytes) => serde_json::from_slice(&bytes)?,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => State::default(),
        Err(e) => return Err(e.into()),
    };
    let mut state = original.clone();
    let result = f(&mut state)?;
    if state != original {
        let tmp = dir.join(unique());
        let mut file = private_file().write(true).create_new(true).open(&tmp)?;
        serde_json::to_writer(&mut file, &state)?;
        file.sync_all()?;
        drop(file);
        fs::rename(tmp, path)?;
        sync_dir(&dir)?;
    }
    Ok(result)
}
