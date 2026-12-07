import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import type { Params, Result, Runner } from "./cli.ts";

/**
 * Commands the general `obsidian` tool refuses: they run code, change the
 * app, publish to the web, or have their own tool (so that each can be
 * allowed or refused on its own). OBSIDIAN_MCP_ALLOW lets some through.
 */
export const BLOCKED: Array<string | RegExp> = [
  "eval",
  "devtools",
  /^dev:/,
  "restart",
  "reload",
  /^plugin:(install|uninstall|enable|disable|reload)$/,
  "plugins:restrict",
  /^theme:(install|uninstall)$/,
  /^publish:(add|remove)$/,
  "delete",
  "move",
  "rename",
];

export function isBlocked(command: string, allowed: string[] = []): boolean {
  if (allowed.includes(command)) return false;
  return BLOCKED.some((rule) => (typeof rule === "string" ? rule === command : rule.test(command)));
}

const vault = z
  .string()
  .min(1)
  .describe(
    "Vault name, as list_vaults gives it. Use the vault the project's instructions or skills name; if none " +
      "does, ask the person which vault to use. Never guess.",
  );
const file = z
  .string()
  .optional()
  .describe('Note name, resolved like a wikilink, such as "Project plan". Use path when the name is ambiguous.');
const path = z
  .string()
  .optional()
  .describe('Exact path from the vault root, with the extension, such as "Projects/Project plan.md".');
const target = { file, path, vault };

type Content = { content: Array<{ type: "text"; text: string }>; isError?: boolean };

function reply(result: Result, empty: string): Content {
  return { content: [{ type: "text", text: result.text || empty }], isError: !result.ok };
}

interface Match {
  line: number;
  text: string;
}

/** Obsidian lists a line once per match on it; list it once. */
export function dedupeMatches(json: string): string {
  try {
    const files = JSON.parse(json) as Array<{ file: string; matches: Match[] }>;
    return JSON.stringify(
      files.map(({ file, matches }) => ({
        file,
        matches: matches.filter((match, i) => matches.findIndex((other) => other.line === match.line) === i),
      })),
    );
  } catch {
    return json;
  }
}

function failure(message: string): Content {
  return { content: [{ type: "text", text: message }], isError: true };
}

function needsTarget(args: { file?: string; path?: string }): Content | null {
  if (!args.file && !args.path) {
    return failure("Name the note with file or path: without one, Obsidian would use whichever note is open.");
  }
  return null;
}

