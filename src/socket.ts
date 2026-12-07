import { createConnection } from "node:net";
import { homedir, userInfo } from "node:os";
import { join } from "node:path";

/**
 * Where the running Obsidian app listens for CLI requests. This mirrors the
 * app's own choice: a named pipe on Windows, the home folder on macOS, and
 * $XDG_RUNTIME_DIR (or the home folder) elsewhere.
 */
export function socketPath(env: NodeJS.ProcessEnv = process.env, platform: NodeJS.Platform = process.platform): string {
  if (env.OBSIDIAN_CLI_SOCKET) return env.OBSIDIAN_CLI_SOCKET;
  if (platform === "win32") return `\\\\.\\pipe\\obsidian-cli-${userInfo().username}`;
  const dir = platform !== "darwin" && env.XDG_RUNTIME_DIR ? env.XDG_RUNTIME_DIR : homedir();
  return join(dir, ".obsidian-cli.sock");
}

export class ObsidianUnavailable extends Error {}

export interface SendOptions {
  socket?: string;
  timeoutMs?: number;
  cwd?: string;
}

/**
 * Sends one command line to Obsidian and returns what it answers.
 *
 * The protocol is the one the `obsidian` binary speaks: one JSON line with the
 * arguments, then the app writes its answer as text and closes the connection.
 * Unlike the binary, this never starts Obsidian: if nothing listens, it fails.
 */
export function send(argv: string[], options: SendOptions = {}): Promise<string> {
  const path = options.socket ?? socketPath();
  const timeoutMs = options.timeoutMs ?? 30_000;

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const socket = createConnection(path);
    socket.setNoDelay(true);
    socket.setTimeout(timeoutMs);

    socket.once("connect", () => {
      socket.write(JSON.stringify({ argv, tty: false, cwd: options.cwd ?? process.cwd() }) + "\n");
      // Nothing else to send: half-close so the app sees the end of input.
      socket.end();
    });
    socket.on("data", (chunk: Buffer) => chunks.push(chunk));
    socket.once("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    socket.once("timeout", () => {
      socket.destroy();
      reject(new Error(`Obsidian did not answer within ${timeoutMs} ms.`));
    });
    socket.once("error", (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT" || error.code === "ECONNREFUSED") {
        reject(
          new ObsidianUnavailable(
            `Obsidian is not reachable at ${path}. Open the Obsidian app, with the command line interface turned on ` +
              "(Settings → General → Command line interface). If Obsidian is already open, quit it completely and " +
              "open it again: another copy of the app may have replaced its socket.",
          ),
        );
        return;
      }
      reject(error);
    });
  });
}
