import { CommandError, type Exec, execute } from "./process.js";
import { assertNotEmpty, ValidationError } from "./validation.js";

export interface KeyBinding {
  key: string;
  /** The command as `list-keys` prints it, re-quoted by tmux. */
  command: string;
}

export interface BindKeyOptions {
  table: string;
  key: string;
  /** One tmux command and its arguments, passed as argv so tmux never re-parses them. */
  command: readonly string[];
}

export interface UnbindKeyOptions {
  table: string;
  key: string;
}

/** `list-keys` prints `bind-key [-r] -T <table> <key> <command>`, padded for alignment. */
const bindingLine = /^bind-key\s+(?:-r\s+)?-T\s+\S+\s+(\S+)\s+(.*)$/;

export function parseKeys(stdout: string): KeyBinding[] {
  const bindings: KeyBinding[] = [];

  for (const line of stdout.split("\n")) {
    const parsed = bindingLine.exec(line.trim());
    if (parsed) bindings.push({ key: parsed[1], command: parsed[2] });
  }

  return bindings;
}

export async function listKeys(exec: Exec, table: string): Promise<KeyBinding[]> {
  assertNotEmpty("table", table);

  const command = ["tmux", "list-keys", "-T", table];
  const execution = await execute(exec, command);

  if (execution.exitCode !== 0) {
    throw CommandError.from(command, execution);
  }

  return parseKeys(execution.stdout);
}

export async function bindKey(exec: Exec, options: BindKeyOptions): Promise<void> {
  assertNotEmpty("table", options.table);
  assertNotEmpty("key", options.key);
  if (options.command.length === 0) {
    throw new ValidationError("command", "command must not be empty");
  }

  const command = ["tmux", "bind-key", "-T", options.table, options.key, ...options.command];
  const execution = await execute(exec, command);

  if (execution.exitCode !== 0) {
    throw CommandError.from(command, execution);
  }
}

export async function unbindKey(exec: Exec, options: UnbindKeyOptions): Promise<void> {
  assertNotEmpty("table", options.table);
  assertNotEmpty("key", options.key);

  const command = ["tmux", "unbind-key", "-T", options.table, options.key];
  const execution = await execute(exec, command);

  if (execution.exitCode !== 0) {
    throw CommandError.from(command, execution);
  }
}
