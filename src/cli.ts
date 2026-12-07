import { send, type SendOptions } from "./socket.ts";

export type Params = Record<string, string | number | boolean | undefined | null>;

const COMMAND = /^[a-z][a-z0-9_-]*(:[a-z0-9_-]+)*$/i;
const KEY = COMMAND;

/**
 * Turns a command and its parameters into the arguments Obsidian expects:
 * `vault=<name>` first, then the command, then `key=value` pairs and bare
 * flags for parameters that are `true`.
 *
 * Obsidian opens the last argument as a file when a file of that name exists
 * in its working folder, instead of running the command, so the arguments
 * never end in a bare word.
 */
export function buildArgv(command: string, params: Params = {}, vault?: string): string[] {
  if (!COMMAND.test(command)) throw new Error(`Not a command name: ${JSON.stringify(command)}.`);

  const flags: string[] = [];
  const pairs: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === false || value === "") continue;
    if (!KEY.test(key)) throw new Error(`Not a parameter name: ${JSON.stringify(key)}.`);
    if (value === true) flags.push(key);
    else pairs.push(`${key}=${value}`);
  }

  const argv = [...(vault ? [`vault=${vault}`] : []), command, ...flags, ...pairs];
  if (!argv.at(-1)!.includes("=")) argv.push("_=mcp");
  return argv;
}

export interface Result {
  ok: boolean;
  text: string;
}

const FAILURES = [/^Error: /, /^Vault not found\.$/, /^Command line interface is not enabled\./];

/** Tells Obsidian's failures (which come back as plain text) from its results. */
export function interpret(output: string): Result {
  const text = output.replace(/\n+$/, "");
  return { ok: !FAILURES.some((failure) => failure.test(text)), text };
}

export interface Runner {
  run(command: string, params?: Params, vault?: string): Promise<Result>;
}

export function socketRunner(options: SendOptions = {}): Runner {
  return {
    async run(command, params = {}, vault) {
      const argv = buildArgv(command, params, vault);
      return interpret(await send(argv, options));
    },
  };
}
