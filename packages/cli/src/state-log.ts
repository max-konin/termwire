import { isAbsolute, join } from "node:path";

/**
 * Where a command run by tmux records what it did: `run-shell` output goes nowhere.
 * The path is resolved the way the tmux server's environment sees it.
 */
export function stateLogPath(
  dependencies: { env: Record<string, string | undefined>; homedir: () => string },
  file: string,
): string {
  const xdgStateHome = dependencies.env.XDG_STATE_HOME;
  const stateHome =
    xdgStateHome && isAbsolute(xdgStateHome)
      ? xdgStateHome
      : join(dependencies.homedir(), ".local", "state");

  return join(stateHome, "termwire", file);
}
