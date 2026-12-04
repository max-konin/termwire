import type { BindKeyOptions, KeyBinding, UnbindKeyOptions } from "@termwire/tmux";
import { shellQuote } from "./reap-hook.js";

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
 * The tmux arguments after the key. `run-shell -t =` expands the formats against the
 * pane that was clicked, not the active one, and `-b` keeps the click from blocking
 * the client.
 *
 * `mouse_line` is whatever text is on screen, so it reaches sh only through `#{q:}`,
 * which escapes every sh special character. The `""` in front of each value keeps an
 * empty expansion as one argument; it is a separate word part, so it never wraps the
 * escaped text in quotes that would disarm the escaping. `|| true` and the redirect
 * keep a failure — a stale interpreter path, say — from printing into the pane.
 */
export function createClickCommand(paths: { execPath: string; scriptPath: string }): string[] {
  const execPath = shellQuote(paths.execPath, "interpreter path");
  const scriptPath = shellQuote(paths.scriptPath, "script path");
  const values = ["session_name", "pane_current_path", "session_path", "mouse_x", "mouse_line"]
    .map((format) => `""#{q:${format}}`)
    .join(" ");
  const command = `${clickMarker} ${execPath} ${scriptPath} ${clickCommandName} ${values}`;
  return ["run-shell", "-b", "-t", "=", `${command} >/dev/null 2>&1 || true`];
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
  let outcome: MouseBindingOutcome = "none";

  for (const binding of bindings) {
    if (isOurs(binding) && binding.key !== key) {
      await tmux.unbindKey({ table, key: binding.key });
      outcome = "removed";
    }
  }
  if (key === undefined) return outcome;

  const current = bindings.find((binding) => binding.key === key);
  if (current !== undefined && !isOurs(current)) return "blocked";

  await tmux.bindKey({ table, key, command: createClickCommand(options) });
  return "bound";
}

function isOurs(binding: KeyBinding): boolean {
  return binding.command.includes(clickMarker);
}
