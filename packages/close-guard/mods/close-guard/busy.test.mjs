// node --test busy.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { busy, what, background, UNCHECKED } from "./busy.js";

const shell = { terminal: "t1", status: null, program: { name: "fish", shell: true, agent: false } };
const sleep = { terminal: "t2", status: null, program: { name: "sleep", shell: false, agent: false } };
const agent = (status) => ({ terminal: "t3", status, program: { name: "Claude Code", shell: false, agent: true } });
const modPane = { terminal: null, mod: "git-panel", status: null, program: { name: "git-panel", shell: false, agent: false } };

test("a shell at its prompt and a mod pane are not busy", () => {
  assert.deepEqual(busy([shell, modPane]), []);
});

test("a program other than the shell, and an agent in any status, are busy", () => {
  assert.deepEqual(busy([shell, sleep, agent("working"), agent("idle")]).map(what), ["sleep", "Claude Code (working)", "Claude Code (idle)"]);
});

// A fake Herdr: hc get answers `get`, exec answers `reply` (or either throws).
const fake = (get, reply, extra = {}) => ({
  hc: async () => (get instanceof Error ? Promise.reject(get) : get),
  exec: async (...args) => (typeof reply === "function" ? reply(...args) : reply instanceof Error ? Promise.reject(reply) : reply),
  ...extra,
});
const ok = (pid) => ({ code: 0, stdout: JSON.stringify({ pid }), stderr: "" });

test("only a real pid and pgrep finding nothing (exit 1) is an idle shell", async () => {
  assert.deepEqual(await background("t1", null, fake(ok(10002), { code: 1, stdout: "", stderr: "" })), []);
});

test("each child of the shell is a background job", async () => {
  assert.deepEqual(await background("t1", null, fake(ok(10002), { code: 0, stdout: "10112 sleep\n10140 npm run dev\n", stderr: "" })), ["sleep (background)", "npm run dev (background)"]);
});

test("native Windows checks local shell children through PowerShell and still uses pgrep on remote machines", async () => {
  const seen = [];
  const winRun = (reply) => fake(ok(4321), (cmd, args, opts) => {
    seen.push({ cmd, args, opts });
    return reply instanceof Error ? Promise.reject(reply) : reply;
  }, { nativeWindows: true });

  assert.deepEqual(await background("t1", null, winRun({ code: 0, stdout: "[]", stderr: "" })), []);
  assert.equal(seen[0].cmd, "powershell.exe");
  assert.match(seen[0].args.join(" "), /ParentProcessId = 4321/);

  assert.deepEqual(await background("t1", null, winRun({ code: 0, stdout: '["node.exe","python.exe"]', stderr: "" })), ["node.exe (background)", "python.exe (background)"]);

  for (const bad of [
    { code: 1, stdout: "", stderr: "failed" },
    { code: 0, stdout: "not json", stderr: "" },
    { code: 0, stdout: "{}", stderr: "" },
    { code: 0, stdout: '[""]', stderr: "" },
    new Error("no powershell"),
  ]) {
    assert.deepEqual(await background("t1", null, winRun(bad)), [UNCHECKED]);
  }

  seen.length = 0;
  assert.deepEqual(await background("t1", "linux-box", winRun({ code: 1, stdout: "", stderr: "" })), []);
  assert.equal(seen[0].cmd, "pgrep");
  assert.equal(seen[0].opts.on, "linux-box");
});

test("a failed or odd probe asks instead of closing", async () => {
  const cases = {
    "pgrep fails, no output": fake(ok(10002), { code: 2, stdout: "", stderr: "pgrep: bad" }),
    "pgrep says found but prints nothing": fake(ok(10002), { code: 0, stdout: "", stderr: "" }),
    "pgrep exits 1 yet prints": fake(ok(10002), { code: 1, stdout: "10112 sleep\n", stderr: "" }),
    "pgrep can't start": fake(ok(10002), new Error("not installed")),
    "hc fails": fake({ code: 1, stdout: "", stderr: "no such terminal" }, { code: 1, stdout: "", stderr: "" }),
    "hc can't start": fake(new Error("no hc"), { code: 1, stdout: "", stderr: "" }),
    "hc says no pid": fake({ code: 0, stdout: "{}", stderr: "" }, { code: 1, stdout: "", stderr: "" }),
    "hc says pid 0": fake(ok(0), { code: 1, stdout: "", stderr: "" }),
    "hc says a pid that isn't a number": fake(ok("10002"), { code: 1, stdout: "", stderr: "" }),
    "hc prints no JSON": fake({ code: 0, stdout: "oops", stderr: "" }, { code: 1, stdout: "", stderr: "" }),
  };
  for (const [why, run] of Object.entries(cases)) assert.deepEqual(await background("t1", null, run), [UNCHECKED], why);
});
