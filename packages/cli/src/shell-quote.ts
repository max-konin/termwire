import { isAbsolute } from "node:path";

/**
 * The path is read by two parsers: tmux, which expands `#{...}` and backslash
 * escapes inside double quotes, and then `sh`. Quoting characters would have to
 * survive both, so they are rejected instead of escaped twice.
 */
export function shellQuote(value: string, label: string): string {
  if (value.trim().length === 0) {
    throw new Error(`${label} must not be empty`);
  }
  if (!isAbsolute(value)) {
    throw new Error(`${label} must be absolute: ${value}`);
  }
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters break both parsers
  if (/['"\\#\n\r\t\u0000-\u001f]/.test(value)) {
    throw new Error(`${label} contains characters a tmux command cannot carry: ${value}`);
  }
  return `'${value}'`;
}
