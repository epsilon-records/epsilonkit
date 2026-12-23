mod agent;
mod slack;
mod store;
use serde_json::{json, Value};
use std::{env, path::PathBuf};
use store::*;
type Result<T> = std::result::Result<T, Box<dyn std::error::Error>>;
fn ensure(ok: bool, reason: &'static str) -> Result<()> {
    if ok {
        Ok(())
    } else {
        Err(reason.into())
    }
}
fn command(a: &[String]) -> Result<Value> {
    let arg = |k: &str| {
        a.iter()
            .position(|v| v == k)
            .and_then(|i| a.get(i + 1))
            .map(String::as_str)
            .unwrap_or("")
    };
    let val = |k: &str| a.iter().find_map(|v| v.strip_prefix(k)).unwrap_or("");
    let op = a.first().map(String::as_str).unwrap_or("");
    match op {
        "serve" => {
            agent::serve()?;
            return Ok(json!(true));
        }
        "slack" => {
            slack::listen()?;
            return Ok(json!(true));
        }
        _ => {}
    }
    let action = a.get(1).map(String::as_str).unwrap_or("");
    transact(|s| {
        let id = &s.id;
        let status = if matches!(s.phase.as_str(), "queued" | "working") {
            "working"
        } else {
            &s.phase
        };
        let list = json!({"epsilonkitSessionId":id,"kind":"chat","agent":"codex","title":"EpsilonKit","state":status});
        match (op, action) {
            ("health", _) => Ok(json!({"version":1,"phase":s.phase})),
            ("snapshot", _) => Ok(serde_json::to_value(s)?),
            ("worktree", "list") => Ok(
                json!({"worktrees":[{"id":"local","hostId":"local","isBare":false,"name":s.project}]}),
            ),
            ("agent", "list") => Ok(json!({"agents":if id.is_empty(){vec![]}else{vec![list]}})),
            ("agent", "launch") => {
                ensure(
                    id.is_empty() && arg("--agent") == "codex" && !s.project.is_empty(),
                    "One Codex session per profile. Start service first.",
                )?;
                s.id = unique();
                s.enqueue(val("--prompt="))?;
                Ok(json!({"outcome":{"kind":"structured","sessionId":s.id}}))
            }
            ("agent", "read") if arg("--id") == id && !id.is_empty() => {
                Ok(json!({"entries":s.entries,"state":status,"revision":s.revision}))
            }
            ("agent", "send") if arg("--id") == id && !id.is_empty() => {
                ensure(
                    s.phase == "idle" && arg("--revision") == s.revision,
                    "Refresh before sending or answer the open question",
                )?;
                s.enqueue(val("--text="))?;
                Ok(json!({"entries":s.entries,"state":"working"}))
            }
            ("chat", "approvals") if arg("--session") == id => {
                let approvals=s.pending.iter().map(|q|json!({"details":[q.text],"token":s.revision,"options":q.choices.iter().enumerate().map(|(i,c)|json!({"id":i.to_string(),"label":c,"intent":"answer"})).collect::<Vec<_>>()})).collect::<Vec<_>>();
                Ok(json!({"approvals":approvals}))
            }
            ("chat", "decide") if arg("--session") == id => {
                let i = val("--option=").parse::<usize>()?;
                let text = s
                    .pending
                    .as_ref()
                    .and_then(|q| q.choices.get(i))
                    .ok_or("Unknown choice")?
                    .clone();
                s.answer(arg("--review"), &text)?;
                Ok(json!(true))
            }
            ("answer", _) => {
                s.answer(arg("--revision"), val("--text="))?;
                Ok(json!(true))
            }
            ("retry", _) => {
                ensure(
                    s.phase == "interrupted" && arg("--revision") == s.revision,
                    "Stale retry",
                )?;
                s.revision = unique();
                s.phase = "queued".into();
                Ok(json!(true))
            }
            _ => Err("Unknown command or session".into()),
        }
    })
}
fn main() {
    match command(&env::args().skip(1).collect::<Vec<_>>()) {
        Ok(v) => println!("{}", json!({"ok":true,"result":v})),
        Err(_) => {
            println!(
                "{}",
                json!({"ok":false,"error":{"message":"Request failed. Check configuration, refresh state and review any interrupted turn."}})
            );
            std::process::exit(1)
        }
    }
}
