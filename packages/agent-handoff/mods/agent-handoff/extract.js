// Pure read-only session extractors, handoff brief formatters, and history metadata parsers.
// Zero Herdr imports so this module is shared by Node CLI (extract-cli.mjs), tests, and main.js.

const MAX_RECENT_TURNS = 12;
const MAX_TURN_CHARS = 2400;
const MAX_SCROLLBACK_LINES = 120;
const MAX_SCROLLBACK_CHARS = 6000;
const MAX_GIT_STATUS_LINES = 30;
const MAX_TOOLS_USED = 30;

const ANSI_ESCAPE_RE = /\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b]*(?:\x07|\x1b\\)|[@-Z\\-_])/g;

function truncateText(text, maxChars = MAX_TURN_CHARS) {
  if (typeof text !== "string") return "";
  const trimmed = text.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, maxChars).trimEnd()}\n… [truncated ${trimmed.length - maxChars} chars]`;
}

function sanitizeSegment(raw, fallback, maxLen = 40) {
  const cleaned = String(raw ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, maxLen)
    .replace(/-+$/g, "");
  return cleaned || fallback;
}

function pad2(n) {
  return String(n).padStart(2, "0");
}

function formatCompactTimestamp(dateInput) {
  const d = dateInput instanceof Date && !Number.isNaN(dateInput.getTime())
    ? dateInput
    : typeof dateInput === "string" || typeof dateInput === "number"
      ? new Date(dateInput)
      : new Date();
  const safe = Number.isNaN(d.getTime()) ? new Date() : d;
  return (
    `${safe.getFullYear()}${pad2(safe.getMonth() + 1)}${pad2(safe.getDate())}` +
    `-${pad2(safe.getHours())}${pad2(safe.getMinutes())}${pad2(safe.getSeconds())}`
  );
}

function formatIsoTimestamp(dateInput) {
  const d = dateInput instanceof Date && !Number.isNaN(dateInput.getTime())
    ? dateInput
    : typeof dateInput === "string" || typeof dateInput === "number"
      ? new Date(dateInput)
      : new Date();
  return Number.isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
}

export function normalizeCwd(p) {
  if (typeof p !== "string") return null;
  const trimmed = p.trim();
  if (!trimmed) return null;
  if (trimmed === "/") return "/";
  return trimmed.replace(/\/+$/, "");
}

export function fileUriToPath(uri) {
  if (typeof uri !== "string") return null;
  const trimmed = uri.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("file://")) {
    try {
      const decoded = decodeURIComponent(trimmed.slice("file://".length));
      return normalizeCwd(decoded);
    } catch {
      return normalizeCwd(trimmed.slice("file://".length));
    }
  }
  return normalizeCwd(trimmed);
}

/**
 * Maps Herdr pane / program metadata to "claude" | "codex" | "agy" | "terminal".
 */
export function detectSourceTool(paneOrMeta) {
  if (!paneOrMeta || typeof paneOrMeta !== "object") return "terminal";

  const fields = [
    paneOrMeta.tool,
    paneOrMeta.program?.key,
    paneOrMeta.program?.name,
    paneOrMeta.app,
    paneOrMeta.title,
    paneOrMeta.name,
  ]
    .filter((v) => typeof v === "string" && v.trim().length > 0)
    .map((v) => v.toLowerCase());

  for (const val of fields) {
    if (val === "claude" || val.includes("claude")) return "claude";
    if (val === "codex" || val.includes("codex")) return "codex";
    if (val === "agy" || val.includes("antigravity") || /\bagy\b/.test(val)) return "agy";
  }

  return "terminal";
}

function isCodexSystemWrapperText(text) {
  const t = text.trim();
  if (!t) return true;
  if (t.startsWith("<environment_context>") && t.endsWith("</environment_context>")) return true;
  if (t.startsWith("<permissions instructions>") && t.endsWith("</permissions instructions>")) return true;
  if (t.startsWith("<collaboration_mode>") && t.endsWith("</collaboration_mode>")) return true;
  if (t.startsWith("<INSTRUCTIONS>") && t.endsWith("</INSTRUCTIONS>")) return true;
  if (t.startsWith("# AGENTS.md instructions for ") && t.includes("</INSTRUCTIONS>")) return true;
  return false;
}

/**
 * Parses a Claude Code JSONL transcript into a read-only ExtractedSession.
 */
export function parseClaudeSessionJsonl(rawText, meta = {}) {
  let cwd = normalizeCwd(meta.cwd) ?? null;
  let branch = typeof meta.branch === "string" && meta.branch.trim() ? meta.branch.trim() : null;
  let model = null;
  let sessionId = typeof meta.sessionId === "string" && meta.sessionId.trim() ? meta.sessionId.trim() : null;

  const turns = [];
  const toolSet = new Set();
  const dropped = {
    thinkingBlocks: 0,
    thinkingSignatures: 0,
    toolUseRawBlocks: 0,
    toolResultRawBlocks: 0,
  };

  if (typeof rawText === "string" && rawText.length > 0) {
    const lines = rawText.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let obj;
      try {
        obj = JSON.parse(trimmed);
      } catch {
        continue;
      }
      if (!obj || typeof obj !== "object") continue;

      if (!cwd && typeof obj.cwd === "string" && obj.cwd.trim()) cwd = normalizeCwd(obj.cwd);
      if (typeof obj.gitBranch === "string" && obj.gitBranch.trim()) branch = obj.gitBranch.trim();
      if (!sessionId && typeof obj.sessionId === "string" && obj.sessionId.trim()) {
        sessionId = obj.sessionId.trim();
      }

      if (obj.isSidechain === true || obj.isMeta === true) continue;

      const type = obj.type;
      if (type !== "user" && type !== "assistant") continue;

      const msg = obj.message;
      if (!msg || typeof msg !== "object") continue;

      if (type === "assistant" && typeof msg.model === "string" && msg.model.trim()) {
        model = msg.model.trim();
      }

      const content = msg.content;
      const textParts = [];

      if (typeof content === "string") {
        const cleaned = content.trim();
        if (cleaned) textParts.push(cleaned);
      } else if (Array.isArray(content)) {
        for (const block of content) {
          if (!block || typeof block !== "object") continue;
          const btype = block.type;
          if (btype === "text" && typeof block.text === "string") {
            const cleaned = block.text.trim();
            if (cleaned) textParts.push(cleaned);
          } else if (btype === "thinking") {
            dropped.thinkingBlocks += 1;
            if (typeof block.signature === "string" && block.signature.length > 0) {
              dropped.thinkingSignatures += 1;
            }
          } else if (btype === "redacted_thinking") {
            dropped.thinkingBlocks += 1;
            dropped.thinkingSignatures += 1;
          } else if (btype === "tool_use") {
            dropped.toolUseRawBlocks += 1;
            if (typeof block.name === "string" && block.name.trim() && toolSet.size < MAX_TOOLS_USED) {
              toolSet.add(block.name.trim());
            }
          } else if (btype === "tool_result") {
            dropped.toolResultRawBlocks += 1;
          }
        }
      }

      if (textParts.length > 0) {
        turns.push({
          role: type,
          text: truncateText(textParts.join("\n\n")),
          ...(typeof obj.timestamp === "string" ? { timestamp: obj.timestamp } : {}),
        });
      }
    }
  }

  return {
    tool: "claude",
    sourcePath: meta.sourcePath ?? null,
    cwd,
    branch,
    model,
    sessionId,
    totalTurns: turns.length,
    recentTurns: turns.slice(-MAX_RECENT_TURNS),
    toolsUsed: [...toolSet].sort(),
    dropped,
  };
}

/**
 * Parses a Codex JSONL rollout transcript into a read-only ExtractedSession.
 */
export function parseCodexSessionJsonl(rawText, meta = {}) {
  let cwd = normalizeCwd(meta.cwd) ?? null;
  let branch = typeof meta.branch === "string" && meta.branch.trim() ? meta.branch.trim() : null;
  let model = null;
  let sessionId = typeof meta.sessionId === "string" && meta.sessionId.trim() ? meta.sessionId.trim() : null;

  const turns = [];
  const toolSet = new Set();
  const dropped = {
    encryptedReasoningItems: 0,
    toolCallRawItems: 0,
    toolOutputRawItems: 0,
  };

  if (typeof rawText === "string" && rawText.length > 0) {
    const lines = rawText.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      let obj;
      try {
        obj = JSON.parse(trimmed);
      } catch {
        continue;
      }
      if (!obj || typeof obj !== "object") continue;

      const type = obj.type;
      const payload = obj.payload && typeof obj.payload === "object" ? obj.payload : null;

      if (type === "session_meta" && payload) {
        if (typeof payload.cwd === "string" && payload.cwd.trim()) cwd = normalizeCwd(payload.cwd);
        const sid = payload.id ?? payload.session_id;
        if (!sessionId && typeof sid === "string" && sid.trim()) sessionId = sid.trim();
        if (typeof payload.git?.branch === "string" && payload.git.branch.trim()) {
          branch = payload.git.branch.trim();
        }
        continue;
      }

      if (type === "turn_context" && payload) {
        if (!cwd && typeof payload.cwd === "string" && payload.cwd.trim()) cwd = normalizeCwd(payload.cwd);
        if (typeof payload.model === "string" && payload.model.trim()) model = payload.model.trim();
        continue;
      }

      if (type === "response_item" && payload) {
        const ptype = payload.type;
        if (ptype === "reasoning") {
          if (payload.encrypted_content || payload.encryptedContent) {
            dropped.encryptedReasoningItems += 1;
          }
          continue;
        }

        if (
          ptype === "function_call" ||
          ptype === "custom_tool_call" ||
          ptype === "local_shell_call" ||
          ptype === "web_search_call"
        ) {
          dropped.toolCallRawItems += 1;
          const tname = typeof payload.name === "string" && payload.name.trim() ? payload.name.trim() : ptype;
          if (toolSet.size < MAX_TOOLS_USED) toolSet.add(tname);
          continue;
        }

        if (
          ptype === "function_call_output" ||
          ptype === "custom_tool_call_output" ||
          ptype === "local_shell_call_output"
        ) {
          dropped.toolOutputRawItems += 1;
          continue;
        }

        if (ptype === "message") {
          const role = payload.role;
          if (role !== "user" && role !== "assistant") continue;

          const textParts = [];
          const content = payload.content;
          if (typeof content === "string") {
            if (role !== "user" || !isCodexSystemWrapperText(content)) {
              const cleaned = content.trim();
              if (cleaned) textParts.push(cleaned);
            }
          } else if (Array.isArray(content)) {
            for (const item of content) {
              if (!item || typeof item !== "object") continue;
              if (
                (item.type === "input_text" || item.type === "output_text" || item.type === "text") &&
                typeof item.text === "string"
              ) {
                if (role === "user" && isCodexSystemWrapperText(item.text)) continue;
                const cleaned = item.text.trim();
                if (cleaned) textParts.push(cleaned);
              }
            }
          }

          if (textParts.length > 0) {
            turns.push({
              role,
              text: truncateText(textParts.join("\n\n")),
              ...(typeof obj.timestamp === "string" ? { timestamp: obj.timestamp } : {}),
            });
          }
        }
      }
    }
  }

  return {
    tool: "codex",
    sourcePath: meta.sourcePath ?? null,
    cwd,
    branch,
    model,
    sessionId,
    totalTurns: turns.length,
    recentTurns: turns.slice(-MAX_RECENT_TURNS),
    toolsUsed: [...toolSet].sort(),
    dropped,
  };
}

/**
 * Parses an Antigravity SQLite conversation_summaries row into a read-only ExtractedSession.
 */
export function parseAntigravitySummaryRow(row, dbPath = null) {
  const safeRow = row && typeof row === "object" ? row : {};
  let uris = [];
  if (Array.isArray(safeRow.workspace_uris)) {
    uris = safeRow.workspace_uris;
  } else if (typeof safeRow.workspace_uris === "string" && safeRow.workspace_uris.trim()) {
    try {
      const parsed = JSON.parse(safeRow.workspace_uris);
      if (Array.isArray(parsed)) uris = parsed;
    } catch {
      uris = [safeRow.workspace_uris];
    }
  }

  const paths = uris.map(fileUriToPath).filter(Boolean);
  const cwd = normalizeCwd(safeRow.matchedCwd) ?? paths[0] ?? null;

  const title = typeof safeRow.title === "string" ? safeRow.title.trim() : "";
  const preview = typeof safeRow.preview === "string" ? safeRow.preview.trim() : "";
  const status = typeof safeRow.status === "string" ? safeRow.status.trim() : "";
  const stepCount = typeof safeRow.step_count === "number" ? safeRow.step_count : null;

  const summaryLines = [];
  if (title) summaryLines.push(`Title: ${title}`);
  if (preview && preview !== title) summaryLines.push(`Preview: ${preview}`);
  if (stepCount !== null && stepCount >= 0) summaryLines.push(`Recorded steps: ${stepCount}`);
  if (status) summaryLines.push(`Status: ${status}`);

  const recentTurns = [];
  if (summaryLines.length > 0) {
    recentTurns.push({
      role: "summary",
      text: truncateText(summaryLines.join("\n")),
      ...(typeof safeRow.last_modified_time === "string"
        ? { timestamp: safeRow.last_modified_time }
        : {}),
    });
  }
  const userBody = typeof safeRow.user_body === "string" ? safeRow.user_body.trim() : "";
  const agentBody = typeof safeRow.agent_body === "string" ? safeRow.agent_body.trim() : "";
  if (userBody) {
    recentTurns.push({
      role: "user",
      text: truncateText(userBody.length > MAX_TURN_CHARS ? `…${userBody.slice(-MAX_TURN_CHARS)}` : userBody),
    });
  }
  if (agentBody) {
    recentTurns.push({
      role: "assistant",
      text: truncateText(agentBody.length > MAX_TURN_CHARS ? `…${agentBody.slice(-MAX_TURN_CHARS)}` : agentBody),
    });
  }

  return {
    tool: "agy",
    sourcePath: dbPath ?? null,
    cwd,
    branch: null,
    model: null,
    sessionId: typeof safeRow.conversation_id === "string" && safeRow.conversation_id.trim()
      ? safeRow.conversation_id.trim()
      : null,
    totalTurns: null,
    recentTurns,
    toolsUsed: [],
    dropped: {
      protobufStepsOmitted: true,
      gitBranchUnavailable: true,
      modelUnavailable: true,
    },
  };
}

/**
 * Parses raw terminal scrollback text as a fallback ExtractedSession.
 */
export function parseTerminalFallback(scrollbackText, meta = {}) {
  const raw = typeof scrollbackText === "string" ? scrollbackText : "";
  const stripped = raw.replace(ANSI_ESCAPE_RE, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = stripped.split("\n");
  while (lines.length > 0 && !lines[0].trim()) lines.shift();
  while (lines.length > 0 && !lines[lines.length - 1].trim()) lines.pop();

  const boundedLines = lines.slice(-MAX_SCROLLBACK_LINES).join("\n");
  const cleaned = truncateText(boundedLines, MAX_SCROLLBACK_CHARS);

  return {
    tool: "terminal",
    sourcePath: null,
    cwd: normalizeCwd(meta?.cwd) ?? null,
    branch: null,
    model: null,
    sessionId: null,
    totalTurns: null,
    recentTurns: cleaned ? [{ role: "terminal", text: cleaned }] : [],
    toolsUsed: [],
    dropped: {
      rawScrollbackOnly: true,
    },
  };
}

/**
 * Generates a strictly sanitized handoff filename:
 * <YYYYMMDD-HHMMSS>-<repo>-<from>-to-<to>.md
 */
export function buildHandoffFilename({
  createdAt = new Date(),
  repoName = "workspace",
  fromTool = "terminal",
  toId = "agent",
} = {}) {
  const stamp = formatCompactTimestamp(createdAt);
  const repo = sanitizeSegment(repoName, "workspace", 36);
  const from = sanitizeSegment(fromTool, "terminal", 16);
  const to = sanitizeSegment(toId, "agent", 20);
  return `${stamp}-${repo}-${from}-to-${to}.md`;
}

/**
 * Returns concise human-readable phrases describing dropped provider state.
 */
export function describeDroppedState(dropped) {
  if (!dropped || typeof dropped !== "object") return [];
  const items = [];

  if (typeof dropped.thinkingSignatures === "number" && dropped.thinkingSignatures > 0) {
    items.push(`${dropped.thinkingSignatures} thinking signatures`);
  } else if (typeof dropped.thinkingBlocks === "number" && dropped.thinkingBlocks > 0) {
    items.push(`${dropped.thinkingBlocks} thinking blocks`);
  }

  if (typeof dropped.encryptedReasoningItems === "number" && dropped.encryptedReasoningItems > 0) {
    items.push(`${dropped.encryptedReasoningItems} encrypted reasoning items`);
  }

  const rawToolBlocks =
    (dropped.toolUseRawBlocks ?? 0) +
    (dropped.toolResultRawBlocks ?? 0) +
    (dropped.toolCallRawItems ?? 0) +
    (dropped.toolOutputRawItems ?? 0);
  if (rawToolBlocks > 0) {
    items.push(`${rawToolBlocks} raw tool blocks`);
  }

  if (dropped.protobufStepsOmitted) {
    items.push("protobuf step transcripts omitted");
  }
  if (dropped.gitBranchUnavailable || dropped.modelUnavailable) {
    const missing = [];
    if (dropped.gitBranchUnavailable) missing.push("git branch");
    if (dropped.modelUnavailable) missing.push("model");
    items.push(`${missing.join(" & ")} unavailable in summary DB`);
  }
  if (dropped.rawScrollbackOnly) {
    items.push("raw terminal scrollback only (no structured session)");
  }

  return items;
}

/**
 * Formats an ExtractedSession and workspace context into a clean read-only handoff Markdown brief.
 */
export function formatHandoffMarkdown(
  extracted,
  {
    targetLabel = "Agent",
    targetModel = null,
    targetEffort = null,
    gitBranch = null,
    gitStatusLines = [],
    note = "",
    createdAt = new Date(),
  } = {}
) {
  const s = extracted && typeof extracted === "object" ? extracted : {};
  const sourceTool = s.tool ?? "terminal";
  const branch = gitBranch || s.branch || null;
  const cleanNote = typeof note === "string" ? note.trim() : "";
  const statusLines = Array.isArray(gitStatusLines)
    ? gitStatusLines.filter((l) => typeof l === "string" && l.trim()).slice(0, MAX_GIT_STATUS_LINES)
    : [];

  const targetSummary = [
    targetLabel,
    targetModel ? `model=${targetModel}` : null,
    targetEffort ? `effort=${targetEffort}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const lines = [
    "# Agent Handoff Brief",
    "",
    "> **Read-only handoff context; do not resume or mutate original provider session.**",
    "",
    "## Metadata",
    `- **Created:** ${formatIsoTimestamp(createdAt)}`,
    `- **Source Engine:** ${sourceTool}`,
    `- **Target:** ${targetSummary}`,
    `- **Workspace:** ${s.cwd ?? "(unknown)"}`,
  ];

  if (branch) lines.push(`- **Git Branch:** ${branch}`);
  if (s.model) lines.push(`- **Source Model:** ${s.model}`);
  if (s.sessionId) lines.push(`- **Source Session ID:** ${s.sessionId}`);
  if (s.sourcePath) lines.push(`- **Source Store:** ${s.sourcePath}`);
  if (typeof s.totalTurns === "number") lines.push(`- **Extracted Turns:** ${s.totalTurns}`);
  if (Array.isArray(s.toolsUsed) && s.toolsUsed.length > 0) {
    lines.push(`- **Tools Used:** ${s.toolsUsed.join(", ")}`);
  }

  if (cleanNote) {
    lines.push("", "## User Focus", "", cleanNote);
  }

  lines.push("", "## Git Working Tree", "");
  if (branch) {
    lines.push(`Branch: \`${branch}\``);
    lines.push("");
  }
  if (statusLines.length > 0) {
    lines.push("```text", ...statusLines, "```");
  } else {
    lines.push("Working tree clean (or git status unavailable).");
  }

  const droppedItems = describeDroppedState(s.dropped);
  lines.push("", "## Dropped Provider State", "");
  if (droppedItems.length > 0) {
    for (const item of droppedItems) {
      lines.push(`- ${item}`);
    }
  } else {
    lines.push("- None reported.");
  }

  lines.push("", "## Recent Conversation Excerpt", "");
  const turns = Array.isArray(s.recentTurns) ? s.recentTurns : [];
  if (turns.length === 0) {
    lines.push("_No conversation excerpt could be extracted._");
  } else {
    for (const turn of turns) {
      const roleLabel =
        turn.role === "user"
          ? "User"
          : turn.role === "assistant"
            ? "Assistant"
            : turn.role === "summary"
              ? "Antigravity Summary"
              : "Terminal Scrollback";
      lines.push(`### ${roleLabel}`, "");
      if (turn.role === "terminal") {
        lines.push("```text", turn.text, "```", "");
      } else {
        lines.push(turn.text, "");
      }
    }
  }

  return `${lines.join("\n").trimEnd()}\n`;
}

