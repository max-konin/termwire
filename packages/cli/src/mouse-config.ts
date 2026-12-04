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

/**
 * What this config text sets `mouse.openPath` to, when the schema accepts it: a key,
 * `false`, or nothing. A key `up` would reject counts as nothing, so turning
 * Option+click on replaces it instead of reporting it as already on.
 */
export function readMouseSetting(text: string | undefined): string | false | undefined {
  const openPath = readOpenPath(text);
  const valid = mouseSchema.safeParse({ openPath }).success;

  return valid ? (openPath as string | false | undefined) : undefined;
}

/** Whether this config text turns Option+click on. Text that does not parse does not. */
export function isMouseEnabled(text: string | undefined): boolean {
  return typeof readMouseSetting(text) === "string";
}

/** The config text with `mouse.openPath` set, everything else as the user wrote it. */
export function setOpenPath(text: string, value: string | false): string {
  return applyEdits(text, modify(text, ["mouse", "openPath"], value, editOptions));
}

/**
 * The config text with Option+click turned on or off, or the same text when it already
 * is. It edits the one key in place with jsonc-parser, so the user's comments, layout
 * and formatting survive. A config that does not parse is refused rather than
 * rewritten around its error.
 */
export function setMouseEnabled(
  text: string | undefined,
  enabled: boolean,
  path: string,
): string | undefined {
  if (text === undefined) {
    return enabled
      ? `{\n  "version": 1,\n  "mouse": { "openPath": "${defaultMouseKey}" },\n}\n`
      : undefined;
  }

  const errors: ParseError[] = [];
  parse(text, errors, { allowTrailingComma: true });
  if (errors.length > 0) {
    throw new Error(`${path} is not valid JSONC; fix it before turning Option+click on or off`);
  }

  // A string the schema rejects is neither: on replaces it, and off still has to.
  const settled = enabled ? isMouseEnabled(text) : typeof readOpenPath(text) !== "string";
  if (settled) return text;

  // Off is written as `false` rather than a removed key: it says what was decided.
  return setOpenPath(text, enabled && defaultMouseKey);
}

function readOpenPath(text: string | undefined): unknown {
  if (text === undefined) return undefined;

  const value: unknown = parse(text, [], { allowTrailingComma: true });
  if (typeof value !== "object" || value === null) return undefined;

  const mouse: unknown = (value as { mouse?: unknown }).mouse;
  if (typeof mouse !== "object" || mouse === null) return undefined;

  return (mouse as { openPath?: unknown }).openPath;
}
