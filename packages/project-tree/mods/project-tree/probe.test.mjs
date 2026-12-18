// node --test probe.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import {
  ProbeManager,
  buildBatchScript,
  classifyGitPaths,
  parseBatchStdout,
  probeKey,
} from "./probe.js";

const execFileAsync = promisify(execFile);

async function runSh(script, cwds, env = process.env) {
  const { stdout, stderr } = await execFileAsync("sh", ["-c", script, "_", ...cwds], {
    env,
    maxBuffer: 8 * 1024 * 1024,
  });
  return { code: 0, stdout, stderr };
}

async function git(cwd, args) {
  await execFileAsync("git", args, {
    cwd,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: "Test",
      GIT_AUTHOR_EMAIL: "test@example.com",
      GIT_COMMITTER_NAME: "Test",
      GIT_COMMITTER_EMAIL: "test@example.com",
    },
  });
}

test("probeKey isolates machines for identical paths", () => {
  assert.notEqual(probeKey(null, "/work/app"), probeKey("box-a", "/work/app"));
  assert.notEqual(probeKey("box-a", "/work/app"), probeKey("box-b", "/work/app"));
  assert.equal(probeKey(undefined, "/work/app"), probeKey(null, "/work/app"));
});

test("parseBatchStdout handles NUL framing, newlines in paths, submodules, and statuses", () => {
  const cwds = [
    "/repos/main",
    "/repos/weird\nname",
    "/repos/missing",
    "/repos/nongit",
    "/repos/parent/sub",
    "/repos/no-git-bin",
  ];
  const stdout = [
    "0", "OK", "/repos/main", "/repos/main/.git",
    "1", "OK", "/repos/weird\nname", "/repos/main/.git",
    "2", "NODIR", "", "",
    "3", "NOGIT", "", "",
    "4", "OK", "/repos/parent/sub", "/repos/parent/.git/modules/sub",
    "5", "NOGITBIN", "", "",
    "",
  ].join("\0");

  const parsed = parseBatchStdout(cwds, stdout);
  assert.deepEqual(parsed.get("/repos/main"), {
    kind: "git",
    toplevel: "/repos/main",
    commonDir: "/repos/main/.git",
    repoRoot: "/repos/main",
    repoName: "main",
    wtName: "main",
    linked: false,
    submodule: false,
  });
  assert.deepEqual(parsed.get("/repos/weird\nname"), {
    kind: "git",
    toplevel: "/repos/weird\nname",
    commonDir: "/repos/main/.git",
    repoRoot: "/repos/main",
    repoName: "main",
    wtName: "weird\nname",
    linked: true,
    submodule: false,
  });
  assert.deepEqual(parsed.get("/repos/missing"), { kind: "missing" });
  assert.deepEqual(parsed.get("/repos/nongit"), { kind: "non-git" });
  assert.deepEqual(parsed.get("/repos/parent/sub"), {
    kind: "git",
    toplevel: "/repos/parent/sub",
    commonDir: "/repos/parent/.git/modules/sub",
    repoRoot: "/repos/parent/sub",
    repoName: "sub",
    wtName: "sub",
    linked: false,
    submodule: true,
  });
  assert.equal(parsed.get("/repos/no-git-bin")?.kind, "unavailable");

  // Incomplete trailing record without terminating NUL is dropped; relative commonDir and GITERR map to unavailable
  const edgeStdout = [
    "0", "OK", "/repos/main", "relative/.git",
    "1", "GITERR", "bad config", "",
    "2", "OK", "/repos/missing", "/repos/missing/.git",
  ].join("\0");
  const edgeParsed = parseBatchStdout(cwds, edgeStdout);
  assert.equal(edgeParsed.get("/repos/main")?.kind, "unavailable");
  assert.equal(edgeParsed.get("/repos/weird\nname")?.kind, "unavailable");
  assert.equal(edgeParsed.has("/repos/missing"), false);
});

test("classifyGitPaths handles bare repos and Windows-style submodule paths", () => {
  const bare = classifyGitPaths("/src/demo/feat-a", "/src/demo/.bare");
  assert.equal(bare.repoName, "demo");
  assert.equal(bare.repoRoot, "/src/demo");
  assert.equal(bare.linked, true);
  assert.equal(bare.submodule, false);

  const winSub = classifyGitPaths("C:\\repo\\libs\\a", "C:\\repo\\.git\\modules\\libs\\a");
  assert.equal(winSub.submodule, true);
  assert.equal(winSub.linked, false);
});

