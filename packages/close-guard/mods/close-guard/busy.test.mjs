// node --test busy.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { busy, what, jobs } from "./busy.js";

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

test("each child of the shell is a background job", () => {
  assert.deepEqual(jobs(""), []);
  assert.deepEqual(jobs("10112 sleep\n10140 npm run dev\n"), ["sleep (background)", "npm run dev (background)"]);
});
