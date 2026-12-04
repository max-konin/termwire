import type { BindKeyOptions, KeyBinding, UnbindKeyOptions } from "@termwire/tmux";
import { sessionVariable } from "./process-scan.js";
import { shellQuote } from "./shell-quote.js";

export const clickCommandName = "_click";
/**
 * Identifies our binding among the user's own, the way the reap hook's marker does,
 * and is a harmless environment assignment in the shell command that carries it.
 */
export const clickMarker = "TERMWIRE_CLICK=1";
const table = "root";

export interface MouseBindingTmux {
  listKeys: (table: string) => Promise<KeyBinding[]>;
  bindKey: (options: BindKeyOptions) => Promise<void>;
  unbindKey: (options: UnbindKeyOptions) => Promise<void>;
}

/** `blocked`: the key carries a binding that is not ours, which is left alone. */
export type MouseBindingOutcome = "bound" | "blocked" | "removed" | "none";

/**
 * The tmux arguments after the key.
 *
 * A root binding takes the key from every pane on the server, so it is guarded: only
 * a session that carries `TERMWIRE_SESSION` runs the click, and anywhere else
 * `send-keys -M` hands the click to the application as if the key were unbound.
 *
 * `run-shell -t =` expands the formats against the pane that was clicked, not the
 * active one, and `-b` keeps the click from blocking the client.
 *
 * `mouse_line` is whatever text is on screen, so it reaches sh only through `#{q:}`,
 * which escapes every sh special character. The `""` in front of each value keeps an
 * empty expansion as one argument; it is a separate word part, so it never wraps the
 * escaped text in quotes that would disarm the escaping. The `--` keeps a line that
 * starts with a dash, a diff header for one, from being read as an option. `|| true`
 * and the redirect keep a failure — a stale interpreter path, say — from printing
 * into the pane.
 */
export function createClickCommand(paths: { execPath: string; scriptPath: string }): string[] {
  const execPath = shellQuote(paths.execPath, "interpreter path");
  const scriptPath = shellQuote(paths.scriptPath, "script path");
  const values = ["session_name", "pane_current_path", "session_path", "mouse_x", "mouse_line"]
    .map((format) => `""#{q:${format}}`)
    .join(" ");

  const click = `${clickMarker} ${execPath} ${scriptPath} ${clickCommandName} -- ${values}`;
  const isWorkspace = `tmux show-environment -t =#{q:session_name} ${sessionVariable} >/dev/null 2>&1`;

  return [
    "if-shell",
    "-t",
    "=",
    isWorkspace,
    `run-shell -b -t = ${tmuxQuote(`${click} >/dev/null 2>&1 || true`)}`,
    "send-keys -M -t =",
  ];
}

/** One tmux word: nothing is special inside single quotes, and `'\''` carries a quote. */
function tmuxQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

/**
 * Binds `key` to the click command, or only removes ours when `key` is undefined.
 * Our binding on any other key is removed, so changing or dropping the key in the
 * config moves or removes it. Rebinding ours is idempotent and picks up a new path.
 */
export async function ensureMouseBinding(options: {
  tmux: MouseBindingTmux;
  key: string | undefined;
  execPath: string;
  scriptPath: string;
}): Promise<MouseBindingOutcome> {
  const { tmux, key } = options;
  const bindings = await tmux.listKeys(table);
  const removed = await removeStrayBindings(tmux, bindings, key);
  if (key === undefined) return removed ? "removed" : "none";

  const current = bindings.find((binding) => binding.key === key);
  if (current !== undefined && !isOurs(current)) return "blocked";

  await tmux.bindKey({ table, key, command: createClickCommand(options) });
  return "bound";
}

/** Unbinds ours from every key but `key`, and says whether there was one. */
async function removeStrayBindings(
  tmux: MouseBindingTmux,
  bindings: KeyBinding[],
  key: string | undefined,
): Promise<boolean> {
  const stray = bindings.filter((binding) => isOurs(binding) && binding.key !== key);

  for (const binding of stray) {
    await tmux.unbindKey({ table, key: binding.key });
  }

  return stray.length > 0;
}

function isOurs(binding: KeyBinding): boolean {
  return binding.command.includes(clickMarker);
}