test("buildBatchScript probes real git repos, linked worktree, unborn repo, spaces, submodule, non-git, and missing dirs", async () => {
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "pt-probe-")));
  try {
    const mainRepo = path.join(tmp, "alpha-repo");
    const subDir = path.join(mainRepo, "nested", "dir");
    const wtRepo = path.join(tmp, "wt-feat");
    const unbornRepo = path.join(tmp, "unborn-repo");
    const spaceRepo = path.join(tmp, "my spaced repo");
    const nonGitDir = path.join(tmp, "plain-folder");
    const missingDir = path.join(tmp, "does-not-exist");
    const subSource = path.join(tmp, "sub-source");

    await fs.mkdir(subDir, { recursive: true });
    await fs.mkdir(unbornRepo, { recursive: true });
    await fs.mkdir(spaceRepo, { recursive: true });
    await fs.mkdir(nonGitDir, { recursive: true });
    await fs.mkdir(subSource, { recursive: true });

    await git(mainRepo, ["init", "-b", "main"]);
    await fs.writeFile(path.join(mainRepo, "README.md"), "hi\n");
    await git(mainRepo, ["add", "."]);
    await git(mainRepo, ["commit", "-m", "init"]);
    await git(mainRepo, ["worktree", "add", "-b", "feat/x", wtRepo]);

    await git(unbornRepo, ["init", "-b", "main"]);

    await git(spaceRepo, ["init", "-b", "main"]);
    await fs.writeFile(path.join(spaceRepo, "a.txt"), "1\n");
    await git(spaceRepo, ["add", "."]);
    await git(spaceRepo, ["commit", "-m", "init"]);

    await git(subSource, ["init", "-b", "main"]);
    await fs.writeFile(path.join(subSource, "lib.txt"), "lib\n");
    await git(subSource, ["add", "."]);
    await git(subSource, ["commit", "-m", "init"]);
    await git(mainRepo, ["-c", "protocol.file.allow=always", "submodule", "add", subSource, "vendor/lib"]);
    const submoduleDir = path.join(mainRepo, "vendor", "lib");

    const cwds = [subDir, wtRepo, unbornRepo, spaceRepo, submoduleDir, nonGitDir, missingDir];
    const { stdout } = await runSh(buildBatchScript(), cwds);
    const parsed = parseBatchStdout(cwds, stdout);

    const mainEntry = parsed.get(subDir);
    assert.equal(mainEntry.kind, "git");
    assert.equal(mainEntry.toplevel, mainRepo);
    assert.equal(mainEntry.commonDir, path.join(mainRepo, ".git"));
    assert.equal(mainEntry.repoName, "alpha-repo");
    assert.equal(mainEntry.linked, false);
    assert.equal(mainEntry.submodule, false);

    const wtEntry = parsed.get(wtRepo);
    assert.equal(wtEntry.kind, "git");
    assert.equal(wtEntry.toplevel, wtRepo);
    assert.equal(wtEntry.commonDir, mainEntry.commonDir);
    assert.equal(wtEntry.repoName, "alpha-repo");
    assert.equal(wtEntry.wtName, "wt-feat");
    assert.equal(wtEntry.linked, true);
    assert.equal(wtEntry.submodule, false);

    const unbornEntry = parsed.get(unbornRepo);
    assert.equal(unbornEntry.kind, "git");
    assert.equal(unbornEntry.toplevel, unbornRepo);
    assert.equal(unbornEntry.linked, false);

    const spaceEntry = parsed.get(spaceRepo);
    assert.equal(spaceEntry.kind, "git");
    assert.equal(spaceEntry.toplevel, spaceRepo);
    assert.equal(spaceEntry.repoName, "my spaced repo");

    const subEntry = parsed.get(submoduleDir);
    assert.equal(subEntry.kind, "git");
    assert.equal(subEntry.toplevel, submoduleDir);
    assert.equal(subEntry.submodule, true);
    assert.equal(subEntry.linked, false);

    assert.deepEqual(parsed.get(nonGitDir), { kind: "non-git" });
    assert.deepEqual(parsed.get(missingDir), { kind: "missing" });
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

test("buildBatchScript falls back cleanly on older git (< 2.31) that echoes --path-format=absolute", async () => {
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "pt-oldgit-")));
  try {
    const repo = path.join(tmp, "legacy-repo");
    const nested = path.join(repo, "sub");
    const fakeBin = path.join(tmp, "bin");
    await fs.mkdir(nested, { recursive: true });
    await fs.mkdir(fakeBin, { recursive: true });

    await git(repo, ["init", "-b", "main"]);
    await fs.writeFile(path.join(repo, "a.txt"), "x\n");
    await git(repo, ["add", "."]);
    await git(repo, ["commit", "-m", "init"]);

    const realGit = (await execFileAsync("which", ["git"])).stdout.trim();
    const shimPath = path.join(fakeBin, "git");
    await fs.writeFile(
      shimPath,
      [
        "#!/bin/sh",
        'for arg in "$@"; do',
        '  if [ "$arg" = "--path-format=absolute" ]; then',
        '    printf "%s\\n" "--path-format=absolute"',
        "    exit 0",
        "  fi",
        "done",
        `exec "${realGit}" "$@"`,
      ].join("\n"),
      { mode: 0o755 }
    );

    const env = { ...process.env, PATH: `${fakeBin}:${process.env.PATH}` };
    const { stdout } = await runSh(buildBatchScript(), [nested], env);
    const parsed = parseBatchStdout([nested], stdout);

    const entry = parsed.get(nested);
    assert.equal(entry.kind, "git");
    assert.equal(entry.toplevel, repo);
    assert.equal(entry.commonDir, path.join(repo, ".git"));
    assert.equal(entry.linked, false);

    // P1-4: git config error inside a real repo MUST return unavailable, NOT non-git
    const badCfgEnv = { ...process.env, GIT_CONFIG_PARAMETERS: "'badkey'" };
    const badCfgOut = await runSh(buildBatchScript(), [repo], badCfgEnv);
    const badCfgParsed = parseBatchStdout([repo], badCfgOut.stdout);
    assert.equal(badCfgParsed.get(repo)?.kind, "unavailable");

    // P1-4: legacy git returning an unresolvable relative common-dir MUST return unavailable, NOT OK
    const brokenCommonBin = path.join(tmp, "bin-broken");
    await fs.mkdir(brokenCommonBin, { recursive: true });
    await fs.writeFile(
      path.join(brokenCommonBin, "git"),
      [
        "#!/bin/sh",
        'for arg in "$@"; do',
        '  if [ "$arg" = "--path-format=absolute" ]; then',
        '    printf "%s\\n" "--path-format=absolute"',
        "    exit 0",
        "  fi",
        '  if [ "$arg" = "--git-common-dir" ]; then',
        '    printf "%s\\n" "nonexistent-relative-dir"',
        "    exit 0",
        "  fi",
        "done",
        `exec "${realGit}" "$@"`,
      ].join("\n"),
      { mode: 0o755 }
    );
    const brokenOut = await runSh(buildBatchScript(), [nested], {
      ...process.env,
      PATH: `${brokenCommonBin}:${process.env.PATH}`,
    });
    const brokenParsed = parseBatchStdout([nested], brokenOut.stdout);
    assert.equal(brokenParsed.get(nested)?.kind, "unavailable");
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

test("ProbeManager destructures ExecResult, isolates machines, reschedules dirty cwds, retries after backoff, and ignores paused/disposed results", async () => {
  let now = 1000;
  let updates = 0;
  const calls = [];

  const mgr = new ProbeManager({
    execFn: (cmd, args, opts) => {
      const d = deferred();
      calls.push({ cmd, args, opts, cwds: args.slice(3), d });
      return d.promise;
    },
    nowFn: () => now,
    onUpdate: () => {
      updates += 1;
    },
    retryBackoffMs: 10_000,
    staleMs: 60_000,
  });

  // 1. Two machines with identical cwd run independently
  mgr.sync([
    { machine: null, cwd: "/same/path" },
    { machine: "remote-a", cwd: "/same/path" },
  ]);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].opts.on, null);
  assert.equal(calls[1].opts.on, "remote-a");
  assert.equal(mgr.get(null, "/same/path").kind, "pending");

  // 2. While local batch is in-flight, add another local cwd -> marks dirty
  mgr.sync([
    { machine: null, cwd: "/same/path" },
    { machine: null, cwd: "/second/path" },
    { machine: "remote-a", cwd: "/same/path" },
  ]);
  assert.equal(calls.length, 2);

  // Resolve local batch 1 with ExecResult object { code, stdout, stderr }
  calls[0].d.resolve({
    code: 0,
    stdout: ["0", "OK", "/same/path", "/same/path/.git", ""].join("\0"),
    stderr: "",
  });
  await new Promise((r) => setImmediate(r));

  assert.equal(mgr.get(null, "/same/path").kind, "git");
  assert.equal(mgr.get("remote-a", "/same/path").kind, "pending");
  // _handleResult does not auto-relaunch outside tick; next sync picks up dirty /second/path
  assert.equal(calls.length, 2);
  mgr.sync([
    { machine: null, cwd: "/same/path" },
    { machine: null, cwd: "/second/path" },
    { machine: "remote-a", cwd: "/same/path" },
  ]);
  assert.equal(calls.length, 3);
  assert.deepEqual(calls[2].cwds, ["/second/path"]);

  // Resolve remote batch with non-git (same path as local git!)
  calls[1].d.resolve({
    code: 0,
    stdout: ["0", "NOGIT", "", "", ""].join("\0"),
    stderr: "",
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(mgr.get(null, "/same/path").kind, "git");
  assert.equal(mgr.get("remote-a", "/same/path").kind, "non-git");

  // 3. Reject /second/path (timeout) -> unavailable, respects retryBackoffMs
  calls[2].d.reject(new Error("timed out"));
  await new Promise((r) => setImmediate(r));
  assert.equal(mgr.get(null, "/second/path").kind, "unavailable");

  // Sync before backoff expires -> does not retry
  now += 5000;
  mgr.sync([
    { machine: null, cwd: "/same/path" },
    { machine: null, cwd: "/second/path" },
    { machine: "remote-a", cwd: "/same/path" },
  ]);
  assert.equal(calls.length, 3);

  // Sync after backoff expires -> retries only /second/path
  now += 6000;
  mgr.sync([
    { machine: null, cwd: "/same/path" },
    { machine: null, cwd: "/second/path" },
    { machine: "remote-a", cwd: "/same/path" },
  ]);
  assert.equal(calls.length, 4);
  assert.deepEqual(calls[3].cwds, ["/second/path"]);

  // 4. Pause while batch 4 is in-flight; late resolution MUST be ignored
  const updatesBeforePause = updates;
  mgr.pause();
  calls[3].d.resolve({
    code: 0,
    stdout: ["0", "OK", "/second/path", "/second/path/.git", ""].join("\0"),
    stderr: "",
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(mgr.get(null, "/second/path").kind, "unavailable");
  assert.equal(updates, updatesBeforePause);

  // Sync while paused does nothing
  mgr.sync([{ machine: null, cwd: "/third/path" }]);
  assert.equal(calls.length, 4);

  // Resume + force re-probes
  mgr.resume();
  mgr.sync([{ machine: null, cwd: "/second/path" }], { force: true });
  assert.equal(calls.length, 5);
  calls[4].d.resolve({
    code: 0,
    stdout: ["0", "OK", "/second/path", "/second/path/.git", ""].join("\0"),
    stderr: "",
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(mgr.get(null, "/second/path").kind, "git");

  // 5. Dispose invalidates in-flight results
  now += 70_000;
  mgr.sync([{ machine: null, cwd: "/second/path" }]);
  assert.equal(calls.length, 6);
  const updatesBeforeDispose = updates;
  mgr.dispose();
  calls[5].d.resolve({
    code: 0,
    stdout: ["0", "NODIR", "", "", ""].join("\0"),
    stderr: "",
  });
  await new Promise((r) => setImmediate(r));
  assert.equal(mgr.get(null, "/second/path").kind, "git");
  assert.equal(updates, updatesBeforeDispose);
});

test("P0-1 & P0-2 regressions: pause/resume keeps max 1 in-flight per machine and hidden sidebar launches 0 probes", async () => {
  let visible = true;
  let inFlightNow = 0;
  let maxConcurrent = 0;
  const calls = [];

  const mgr = new ProbeManager({
    execFn: (cmd, args, opts) => {
      inFlightNow += 1;
      maxConcurrent = Math.max(maxConcurrent, inFlightNow);
      const d = deferred();
      d.promise.finally(() => {
        inFlightNow -= 1;
      });
      calls.push({ cwds: args.slice(3), opts, d });
      return d.promise;
    },
    canProbeFn: () => visible,
  });

  // Start initial probe and keep it unsettled while cycling Spaces <-> Projects 3 times
  mgr.sync([{ machine: null, cwd: "/one" }]);
  assert.equal(calls.length, 1);
  for (let i = 0; i < 3; i++) {
    mgr.pause();
    mgr.resume();
    mgr.sync([{ machine: null, cwd: "/one" }], { force: true });
  }
  assert.equal(calls.length, 1);
  assert.equal(maxConcurrent, 1);

  // Add /two while hidden (sidebar.hidden = true) and settle /one -> must NOT launch a second probe
  visible = false;
  calls[0].d.resolve({
    code: 0,
    stdout: ["0", "OK", "/one", "/one/.git", ""].join("\0"),
    stderr: "",
  });
  await new Promise((r) => setImmediate(r));
  mgr.sync([
    { machine: null, cwd: "/one" },
    { machine: null, cwd: "/two" },
  ]);
  assert.equal(calls.length, 1);

  // Becoming visible again launches the next single batch
  visible = true;
  mgr.sync([
    { machine: null, cwd: "/one" },
    { machine: null, cwd: "/two" },
  ]);
  assert.equal(calls.length, 2);
  assert.equal(maxConcurrent, 1);
});

test("parseBatchStdout decodes OK:ahead:behind while keeping plain OK keys unchanged", () => {
  const cwds = ["/repos/sync", "/repos/diverged", "/repos/behind-only", "/repos/zero-encoded"];
  const stdout = [
    "0", "OK", "/repos/sync", "/repos/sync/.git",
    "1", "OK:2:1", "/repos/diverged", "/repos/diverged/.git",
    "2", "OK:0:3", "/repos/behind-only", "/repos/behind-only/.git",
    "3", "OK:0:0", "/repos/zero-encoded", "/repos/zero-encoded/.git",
    "",
  ].join("\0");

  const parsed = parseBatchStdout(cwds, stdout);
  assert.deepEqual(parsed.get("/repos/sync"), {
    kind: "git",
    toplevel: "/repos/sync",
    commonDir: "/repos/sync/.git",
    repoRoot: "/repos/sync",
    repoName: "sync",
    wtName: "sync",
    linked: false,
    submodule: false,
  });
  assert.equal(parsed.get("/repos/diverged").ahead, 2);
  assert.equal(parsed.get("/repos/diverged").behind, 1);
  assert.equal(parsed.get("/repos/behind-only").ahead, 0);
  assert.equal(parsed.get("/repos/behind-only").behind, 3);
  assert.equal("ahead" in parsed.get("/repos/zero-encoded"), false);
  assert.equal("behind" in parsed.get("/repos/zero-encoded"), false);
});

test("buildBatchScript reports real ahead/behind counts against upstream without disturbing positional args", async () => {
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), "pt-ab-")));
  try {
    const bareRemote = path.join(tmp, "origin.git");
    const cloneA = path.join(tmp, "clone-a");
    const cloneB = path.join(tmp, "clone-b");
    const synced = path.join(tmp, "clone-synced");
    await fs.mkdir(bareRemote, { recursive: true });
    await git(bareRemote, ["init", "--bare", "-b", "main"]);

    await git(tmp, ["clone", bareRemote, cloneA]);
    await fs.writeFile(path.join(cloneA, "base.txt"), "base\n");
    await git(cloneA, ["add", "."]);
    await git(cloneA, ["commit", "-m", "base"]);
    await git(cloneA, ["push", "-u", "origin", "main"]);

    // Clone B pushes 1 upstream commit while Clone A makes 2 local commits -> Clone A is ahead 2, behind 1
    await git(tmp, ["clone", bareRemote, cloneB]);
    await fs.writeFile(path.join(cloneB, "remote.txt"), "remote\n");
    await git(cloneB, ["add", "."]);
    await git(cloneB, ["commit", "-m", "remote change"]);
    await git(cloneB, ["push", "origin", "main"]);

    await git(tmp, ["clone", bareRemote, synced]);

    await fs.writeFile(path.join(cloneA, "local1.txt"), "1\n");
    await git(cloneA, ["add", "."]);
    await git(cloneA, ["commit", "-m", "local 1"]);
    await fs.writeFile(path.join(cloneA, "local2.txt"), "2\n");
    await git(cloneA, ["add", "."]);
    await git(cloneA, ["commit", "-m", "local 2"]);
    await git(cloneA, ["fetch", "origin"]);

    const cwds = [cloneA, synced, cloneB];
    const { stdout } = await runSh(buildBatchScript(), cwds);
    const parsed = parseBatchStdout(cwds, stdout);

    const aEntry = parsed.get(cloneA);
    assert.equal(aEntry.kind, "git");
    assert.equal(aEntry.ahead, 2);
    assert.equal(aEntry.behind, 1);

    const syncedEntry = parsed.get(synced);
    assert.equal(syncedEntry.kind, "git");
    assert.equal("ahead" in syncedEntry, false);
    assert.equal("behind" in syncedEntry, false);

    const bEntry = parsed.get(cloneB);
    assert.equal(bEntry.kind, "git");
    assert.equal(bEntry.repoName, "clone-b");
  } finally {
    await fs.rm(tmp, { recursive: true, force: true });
  }
});
