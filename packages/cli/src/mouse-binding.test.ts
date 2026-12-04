import { expect, mock, test } from "bun:test";
import type { KeyBinding } from "@termwire/tmux";
import {
  clickMarker,
  createClickCommand,
  ensureMouseBinding,
  type MouseBindingTmux,
  tabMark,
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
  const command = createClickCommand(paths);

  expect(command.slice(0, 5)).toEqual(["if-shell", "-F", "-t", "=", "#{@termwire}"]);
  expect(command[5]).toStartWith(`run-shell -b -t = '${clickMarker} `);
  expect(command[5]).toContain(
    String.raw`'\''/usr/local/bin/node'\'' '\''/opt/termwire/bin/termwire.js'\'' _click -- `,
  );
  expect(command[5]).toContain(
    `-- ""#{q:session_name} ""#{q:pane_current_path} ""#{q:session_path} ""#{q:mouse_x} ""#{s/\t/${tabMark}/;q:mouse_line} >/dev/null 2>&1 || tmux display-message `,
  );
  expect(command[6]).toBe("send-keys -M -t =");
});

test("hands the click to the application outside a marked workspace", () => {
  const command = createClickCommand(paths);

  expect(command[4]).toBe("#{@termwire}");
  expect(command.at(-1)).toBe("send-keys -M -t =");
});

test("never puts a screen value inside quotes, which would disarm the q modifier", () => {
  const shell = createClickCommand(paths).join(" ");
  expect(shell).not.toContain("'#{");
  expect(shell).not.toContain('"#{q:mouse_line}"');
});

test("ends the options before the screen text, which may start with a dash", () => {
  expect(createClickCommand(paths)[5]).toContain("_click -- ");
});

test("marks tabs, which q would leave for sh to split the line on", () => {
  expect(createClickCommand(paths)[5]).toContain(`""#{s/\t/${tabMark}/;q:mouse_line}`);
});

test("says so in the status line when the click process cannot run at all", () => {
  expect(createClickCommand(paths)[5]).toContain("|| tmux display-message ");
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
