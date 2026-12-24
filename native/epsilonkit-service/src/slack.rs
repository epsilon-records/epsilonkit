use super::*;
use std::{fs, thread, time::Duration};
use tungstenite::{connect, Message};
#[derive(Clone)]
struct Pair {
    team: String,
    owner: String,
    app: String,
    destination: String,
    parent: Option<String>,
}
fn plain(s: &str) -> Value {
    json!({"type":"plain_text","text":s,"emoji":false})
}
fn blocks(s: &State) -> Vec<Value> {
    let Some(q) = &s.pending else {
        return vec![json!({"type":"section","text":plain("No pending questions.")})];
    };
    let mut buttons=q.choices.iter().enumerate().map(|(i,c)|json!({"type":"button","text":plain(c),"action_id":format!("pick_{i}"),"value":s.revision})).collect::<Vec<_>>();
    buttons.push(json!({"type":"button","text":plain("Custom answer"),"action_id":"custom","value":s.revision}));
    vec![
        json!({"type":"header","text":plain("EpsilonKit · Codex")}),
        json!({"type":"section","text":plain(&q.text)}),
        json!({"type":"actions","elements":buttons}),
    ]
}
fn api(method: &str, data: Value) -> Result<Value> {
    let token = env::var(if method == "apps.connections.open" {
        "SLACK_APP_TOKEN"
    } else {
        "SLACK_BOT_TOKEN"
    })?;
    let agent = ureq::AgentBuilder::new()
        .redirects(0)
        .timeout(Duration::from_secs(8))
        .build();
    let req = agent
        .post(&format!("https://slack.com/api/{method}"))
        .set("Authorization", &format!("Bearer {token}"));
    let res: Value = if data.is_null() {
        req.call()?
    } else {
        req.send_json(data)?
    }
    .into_json()?;
    ensure(res["ok"] == true, "Slack rejected request")?;
    Ok(res)
}
fn field<'a>(v: &'a Value, k: &str) -> Result<&'a str> {
    v[k].as_str()
        .filter(|s| !s.is_empty())
        .ok_or("Missing Slack field".into())
}
fn interaction(p: &Pair, event: &Value) -> Result<Option<Value>> {
    ensure(
        event["team"]["id"] == p.team
            && event["user"]["id"] == p.owner
            && event["api_app_id"] == p.app,
        "Unpaired user",
    )?;
    match field(event, "type")? {
        "block_actions" => {
            let a = &event["actions"][0];
            let rev = field(a, "value")?;
            let action = field(a, "action_id")?;
            transact(|s| {
                ensure(s.revision == rev, "Stale question")?;
                let q = s.pending.as_ref().ok_or("Closed")?;
                if action == "custom" {
                    return Ok(Some(
                        json!({"trigger_id":field(event,"trigger_id")?,"view":{"type":"modal","callback_id":"ek_answer","private_metadata":rev,"title":plain("EpsilonKit"),"submit":plain("Answer"),"blocks":[{"type":"section","text":plain(&q.text)},{"type":"input","block_id":"answer","label":plain("Your reply"),"element":{"type":"plain_text_input","multiline":true,"action_id":"text","max_length":3000}}]}}),
                    ));
                }
                let idx = action
                    .strip_prefix("pick_")
                    .ok_or("Unknown action")?
                    .parse::<usize>()?;
                let text = q.choices.get(idx).ok_or("Unknown option")?.clone();
                s.answer(rev, &text)?;
                Ok(None)
            })
        }
        "view_submission" => {
            let v = &event["view"];
            ensure(v["callback_id"] == "ek_answer", "Unknown modal")?;
            transact(|s| {
                s.answer(
                    field(v, "private_metadata")?,
                    field(&v["state"]["values"]["answer"]["text"], "value")?,
                )
            })?;
            Ok(None)
        }
        _ => Err("Unknown interaction".into()),
    }
}
fn update(p: &Pair, last: &mut String) -> Result<()> {
    let state = transact(|s| Ok(s.clone()))?;
    let path = root()?.join("slack.json");
    let key = json!([p.team, p.owner, p.app, p.destination, p.parent]);
    let mut posted = false;
    if path.try_exists()? {
        let card: Value = serde_json::from_slice(&fs::read(&path)?)?;
        ensure(card["pair"] == key, "Route changed with outstanding card")?;
        if card["revision"] != state.revision || state.pending.is_none() {
            api(
                "chat.update",
                json!({"channel":card["channel"],"ts":card["ts"],"text":"EpsilonKit · Resolved","blocks":[{"type":"section","text":plain("Resolved · Answer recorded in EpsilonKit.")}]}),
            )?;
            fs::remove_file(&path)?;
        } else {
            posted = true
        }
    }
    if !posted && state.pending.is_some() {
        let mut data = json!({"channel":p.destination,"text":"EpsilonKit has a question","blocks":blocks(&state),"unfurl_links":false,"unfurl_media":false});
        if let Some(ts) = &p.parent {
            data["thread_ts"] = json!(ts)
        }
        let res = api("chat.postMessage", data)?;
        let tmp = root()?.join(unique());
        fs::write(
            &tmp,
            serde_json::to_vec(
                &json!({"pair":key,"revision":state.revision,"channel":field(&res,"channel")?,"ts":field(&res,"ts")?}),
            )?,
        )?;
        fs::rename(tmp, path)?;
    }
    let fingerprint = format!("{}:{}", state.revision, state.phase);
    if *last != fingerprint {
        api(
            "views.publish",
            json!({"user_id":p.owner,"view":{"type":"home","blocks":blocks(&state)}}),
        )?;
        *last = fingerprint;
    }
    Ok(())
}
fn socket(p: &Pair) -> Result<()> {
    let endpoint = api("apps.connections.open", Value::Null)?;
    let url = field(&endpoint, "url")?;
    ensure(url.starts_with("wss://"), "TLS required")?;
    let (mut ws, _) = connect(url)?;
    loop {
        let msg = ws.read()?;
        if !msg.is_text() {
            continue;
        }
        let e: Value = serde_json::from_str(msg.to_text()?)?;
        if e["type"] == "disconnect" {
            return Ok(());
        }
        let Some(id) = e["envelope_id"].as_str() else {
            continue;
        };
        let mut ack = json!({"envelope_id":id});
        let mut modal = None;
        if e["type"] == "interactive" {
            match interaction(p, &e["payload"]) {
                Ok(view) => modal = view,
                Err(_) if e["payload"]["type"] == "view_submission" => {
                    ack["payload"] = json!({"response_action":"errors","errors":{"answer":"Question changed or unavailable. Refresh EpsilonKit."}})
                }
                _ => {}
            }
        }
        ws.send(Message::Text(ack.to_string().into()))?;
        if let Some(v) = modal {
            api("views.open", v)?;
        }
    }
}
pub fn listen() -> Result<()> {
    let lease = lock("slack.lock")?;
    lease.try_lock()?;
    let owner = env::var("EK_SLACK_OWNER")?;
    let p = Pair {
        team: env::var("EK_SLACK_TEAM")?,
        app: env::var("EK_SLACK_APP")?,
        destination: env::var("EK_SLACK_CHANNEL").unwrap_or(owner.clone()),
        owner,
        parent: env::var("EK_SLACK_THREAD").ok(),
    };
    for (id, prefix) in [(&p.team, 'T'), (&p.owner, 'U'), (&p.app, 'A')] {
        ensure(
            id.starts_with(prefix) && id.len() > 1 && id.bytes().all(|c| c.is_ascii_alphanumeric()),
            "Invalid pairing",
        )?;
    }
    ensure(
        p.destination == p.owner
            || (p.destination.starts_with(['C', 'G'])
                && p.destination.bytes().all(|c| c.is_ascii_alphanumeric())),
        "Explicit channel ID required",
    )?;
    ensure(
        env::var("SLACK_APP_TOKEN")?.starts_with("xapp-")
            && env::var("SLACK_BOT_TOKEN")?.starts_with("xoxb-")
            && api("auth.test", Value::Null)?["team_id"] == p.team,
        "Wrong workspace",
    )?;
    let pair = p.clone();
    thread::spawn(move || {
        let mut last = String::new();
        loop {
            let ok = update(&pair, &mut last).is_ok();
            if !ok {
                eprintln!("Slack sync unavailable. Check pairing and permissions.")
            }
            thread::sleep(Duration::from_secs(if ok { 3 } else { 30 }));
        }
    });
    loop {
        let _ = socket(&p);
        thread::sleep(Duration::from_secs(5));
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn one_winner_across_clients() -> Result<()> {
        let path = env::temp_dir().join(unique());
        env::set_var("EPSILONKIT_STATE", &path);
        let p = Pair {
            team: "T1".into(),
            owner: "U1".into(),
            app: "A1".into(),
            destination: "U1".into(),
            parent: None,
        };
        let ask = || {
            transact(|s| {
                s.revision = unique();
                s.complete(
                    json!({"kind":"question","message":"Pick one","choices":["one","two"]}),
                )?;
                Ok(s.revision.clone())
            })
        };
        let rev = ask()?;
        let event = json!({"team":{"id":"T1"},"user":{"id":"U1"},"api_app_id":"A1","type":"block_actions","trigger_id":"abc","actions":[{"action_id":"pick_0","value":rev}]});
        for pointer in [
            "/team/id",
            "/user/id",
            "/api_app_id",
            "/actions/0/value",
            "/actions/0/action_id",
        ] {
            let mut bad = event.clone();
            *bad.pointer_mut(pointer).unwrap() = json!("bad");
            assert!(interaction(&p, &bad).is_err());
        }
        let mut custom = event.clone();
        custom["actions"][0]["action_id"] = json!("custom");
        let view = interaction(&p, &custom)?.unwrap();
        assert_eq!(view["view"]["private_metadata"], rev);
        let submit = json!({"team":{"id":"T1"},"user":{"id":"U1"},"api_app_id":"A1","type":"view_submission","view":{"private_metadata":rev,"callback_id":"ek_answer","state":{"values":{"answer":{"text":{"value":"other"}}}}}});
        interaction(&p, &submit)?;
        assert!(interaction(&p, &submit).is_err());
        let next = ask()?;
        assert!(interaction(&p, &event).is_err());
        let mut fresh = event;
        fresh["actions"][0]["value"] = json!(next);
        let (local, remote) = thread::scope(|scope| {
            let local = scope.spawn(|| transact(|s| s.answer(&next, "local")).is_ok());
            let remote = interaction(&p, &fresh).is_ok();
            (local.join().unwrap(), remote)
        });
        assert_ne!(local, remote);
        assert!(interaction(&p, &fresh).is_err());
        let state = transact(|s| Ok(s.clone()))?;
        assert_eq!(state.phase, "queued");
        assert_eq!(state.entries.len(), 4);
        assert_eq!(state.entries[1]["text"], "other");
        assert!(state.pending.is_none());
        fs::remove_dir_all(path)?;
        Ok(())
    }
}
