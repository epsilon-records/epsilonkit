use crossterm::{
    event::{self, Event, KeyCode as K, KeyEventKind, KeyModifiers as M},
    execute,
    terminal::*,
};
use ratatui::{prelude::*, widgets::*};
use serde_json::{json, Value};
use std::{io, process::Command, sync::mpsc, thread, time::Duration};

mod actions;
mod view;
mod workers;
use actions::Mode;
type Reply = Result<Value, String>;
fn cli(args: Vec<String>) -> Reply {
    let cli = std::env::var_os("EPSILONKIT_CLI").unwrap_or_else(|| "epsilonkit".into());
    let mut command = if let Some(node) = std::env::var_os("EPSILONKIT_NODE") {
        let mut cmd = Command::new(node);
        cmd.arg(cli);
        cmd
    } else {
        Command::new(cli)
    };
    let out = command
        .args(args)
        .arg("--json")
        .output()
        .map_err(|e| e.to_string())?;
    let data: Value = serde_json::from_slice(&out.stdout)
        .map_err(|_| "Cannot reach EpsilonKit. Start the desktop and refresh.")?;
    if !out.status.success() || data["ok"] != true {
        return Err(data["error"]["message"]
            .as_str()
            .unwrap_or("Runtime request failed")
            .to_owned());
    }
    Ok(data["result"].clone())
}
fn label(v: &Value) -> String {
    v.as_str()
        .unwrap_or_default()
        .chars()
        .filter(|c| !c.is_control())
        .collect()
}
#[derive(Default)]
struct App {
    mode: Mode,
    provider: String,
    chats: Vec<Value>,
    index: usize,
    entries: Vec<Value>,
    draft: String,
    notice: String,
    light: bool,
    demo: bool,
    scroll: u16,
    pending: Option<(String, mpsc::Receiver<Reply>)>,
    reload: Option<std::time::Instant>,
    workers: workers::Workers,
}
impl App {
    fn request(&mut self, op: &str) {
        // A read is side-effect free. Drop its receiver when the user sends or switches chats.
        if op != "read" && matches!(&self.pending, Some((op, _)) if op == "read") {
            self.pending = None;
        }
        if self.demo || self.pending.is_some() {
            return;
        }
        self.reload = None;
        let mut args = vec!["agent".into(), op.into()];
        if op == "worktrees" {
            args = vec!["worktree".into(), "list".into()]
        } else if op == "launch" {
            let Mode::New { trees, index } = &self.mode else {
                return;
            };
            args.extend([
                "--agent".into(),
                self.provider.clone(),
                "--worktree".into(),
                label(&trees[*index]["id"]),
                "--surface".into(),
                "chat".into(),
                format!("--prompt={}", self.draft),
            ]);
        } else if matches!(op, "approvals" | "decide") {
            args = vec![
                "chat".into(),
                op.into(),
                "--session".into(),
                label(&self.chats[self.index]["orcaSessionId"]),
            ];
            if op == "decide" {
                let Mode::Review {
                    item,
                    choice: Some(i),
                } = &self.mode
                else {
                    return;
                };
                args.extend([
                    "--review".into(),
                    label(&item["token"]),
                    format!("--option={}", label(&item["options"][*i]["id"])),
                ]);
            }
        } else if op != "list" {
            let Some(id) = self
                .chats
                .get(self.index)
                .and_then(|c| c["orcaSessionId"].as_str())
            else {
                return;
            };
            args.extend(["--id".into(), id.to_owned()]);
            if op == "send" {
                if let Some(rev) = self.chats[self.index]["nativeRevision"].as_str() {
                    if self.chats[self.index]["state"] == "waiting" {
                        args = vec!["answer".into()];
                    }
                    args.extend(["--revision".into(), rev.into()]);
                }
                args.push(format!("--text={}", self.draft))
            }
        }
        let (tx, rx) = mpsc::channel();
        thread::spawn(move || {
            let _ = tx.send(cli(args));
        });
        self.pending = Some((op.into(), rx));
        if op != "read" || self.entries.is_empty() {
            self.notice = format!("{}…", op);
        }
    }
    fn tick(&mut self) {
        self.tick_workers();
        if self.reload.is_some_and(|t| t <= std::time::Instant::now()) {
            self.request("read")
        }
        let Some((_, rx)) = &self.pending else { return };
        let Ok(result) = rx.try_recv() else { return };
        let (op, _) = self.pending.take().unwrap();
        self.notice.clear();
        let data = match result {
            Ok(v) => v,
            Err(e) => {
                if op == "decide" {
                    self.mode = Mode::Chat;
                }
                if matches!(op.as_str(), "read" | "approvals" | "decide" | "worktrees")
                    && !self.chats.is_empty()
                {
                    self.reload = Some(std::time::Instant::now() + Duration::from_secs(10));
                }
                self.notice = e;
                return;
            }
        };
        match op.as_str() {
            "worktrees" | "launch" | "approvals" | "decide" => self.action_reply(&op, &data),
            "list" => {
                let old = self
                    .chats
                    .get(self.index)
                    .map(|c| c["orcaSessionId"].clone());
                self.chats = data["agents"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter(|c| c["kind"] == "chat" && c["orcaSessionId"].is_string())
                    .cloned()
                    .collect();
                self.index = self
                    .chats
                    .iter()
                    .position(|c| Some(&c["orcaSessionId"]) == old.as_ref())
                    .unwrap_or(0);
                self.entries.clear();
                if self.chats.is_empty() {
                    self.notice = "Ctrl+N  Start a conversation".into()
                } else {
                    self.request("read")
                }
            }
            "send" => {
                self.draft.clear();
                self.scroll = 0;
                self.request("read")
            }
            _ => {
                self.entries = data["entries"].as_array().cloned().unwrap_or_default();
                if data["limited"] == true {
                    self.notice = "Showing recent history".into()
                }
                if data["revision"].is_string() && std::env::var_os("EPSILONKIT_NATIVE").is_some() {
                    if !self.draft.is_empty()
                        && self.chats[self.index]["nativeRevision"] != data["revision"]
                    {
                        self.notice =
                            "Session changed. Clear draft with Ctrl+U and refresh.".into();
                        return;
                    }
                    self.chats[self.index]["nativeRevision"] = data["revision"].clone();
                    if data["state"] == "waiting" {
                        self.notice = "Ctrl+P for choices or type an answer".into();
                    }
                }
                if data["state"].is_string() {
                    self.chats[self.index]["state"] = data["state"].clone()
                }
                // Desktop can start a turn even when the last response was complete.
                let seconds = if data["state"] == "working" { 3 } else { 10 };
                self.reload = Some(std::time::Instant::now() + Duration::from_secs(seconds));
            }
        }
    }
    fn input_locked(&self) -> bool {
        matches!(&self.pending, Some((op, _)) if op != "read")
    }
    fn key(&mut self, k: event::KeyEvent) -> bool {
        if self.actions(k) {
            return true;
        }
        let ctrl = k.modifiers.contains(M::CONTROL);
        match k.code {
            K::Esc => return false,
            K::Char('c' | 'q') if ctrl => return false,
            K::Char('t') if ctrl => self.light = !self.light,
            K::PageUp => self.scroll = self.scroll.saturating_add(5),
            K::PageDown => self.scroll = self.scroll.saturating_sub(5),
            _ if self.demo => {}
            _ if self.input_locked() => {}
            K::Backspace => {
                self.draft.pop();
            }
            K::Char('u') if ctrl => self.draft.clear(),
            K::Char(c)
                if !ctrl
                    && (!self.chats.is_empty() || matches!(self.mode, Mode::New { .. }))
                    && !c.is_control() =>
            {
                self.draft.push(c)
            }
            K::Enter if !self.draft.trim().is_empty() => self.request("send"),
            K::Char('r') if ctrl && self.draft.is_empty() => self.request("list"),
            K::Tab | K::BackTab if !self.chats.is_empty() && self.draft.is_empty() => {
                let n = self.chats.len();
                self.index = (self.index + if k.code == K::Tab { 1 } else { n - 1 }) % n;
                self.scroll = 0;
                self.entries.clear();
                self.request("read")
            }
            _ => {}
        }
        true
    }
}
fn preview() -> App {
    let mut chats = Vec::new();
    for (title, state) in [
        ("Chat-first startup", "done"),
        ("Workspace themes", "idle"),
        ("CLI installation", "idle"),
        ("Project onboarding", "idle"),
    ] {
        chats.push(json!({"title":title,"repo":"epsilonkit","workspace":"main","agent":"codex","state":state}))
    }
    App {
        demo: true,
        chats,
        entries: vec![
            json!({"role":"user","text":"Can you fix the startup flow and check that my chat survives a restart?"}),
            json!({"role":"assistant","text":"I found two issues. A new profile opens a shell before the composer loads, and restored tabs can lose their workspace host."}),
            json!({"kind":"tool","text":"pnpm test   ·   27 passed   ·   0 failed"}),
            json!({"role":"assistant","text":"Both fixes are in. New profiles open on chat. After a restart, the conversation is back and the terminal keeps its history."}),
        ],
        workers: workers::sample(),
        ..App::default()
    }
}
struct Cleanup;
impl Drop for Cleanup {
    fn drop(&mut self) {
        let _ = disable_raw_mode();
        let _ = execute!(
            io::stdout(),
            event::DisableBracketedPaste,
            LeaveAlternateScreen,
            crossterm::cursor::Show
        );
    }
}
fn main() -> io::Result<()> {
    let args: Vec<_> = std::env::args().skip(1).collect();
    if args.iter().any(|a| {
        !matches!(
            a.as_str(),
            "--light" | "--dark" | "--demo" | "--agent=pi" | "--agent=codex"
        )
    }) {
        println!("epsilonkit tui [--light | --dark] [--demo] [--agent=codex|pi]\nTab switch chat · Ctrl+R refresh · Ctrl+T theme · Ctrl+U clear · Esc exit");
        return Ok(());
    }
    let mut app = if args.iter().any(|a| a == "--demo") {
        preview()
    } else {
        App::default()
    };
    app.provider = if args.iter().any(|a| a == "--agent=pi") {
        "pi"
    } else {
        "codex"
    }
    .into();
    app.light = args.iter().any(|a| a == "--light");
    enable_raw_mode()?;
    let _cleanup = Cleanup;
    execute!(
        io::stdout(),
        EnterAlternateScreen,
        event::EnableBracketedPaste
    )?;
    let mut terminal = Terminal::new(CrosstermBackend::new(io::stdout()))?;
    app.request("list");
    loop {
        app.tick();
        terminal.draw(|f| view::draw(f, &app))?;
        if event::poll(Duration::from_millis(if app.pending.is_some() {
            100
        } else {
            1000
        }))? {
            match event::read()? {
                Event::Key(k) if k.kind != KeyEventKind::Release && !app.key(k) => break,
                Event::Paste(text)
                    if !app.demo
                        && (matches!(app.mode, Mode::New { .. })
                            || (matches!(app.mode, Mode::Chat) && !app.chats.is_empty()))
                        && !app.input_locked() =>
                {
                    app.draft
                        .extend(text.chars().map(|c| if c.is_control() { ' ' } else { c }));
                }
                _ => {}
            }
        }
    }
    Ok(())
}
