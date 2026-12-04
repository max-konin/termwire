import { describe, expect, mock, test } from "bun:test";
import { type ClickDependencies, candidatePaths, click, findPathAt } from "./click.js";

describe("findPathAt", () => {
  const line = "error in src/app.ts:42:7 here";
  const start = line.indexOf("src");
  const end = line.indexOf(" here") - 1;

  test.each([
    ["the first cell", start],
    ["a middle cell", start + 5],
    ["the last cell of the column", end],
  ])("finds the path from %s", (_label, x) => {
    expect(findPathAt(line, x)).toEqual({ path: "src/app.ts", line: 42 });
  });

  test.each([
    ["the space before it", start - 1],
    ["the space after it", end + 1],
    ["past the end of the line", line.length + 10],
  ])("finds nothing on %s", (_label, x) => {
    expect(findPathAt(line, x)).toBeUndefined();
  });

  test.each([
    ["src/app.ts", { path: "src/app.ts" }],
    ["src/app.ts:42", { path: "src/app.ts", line: 42 }],
    ["src/app.ts:42:7", { path: "src/app.ts", line: 42 }],
    ["/abs/app.ts:3", { path: "/abs/app.ts", line: 3 }],
    ["./app.ts", { path: "./app.ts" }],
    ["~/notes.md:1", { path: "~/notes.md", line: 1 }],
    ["app/[id]/page.tsx", { path: "app/[id]/page.tsx" }],
    ["src/app.ts:0", { path: "src/app.ts" }],
    ["src/app.ts:42:import", { path: "src/app.ts", line: 42 }],
    ["src/app.ts:42:7:error", { path: "src/app.ts", line: 42 }],
    ["src/app.ts(42,7): error TS2304", { path: "src/app.ts", line: 42 }],
    ["[slug].tsx", { path: "[slug].tsx" }],
    ["[id]/page.tsx:3", { path: "[id]/page.tsx", line: 3 }],
    ["[app/[id]/page.tsx]", { path: "app/[id]/page.tsx" }],
  ])("reads %s", (text, expected) => {
    expect(findPathAt(text, 1)).toEqual(expected);
  });

  test.each([
    ['"src/app.ts:42"', 3],
    ["'src/app.ts:42'", 3],
    ["`src/app.ts:42`", 3],
    ["(src/app.ts:42)", 3],
    ["[src/app.ts:42]", 3],
    ["<src/app.ts:42>", 3],
    ["see src/app.ts:42.", 6],
    ["src/app.ts:42, then", 3],
    ["src/app.ts:42:", 3],
    ["src/app.ts:42) and", 3],
    ["⏺ Update(src/app.ts:42)", 12],
    ["│ src/app.ts:42 │", 4],
  ])("cuts the framing off %s", (text, x) => {
    expect(findPathAt(text, x)).toEqual({ path: "src/app.ts", line: 42 });
  });

  test("counts a wide character as two cells", () => {
    // `中` takes cells 0 and 1, so the path starts at cell 3.
    expect(findPathAt("中 a.ts", 3)).toEqual({ path: "a.ts" });
    expect(findPathAt("中 a.ts", 2)).toBeUndefined();
  });

  test("draws a tab up to the next multiple of eight cells", () => {
    // `git status`: the tab ends at cell 8, `modified:` at 17, and the path starts at 20.
    const line = "\tmodified:   src/app.ts";

    expect(findPathAt(line, 20)).toEqual({ path: "src/app.ts" });
    expect(findPathAt(line, 29)).toEqual({ path: "src/app.ts" });
    expect(findPathAt(line, 19)).toBeUndefined();
    expect(findPathAt("ab\tsrc/app.ts", 8)).toEqual({ path: "src/app.ts" });
  });

  test("finds nothing on a lone quote or punctuation", () => {
    expect(findPathAt('"src/app.ts"', 0)).toBeUndefined();
    expect(findPathAt("...", 1)).toBeUndefined();
  });
});

