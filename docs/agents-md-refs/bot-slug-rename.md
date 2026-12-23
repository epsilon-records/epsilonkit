# Renaming a bot

A bot has two names:

- Its **display name**, the `name` on the bot record. It is what `eki bot list` and the sidebar show.
- Its **slug** (called `folder` on the record), the folder name under `~/.orca/bots/<slug>`. This is where
  its `SOUL.md`, `MEMORY.md`, memory files, skills and `bot.json` mirror live.

## The authoritative store

The EpsilonKit runtime daemon is the source of truth. `~/.orca/bots/<slug>/bot.json` is a **mirror** written
from the runtime record (`writeBotHome`), never the other way around. Editing `bot.json` by hand does not
rename a bot.

The runtime persists bots through `BotPersistence.saveBot` into the profile-state database under the
`bots` domain, and each home's folder workspace into the `folderWorkspaces` domain. `bots.list` reads
those records back. So a rename must go through `bots.update` (or the `eki bot rename` CLI), which writes
the same store `bot create` and `bot set` use.

## Display name

Rename the display name with the already-supported `bots.update` field:

```sh
eki bot rename --bot <name-or-id> --name "First Last (Title)"
```

`bots.update` refuses a name another bot holds (`bot_name_taken`) and validates it against `BotNameSchema`.
The runtime updates the hidden Bots project group's folder-workspace `name` and rewrites the bot's home
files, so the sidebar and `eki bot list` agree. The slug does not change.

## Slug

Rename the home folder with:

```sh
eki bot rename --bot <name-or-id> --slug <new-slug>
```

Both flags may be combined. The slug must match `^[a-z0-9]+(?:-[a-z0-9]+)*$` (`botFolderName` produces
this shape from a display name) and must not be held by another bot (`bot_folder_taken`) or already exist
on disk.

The runtime performs the slug change inside the bot controller's serialized queue:

1. Validate the new slug: schema shape, no other bot holds it, and no directory already exists at the
   destination.
2. Move `~/.orca/bots/<old>` to `~/.orca/bots/<new>` on disk.
3. Update the bot's home folder-workspace `folderPath` to the new path (the workspace id does not change,
   so tabs, terminals, journal rows and automations that key on the workspace id keep working).
4. Rewrite the home (including the `bot.json` mirror) at the new path and save the bot record with the new
   `folder`.

Because the folder workspace id is stable, chats are not orphaned: `agent-session-domain.db`'s
`journal_sessions.workspace_id` is `folder:<folderWorkspaceId>`, and `bot-look-around.json` is keyed by bot
id, so neither references the slug. Automations target a bot id and resolve the folder path from the
workspace record, and item links use workspace ids too. The only slug references are the bot record's
`folder` and the folder workspace's `folderPath`, both updated in the same queued step.

If the runtime fails after the disk move but before the record is saved, it moves the folder back and
re-throws, so a failed rename leaves the old slug.

## Known limits

- A running process that holds the old folder open (a bot chat mid-turn) can make the move fail on
  Windows; the rename fails cleanly and nothing is written.
- An agent's own provider transcript is bucketed by its working directory. After a slug change an agent
  may not resume the exact provider session, though EpsilonKit's chat journal and history are unaffected.
