import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer, type Server } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { buildArgv, interpret, socketRunner } from "../src/cli.ts";
import { send, socketPath, ObsidianUnavailable } from "../src/socket.ts";
import { dedupeMatches, isBlocked } from "../src/tools.ts";

describe("buildArgv", () => {
  it("puts the vault first, then the command, flags and pairs", () => {
    assert.deepEqual(buildArgv("search", { query: "a b", case: true, limit: 3 }, "Personal"), [
      "vault=Personal",
      "search",
      "case",
      "query=a b",
      "limit=3",
    ]);
  });

  it("never ends in a bare word, which Obsidian could open as a file", () => {
    assert.deepEqual(buildArgv("files", { total: true }), ["files", "total", "_=mcp"]);
    assert.deepEqual(buildArgv("version"), ["version", "_=mcp"]);
  });

  it("drops empty, false and missing parameters", () => {
    assert.deepEqual(buildArgv("read", { file: undefined, path: "a.md", open: false, x: "" }), ["read", "path=a.md"]);
  });

  it("keeps newlines and equals signs in values", () => {
    assert.deepEqual(buildArgv("append", { path: "a.md", content: "x = 1\ny" }), ["append", "path=a.md", "content=x = 1\ny"]);
  });

  it("accepts a command name as a flag, as help takes it", () => {
    assert.deepEqual(buildArgv("help", { "base:query": true }), ["help", "base:query", "_=mcp"]);
  });

  it("refuses names that are not commands or parameters", () => {
    assert.throws(() => buildArgv("obsidian://open"));
    assert.throws(() => buildArgv("/etc/passwd"));
    assert.throws(() => buildArgv("read", { "a=b": "c" }));
  });
});

describe("interpret", () => {
  it("tells failures from results", () => {
    assert.deepEqual(interpret("Error: File not found.\n"), { ok: false, text: "Error: File not found." });
    assert.equal(interpret("Vault not found.").ok, false);
    assert.equal(interpret("Command line interface is not enabled. Please turn it on.").ok, false);
    assert.deepEqual(interpret("# Note\n\nError: is a word\n"), { ok: true, text: "# Note\n\nError: is a word" });
  });
});

describe("socketPath", () => {
  it("follows the app's choice per platform", () => {
    assert.equal(socketPath({ XDG_RUNTIME_DIR: "/run/user/1" }, "linux"), "/run/user/1/.obsidian-cli.sock");
    assert.ok(socketPath({ XDG_RUNTIME_DIR: "/run/user/1" }, "darwin").endsWith("/.obsidian-cli.sock"));
    assert.ok(!socketPath({ XDG_RUNTIME_DIR: "/run/user/1" }, "darwin").startsWith("/run/user/1"));
    assert.equal(socketPath({ OBSIDIAN_CLI_SOCKET: "/x.sock" }, "linux"), "/x.sock");
  });
});

describe("send", () => {
  const dir = mkdtempSync(join(tmpdir(), "obsidian-mcp-"));
  const socket = join(dir, "cli.sock");
  const received: unknown[] = [];
  let server: Server;

  // A stand-in for Obsidian: reads one JSON line, answers, and closes.
  before(async () => {
    server = createServer({ allowHalfOpen: true }, (connection) => {
      let buffer = "";
      connection.on("data", (chunk) => {
        buffer += chunk.toString();
        const end = buffer.indexOf("\n");
        if (end === -1) return;
        const request = JSON.parse(buffer.slice(0, end));
        received.push(request);
        const [command] = request.argv.filter((arg: string) => !arg.startsWith("vault="));
        connection.end(command === "fail" ? "Error: it failed.\n" : `ran ${request.argv.join(" | ")}\n`);
      });
    });
    await new Promise<void>((resolve) => server.listen(socket, resolve));
  });

  after(() => server.close());

  it("sends the arguments as one JSON line and returns the answer", async () => {
    const answer = await send(["read", "path=a.md"], { socket, cwd: "/vault" });
    assert.equal(answer, "ran read | path=a.md\n");
    assert.deepEqual(received.at(-1), { argv: ["read", "path=a.md"], tty: false, cwd: "/vault" });
  });

  it("runs commands in the vault given, and reports failures", async () => {
    const cli = socketRunner({ socket });
    assert.deepEqual(await cli.run("read", { path: "a.md" }), { ok: true, text: "ran read | path=a.md" });
    assert.deepEqual(await cli.run("read", { path: "a.md" }, "Personal"), {
      ok: true,
      text: "ran vault=Personal | read | path=a.md",
    });
    assert.deepEqual(await cli.run("fail"), { ok: false, text: "Error: it failed." });
  });

  it("says Obsidian is not running when nothing listens, without starting it", async () => {
    await assert.rejects(send(["version"], { socket: join(dir, "missing.sock") }), ObsidianUnavailable);
  });
});

describe("isBlocked", () => {
  it("refuses commands that run code, change the app or have their own tool", () => {
    for (const command of ["eval", "dev:cdp", "plugin:install", "publish:add", "delete", "move", "restart"]) {
      assert.ok(isBlocked(command), command);
    }
    for (const command of ["base:query", "orphans", "plugins", "publish:status", "command"]) {
      assert.ok(!isBlocked(command), command);
    }
    assert.ok(!isBlocked("eval", ["eval"]));
  });
});

describe("dedupeMatches", () => {
  it("lists each matching line once", () => {
    const json = JSON.stringify([{ file: "a.md", matches: [{ line: 2, text: "x x" }, { line: 2, text: "x x" }, { line: 5, text: "x" }] }]);
    assert.deepEqual(JSON.parse(dedupeMatches(json)), [{ file: "a.md", matches: [{ line: 2, text: "x x" }, { line: 5, text: "x" }] }]);
    assert.equal(dedupeMatches("No matches found."), "No matches found.");
  });
});
