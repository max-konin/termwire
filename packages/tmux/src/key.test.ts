import { describe, expect, mock, test } from "bun:test";
import { bindKey, listKeys, parseKeys, unbindKey } from "./key.js";
import { CommandError, type Exec, type ExecResult } from "./process.js";
import { ValidationError } from "./validation.js";

const result = (exitCode: number, stdout = "", stderr = ""): ExecResult => ({
  exitCode,
  stdout,
  stderr,
});

describe("parseKeys", () => {
  test("reads padded and repeatable bindings, keeping the command whole", () => {
    const stdout = [
      "bind-key    -T root MouseDown1Pane            select-pane -t = ; send-keys -M",
      'bind-key -r -T root M-Up                      resize-pane -U "5"',
      "",
      "garbage",
    ].join("\n");

    expect(parseKeys(stdout)).toEqual([
      { key: "MouseDown1Pane", command: "select-pane -t = ; send-keys -M" },
      { key: "M-Up", command: 'resize-pane -U "5"' },
    ]);
  });
});

describe("listKeys", () => {
  test("lists one table", async () => {
    const exec = mock(async (..._args: Parameters<Exec>) =>
      result(0, "bind-key -T root M-1 select-window -t 1\n"),
    );

    expect(await listKeys(exec, "root")).toEqual([{ key: "M-1", command: "select-window -t 1" }]);
    expect(exec.mock.calls).toEqual([[["tmux", "list-keys", "-T", "root"], undefined]]);
  });

  test("reports command failure", async () => {
    const exec: Exec = async () => result(1, "", "no server");

    await expect(listKeys(exec, "root")).rejects.toBeInstanceOf(CommandError);
  });
});

describe("bindKey", () => {
  test("passes the command as separate arguments", async () => {
    const exec = mock(async (..._args: Parameters<Exec>) => result(0));

    await bindKey(exec, { table: "root", key: "M-MouseDown1Pane", command: ["run-shell", "a b"] });

    expect(exec.mock.calls).toEqual([
      [["tmux", "bind-key", "-T", "root", "M-MouseDown1Pane", "run-shell", "a b"], undefined],
    ]);
  });

  test("rejects an empty command", async () => {
    const exec: Exec = async () => result(0);

    await expect(bindKey(exec, { table: "root", key: "x", command: [] })).rejects.toBeInstanceOf(
      ValidationError,
    );
  });
});

describe("unbindKey", () => {
  test("unbinds one key", async () => {
    const exec = mock(async (..._args: Parameters<Exec>) => result(0));

    await unbindKey(exec, { table: "root", key: "M-MouseDown1Pane" });

    expect(exec.mock.calls).toEqual([
      [["tmux", "unbind-key", "-T", "root", "M-MouseDown1Pane"], undefined],
    ]);
  });

  test("reports command failure", async () => {
    const exec: Exec = async () => result(1);

    await expect(unbindKey(exec, { table: "root", key: "x" })).rejects.toBeInstanceOf(CommandError);
  });
});
