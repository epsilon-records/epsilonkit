use super::*;
use std::fs;
use std::io::Write;
use std::process::{Command, Stdio};
fn run(s: &State) -> Result<Value> {
    let bin = env::var("EPSILONKIT_CODEX")?;
    ensure(
        PathBuf::from(&bin).is_absolute(),
        "Use an absolute Codex path",
    )?;
    let dir = root()?;
    let schema = dir.join("schema.json");
    fs::write(&schema, include_str!("../schema.json"))?;
    let output = dir.join(unique());
    let result = (|| {
        let mut child = Command::new(bin)
            .env_remove("SLACK_APP_TOKEN")
            .env_remove("SLACK_BOT_TOKEN")
            .current_dir(&s.project)
            .args([
                "exec",
                "--ephemeral",
                "--ignore-user-config",
                "--sandbox",
                "read-only",
                "--output-schema",
            ])
            .arg(schema)
            .arg("--output-last-message")
            .arg(&output)
            .arg("-")
            .stdin(Stdio::piped())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()?;
        let sent=writeln!(child.stdin.take().unwrap(),"Continue this conversation. Ask a single question if human input is necessary, with up to five choices under 70 characters each or none for free text. Otherwise return done with empty choices. Transcript as JSON: {}",serde_json::to_string(&s.entries)?);
        ensure(child.wait()?.success() && sent.is_ok(), "Codex failed")?;
        Ok(serde_json::from_slice(&fs::read(&output)?)?)
    })();
    let _ = fs::remove_file(output);
    result
}
pub fn serve() -> Result<()> {
    let lease = lock("worker.lock")?;
    lease.try_lock()?;
    let dir = root()?;
    let project = fs::canonicalize(env::var("EPSILONKIT_PROJECT")?)?;
    ensure(project.join(".git").exists(), "Select a trusted Git root")?;
    let project = project.to_str().ok_or("Invalid project path")?;
    transact(|s| {
        ensure(
            s.project.is_empty() || s.project == project,
            "Use a separate state directory per project",
        )?;
        s.project = project.into();
        if s.phase == "working" {
            s.phase = "interrupted".into();
        }
        Ok(())
    })?;
    fs::write(dir.join("ready"), std::process::id().to_string())?;
    loop {
        if dir.join("drain").exists() {
            let _ = fs::remove_file(dir.join("drain"));
            return Ok(());
        }
        let job = transact(|s| {
            if s.phase != "queued" || dir.join("drain").exists() {
                return Ok(None);
            }
            s.phase = "working".into();
            Ok(Some(s.clone()))
        })?;
        if let Some(job) = job {
            let response = run(&job);
            transact(|s| {
                ensure(
                    s.revision == job.revision && s.phase == "working",
                    "Stale turn",
                )?;
                if response.and_then(|v| s.complete(v)).is_err() {
                    s.phase = "interrupted".into();
                }
                Ok(())
            })?;
        } else {
            std::thread::sleep(std::time::Duration::from_millis(500))
        }
    }
}
