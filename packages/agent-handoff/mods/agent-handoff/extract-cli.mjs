#!/usr/bin/env node
// Read-only local session extractor and catalog reader for Herdr Agent Handoff.
// Never mutates provider stores, never writes inside user repositories, and never launches model CLIs.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {
  fileUriToPath,
  normalizeCwd,
  parseAntigravitySummaryRow,
  parseClaudeSessionJsonl,
  parseCodexSessionJsonl,
  parseHistoryFileMeta,
  parseTerminalFallback,
} from "./extract.js";
import { normalizePresets, parseCodexModelsCache } from "./presets.js";

const MAX_READ_BYTES = 4 * 1024 * 1024;
const HEAD_SCAN_BYTES = 16 * 1024;
const MAX_CLAUDE_SCAN = 60;
const MAX_CODEX_SCAN = 80;
const MAX_HANDOFF_HISTORY = 20;
const MAX_GIT_STATUS_LINES = 30;

function getHomeDir() {
  return process.env.HOME || os.homedir();
}

function getHerdrAppHome() {
  if (process.env.HERDR_APP_HOME) return process.env.HERDR_APP_HOME;
  return path.join(getHomeDir(), ".config", "herdr-app");
}

function parseArgs(argv) {
  const args = argv.slice(2);
  const subcommand = args[0] ?? "";
  const flags = {};
  for (let i = 1; i < args.length; i++) {
    const token = args[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = args[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = true;
    }
  }
  return { subcommand, flags };
}

async function readHeadUtf8(filePath, maxBytes = HEAD_SCAN_BYTES) {
  let fh;
  try {
    fh = await fsp.open(filePath, "r");
    const buf = Buffer.alloc(maxBytes);
    const { bytesRead } = await fh.read(buf, 0, maxBytes, 0);
    return buf.subarray(0, bytesRead).toString("utf8");
  } catch {
    return "";
  } finally {
    await fh?.close().catch(() => {});
  }
}

async function readBoundedJsonl(filePath, maxBytes = MAX_READ_BYTES) {
  const stat = await fsp.stat(filePath);
  if (stat.size <= maxBytes) {
    return await fsp.readFile(filePath, "utf8");
  }
  let fh;
  try {
    fh = await fsp.open(filePath, "r");
    const headBuf = Buffer.alloc(HEAD_SCAN_BYTES);
    const headRead = await fh.read(headBuf, 0, HEAD_SCAN_BYTES, 0);
    const headRaw = headBuf.subarray(0, headRead.bytesRead).toString("utf8");
    const lastHeadNl = headRaw.lastIndexOf("\n");
    const headClean = lastHeadNl >= 0 ? headRaw.slice(0, lastHeadNl) : headRaw;

    const tailSize = Math.min(maxBytes, stat.size);
    const tailOffset = Math.max(0, stat.size - tailSize);
    const tailBuf = Buffer.alloc(tailSize);
    const tailRead = await fh.read(tailBuf, 0, tailSize, tailOffset);
    const tailRaw = tailBuf.subarray(0, tailRead.bytesRead).toString("utf8");
    const firstTailNl = tailRaw.indexOf("\n");
    const tailClean = firstTailNl >= 0 ? tailRaw.slice(firstTailNl + 1) : tailRaw;

    return `${headClean}\n${tailClean}`;
  } finally {
    await fh?.close().catch(() => {});
  }
}

async function readOptionalText(filePath) {
  try {
    return await fsp.readFile(filePath, "utf8");
  } catch {
    return null;
  }
}

async function listJsonlFilesInDir(dirPath) {
  let entries;
  try {
    entries = await fsp.readdir(dirPath, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".jsonl")) continue;
    const full = path.join(dirPath, entry.name);
    try {
      const st = await fsp.stat(full);
      files.push({ path: full, mtimeMs: st.mtimeMs });
    } catch {
      // ignore vanished files
    }
  }
  files.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return files;
}

async function collectJsonlRecursive(rootDir, maxDepth = 4) {
  const out = [];
  async function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = await fsp.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full, depth + 1);
      } else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
        try {
          const st = await fsp.stat(full);
          out.push({ path: full, mtimeMs: st.mtimeMs });
        } catch {
          // ignore
        }
      }
    }
  }
  await walk(rootDir, 0);
  out.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return out;
}

function extractCwdFromJsonlHead(headText) {
  for (const line of headText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let obj;
    try {
      obj = JSON.parse(trimmed);
    } catch {
      continue;
    }
    if (!obj || typeof obj !== "object") continue;
    if (typeof obj.cwd === "string" && obj.cwd.trim()) {
      return normalizeCwd(obj.cwd);
    }
    if (obj.payload && typeof obj.payload === "object" && typeof obj.payload.cwd === "string" && obj.payload.cwd.trim()) {
      return normalizeCwd(obj.payload.cwd);
    }
  }
  return null;
}

