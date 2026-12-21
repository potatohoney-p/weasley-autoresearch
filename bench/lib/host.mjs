// A minimal, headless stand-in for the pi host. It loads an extension factory
// (by default this repository's extensions/weasley-autoresearch/index.ts; the
// upstream arm passes pi-autoresearch's) and exposes its registered tools and
// /autoresearch command. There is no model: the bench script calls the tools
// itself. Git and checks run for real through `exec`.
import { execFile } from "node:child_process";
import weasleyAutoresearch from "../../extensions/weasley-autoresearch/index.ts";

function realExec(defaultCwd) {
  return (command, args, options = {}) => new Promise((resolve) => {
    execFile(command, args, {
      cwd: options.cwd ?? defaultCwd,
      timeout: options.timeout,
      signal: options.signal,
      maxBuffer: 64 * 1024 * 1024,
      encoding: "utf8",
    }, (error, stdout, stderr) => {
      if (!error) return resolve({ code: 0, stdout, stderr, killed: false });
      resolve({
        code: typeof error.code === "number" ? error.code : 1,
        stdout: stdout ?? "",
        stderr: stderr ?? String(error.message),
        killed: Boolean(error.killed),
      });
    });
  });
}

export function createHost(cwd, autoresearchExtension = weasleyAutoresearch) {
  const tools = new Map();
  const commands = new Map();
  const handlers = new Map();
  const entries = [];
  const notifications = [];
  let activeTools = [];
  autoresearchExtension({
    on: (name, handler) => handlers.set(name, handler),
    registerTool: (tool) => tools.set(tool.name, tool),
    registerCommand: (name, command) => commands.set(name, command),
    registerShortcut() {},
    appendEntry: (customType, data) => entries.push({ type: "custom", customType, data }),
    sendUserMessage() {},
    getActiveTools: () => activeTools,
    setActiveTools: (next) => { activeTools = next; },
    exec: realExec(cwd),
  });
  const ctx = {
    cwd,
    hasUI: false,
    isIdle: () => true,
    hasPendingMessages: () => false,
    abort() {},
    sessionManager: { getSessionId: () => cwd, getBranch: () => entries },
    ui: { notify: (message, level) => notifications.push({ message, level }), setWidget() {} },
  };
  return {
    ctx,
    notifications,
    activate: (goal) => commands.get("autoresearch").handler(goal, ctx),
    call: (name, params) => tools.get(name).execute("bench", params, undefined, undefined, ctx),
    shutdown: async () => { await handlers.get("session_shutdown")?.({}, ctx); },
  };
}

export const resultText = (result) => (result?.content ?? []).map((part) => part.text ?? "").join("\n");
