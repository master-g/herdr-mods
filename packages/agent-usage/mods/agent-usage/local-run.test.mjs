// Changed in herdr-mods (github.com/master-g/herdr-mods) from herdr-powertools 7e81971: see NOTICE.
// node --test local-run.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const localRunSrc = readFileSync(new URL("local-run.js", import.meta.url), "utf8");
const mainSrc = readFileSync(new URL("main.js", import.meta.url), "utf8");
const appHome = () => "D:\\Demo App's $home";

function loadLocalRun(host) {
  const body = localRunSrc
    .replace(/^\s*import\s+[\s\S]*?;\s*$/gm, "")
    .replace(/\bexport\s+/g, "");
  const fn = new Function(
    "appHome", "exec", "settings", "sh",
    `${body}\nreturn { collectorPath, runLocal };`,
  );
  return fn(host.appHome, host.exec, host.settings ?? (() => ({})), host.sh);
}

function loadFailureMessage() {
  const m = mainSrc.match(/function failureMessage\([\s\S]*?\n\}/);
  assert.ok(m, "failureMessage not found in main.js");
  return new Function(`${m[0]}\nreturn failureMessage;`)();
}

test("native host gives Node the original collector path directly", async () => {
  const calls = [];
  const { runLocal } = loadLocalRun({
    appHome,
    exec: (cmd, args, opts) => calls.push([cmd, ...args, opts.timeout]),
  });
  await runLocal(["--limits"], 20_000);
  assert.deepEqual(calls, [["node", appHome() + "/mods/agent-usage/collect.mjs", "--limits", 20_000]]);
});

test("WSL converts a literal path before Node and stops on a failed or empty conversion",
  { skip: process.platform === "win32" }, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "usage app's $home-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const script = join(dir, "collect.mjs");
    writeFileSync(script, "console.log(JSON.stringify(process.argv.slice(2)))");
    const flags = ["--limits", "--moshi"];
    const launch = (output, status) => {
      const sh = ([option, body, ...args], { timeout }) => {
        const stub = `wslpath() {
  [ "$#" = 3 ] && [ "$1" = -a ] && [ "$2" = -u ] && [ "$3" = "$EXPECTED" ] || return 2
  printf '%s\\n' "$OUTPUT"
  return "$STATUS"
}`;
        return spawnSync("sh", [option, stub + "\n" + body, ...args], {
          encoding: "utf8",
          timeout,
          env: {
            ...process.env,
            OUTPUT: output,
            STATUS: String(status),
            EXPECTED: appHome() + "\\mods\\agent-usage\\collect.mjs",
          },
        });
      };
      return loadLocalRun({ appHome, settings: () => ({ wsl: "Debian" }), sh }).runLocal(flags, 5000);
    };
    const ok = await launch(script, 0);
    assert.equal(ok.status, 0, ok.stderr);
    assert.deepEqual(JSON.parse(ok.stdout), flags);
    for (const bad of [await launch(script, 1), await launch("", 0), await launch("relative", 0)]) {
      assert.equal(bad.status, 1);
      assert.equal(bad.stdout, "");
    }
  });

test("failureMessage shows the Node error line and conceals details when Hide Names is on", () => {
  const failureMessage = loadFailureMessage();
  const reason = "Error: Cannot find module '/fixture/collect.mjs'";
  const stderr = "node:internal/modules/cjs/loader:1520\n  throw err;\n  ^\n\n" + reason + "\n    at loader";
  assert.equal(failureMessage(stderr, false), reason);
  assert.doesNotMatch(failureMessage(stderr, true), /fixture/);
  assert.equal(failureMessage("node: not found\nmore", false), "node: not found");
});
