use super::*;
const INK: Color = Color::Rgb(18, 18, 21);
const SUN: Color = Color::Rgb(255, 222, 48);
const MINT: Color = Color::Rgb(118, 232, 186);
const LILAC: Color = Color::Rgb(192, 168, 255);
fn badge(s: impl Into<String>, c: Color) -> Span<'static> {
    Span::styled(format!(" {} ", s.into()), Style::new().fg(INK).bg(c).bold())
}
fn row(r: Rect, y: u16) -> Rect {
    Rect::new(r.x, r.y + y, r.width, 1)
}
pub fn draw(f: &mut Frame, a: &App) {
    let bounds = f.area();
    let (bg, fg, side, dim, rule) = if a.light {
        (
            Color::Rgb(252, 250, 242),
            INK,
            Color::Rgb(239, 237, 228),
            Color::Rgb(86, 85, 91),
            INK,
        )
    } else {
        (
            INK,
            Color::Rgb(246, 245, 238),
            Color::Rgb(31, 31, 36),
            Color::Rgb(173, 171, 187),
            Color::Rgb(79, 78, 88),
        )
    };
    f.render_widget(Block::default().bg(bg).fg(fg), bounds);
    if bounds.width < 46 || bounds.height < 16 {
        f.render_widget(
            Paragraph::new("EpsilonKit · resize to 46×16 or larger"),
            bounds,
        );
        return;
    }
    if let Mode::Review { item, choice } = &a.mode {
        let area = bounds.inner(Margin::new(2, 1));
        f.render_widget(
            Line::from(badge(
                if std::env::var_os("EPSILONKIT_NATIVE").is_some() {
                    "ANSWER QUESTION"
                } else {
                    "REVIEW APPROVAL"
                },
                SUN,
            )),
            row(area, 0),
        );
        let chat = &a.chats[a.index];
        f.render_widget(
            Line::from(format!(
                "{} / {}",
                label(&chat["agent"]),
                label(&chat["title"])
            ))
            .fg(dim),
            row(area, 1),
        );
        if !actions::review_fits(item, bounds.width, bounds.height) {
            f.render_widget(
                Paragraph::new("Enlarge the terminal or use desktop. Esc to cancel.")
                    .wrap(Wrap { trim: false }),
                row(area, 2),
            );
            return;
        }
        let lines = actions::review_lines(item);
        let first = lines.len() - item["options"].as_array().unwrap().len();
        let mut y = 2;
        for (i, s) in lines.iter().enumerate() {
            let selected = choice.is_some_and(|c| first + c == i);
            for chunk in s.as_bytes().chunks((bounds.width - 8) as usize) {
                let text = String::from_utf8_lossy(chunk);
                let line = if selected {
                    Line::from(badge(format!("> {text}"), SUN))
                } else {
                    Line::from(format!(" {text}"))
                };
                f.render_widget(line, row(area, y));
                y += 1;
            }
        }
        f.render_widget(
            Line::from(if a.input_locked() {
                "Submitting…"
            } else {
                "↑ ↓ Choose   Enter Confirm   Esc Back"
            })
            .bold(),
            row(area, area.height - 1),
        );
        return;
    }
    let [head, body, foot] = Layout::vertical([
        Constraint::Length(3),
        Constraint::Min(1),
        Constraint::Length(3),
    ])
    .areas(bounds);
    let chat = a.chats.get(a.index).cloned().unwrap_or_default();
    let repo = label(&chat["repo"]);
    let branch = label(&chat["workspace"]);
    let name = if repo.is_empty() {
        "".to_owned()
    } else {
        format!("   {repo}  /  {branch}")
    };
    f.render_widget(
        Block::default()
            .borders(Borders::BOTTOM)
            .border_type(BorderType::Thick)
            .border_style(rule),
        head,
    );
    let mut title = row(head, 1);
    title.width -= 13;
    f.render_widget(
        Line::from(vec!["  ".into(), badge("ϟ EPSILONKIT", SUN), name.bold()]),
        title,
    );
    f.render_widget(
        Line::from(vec![
            badge(
                if a.demo {
                    "DEMO"
                } else if a.chats.is_empty() {
                    "TUI"
                } else {
                    "LOCAL"
                },
                if a.demo { LILAC } else { MINT },
            ),
            "  ".into(),
        ])
        .right_aligned(),
        row(head, 1),
    );
    let wide = body.width >= 90;
    let [rail, main] = Layout::horizontal([
        Constraint::Length(if wide { 29 } else { 0 }),
        Constraint::Min(1),
    ])
    .areas(body);
    if wide {
        f.render_widget(
            Block::default()
                .bg(side)
                .borders(Borders::RIGHT)
                .border_type(BorderType::Thick)
                .border_style(rule),
            rail,
        );
        let pad = rail.inner(Margin::new(2, 0));
        f.render_widget(
            Line::from(vec![
                "CHATS  ".bold(),
                format!("{:02}", a.chats.len()).fg(dim),
            ]),
            row(pad, 1),
        );
        let count = ((rail.height - 4) / 3) as usize;
        let first = (a.index / count) * count;
        for (i, c) in a.chats.iter().enumerate().skip(first).take(count) {
            let y = 3 + (i - first) as u16 * 3;
            let selected = a.index == i;
            let mut item = row(pad, y);
            let mut text = label(&c["title"]);
            if text.is_empty() {
                text = label(&c["agent"])
            }
            if selected {
                f.render_widget(Block::default().bg(SUN).fg(INK), item)
            }
            item.x += 1;
            item.width -= 2;
            f.render_widget(
                Line::from(format!("{} {text}", if selected { "▸" } else { " " })).bold(),
                item,
            );
            f.render_widget(
                Line::from(format!("  {} · {}", label(&c["agent"]), label(&c["state"]))).fg(dim),
                row(item, 1),
            );
        }
        f.render_widget(
            Line::from(if a.demo {
                "Sample conversations"
            } else {
                "Tab  next chat"
            })
            .fg(dim),
            row(pad, rail.height - 2),
        );
    }
    let inner = main.inner(Margin::new(3, 0));
    let mut workers = if matches!(a.mode, Mode::Chat) {
        workers::lines(&a.workers, dim)
    } else {
        Vec::new()
    };
    // The conversation keeps at least half the space; the panel says how much it leaves out.
    let panel = (workers.len() as u16).min(inner.height.saturating_sub(10) / 2);
    let hidden = workers.len() - panel as usize;
    if hidden > 0 && panel > 0 {
        workers.truncate(panel as usize - 1);
        workers.push(
            Line::from(format!(
                "… {} more lines · enlarge the window, or run orchestration worker-watch",
                hidden + 1
            ))
            .fg(dim),
        );
    }
    let [topic, history, crew, status, input, _pad] = Layout::vertical([
        Constraint::Length(3),
        Constraint::Min(1),
        Constraint::Length(panel),
        Constraint::Length(1),
        Constraint::Length(5),
        Constraint::Length(1),
    ])
    .areas(inner);
    let agent = label(&chat["agent"]).to_uppercase();
    let title = label(&chat["title"]);
    f.render_widget(
        Line::from(vec![
            if title.is_empty() {
                "Conversations".bold()
            } else {
                title.bold()
            },
            "   ".into(),
            label(&chat["state"]).fg(dim),
        ]),
        row(topic, 1),
    );
    let mut lines = Vec::new();
    for e in &a.entries {
        let role = label(&e["role"]);
        let kind = label(&e["kind"]);
        let tag = match role.as_str() {
            "user" => badge("YOU", LILAC),
            "assistant" => badge(&agent, MINT),
            _ => badge(kind.to_uppercase(), SUN),
        };
        lines.push(Line::from(tag));
        lines.push(Line::default());
        let text = e["text"]
            .as_str()
            .or_else(|| e["name"].as_str())
            .unwrap_or("");
        for line in text.lines() {
            lines.push(Line::from(
                line.chars().filter(|c| !c.is_control()).collect::<String>(),
            ))
        }
        if e["pending"] == true {
            lines.push(Line::from("Ctrl+P to review approvals · Questions in desktop").bold())
        }
        lines.push(Line::default())
    }
    let transcript = Paragraph::new(lines).wrap(Wrap { trim: false });
    let offset = (transcript.line_count(history.width) as u16)
        .saturating_sub(history.height)
        .saturating_sub(a.scroll);
    if let Mode::New { trees, index } = &a.mode {
        f.render_widget(ratatui::widgets::Clear, main);
        f.render_widget(Block::default().bg(bg).fg(fg), main);
        let tree = &trees[*index];
        f.render_widget(
            Line::from(badge(
                format!("NEW CHAT  /  {}", a.provider.to_uppercase()),
                SUN,
            )),
            row(inner, 1),
        );
        f.render_widget(
            Paragraph::new(format!(
                "Workspace {} of {}   ·   Tab to change before typing\n{}\n{}",
                index + 1,
                trees.len(),
                label(&tree["path"]),
                label(&tree["branch"])
            ))
            .wrap(Wrap { trim: false }),
            history,
        );
    } else {
        f.render_widget(transcript.scroll((offset, 0)), history);
    }
    f.render_widget(Paragraph::new(workers), crew);
    f.render_widget(Line::from(a.notice.as_str()).fg(dim), status);
    let hint = if a.draft.is_empty() {
        if matches!(a.mode, Mode::New { .. }) {
            "Start a conversation…"
        } else if a.demo {
            "Ask a follow-up…"
        } else {
            "Message this chat…"
        }
    } else {
        &a.draft
    };
    let content = Line::from(vec![
        " ❯  ".bold(),
        hint.fg(if a.draft.is_empty() { dim } else { fg }),
    ]);
    let x = content.width() as u16;
    let shift = x.saturating_sub(input.width - 3);
    let block = Block::bordered()
        .border_type(BorderType::Thick)
        .border_style(if a.light { INK } else { SUN })
        .title_bottom(
            Line::from(if a.demo {
                badge("READ ONLY", SUN)
            } else {
                badge("ENTER ↵", SUN)
            })
            .right_aligned(),
        );
    f.render_widget(
        Paragraph::new(vec![Line::default(), content])
            .block(block)
            .scroll((0, shift)),
        input,
    );
    if !a.demo && (!a.chats.is_empty() || matches!(a.mode, Mode::New { .. })) {
        f.set_cursor_position((
            input.x + 1 + if a.draft.is_empty() { 4 } else { x - shift },
            input.y + 2,
        ))
    }

    f.render_widget(Block::default().bg(side), foot);
    let keys = if matches!(a.mode, Mode::New { .. }) {
        " Tab Workspace   Enter Send   Esc Cancel"
    } else if a.demo {
        "  ^T  Theme     PgUp/Dn  Scroll     Esc  Quit"
    } else if bounds.width >= 90 {
        "  ^N New chat    ^P Approvals    ^T Theme    ^R Refresh    PgUp/Dn Scroll    Esc Quit"
    } else {
        " ^N New  ^P Approvals  Tab Chats  Esc Quit"
    };
    f.render_widget(Line::from(keys).fg(dim), row(foot, 1));
}
