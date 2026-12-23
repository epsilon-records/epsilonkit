use super::*;
use serde::{Deserialize, Serialize};
use std::fs::{self, File, OpenOptions};
#[cfg(unix)]
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt, PermissionsExt};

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
pub fn root() -> Result<PathBuf> {
    let p = match env::var_os("EPSILONKIT_STATE") {
        Some(path) => PathBuf::from(path),
        None => PathBuf::from(
            env::var_os("HOME")
                .or_else(|| env::var_os("USERPROFILE"))
                .ok_or("Missing home directory")?,
        )
        .join("Library/Application Support/EpsilonKit Dogfood"),
    };
    ensure(p.is_absolute(), "State path must be absolute")?;
    let mut builder = fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    builder.mode(0o700);
    builder.create(&p)?;
    let meta = p.symlink_metadata()?;
    #[cfg(unix)]
    ensure(
        meta.is_dir() && meta.permissions().mode() & 0o077 == 0,
        "Private state directory required",
    )?;
    #[cfg(not(unix))]
    ensure(meta.is_dir(), "State path must be a directory")?;
    Ok(p)
}
pub fn lock(name: &str) -> Result<File> {
    let mut options = OpenOptions::new();
    options.create(true).truncate(false).read(true).write(true);
    #[cfg(unix)]
    options.mode(0o600);
    Ok(options.open(root()?.join(name))?)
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
        let mut options = OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        options.mode(0o600);
        let mut file = options.open(&tmp)?;
        serde_json::to_writer(&mut file, &state)?;
        file.sync_all()?;
        fs::rename(tmp, path)?;
        #[cfg(unix)]
        File::open(dir)?.sync_all()?;
    }
    Ok(result)
}
