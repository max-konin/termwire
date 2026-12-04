import { describe, expect, test } from "bun:test";
import { stateLogPath } from "./state-log.js";

describe("stateLogPath", () => {
  test.each([
    [{ XDG_STATE_HOME: "/state" }, "/state/termwire/reap.log"],
    [{ XDG_STATE_HOME: "relative" }, "/home/user/.local/state/termwire/reap.log"],
    [{}, "/home/user/.local/state/termwire/reap.log"],
  ])("resolves %o", (env, expected) => {
    expect(stateLogPath({ env, homedir: () => "/home/user" }, "reap.log")).toBe(expected);
  });

  test("names the click log beside the reap log", () => {
    const env = { XDG_STATE_HOME: "/state" };
    expect(stateLogPath({ env, homedir: () => "/home/user" }, "click.log")).toBe(
      "/state/termwire/click.log",
    );
  });
});
