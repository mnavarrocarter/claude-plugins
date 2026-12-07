---
name: obsidian-vault
description: How to work in an Obsidian vault through the obsidian MCP tools, for reading, searching, writing, filing or reorganising notes, tasks, properties or the daily note. Use whenever a request involves Obsidian, a vault, or putting a document "in the vault", "in Obsidian" or in a handbook kept there.
---

# Working in an Obsidian vault

The `obsidian` MCP tools talk to the Obsidian app that is open on this computer, through its command line socket.
Obsidian must be running. If a tool says it isn't reachable, ask the person to open Obsidian, or to quit it and
open it again. Don't work around it.

## Choose the vault

Every tool except `list_vaults` needs a `vault`. Use the vault that the project's instructions (`CLAUDE.md`,
`AGENTS.md`), its skills or its documentation name for this kind of work. If none of them names one, ask the
person which vault to use, and offer the names `list_vaults` gives. Don't guess from the vault names or folders,
and don't assume the vault you used last time. Once the person has answered, keep using that vault for the rest
of the task.

## Before writing

1. **Read the vault's own guide, if it has one.** Many vaults keep their rules in a note at the root, such as
   `Home.md`, `README.md` or `Index.md` (`list_files` without a folder shows the root). A guide says which folder
   holds what, how notes are named, and what each kind of note opens with. Follow it over anything here. If the
   vault has no guide, ask before inventing structure.
2. **Look for the canonical note** with `search_notes`, and with `list_files` in the folder the note belongs to.
   Update that note instead of creating a near-duplicate.
3. **Match the notes next to it.** Read one or two notes in the same folder and copy their frontmatter
   properties and section headings. `list_properties` without a note shows the properties the vault already
   uses. Don't invent a new property when an existing one fits.

## Writing

- Create a note with `create_note`, giving a full `path` with the extension. Missing folders are created. An
  existing note is not replaced unless `overwrite` is set; Obsidian picks a free name instead, so check the path
  in the answer.
- Add to an existing note with `add_to_note` rather than rewriting the whole note. Use `heading` to put the
  content in the right section. Prepended content goes after the frontmatter.
- Set frontmatter with `set_property` and `remove_property`. Don't edit the YAML by hand in `content`.
- Link with wikilinks. Include the folder when a title could be ambiguous, as in `[[Folder/Note title|Note title]]`.
- In `content`, Obsidian turns a literal `\n` or `\t` into a newline or tab. To write a literal backslash-n, in a
  code sample say, check the result with `read_note`.
- Mark tasks with `update_task`, using the line numbers from `list_tasks`. List the tasks again after any edit
  above them, because the lines move.
- Move or rename a note only with `move_note`, never on disk, so that the links to it follow.
- Delete a note only when asked, with `trash_note`, which moves it to the trash.

## After writing

Read the note back with `read_note`, and check its links with `note_links`. Then give the person the note's path
and an `obsidian://open?vault=<vault>&file=<path>` link, with both values URL-encoded.

## Other commands

The `obsidian` tool runs any other CLI command. `help` lists the commands, and `help` with a command name as a
flag, as in `{"command": "help", "params": {"base:query": true}}`, shows a command's parameters. Useful ones:

- `base:query` for Bases.
- `unresolved` and `orphans` to check links.
- `templates` and `template:read` for templates.
- `bookmarks` for bookmarks.
- `history` and `history:read` for earlier versions of a note.
