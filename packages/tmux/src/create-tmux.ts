import { attach } from "./client.js";
import { setHook, showHooks, unsetHook } from "./hook.js";
import { bindKey, listKeys, unbindKey } from "./key.js";
import { respawnPane, selectPane, sendKeys, splitPane } from "./pane.js";
import { type Exec, spawnExec } from "./process.js";
import {
  hasSession,
  killSession,
  listSessions,
  newSession,
  setEnvironment,
  setSessionOption,
  setSessionTitle,
  showEnvironment,
} from "./session.js";
import { newWindow, selectLayout, selectWindow } from "./window.js";

export interface CreateTmuxOptions {
  exec?: Exec;
  env?: Record<string, string | undefined>;
}

export function createTmux({ exec = spawnExec, env = process.env }: CreateTmuxOptions = {}) {
  return {
    hasSession: (session: string) => hasSession(exec, session),
    listSessions: () => listSessions(exec),
    showEnvironment: (session: string) => showEnvironment(exec, session),
    newSession: (options: Parameters<typeof newSession>[1]) => newSession(exec, options),
    newWindow: (options: Parameters<typeof newWindow>[1]) => newWindow(exec, options),
    setEnvironment: (session: string, key: string, value: string) =>
      setEnvironment(exec, session, key, value),
    setSessionOption: (session: string, name: string, value: string) =>
      setSessionOption(exec, session, name, value),
    setSessionTitle: (session: string) => setSessionTitle(exec, session),
    killSession: (session: string) => killSession(exec, session),
    respawnPane: (options: Parameters<typeof respawnPane>[1]) => respawnPane(exec, options),
    splitPane: (options: Parameters<typeof splitPane>[1]) => splitPane(exec, options),
    sendKeys: (target: string, keys: readonly string[], options?: Parameters<typeof sendKeys>[3]) =>
      sendKeys(exec, target, keys, options),
    selectWindow: (target: string) => selectWindow(exec, target),
    selectLayout: (target: string, layout: Parameters<typeof selectLayout>[2]) =>
      selectLayout(exec, target, layout),
    selectPane: (target: string) => selectPane(exec, target),
    attach: (session: string) => attach(exec, env, session),
    showHooks: (options?: Parameters<typeof showHooks>[1]) => showHooks(exec, options),
    setHook: (options: Parameters<typeof setHook>[1]) => setHook(exec, options),
    unsetHook: (options: Parameters<typeof unsetHook>[1]) => unsetHook(exec, options),
    listKeys: (table: string) => listKeys(exec, table),
    bindKey: (options: Parameters<typeof bindKey>[1]) => bindKey(exec, options),
    unbindKey: (options: Parameters<typeof unbindKey>[1]) => unbindKey(exec, options),
  };
}
