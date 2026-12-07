# obsidian

A Claude Code plugin that gives Claude tools for the Obsidian app you have open: read, search, create and edit
notes, links, properties, tasks and the daily note. It also has a skill about how the vaults are organised.

It talks to Obsidian's command line interface (Obsidian 1.12 and later) over the app's own socket, the one the
`obsidian` binary uses, instead of running the binary. So it never starts a second copy of Obsidian, it isn't
affected by sandboxes that hide the running app from the binary, and note text goes over as JSON, with no shell
quoting.

## How it differs from other Obsidian MCP servers

Most Obsidian MCP servers reach the vault in one of three ways. Each has a cost that this plugin avoids.

- **Running the `obsidian` binary for each call.** The binary looks for the open app and hands it the command.
  When it can't see the app, it starts a second copy of Obsidian instead of failing. That can happen in a
  sandbox, under another Electron app such as Claude Desktop, or from a different session. The second copy
  replaces the running app's CLI socket, so the CLI stays broken until Obsidian is restarted, and it re-saves the
  vault's settings. Note text also goes through a shell command line, where quotes, `$` and newlines are easy to
  mangle.
- **The Local REST API community plugin.** This needs another plugin installed in every vault, an HTTP server
  running inside Obsidian, and an API key to configure.
- **Reading and writing the Markdown files directly.** This works with Obsidian closed, but it bypasses Obsidian.
  A moved note leaves its links broken, and the server knows nothing of Obsidian's index of backlinks, tags,
  properties, tasks and Bases.

This plugin talks to the socket the `obsidian` binary itself uses:

- **It never starts Obsidian.** If the app isn't open, a tool says so and stops.
- **Nothing extra to install in Obsidian.** It uses the CLI that ships with Obsidian, and every CLI command is
  available. Writes go through Obsidian, so moves update links.
- **No quoting.** Arguments go over the socket as JSON, so note text arrives as written.
- **No vault is assumed.** Every tool takes a vault. Claude uses the one your project's instructions name, or
  asks you, so the plugin holds nothing specific to one machine.
- **Permissions per action.** Common actions are separate tools, so you can allow reads and have writes ask
  first. The general tool refuses running code, installing plugins and publishing.

The cost: Obsidian doesn't document the socket. If an update changes it, the tools fail until `src/socket.ts`
is fixed (see [The protocol](#the-protocol)).

## Requirements

- Obsidian 1.12 or later, open, with **Settings → General → Command line interface** turned on.
- Node.js 22.18 or later.

## Install

```sh
claude plugin marketplace add mnavarrocarter/claude-plugins
claude plugin install obsidian@mnavarrocarter
```

Or, inside Claude Code, `/plugin marketplace add mnavarrocarter/claude-plugins` and
`/plugin install obsidian@mnavarrocarter`. To work on the plugin, add the marketplace from your clone's folder
instead.

Then tell Claude which vault to use for your project, in its `CLAUDE.md` or `AGENTS.md`, for example:
"Our handbook is the `Handbook` Obsidian vault." Without that, Claude asks.

## Tools

| Tool | Obsidian command |
| --- | --- |
| `list_vaults` | `vaults` |
| `read_note` | `read` |
| `search_notes` | `search`, `search:context` |
| `list_files` | `files` |
| `note_outline` | `outline` |
| `note_links` | `links`, `backlinks` |
| `list_properties` | `properties` |
| `list_tags` | `tags` |
| `list_tasks` | `tasks` |
| `read_daily_note` | `daily:path`, `daily:read` |
| `create_note` | `create` |
| `add_to_note` | `append`, `prepend`, `daily:append`, `daily:prepend` |
| `set_property`, `remove_property` | `property:set`, `property:remove` |
| `update_task` | `task` |
| `move_note` | `move` |
| `trash_note` | `delete` (to the trash only) |
| `obsidian` | any other command |

Every tool except `list_vaults` needs a `vault`, and the plugin has no default. Claude uses the vault that the
project's instructions or skills name, and otherwise asks you. Tools that write also need `file` or `path`:
without one, Obsidian would write to whichever note is open.

The general `obsidian` tool refuses `eval`, `dev:*`, `devtools`, `restart`, `reload`, installing, uninstalling,
enabling or disabling plugins and themes, `plugins:restrict`, `publish:add` and `publish:remove`, and the commands
with their own tool (`delete`, `move`, `rename`), so that each of those can be allowed or refused separately.

## Configuration

Set these in the environment Claude Code starts in.

| Variable | Default | Meaning |
| --- | --- | --- |
| `OBSIDIAN_CLI_SOCKET` | as Obsidian chooses | The socket: `$XDG_RUNTIME_DIR/.obsidian-cli.sock` (or `~/.obsidian-cli.sock`) on Linux, `~/.obsidian-cli.sock` on macOS, `\\.\pipe\obsidian-cli-<user>` on Windows. |
| `OBSIDIAN_CLI_TIMEOUT_MS` | `30000` | How long to wait for an answer. |
| `OBSIDIAN_MCP_ALLOW` | none | Comma-separated commands the `obsidian` tool may run despite the list above, such as `eval`. |

## The protocol

Obsidian doesn't document the socket. As of 1.15 the client sends one JSON line,
`{"argv": ["read", "path=Home.md"], "tty": false, "cwd": "…"}`, where `argv` is the command line (`vault=<name>`
first, if given), and the app writes the answer as text and closes the connection. Failures are text too,
starting with `Error:`. If an update changes this, `src/socket.ts` is the one place to fix.

Two quirks the client works around:

- Obsidian opens the last argument as a file, instead of running the command, when a file of that name exists
  in its working folder (your home folder). The client never ends the arguments with a bare word.
- Obsidian turns a literal `\n` or `\t` in `content` into a newline or tab. The client can't prevent that.

## Development

From this folder, `plugins/obsidian`:

```sh
npm install
npm run check   # type-check
npm test        # unit tests, with a stand-in for Obsidian's socket
npm run build   # bundle to dist/server.js
```

`dist/server.js` is committed, because the plugin runs it as installed, without `npm install`. Rebuild and commit
it with every change to `src/`.

## License

[MIT](../../LICENSE)