/**
 * Builds a single-line, safe initial prompt pointing the receiving agent to the handoff brief.
 */
export function buildInitialPrompt(briefPath, { fromTool = "terminal", hasNote = false } = {}) {
  const safePath = String(briefPath ?? "").replace(/[\r\n]+/g, " ").trim();
  const safeFrom = sanitizeSegment(fromTool, "terminal", 24);
  if (hasNote) {
    return `Read ${safePath} for read-only handoff context from ${safeFrom} (see User Focus section) and continue from there.`;
  }
  return `Read ${safePath} for read-only handoff context from ${safeFrom} and continue from there.`;
}

/**
 * Parses key metadata fields from a saved handoff brief file for display in the Recent Handoffs list.
 */
export function parseHistoryFileMeta(filename, content) {
  const name = typeof filename === "string" ? filename : "";
  const text = typeof content === "string" ? content : "";

  const pickField = (label) => {
    const re = new RegExp(`^- \\*\\*${label}:\\*\\*\\s*(.+)$`, "m");
    const m = text.match(re);
    return m ? m[1].trim() : null;
  };

  let notePreview = null;
  const focusMatch = text.match(/^## User Focus\s*\n+([\s\S]*?)(?=\n## |\s*$)/m);
  if (focusMatch) {
    const firstLine = focusMatch[1].trim().split("\n")[0]?.trim();
    if (firstLine) notePreview = firstLine.slice(0, 120);
  }

  const fromTool = pickField("Source Engine");
  const target = pickField("Target");
  const cwd = pickField("Workspace");
  const branch = pickField("Git Branch");
  const createdAt = pickField("Created");

  const stem = name.replace(/\.md$/i, "");
  const fallbackTitle = stem || "Handoff brief";
  const title = fromTool && target ? `${fromTool} → ${target.split(" · ")[0]}` : fallbackTitle;

  return {
    filename: name,
    title,
    createdAt,
    fromTool,
    target,
    cwd: cwd && cwd !== "(unknown)" ? cwd : null,
    branch,
    notePreview,
  };
}
