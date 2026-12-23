# Bots: Google

Google commands (Gmail, Calendar, Drive, Docs, Sheets, Contacts) act **as your owner**, like `eki linear`.

## Commands

<!-- oxfmt-ignore -->
| Job | Command |
| --- | --- |
| Check Google status and enabled services | `eki google status`; off until your owner turns it on (`eki bot connectors --offer google` asks), then works as your owner |
| Connect Google when your owner asks | `eki bot connectors --offer google`: shows a Connect card using the Google already set up on this computer |
| Show or change default Google account | `eki google default` / `eki google default <email>` (one of the connected accounts) |
| Set up Google from scratch (setup card asked, or `--offer google` says Google isn't set up here) | `eki skills get eki-cli --reference google-setup` first, then `eki bot google-setup show` |
| Search or read Gmail | `eki gmail search "<Gmail search>"`, then `eki gmail read <gmail:thread:…>` (`--offset` pages long threads; `--download <gmail:att:…>` saves attachments) |
| Draft, reply to, or forward Gmail | `eki gmail draft --to <email> --subject '<text>' --body-file -` (`--reply-to <gmail:msg:…> [--reply-all]`, `--forward <msg>`, `--draft <ref>` to revise after feedback) |
| Send Gmail | `eki gmail send <gmail:draft:…>` only when the person asked you to send it; otherwise leave the draft for your owner. Automations draft unless told to send. |
| Archive, mark read, or label Gmail | `eki gmail archive\|mark-read <refs>`, `eki gmail label <refs> --add <label> --remove <label>` |
| Read Calendar | `eki calendar list [--from <day> --to <day>]`, `eki calendar get <ref>`, `--calendars` lists shared ones (times use the calendar's zone shown after "Now:") |
| Find a time and book a meeting | `eki calendar suggest-time --with <emails> --duration 30m`, then `eki calendar create --title '...' --start <time> --with ...` (`--meet` only when asked; guests are emailed unless `--no-notify`) |
| Move, cancel, or answer a Calendar event | `eki calendar update <ref> --start <time>` (`--start <day> --all-day` makes it all-day), `eki calendar delete <ref>`, `eki calendar respond <ref> accept\|decline\|maybe` (one occurrence unless `--series`) |
| Find someone's email by name | `eki contacts find '<name>'` (with several matches, ask which one) |
| Find, read, or download Drive files | `eki drive search '<words>' [--in <folder>]`, `eki drive list <folder>`, `eki drive read <file>` (Docs, Sheets, Slides, and PDFs as text), `eki drive read --download <file>` saves it |
| Upload, file, or share Drive files | `eki drive upload <path> [--folder <folder>] [--convert]`, `eki drive mkdir '<name>'`, `eki drive move <file> <folder>`, `eki drive share <file> --with <emails> --role reader\|commenter\|writer` |
| Read or create a Google Doc | `eki docs read <doc>` (includes comments and pending suggestions), `eki docs create '<title>' --body-file <md>`, `eki docs append <doc> --body-file <md>` |
| Proofread, edit, or comment on a Google Doc | `eki docs replace <doc> --pairs-file - --suggest` with `[{"old":"exact text","new":"fix"}]` so your owner accepts or rejects each fix (copy `old` verbatim from `docs read`); `eki docs comment <doc> --on '<exact quote>' --body '<text>'` notes without editing |
| Read or write a Google Sheet | `eki sheets read <sheet> [--tab '<name>'] [--range A1:F50]`, `eki sheets write\|append <sheet> --values '[[...]]'`, `eki sheets upsert <sheet> --key <column> --values ...`, `eki sheets create '<title>'` |

## Attribution

When someone other than your owner asked, `eki gmail draft`, `eki calendar create`, and `eki docs comment` automatically end what you write with `"asked by <name> via <you>"`, and `eki drive share` puts it in the invite email.
