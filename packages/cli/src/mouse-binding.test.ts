import { expect, mock, test } from "bun:test";
import type { KeyBinding } from "@termwire/tmux";
import {
  clickMarker,
  createClickCommand,
  ensureMouseBinding,
  type MouseBindingTmux,
} from "./mouse-binding.js";

const paths = { execPath: "/usr/local/bin/node", scriptPath: "/opt/termwire/bin/termwire.js" };
const key = "M-MouseDown1Pane";
const ours = `run-shell -b -t = "${clickMarker} '/old/node' '/old/termwire.js' _click"`;

function createTmux(bindings: KeyBinding[]) {
  const bindKey = mock<MouseBindingTmux["bindKey"]>().mockResolvedValue();
  const unbindKey = mock<MouseBindingTmux["unbindKey"]>().mockResolvedValue();
  const listKeys = mock<MouseBindingTmux["listKeys"]>().mockResolvedValue(bindings);
  return { tmux: { listKeys, bindKey, unbindKey }, bindKey, unbindKey };
}

test("runs the click against the clicked pane, with every screen value escaped by tmux", () => {
  expect(createClickCommand(paths)).toEqual([
    "if-shell",
    "-t",
    "=",
    "tmux show-environment -t =#{q:session_name} TERMWIRE_SESSION >/dev/null 2>&1",
    `run-shell -b -t = '${clickMarker} '\\''/usr/local/bin/node'\\'' '\\''/opt/termwire/bin/termwire.js'\\'' _click -- ""#{q:session_name} ""#{q:pane_current_path} ""#{q:session_path} ""#{q:mouse_x} ""#{q:mouse_line} >/dev/null 2>&1 || true'`,
    "send-keys -M -t =",
  ]);
});

test("hands the click to the application outside a termwire session", () => {
  expect(createClickCommand(paths).at(-1)).toBe("send-keys -M -t =");
});

test("never puts a screen value inside quotes, which would disarm the q modifier", () => {
  const shell = createClickCommand(paths).join(" ");
  expect(shell).not.toContain("'#{");
  expect(shell).not.toContain('"#{q:mouse_line}"');
});

test("ends the options before the screen text, which may start with a dash", () => {
  expect(createClickCommand(paths)[4]).toContain("_click -- ");
});

test("rejects an interpreter path a binding cannot carry", () => {
  expect(() => createClickCommand({ ...paths, execPath: "node" })).toThrow("must be absolute");
});

test("binds a free key", async () => {
  const { tmux, bindKey, unbindKey } = createTmux([{ key: "M-1", command: "select-window -t 1" }]);

  expect(await ensureMouseBinding({ tmux, key, ...paths })).toBe("bound");
  expect(bindKey).toHaveBeenCalledWith({ table: "root", key, command: createClickCommand(paths) });
  expect(unbindKey).not.toHaveBeenCalled();
});

test("rebinds its own binding, so a repeated up converges instead of failing", async () => {
  const { tmux, bindKey, unbindKey } = createTmux([{ key, command: ours }]);

  expect(await ensureMouseBinding({ tmux, key, ...paths })).toBe("bound");
  expect(await ensureMouseBinding({ tmux, key, ...paths })).toBe("bound");
  expect(bindKey).toHaveBeenCalledTimes(2);
  expect(unbindKey).not.toHaveBeenCalled();
});

test("leaves someone else's binding on the key alone", async () => {
  const { tmux, bindKey, unbindKey } = createTmux([{ key, command: "display-menu -x M" }]);

  expect(await ensureMouseBinding({ tmux, key, ...paths })).toBe("blocked");
  expect(bindKey).not.toHaveBeenCalled();
  expect(unbindKey).not.toHaveBeenCalled();
});

test("removes its binding when the config no longer asks for one", async () => {
  const { tmux, bindKey, unbindKey } = createTmux([
    { key, command: ours },
    { key: "M-MouseDown3Pane", command: "display-menu -x M" },
  ]);

  expect(await ensureMouseBinding({ tmux, key: undefined, ...paths })).toBe("removed");
  expect(unbindKey).toHaveBeenCalledWith({ table: "root", key });
  expect(unbindKey).toHaveBeenCalledTimes(1);
  expect(bindKey).not.toHaveBeenCalled();
});

test("does nothing when nothing is configured or bound", async () => {
  const { tmux, bindKey, unbindKey } = createTmux([]);

  expect(await ensureMouseBinding({ tmux, key: undefined, ...paths })).toBe("none");
  expect(bindKey).not.toHaveBeenCalled();
  expect(unbindKey).not.toHaveBeenCalled();
});

test("moves its binding to a new key", async () => {
  const { tmux, bindKey, unbindKey } = createTmux([{ key, command: ours }]);

  expect(await ensureMouseBinding({ tmux, key: "C-MouseDown1Pane", ...paths })).toBe("bound");
  expect(unbindKey).toHaveBeenCalledWith({ table: "root", key });
  expect(bindKey).toHaveBeenCalledWith(expect.objectContaining({ key: "C-MouseDown1Pane" }));
});
