import { isAbsolute, join, resolve } from "node:path";
import { tabMark } from "./mouse-binding.js";
import { sessionVariable } from "./process-scan.js";

export interface ClickTarget {
  path: string;
  line?: number;
}

/** What the tmux binding passes, every value straight from a format. */
export interface ClickRequest {
  session: string;
  paneCwd: string;
  /** `session_path`: the workspace directory `up` created the session in. */
  root: string;
  x: string;
  text: string;
}

export interface ClickDependencies {
  showEnvironment: (session: string) => Promise<Record<string, string>>;
  isFile: (path: string) => Promise<boolean>;
  homedir: () => string;
  /** `termwire open` against the clicked session's environment rather than our own. */
  open: (
    target: { path: string; line?: number },
    context: { cwd: string; env: Record<string, string> },
  ) => Promise<void>;
}

/**
 * A run of characters up to whatever ends a path on screen. `[` and `]` do not end
 * one, because route directories like `app/[id]/page.tsx` carry them; a path wrapped
 * in them is unwrapped below instead.
 */
const wordPattern = /[^\s"'`()<>{}|│,;]+/gu;
const trailingPunctuation = /[.:!?]+$/;
/**
 * `path`, `path:line` or `path:line:col`. Once there is a line, whatever follows it is
 * dropped: `grep -n` prints `src/a.ts:12:import` with no space before the match.
 */
const location = /^(.+?)(?::(\d+)(?::(\d+))?(?::.*)?)?$/;
/** `src/a.ts(12,5)`, the way tsc prints a position. */
const parenthesizedPosition = /\((\d+),(\d+)\)/g;
const digits = /^\d+$/;
const diffPrefix = /^[ab]\//;

/**
 * The `path`, `path:line` or `path:line:col` under cell `x` of a screen line, with
 * quotes, brackets and trailing punctuation cut off. The column is read and dropped:
 * the editor jumps to a line.
 */
export function findPathAt(text: string, x: number): ClickTarget | undefined {
  // The replacement is exactly as long as what it replaces, so cells do not move.
  const normalized = text.replace(parenthesizedPosition, ":$1:$2 ");
  const word = wordAtCell(normalized, x);
  if (word === undefined) return undefined;

  const match = location.exec(stripFraming(word));
  if (match === null) return undefined;

  const line = match[2] === undefined ? 0 : Number(match[2]);
  return line > 0 ? { path: match[1], line } : { path: match[1] };
}

/**
 * Absolute paths to try, in order.
 *
 * A diff's `a/` and `b/` go first, so a repository that happens to have an `a`
 * directory still opens the file the diff meant, and from the workspace root first:
 * git prints those paths from the repository root, wherever the pane is. Everything
 * else is looked up from the pane, then the root. The part after `=` goes last, for
 * `--config=src/a.ts`.
 */
export function candidatePaths(
  path: string,
  context: { paneCwd: string; root: string; homedir: string },
): string[] {
  const fromPane = [context.paneCwd, context.root];
  const fromRoot = [context.root, context.paneCwd];

  const candidates = [];
  if (diffPrefix.test(path)) candidates.push(...locate(path.slice(2), fromRoot, context.homedir));

  candidates.push(...locate(path, fromPane, context.homedir));

  if (path.includes("=")) {
    const value = path.slice(path.lastIndexOf("=") + 1);
    candidates.push(...locate(value, fromPane, context.homedir));
  }

  return candidates;
}

/**
 * Where one spelling of a path can be. An empty base is skipped: tmux gives an empty
 * `pane_current_path` when it cannot read one, and resolving against it would silently
 * use this process's own directory.
 */
function locate(path: string, bases: string[], homedir: string): string[] {
  if (path.startsWith("~/")) return [join(homedir, path.slice(2))];
  if (isAbsolute(path)) return [path];

  return bases.filter((base) => base !== "").map((base) => resolve(base, path));
}

/**
 * Opens the clicked path in the workspace editor and returns one line for the log.
 * Screen text is only ever data here: it becomes a path that has to name an existing
 * file before anything is opened.
 */
export async function click(
  request: ClickRequest,
  dependencies: ClickDependencies,
): Promise<string> {
  const env = await dependencies.showEnvironment(request.session);
  if (env[sessionVariable] === undefined) return "not a termwire session";

  if (!digits.test(request.x)) return `no mouse position: ${request.x}`;

  // The binding marks tabs, which tmux's `q` leaves for sh to split on.
  const text = request.text.replaceAll(tabMark, "\t");
  const target = findPathAt(text, Number(request.x));
  if (target === undefined) return "no path under the mouse";

  const context = { paneCwd: request.paneCwd, root: request.root, homedir: dependencies.homedir() };
  const path = await findFile(candidatePaths(target.path, context), dependencies.isFile);
  if (path === undefined) return `no such file: ${target.path}`;

  await dependencies.open({ ...target, path }, { cwd: request.paneCwd, env });
  return `opened ${path}${target.line === undefined ? "" : `:${target.line}`}`;
}

/** The first path that names a file, checked in order. */
async function findFile(
  paths: string[],
  isFile: (path: string) => Promise<boolean>,
): Promise<string | undefined> {
  for (const path of paths) {
    if (await isFile(path)) return path;
  }
  return undefined;
}

/**
 * Drops trailing sentence punctuation and unwraps `[...]`. Only a token wrapped on
 * both ends is unwrapped: `[slug].tsx` and `[id]/page.tsx` are file names.
 */
function stripFraming(token: string): string {
  const bare = token.replace(trailingPunctuation, "");
  const wrapped = bare.startsWith("[") && bare.endsWith("]");

  return wrapped ? bare.slice(1, -1).replace(trailingPunctuation, "") : bare;
}

/** The word drawn over cell `x`, if any. Screen cells, not string offsets. */
function wordAtCell(text: string, x: number): string | undefined {
  for (const match of text.matchAll(wordPattern)) {
    const start = cells(text.slice(0, match.index));
    const end = start + cells(match[0]);
    if (start <= x && x < end) return match[0];
  }
  return undefined;
}

/** tmux keeps a tab as one character and draws it up to the next multiple of eight. */
const tabStop = 8;

function cells(text: string): number {
  let width = 0;

  for (const char of text) {
    width += char === "\t" ? tabStop - (width % tabStop) : cellWidth(char);
  }

  return width;
}

const zeroWidth = /\p{Mn}|\p{Me}|\u200d|[\ufe00-\ufe0f]/u;
const wide =
  /\p{Emoji_Presentation}|[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6\u{20000}-\u{3fffd}]/u;

// ponytail: a few ranges instead of a full wcwidth table; a glyph tmux draws at
// another width shifts the clicked column on that line only.
function cellWidth(char: string): number {
  if (zeroWidth.test(char)) return 0;
  return wide.test(char) ? 2 : 1;
}
