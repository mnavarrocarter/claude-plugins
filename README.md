# claude-plugins

A [Claude Code](https://claude.com/claude-code) plugin marketplace.

## Plugins

| Plugin | What it does |
| --- | --- |
| [`obsidian`](plugins/obsidian) | Tools for the Obsidian app you have open: read, search, create and edit notes, links, properties, tasks and the daily note, through Obsidian's own CLI socket. Includes a skill for working in a vault. |

## Install

Add the marketplace once, then install the plugins you want. The marketplace's name, after the `@`, is
`mnavarrocarter`:

```sh
claude plugin marketplace add mnavarrocarter/claude-plugins
claude plugin install obsidian@mnavarrocarter
```

Inside Claude Code, the same commands start with `/plugin`: `/plugin marketplace add mnavarrocarter/claude-plugins`.

## Layout

Each plugin lives in its own folder under `plugins/`, with its own README, and `.claude-plugin/marketplace.json`
lists them.

## License

[MIT](LICENSE)
