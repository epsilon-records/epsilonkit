use super::*;

#[derive(Default)]
pub(super) enum Mode {
    #[default]
    Chat,
    New {
        trees: Vec<Value>,
        index: usize,
    },
    Review {
        item: Value,
        choice: Option<usize>,
    },
}

impl App {
    pub(super) fn actions(&mut self, k: event::KeyEvent) -> bool {
        if self.demo || self.input_locked() {
            return false;
        }
        let ctrl = k.modifiers.contains(M::CONTROL);
        match &mut self.mode {
            Mode::Chat => match k.code {
                K::Char('n') if ctrl && self.draft.is_empty() => self.request("worktrees"),
                K::Char('p') if ctrl && !self.chats.is_empty() => self.request("approvals"),
                _ => return false,
            },
            Mode::New { trees, index } => match k.code {
                K::Esc => {
                    self.draft.clear();
                    self.mode = Mode::Chat;
                    self.request("list")
                }
                K::Tab if self.draft.is_empty() => *index = (*index + 1) % trees.len(),
                K::Enter if !self.draft.trim().is_empty() => self.request("launch"),
                K::Enter | K::BackTab => {}
                K::Char('r') if ctrl => {}
                _ => return false,
            },
            Mode::Review { item, choice } => {
                let n = item["options"].as_array().unwrap().len();
                match k.code {
                    K::Esc => {
                        self.mode = Mode::Chat;
                        self.request("read")
                    }
                    K::Down | K::Tab => *choice = Some(choice.map_or(0, |v| (v + 1) % n)),
                    K::Up => *choice = Some(choice.map_or(n - 1, |v| (v + n - 1) % n)),
                    K::Enter if choice.is_some() && k.kind == KeyEventKind::Press => {
                        if let Ok((w, h)) = size() {
                            if review_fits(item, w, h) {
                                self.request("decide")
                            }
                        }
                    }
                    _ => {}
                }
            }
        }
        true
    }

    pub(super) fn action_reply(&mut self, op: &str, data: &Value) {
        match op {
            "worktrees" => {
                let trees: Vec<_> = data["worktrees"]
                    .as_array()
                    .into_iter()
                    .flatten()
                    .filter(|w| {
                        w["hostId"] == "local" && w["id"].is_string() && w["isBare"] == false
                    })
                    .cloned()
                    .collect();
                if trees.is_empty() {
                    self.notice = "Add a local Git project in desktop first.".into();
                    return;
                }
                self.mode = Mode::New { trees, index: 0 }
            }
            "launch" => {
                self.mode = Mode::Chat;
                let title = std::mem::take(&mut self.draft);
                self.entries.clear();
                self.scroll = 0;
                if data["outcome"]["kind"] != "structured"
                    || !data["outcome"]["sessionId"].is_string()
                {
                    self.notice = "Check desktop for launch status before retrying.".into();
                    return;
                }
                let id = &data["outcome"]["sessionId"];
                self.chats.push(
                    json!({"epsilonkitSessionId":id,"kind":"chat","agent":self.provider,"title":title}),
                );
                self.index = self.chats.len() - 1;
                self.request("read")
            }
            "approvals" => {
                if let Some(item) = data["approvals"]
                    .as_array()
                    .and_then(|a| a.first())
                    .filter(|i| i["options"].as_array().is_some_and(|o| !o.is_empty()))
                {
                    self.mode = Mode::Review {
                        item: item.clone(),
                        choice: None,
                    }
                } else {
                    self.notice = "No supported pending approval. Check desktop.".into();
                    self.reload = Some(std::time::Instant::now() + Duration::from_secs(10));
                }
            }
            "decide" => {
                self.mode = Mode::Chat;
                self.request("read")
            }
            _ => unreachable!(),
        }
    }
}

// Show untrusted provider content as escaped data. A decision requires every detail to fit.
pub(super) fn review_lines(item: &Value) -> Vec<String> {
    let escaped = |v: &Value| {
        v.as_str()
            .unwrap_or("")
            .chars()
            .flat_map(char::escape_default)
            .collect::<String>()
    };
    let mut lines = Vec::new();
    for d in item["details"].as_array().into_iter().flatten() {
        lines.push(
            d.as_str()
                .unwrap_or("")
                .chars()
                .flat_map(char::escape_default)
                .collect(),
        )
    }
    for option in item["options"].as_array().into_iter().flatten() {
        let intent =
            if option["intent"] == "answer" && std::env::var_os("EPSILONKIT_NATIVE").is_some() {
                "ANSWER"
            } else if option["intent"] == "allow_once" {
                "ALLOW ONCE"
            } else {
                "DENY ONCE"
            };
        lines.push(format!(
            "{}   {} {} {}",
            intent,
            escaped(&option["label"]),
            escaped(&option["description"]),
            escaped(&option["preview"])
        ))
    }
    lines
}
pub(super) fn review_fits(item: &Value, w: u16, h: u16) -> bool {
    let width = w.saturating_sub(8) as usize;
    h >= 16
        && width >= 42
        && review_lines(item)
            .iter()
            .map(|s| s.len().max(1).div_ceil(width))
            .sum::<usize>()
            + 7
            <= h as usize
}
