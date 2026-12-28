use super::*;
use std::time::Instant;

const REFRESH: Duration = Duration::from_secs(3);
const RETRY: Duration = Duration::from_secs(30);

/// The selected chat's workers, read apart from the chat so a slow read never blocks sending.
#[derive(Default)]
pub struct Workers {
    chat: String,
    list: Vec<Value>,
    read: Option<Instant>,
    next: Option<Instant>,
    pending: Option<mpsc::Receiver<Reply>>,
    stale: bool,
}
impl App {
    pub(super) fn tick_workers(&mut self) {
        if self.demo {
            return;
        }
        let chat = self
            .chats
            .get(self.index)
            .map(|c| label(&c["orcaSessionId"]))
            .unwrap_or_default();
        let w = &mut self.workers;
        if w.chat != chat {
            *w = Workers {
                chat,
                ..Workers::default()
            };
        }
        if let Some(reply) = w.pending.as_ref().and_then(|rx| rx.try_recv().ok()) {
            w.pending = None;
            w.stale = reply.is_err();
            if let Ok(data) = reply {
                w.list = data["workers"].as_array().cloned().unwrap_or_default();
                w.read = Some(Instant::now());
            }
            w.next = Some(Instant::now() + if w.stale { RETRY } else { REFRESH });
        }
        if w.chat.is_empty() || w.pending.is_some() || w.next.is_some_and(|t| t > Instant::now()) {
            return;
        }
        let (tx, rx) = mpsc::channel();
        let args = ["orchestration", "worker-watch", "--session", &w.chat]
            .map(String::from)
            .to_vec();
        thread::spawn(move || {
            let _ = tx.send(cli(args));
        });
        w.pending = Some(rx);
    }
}
fn state_words(state: &str) -> &'static str {
    match state {
        "starting" => "Starting",
        "running" => "Running",
        "waiting" | "coordinator" => "Waiting on coordinator",
        "saving" => "Saving result",
        "failed" => "Failed",
        "unexpected" => "Stopped unexpectedly",
        "stopping" => "Stopping",
        "needs-you" => "Waiting on you",
        "idle" => "Idle",
        _ => "Status unavailable",
    }
}
fn elapsed_words(ms: u64) -> String {
    let s = ms / 1000;
    match (s / 3600, s / 60 % 60, s % 60) {
        (0, 0, s) => format!("{s}s"),
        (0, m, s) => format!("{m}m {s}s"),
        (h, m, s) => format!("{h}h {m}m {s}s"),
    }
}
fn push(out: &mut Vec<Line<'static>>, w: &Value, since: u64, depth: usize, dim: Color) {
    let state = label(&w["state"]);
    let ended = matches!(state.as_str(), "failed" | "unexpected" | "saving");
    let elapsed = w["elapsedMs"]
        .as_f64()
        .map(|ms| elapsed_words(ms as u64 + if ended { 0 } else { since }));
    let facts: Vec<String> = [
        Some(state_words(&state).to_owned()),
        elapsed,
        Some(label(&w["timing"])),
    ]
    .into_iter()
    .flatten()
    .filter(|s| !s.is_empty())
    .collect();
    let pad = "  ".repeat(depth);
    let first_line = |v: &Value| label(&json!(v.as_str().unwrap_or("").lines().next()));
    out.push(Line::from(format!("{pad}{}", first_line(&w["title"]))).bold());
    out.push(Line::from(format!("{pad}  {}", facts.join(" · "))).fg(dim));
    let failed = matches!(state.as_str(), "failed" | "unexpected") && w["reason"].is_string();
    let detail = first_line(&w[if failed { "reason" } else { "summary" }]);
    if !detail.is_empty() {
        out.push(Line::from(format!("{pad}  {detail}")).fg(dim));
    }
    for helper in w["helpers"].as_array().into_iter().flatten() {
        push(out, helper, since, depth + 1, dim);
    }
}
/// The panel's lines, elapsed counted on from the last read; empty when the chat has no workers.
pub fn lines(w: &Workers, dim: Color) -> Vec<Line<'static>> {
    if w.list.is_empty() {
        return Vec::new();
    }
    let since = w.read.map_or(0, |t| t.elapsed().as_millis() as u64);
    let mut out = vec![Line::from(vec![
        "WORKERS  ".bold(),
        format!("{:02}", w.list.len()).fg(dim),
        if w.stale { "   last known state" } else { "" }.fg(dim),
    ])];
    for worker in &w.list {
        push(&mut out, worker, since, 0, dim);
    }
    out
}
pub fn sample() -> Workers {
    Workers {
        list: vec![
            json!({"title":"Check restored tabs","state":"running","elapsedMs":252000,"timing":"usually 3m to 41m left","summary":"Bash: pnpm test","helpers":[]}),
        ],
        read: Some(Instant::now()),
        ..Workers::default()
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn text(list: Vec<Value>, seconds_ago: u64) -> Vec<String> {
        let w = Workers {
            list,
            read: Instant::now().checked_sub(Duration::from_secs(seconds_ago)),
            ..Workers::default()
        };
        lines(&w, Color::Gray)
            .iter()
            .map(|l| l.to_string())
            .collect()
    }
    #[test]
    fn ticks_open_workers_and_freezes_failed_ones() {
        let helper = json!({"title":"Helper","state":"starting","elapsedMs":null,"timing":"no time estimate yet","summary":""});
        let out = text(
            vec![
                json!({"title":"Fix\u{1b}[31m it\nmore","state":"running","elapsedMs":60000,"timing":"","summary":"Read: a.ts","helpers":[helper]}),
                json!({"title":"Broken","state":"failed","elapsedMs":60000,"timing":"","reason":"Exit 1","summary":"old"}),
            ],
            5,
        );
        assert_eq!(
            out[1..],
            [
                "Fix[31m it",
                "  Running · 1m 5s",
                "  Read: a.ts",
                "  Helper",
                "    Starting · no time estimate yet",
                "Broken",
                "  Failed · 1m 0s",
                "  Exit 1"
            ]
        );
        assert!(text(vec![], 5).is_empty());
    }
}
