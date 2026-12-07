import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { socketRunner } from "./cli.ts";
import { registerTools } from "./tools.ts";

const env = process.env;

const server = new McpServer(
  { name: "obsidian", version: "0.1.0" },
  {
    instructions:
      "These tools talk to the Obsidian app the person has open, through its command line interface: Obsidian " +
      "must be running. Every tool but list_vaults needs a vault: use the one the project's instructions or " +
      "skills name, and if none does, ask the person which vault to use (list_vaults shows them); never guess. " +
      "Name a note with file (resolved like a wikilink) or path (exact, from the vault root, with the " +
      "extension). Move and rename notes with move_note, never on disk, so that links follow them.",
  },
);

registerTools(
  server,
  socketRunner({
    socket: env.OBSIDIAN_CLI_SOCKET || undefined,
    timeoutMs: env.OBSIDIAN_CLI_TIMEOUT_MS ? Number(env.OBSIDIAN_CLI_TIMEOUT_MS) : undefined,
  }),
  (env.OBSIDIAN_MCP_ALLOW ?? "")
    .split(",")
    .map((command) => command.trim())
    .filter(Boolean),
);

await server.connect(new StdioServerTransport());
