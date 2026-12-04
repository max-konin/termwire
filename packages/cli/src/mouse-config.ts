import { applyEdits, modify, type ParseError, parse } from "jsonc-parser";
import { defaultMouseKey, mouseSchema } from "./config-schema.js";

/**
 * A new key goes first in the object: jsonc-parser reformats the property it inserts
 * after, which would reflow the user's last property and move its comments.
 */
const editOptions = {
  formattingOptions: { insertSpaces: true, tabSize: 2 },
  getInsertionIndex: () => 0,
};

/** Whether this config text turns Option+click on. Text that does not parse does not. */
export function isMouseEnabled(text: string | undefined): boolean {
  return typeof readOpenPath(text) === "string";
}

/** The Option+click key this config text sets, when it is one the schema accepts. */
export function readMouseKey(text: string | undefined): string | undefined {
  const openPath = readOpenPath(text);
  const valid = typeof openPath === "string" && mouseSchema.safeParse({ openPath }).success;

  return valid ? openPath : undefined;
}

/**
 * The config text with Option+click turned on or off, or the same text when it already
 * is. It edits the one key in place with jsonc-parser, so the user's comments, layout
 * and formatting survive. A config that does not parse is refused rather than
 * rewritten around its error. `key` is what turning it on writes.
 */
export function setMouseEnabled(
  text: string | undefined,
  enabled: boolean,
  path: string,
  key: string = defaultMouseKey,
): string | undefined {
  if (text === undefined) {
    return enabled ? `{\n  "version": 1,\n  "mouse": { "openPath": "${key}" },\n}\n` : undefined;
  }

  const errors: ParseError[] = [];
  parse(text, errors, { allowTrailingComma: true });
  if (errors.length > 0) {
    throw new Error(`${path} is not valid JSONC; fix it before turning Option+click on or off`);
  }

  if (isMouseEnabled(text) === enabled) return text;

  // Off is written as `false` rather than a removed key: it says what was decided.
  return applyEdits(text, modify(text, ["mouse", "openPath"], enabled && key, editOptions));
}

function readOpenPath(text: string | undefined): unknown {
  if (text === undefined) return undefined;

  const value: unknown = parse(text, [], { allowTrailingComma: true });
  if (typeof value !== "object" || value === null) return undefined;

  const mouse: unknown = (value as { mouse?: unknown }).mouse;
  if (typeof mouse !== "object" || mouse === null) return undefined;

  return (mouse as { openPath?: unknown }).openPath;
}