describe("candidatePaths", () => {
  const context = { paneCwd: "/repo/pkg", root: "/repo", homedir: "/home/user" };

  test.each([
    ["src/app.ts", ["/repo/pkg/src/app.ts", "/repo/src/app.ts"]],
    ["./app.ts", ["/repo/pkg/app.ts", "/repo/app.ts"]],
    ["/abs/app.ts", ["/abs/app.ts"]],
    ["~/notes.md", ["/home/user/notes.md"]],
    // A diff path is relative to the repository root, so the root goes first.
    [
      "a/src/app.ts",
      ["/repo/src/app.ts", "/repo/pkg/src/app.ts", "/repo/pkg/a/src/app.ts", "/repo/a/src/app.ts"],
    ],
    [
      "b/src/app.ts",
      ["/repo/src/app.ts", "/repo/pkg/src/app.ts", "/repo/pkg/b/src/app.ts", "/repo/b/src/app.ts"],
    ],
    [
      "--config=src/app.ts",
      [
        "/repo/pkg/--config=src/app.ts",
        "/repo/--config=src/app.ts",
        "/repo/pkg/src/app.ts",
        "/repo/src/app.ts",
      ],
    ],
  ])("tries %s from the pane, then the workspace", (path, expected) => {
    expect(candidatePaths(path, context)).toEqual(expected);
  });

  test("skips a pane directory tmux could not read", () => {
    expect(candidatePaths("src/app.ts", { ...context, paneCwd: "" })).toEqual(["/repo/src/app.ts"]);
  });
});

describe("click", () => {
  const termwire = { TERMWIRE_SESSION: "repo-dev", TERMWIRE_SOCKET: "/tmp/termwire/repo-dev.sock" };
  const request = {
    session: "repo-dev",
    paneCwd: "/repo/pkg",
    root: "/repo",
    x: "0",
    text: "b/src/app.ts:42:7",
  };

  function dependencies(overrides: Partial<ClickDependencies> = {}) {
    const open = mock<ClickDependencies["open"]>().mockResolvedValue();
    return {
      open,
      deps: {
        showEnvironment: async () => termwire,
        isFile: async (path: string) => path === "/repo/src/app.ts",
        homedir: () => "/home/user",
        open,
        ...overrides,
      } satisfies ClickDependencies,
    };
  }

  test("opens the first candidate that is a file, in the clicked session's editor", async () => {
    const { open, deps } = dependencies();

    expect(await click(request, deps)).toBe("opened /repo/src/app.ts:42");
    expect(open).toHaveBeenCalledWith(
      { path: "/repo/src/app.ts", line: 42 },
      { cwd: "/repo/pkg", env: termwire },
    );
  });

  test("keeps a diff prefix when only the prefixed path exists", async () => {
    const { open, deps } = dependencies({ isFile: async (path) => path === "/repo/b/src/app.ts" });

    expect(await click(request, deps)).toBe("opened /repo/b/src/app.ts:42");
    expect(open).toHaveBeenCalledTimes(1);
  });

  test("opens nothing for a path that does not exist", async () => {
    const { open, deps } = dependencies({ isFile: async () => false });

    expect(await click(request, deps)).toBe("no such file: b/src/app.ts");
    expect(open).not.toHaveBeenCalled();
  });

  test("ignores a session that termwire did not create", async () => {
    const isFile = mock(async () => true);
    const { open, deps } = dependencies({ showEnvironment: async () => ({}), isFile });

    expect(await click(request, deps)).toBe("not a termwire session");
    expect(isFile).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  test.each([[""], ["-1"], ["abc"]])("ignores a mouse position of %p", async (x) => {
    const { open, deps } = dependencies();

    expect(await click({ ...request, x }, deps)).toStartWith("no mouse position");
    expect(open).not.toHaveBeenCalled();
  });

  test("treats shell syntax on screen as a path, never as a command", async () => {
    const isFile = mock(async () => false);
    const { open, deps } = dependencies({ isFile });

    await click({ ...request, text: "$(rm -rf ~)" }, deps);
    expect(isFile).toHaveBeenCalledWith("/repo/pkg/$");
    expect(open).not.toHaveBeenCalled();
  });
});