export function registerTools(server: McpServer, cli: Runner, allowed: string[] = []): void {
  const run = async (command: string, params: Params, vaultName?: string, empty = "Done."): Promise<Content> => {
    try {
      return reply(await cli.run(command, params, vaultName), empty);
    } catch (error) {
      return failure(error instanceof Error ? error.message : String(error));
    }
  };

  const read = { readOnlyHint: true, openWorldHint: false };
  const write = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

  server.registerTool(
    "list_vaults",
    {
      title: "List vaults",
      description: "List the vaults Obsidian knows, with their folders, to choose or confirm the vault to use.",
      inputSchema: {},
      annotations: read,
    },
    () => run("vaults", { verbose: true }, undefined, "Obsidian knows no vaults."),
  );

  server.registerTool(
    "read_note",
    {
      title: "Read a note",
      description: "Read a note's full Markdown, frontmatter included. Without file or path, reads the open note.",
      inputSchema: target,
      annotations: read,
    },
    ({ vault, ...args }) => run("read", args, vault, "The note is empty."),
  );

  server.registerTool(
    "search_notes",
    {
      title: "Search the vault",
      description:
        "Search note text, as Obsidian's search does. With context, returns each matching line with its " +
        "line number; without it, only the matching files.",
      inputSchema: {
        query: z.string().describe("Text to search for."),
        folder: z.string().optional().describe("Only search this folder."),
        limit: z.number().int().positive().optional().describe("Most files to return."),
        case_sensitive: z.boolean().optional(),
        context: z.boolean().optional().default(true).describe("Include matching lines. Default true."),
        vault,
      },
      annotations: read,
    },
    async ({ query, folder, limit, case_sensitive, context, vault }) => {
      const params = { query, path: folder, limit, case: case_sensitive, format: "json" };
      const result = await run(context ? "search:context" : "search", params, vault, "No matches found.");
      if (context && !result.isError) result.content[0].text = dedupeMatches(result.content[0].text);
      return result;
    },
  );

  server.registerTool(
    "list_files",
    {
      title: "List files",
      description: "List the vault's files, one path per line.",
      inputSchema: {
        folder: z.string().optional().describe("Only this folder."),
        ext: z.string().optional().describe('Only this extension, such as "md".'),
        vault,
      },
      annotations: read,
    },
    ({ vault, ...args }) => run("files", args, vault, "No files found."),
  );

  server.registerTool(
    "note_outline",
    {
      title: "Outline a note",
      description: "List a note's headings. Without file or path, outlines the open note.",
      inputSchema: target,
      annotations: read,
    },
    ({ vault, ...args }) => run("outline", { ...args, format: "md" }, vault, "The note has no headings."),
  );

  server.registerTool(
    "note_links",
    {
      title: "List a note's links",
      description:
        "List the notes a note links to (outgoing), or the notes that link to it (backlinks). Without file or " +
        "path, uses the open note.",
      inputSchema: {
        ...target,
        direction: z.enum(["outgoing", "backlinks"]).default("outgoing"),
      },
      annotations: read,
    },
    ({ vault, direction, ...args }) =>
      direction === "backlinks"
        ? run("backlinks", { ...args, counts: true }, vault, "No backlinks found.")
        : run("links", args, vault, "No links found."),
  );

  server.registerTool(
    "list_properties",
    {
      title: "List properties",
      description:
        "With file or path, the note's frontmatter properties and their values. Without them, every property " +
        "name used in the vault with how often it occurs.",
      inputSchema: target,
      annotations: read,
    },
    ({ vault, ...args }) =>
      args.file || args.path
        ? run("properties", { ...args, format: "yaml" }, vault, "The note has no properties.")
        : run("properties", { counts: true, sort: "count" }, vault, "No properties found."),
  );

  server.registerTool(
    "list_tags",
    {
      title: "List tags",
      description: "List tags with their counts, for one note or, without file or path, the whole vault.",
      inputSchema: target,
      annotations: read,
    },
    ({ vault, ...args }) => run("tags", { ...args, counts: true, sort: "count" }, vault, "No tags found."),
  );

  server.registerTool(
    "list_tasks",
    {
      title: "List tasks",
      description:
        "List Markdown tasks (- [ ] and - [x]) with their file and line, for one note, the daily note, or " +
        "the whole vault.",
      inputSchema: {
        ...target,
        status: z.enum(["todo", "done", "all"]).default("todo"),
        daily: z.boolean().optional().describe("Only the daily note's tasks."),
      },
      annotations: read,
    },
    ({ vault, status, ...args }) =>
      run("tasks", { ...args, todo: status === "todo", done: status === "done", verbose: true }, vault, "No tasks found."),
  );

  server.registerTool(
    "read_daily_note",
    {
      title: "Read the daily note",
      description: "Read today's daily note, with its path on the first line.",
      inputSchema: { vault },
      annotations: read,
    },
    async ({ vault }) => {
      const where = await run("daily:path", {}, vault);
      if (where.isError) return where;
      const path = where.content[0].text;
      const body = await run("daily:read", {}, vault, "");
      if (body.isError) return body;
      const text = body.content[0].text || `Today's daily note, ${path}, is empty or doesn't exist yet.`;
      return { content: [{ type: "text", text: `${path}\n\n${text}` }] };
    },
  );

  server.registerTool(
    "create_note",
    {
      title: "Create a note",
      description:
        "Create a note at a path, from content or from a template (the Templates core plugin). If the path " +
        "is taken, Obsidian picks a free name unless overwrite is set. Obsidian turns a literal \\n or \\t in " +
        "content into a newline or tab.",
      inputSchema: {
        path: z.string().describe('Path from the vault root, such as "Inbox/Idea.md". Missing folders are created.'),
        content: z.string().optional(),
        template: z.string().optional().describe("Template name, instead of content."),
        overwrite: z.boolean().optional().describe("Replace the note's content if it exists."),
        open: z.boolean().optional().describe("Open the note in Obsidian afterwards."),
        vault,
      },
      annotations: { ...write, destructiveHint: true, idempotentHint: false },
    },
    ({ vault, ...args }) => run("create", args, vault),
  );

  server.registerTool(
    "add_to_note",
    {
      title: "Add to a note",
      description:
        "Append or prepend Markdown to a note, or to the daily note with daily: true, optionally at the end " +
        "or start of one heading's section. Prepending goes after the frontmatter. Obsidian turns a literal " +
        "\\n or \\t in content into a newline or tab.",
      inputSchema: {
        ...target,
        daily: z.boolean().optional().describe("Add to today's daily note instead of file or path."),
        content: z.string(),
        position: z.enum(["append", "prepend"]).default("append"),
        heading: z.string().optional().describe("Heading whose section receives the content."),
        inline: z.boolean().optional().describe("Join the content to the last line, without a newline."),
      },
      annotations: write,
    },
    ({ vault, daily, position, ...args }) => {
      if (daily) return run(`daily:${position}`, { content: args.content, heading: args.heading, inline: args.inline }, vault);
      return needsTarget(args) ?? run(position, args, vault);
    },
  );

  server.registerTool(
    "set_property",
    {
      title: "Set a property",
      description: "Set a frontmatter property on a note, creating it if needed.",
      inputSchema: {
        ...target,
        name: z.string(),
        value: z.string().describe("The value. For a list, separate items with commas."),
        type: z.enum(["text", "list", "number", "checkbox", "date", "datetime"]).optional(),
      },
      annotations: { ...write, idempotentHint: true },
    },
    ({ vault, ...args }) => needsTarget(args) ?? run("property:set", args, vault),
  );

  server.registerTool(
    "remove_property",
    {
      title: "Remove a property",
      description: "Remove a frontmatter property from a note.",
      inputSchema: { ...target, name: z.string() },
      annotations: { ...write, destructiveHint: true, idempotentHint: true },
    },
    ({ vault, ...args }) => needsTarget(args) ?? run("property:remove", args, vault),
  );

  server.registerTool(
    "update_task",
    {
      title: "Update a task",
      description:
        "Mark a task done or to do, or toggle it, by its note and line number as list_tasks gives them. Any " +
        "edit above the task shifts its line, so list the tasks again after changing the note.",
      inputSchema: {
        ...target,
        daily: z.boolean().optional().describe("The task is in today's daily note."),
        line: z.number().int().positive(),
        status: z.enum(["done", "todo", "toggle"]),
      },
      annotations: write,
    },
    ({ vault, status, ...args }) =>
      (args.daily ? null : needsTarget(args)) ?? run("task", { ...args, [status]: true }, vault),
  );

  server.registerTool(
    "move_note",
    {
      title: "Move or rename a note",
      description:
        "Move or rename a note through Obsidian, which updates the links to it (when that option is on in " +
        "Obsidian). Prefer this to moving files on disk.",
      inputSchema: {
        ...target,
        to: z.string().describe('New folder, or new path with the extension, such as "Archive/Old plan.md".'),
      },
      annotations: write,
    },
    ({ vault, ...args }) => needsTarget(args) ?? run("move", args, vault),
  );

  server.registerTool(
    "trash_note",
    {
      title: "Move a note to the trash",
      description: "Move a note to the trash (Obsidian's or the system's, as set in Obsidian). It can be restored.",
      inputSchema: target,
      annotations: { ...write, destructiveHint: true, idempotentHint: true },
    },
    ({ vault, ...args }) => needsTarget(args) ?? run("delete", args, vault),
  );

  server.registerTool(
    "obsidian",
    {
      title: "Run an Obsidian CLI command",
      description:
        "Run any other Obsidian CLI command, such as base:query, templates, unresolved, orphans, bookmarks, " +
        "history, commands or command. Run help, or help with the command name as a flag, to see a command's " +
        "parameters. Some commands are refused here: eval, dev:*, installing or enabling plugins and themes, " +
        "publishing, and the commands that have their own tool (delete, move, rename).",
      inputSchema: {
        command: z.string().describe('Command name, such as "base:query".'),
        params: z
          .record(z.string(), z.union([z.string(), z.number(), z.boolean()]))
          .optional()
          .describe('Parameters: a string or number becomes key=value, true becomes a bare flag, such as {"total": true}.'),
        vault,
      },
      annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false },
    },
    ({ command, params, vault }) =>
      isBlocked(command, allowed)
        ? Promise.resolve(failure(`The ${command} command is refused by this server. Set OBSIDIAN_MCP_ALLOW to allow it.`))
        : run(command, params ?? {}, vault),
  );
}