function cwdsMatch(candidate, target) {
  const a = normalizeCwd(candidate);
  const b = normalizeCwd(target);
  if (!a || !b) return false;
  return a === b;
}

async function findClaudeSession(targetCwd) {
  const projectsRoot = path.join(getHomeDir(), ".claude", "projects");
  const normTarget = normalizeCwd(targetCwd);
  if (!normTarget) return null;

  const escapedCandidates = new Set([
    normTarget.replaceAll("/", "-"),
    normTarget.replace(/[^a-zA-Z0-9-]/g, "-"),
  ]);

  for (const dirName of escapedCandidates) {
    const candidateDir = path.join(projectsRoot, dirName);
    const files = await listJsonlFilesInDir(candidateDir);
    if (files.length > 0) {
      return files[0].path;
    }
  }

  // Fallback: scan recent JSONL files across all project subdirs for matching cwd.
  const allFiles = await collectJsonlRecursive(projectsRoot, 2);
  for (const file of allFiles.slice(0, MAX_CLAUDE_SCAN)) {
    const head = await readHeadUtf8(file.path);
    const fileCwd = extractCwdFromJsonlHead(head);
    if (cwdsMatch(fileCwd, normTarget)) {
      return file.path;
    }
  }

  return null;
}

async function findCodexSession(targetCwd) {
  const sessionsRoot = path.join(getHomeDir(), ".codex", "sessions");
  const normTarget = normalizeCwd(targetCwd);
  if (!normTarget) return null;

  const allFiles = await collectJsonlRecursive(sessionsRoot, 4);
  for (const file of allFiles.slice(0, MAX_CODEX_SCAN)) {
    const head = await readHeadUtf8(file.path);
    const fileCwd = extractCwdFromJsonlHead(head);
    if (cwdsMatch(fileCwd, normTarget)) {
      return file.path;
    }
  }

  return null;
}

async function findAntigravitySummary(targetCwd) {
  const dbPath = path.join(getHomeDir(), ".gemini", "antigravity-cli", "conversation_summaries.db");
  const normTarget = normalizeCwd(targetCwd);
  if (!normTarget || !fs.existsSync(dbPath)) return null;

  let DatabaseSync;
  try {
    ({ DatabaseSync } = await import("node:sqlite"));
  } catch {
    return null;
  }

  let db;
  try {
    db = new DatabaseSync(`file:${dbPath}?immutable=1`, { readOnly: true });
    const rows = db
      .prepare(
        `SELECT conversation_id, title, preview, step_count, last_modified_time, workspace_uris, status, agent_name
         FROM conversation_summaries
         ORDER BY last_modified_time DESC
         LIMIT 200`
      )
      .all();

    for (const row of rows) {
      let uris = [];
      if (typeof row.workspace_uris === "string" && row.workspace_uris.trim()) {
        try {
          const parsed = JSON.parse(row.workspace_uris);
          if (Array.isArray(parsed)) uris = parsed;
        } catch {
          uris = [row.workspace_uris];
        }
      }
      const matched = uris.map(fileUriToPath).find((p) => cwdsMatch(p, normTarget));
      if (matched) {
        let ftsFields = {};
        try {
          const ftsRow = db
            .prepare(
              `SELECT user_body, agent_body
               FROM conversations_fts
               WHERE conversation_id = ?
               ORDER BY chunk_index DESC
               LIMIT 1`
            )
            .get(row.conversation_id);
          if (ftsRow) {
            ftsFields = { user_body: ftsRow.user_body, agent_body: ftsRow.agent_body };
          }
        } catch {
          // Older or minimal DB fixtures may not include conversations_fts.
        }
        return {
          dbPath,
          row: { ...row, ...ftsFields, matchedCwd: matched },
        };
      }
    }
  } catch {
    return null;
  } finally {
    try {
      db?.close();
    } catch {
      // ignore close error
    }
  }

  return null;
}

function readGitInfo(cwd) {
  const normCwd = normalizeCwd(cwd);
  if (!normCwd || !fs.existsSync(normCwd)) {
    return { isRepo: false, branch: null, statusLines: [] };
  }
  try {
    const branchRaw = execFileSync("git", ["-C", normCwd, "branch", "--show-current"], {
      encoding: "utf8",
      timeout: 3000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const statusRaw = execFileSync("git", ["-C", normCwd, "status", "--short"], {
      encoding: "utf8",
      timeout: 3000,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const branch = branchRaw.trim() || null;
    const statusLines = statusRaw
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0)
      .slice(0, MAX_GIT_STATUS_LINES);
    return { isRepo: true, branch, statusLines };
  } catch {
    return { isRepo: false, branch: null, statusLines: [] };
  }
}

function readTerminalScrollback(terminalAddr) {
  if (typeof terminalAddr !== "string" || !terminalAddr.trim()) return "";
  try {
    return execFileSync("hc", ["read", terminalAddr.trim(), "--lines", "120"], {
      encoding: "utf8",
      timeout: 3000,
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return "";
  }
}

async function handleExtract(flags) {
  const cwd = normalizeCwd(typeof flags.cwd === "string" ? flags.cwd : "");
  const requestedTool = typeof flags.tool === "string" ? flags.tool.trim().toLowerCase() : "terminal";
  const terminalAddr = typeof flags.terminal === "string" ? flags.terminal.trim() : null;

  const git = readGitInfo(cwd);
  let extracted = null;
  let fallbackReason = null;

  if (requestedTool === "claude" && cwd) {
    const sessionPath = await findClaudeSession(cwd);
    if (sessionPath) {
      const raw = await readBoundedJsonl(sessionPath);
      extracted = parseClaudeSessionJsonl(raw, { sourcePath: sessionPath, cwd, branch: git.branch });
    } else {
      fallbackReason = "No matching Claude Code session found for this folder";
    }
  } else if (requestedTool === "codex" && cwd) {
    const sessionPath = await findCodexSession(cwd);
    if (sessionPath) {
      const raw = await readBoundedJsonl(sessionPath);
      extracted = parseCodexSessionJsonl(raw, { sourcePath: sessionPath, cwd, branch: git.branch });
    } else {
      fallbackReason = "No matching Codex session found for this folder";
    }
  } else if (requestedTool === "agy" && cwd) {
    const summaryHit = await findAntigravitySummary(cwd);
    if (summaryHit) {
      extracted = parseAntigravitySummaryRow(summaryHit.row, summaryHit.dbPath);
    } else {
      fallbackReason = "No matching Antigravity conversation summary found for this folder";
    }
  }

  if (!extracted) {
    const scrollback = readTerminalScrollback(terminalAddr);
    extracted = parseTerminalFallback(scrollback, { cwd, terminal: terminalAddr });
  }

  return {
    ok: true,
    requestedTool,
    fallbackReason,
    extracted,
    git,
  };
}

async function handleCatalog() {
  const homeDir = getHomeDir();
  const appHomeDir = getHerdrAppHome();

  const modelsCachePath = path.join(homeDir, ".codex", "models_cache.json");
  const presetsPath = path.join(appHomeDir, "handoff-presets.json");
  const handoffsDir = path.join(appHomeDir, "handoffs");

  const [modelsRaw, presetsRaw] = await Promise.all([
    readOptionalText(modelsCachePath),
    readOptionalText(presetsPath),
  ]);

  const codexModels = parseCodexModelsCache(modelsRaw).models;
  const presets = normalizePresets(presetsRaw);

  let handoffs = [];
  try {
    const entries = await fsp.readdir(handoffsDir, { withFileTypes: true });
    const mdFiles = [];
    for (const entry of entries) {
      if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
      const full = path.join(handoffsDir, entry.name);
      try {
        const st = await fsp.stat(full);
        mdFiles.push({ filename: entry.name, path: full, mtimeMs: st.mtimeMs });
      } catch {
        // ignore
      }
    }
    mdFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);
    const newest = mdFiles.slice(0, MAX_HANDOFF_HISTORY);
    handoffs = await Promise.all(
      newest.map(async (item) => {
        const head = await readHeadUtf8(item.path, 4096);
        return {
          filename: item.filename,
          path: item.path,
          mtimeMs: item.mtimeMs,
          meta: parseHistoryFileMeta(item.filename, head),
        };
      })
    );
  } catch {
    handoffs = [];
  }

  return {
    ok: true,
    codexModels,
    presets,
    handoffs,
    handoffsDir,
  };
}

async function main() {
  const { subcommand, flags } = parseArgs(process.argv);
  if (subcommand === "extract") {
    const out = await handleExtract(flags);
    process.stdout.write(`${JSON.stringify(out)}\n`);
    return;
  }
  if (subcommand === "catalog") {
    const out = await handleCatalog();
    process.stdout.write(`${JSON.stringify(out)}\n`);
    return;
  }
  process.stdout.write(`${JSON.stringify({ ok: false, error: `Unknown subcommand: ${subcommand || "(none)"}` })}\n`);
  process.exitCode = 1;
}

main().catch((err) => {
  process.stdout.write(`${JSON.stringify({ ok: false, error: String(err?.message ?? err) })}\n`);
  process.exitCode = 1;
});
