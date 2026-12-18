export function probeKey(machine, cwd) {
  return JSON.stringify([machine ?? null, cwd]);
}

function stripTrailingSlash(p) {
  return p.length > 1 ? p.replace(/\/+$/, "") : p;
}

function baseName(p) {
  const clean = stripTrailingSlash(p);
  const idx = Math.max(clean.lastIndexOf("/"), clean.lastIndexOf("\\"));
  return idx >= 0 ? clean.slice(idx + 1) || clean : clean;
}

export function classifyGitPaths(rawToplevel, rawCommonDir) {
  const toplevel = stripTrailingSlash(rawToplevel);
  const commonDir = stripTrailingSlash(rawCommonDir);
  const submodule = /(?:^|[/\\])\.git[/\\]modules(?:[/\\]|$)/.test(commonDir);

  if (submodule) {
    const name = baseName(toplevel);
    return {
      kind: "git",
      toplevel,
      commonDir,
      repoRoot: toplevel,
      repoName: name,
      wtName: name,
      linked: false,
      submodule: true,
    };
  }

  const linked = commonDir !== `${toplevel}/.git` && commonDir !== `${toplevel}\\.git`;
  let repoRoot;
  let repoName;
  if (commonDir.endsWith("/.git") || commonDir.endsWith("\\.git")) {
    repoRoot = commonDir.slice(0, -5) || "/";
    repoName = baseName(repoRoot);
  } else if (baseName(commonDir) === ".bare") {
    repoRoot = commonDir.slice(0, -6) || "/";
    repoName = baseName(repoRoot);
  } else {
    repoRoot = commonDir;
    const own = baseName(commonDir);
    repoName = own.replace(/\.git$/, "") || own;
  }

  return {
    kind: "git",
    toplevel,
    commonDir,
    repoRoot,
    repoName,
    wtName: baseName(toplevel),
    linked,
    submodule: false,
  };
}

export function buildBatchScript() {
  return [
    "nl='\n'",
    "tab='\t'",
    'emit_ok() {',
    '  ab_status=OK',
    '  ab_x=$(LC_ALL=C git -C "$2" --no-optional-locks -c core.fsmonitor=false rev-list --left-right --count HEAD...@{u} 2>/dev/null; s=$?; printf x; exit "$s")',
    '  if [ "$?" -eq 0 ]; then',
    '    ab=${ab_x%x}',
    '    ab=${ab%"$nl"}',
    '    ab_a=""',
    '    ab_b=""',
    '    case "$ab" in',
    '      *"$tab"*)',
    '        ab_a=${ab%%"$tab"*}',
    '        ab_b=${ab##*"$tab"}',
    '        ;;',
    '      *" "*)',
    '        ab_a=${ab%%" "*}',
    '        ab_b=${ab##*" "}',
    '        ;;',
    '    esac',
    '    case "$ab_a:$ab_b" in',
    '      :*|*:|*:*:*) ;;',
    '      *[!0-9:]*) ;;',
    '      *)',
    '        if [ "$ab_a" -gt 0 ] || [ "$ab_b" -gt 0 ]; then',
    '          ab_status="OK:${ab_a}:${ab_b}"',
    '        fi',
    '        ;;',
    '    esac',
    '  fi',
    '  printf "%d\\0%s\\0%s\\0%s\\0" "$1" "$ab_status" "$3" "$4"',
    '}',
    'is_pf_echo() {',
    '  case "$1" in',
    '    --path-format=absolute|--path-format=absolute"$nl"*) return 0 ;;',
    '    *) return 1 ;;',
    '  esac',
    '}',
    'is_not_repo() {',
    '  case "$1" in',
    '    *"not a git repository"*|*"Not a git repository"*) return 0 ;;',
    '    *) return 1 ;;',
    '  esac',
    '}',
    'resolve_abs() {',
    '  out_x=$( (cd "$1" && cd "$2" && pwd -P) 2>/dev/null; s=$?; printf x; exit "$s" )',
    '  s=$?',
    '  if [ "$s" -ne 0 ]; then return 1; fi',
    '  out=${out_x%x}',
    '  out=${out%"$nl"}',
    '  case "$out" in',
    '    /*) RESOLVED=$out; return 0 ;;',
    '    *) return 1 ;;',
    '  esac',
    '}',
    'run_git_err() {',
    '  err_x=$(LC_ALL=C git -C "$1" --no-optional-locks -c core.fsmonitor=false rev-parse --show-toplevel 2>&1 >/dev/null; printf x)',
    '  GIT_ERR=${err_x%x}',
    '  GIT_ERR=${GIT_ERR%"$nl"}',
    '}',
    'has_git=0',
    'if command -v git >/dev/null 2>&1; then has_git=1; fi',
    'i=0',
    'for d in "$@"; do',
    '  if [ ! -d "$d" ]; then',
    '    printf "%d\\0NODIR\\0\\0\\0" "$i"',
    '  elif [ "$has_git" -eq 0 ]; then',
    '    printf "%d\\0NOGITBIN\\0\\0\\0" "$i"',
    '  else',
    '    top_x=$(LC_ALL=C git -C "$d" --no-optional-locks -c core.fsmonitor=false rev-parse --path-format=absolute --show-toplevel 2>/dev/null; s=$?; printf x; exit "$s")',
    '    st=$?',
    '    top=${top_x%x}',
    '    top=${top%"$nl"}',
    '    if [ "$st" -eq 0 ] && [ -n "$top" ] && ! is_pf_echo "$top"; then',
    '      common_x=$(LC_ALL=C git -C "$d" --no-optional-locks -c core.fsmonitor=false rev-parse --path-format=absolute --git-common-dir 2>/dev/null; s=$?; printf x; exit "$s")',
    '      cst=$?',
    '      common=${common_x%x}',
    '      common=${common%"$nl"}',
    '      if [ "$cst" -ne 0 ] || [ -z "$common" ] || is_pf_echo "$common"; then',
    '        common_x=$(LC_ALL=C git -C "$d" --no-optional-locks -c core.fsmonitor=false rev-parse --git-common-dir 2>/dev/null; s=$?; printf x; exit "$s")',
    '        cst=$?',
    '        common=${common_x%x}',
    '        common=${common%"$nl"}',
    '        if [ "$cst" -eq 0 ] && [ -n "$common" ]; then',
    '          case "$common" in',
    '            /*) ;;',
    '            *) if resolve_abs "$d" "$common"; then common=$RESOLVED; else cst=1; fi ;;',
    '          esac',
    '        fi',
    '      fi',
    '      case "$common" in',
    '        /*) ;;',
    '        *) cst=1 ;;',
    '      esac',
    '      if [ "$cst" -eq 0 ] && [ -n "$common" ]; then',
    '        emit_ok "$i" "$d" "$top" "$common"',
    '      else',
    '        run_git_err "$d"',
    '        if is_not_repo "$GIT_ERR"; then',
    '          printf "%d\\0NOGIT\\0\\0\\0" "$i"',
    '        else',
    '          printf "%d\\0GITERR\\0%s\\0\\0" "$i" "$GIT_ERR"',
    '        fi',
    '      fi',
    '    else',
    '      top_x=$(LC_ALL=C git -C "$d" --no-optional-locks -c core.fsmonitor=false rev-parse --show-toplevel 2>/dev/null; s=$?; printf x; exit "$s")',
    '      st=$?',
    '      top=${top_x%x}',
    '      top=${top%"$nl"}',
    '      if [ "$st" -ne 0 ] || [ -z "$top" ]; then',
    '        run_git_err "$d"',
    '        if is_not_repo "$GIT_ERR"; then',
    '          printf "%d\\0NOGIT\\0\\0\\0" "$i"',
    '        else',
    '          printf "%d\\0GITERR\\0%s\\0\\0" "$i" "$GIT_ERR"',
    '        fi',
    '      else',
    '        if resolve_abs "$top" "."; then top=$RESOLVED; fi',
    '        common_x=$(LC_ALL=C git -C "$d" --no-optional-locks -c core.fsmonitor=false rev-parse --git-common-dir 2>/dev/null; s=$?; printf x; exit "$s")',
    '        cst=$?',
    '        common=${common_x%x}',
    '        common=${common%"$nl"}',
    '        if [ "$cst" -eq 0 ] && [ -n "$common" ]; then',
    '          case "$common" in',
    '            /*) ;;',
    '            *) if resolve_abs "$d" "$common"; then common=$RESOLVED; else cst=1; fi ;;',
    '          esac',
    '        fi',
    '        case "$common" in',
    '          /*) ;;',
    '          *) cst=1 ;;',
    '        esac',
    '        if [ "$cst" -eq 0 ] && [ -n "$common" ]; then',
    '          emit_ok "$i" "$d" "$top" "$common"',
    '        else',
    '          run_git_err "$d"',
    '          if is_not_repo "$GIT_ERR"; then',
    '            printf "%d\\0NOGIT\\0\\0\\0" "$i"',
    '          else',
    '            printf "%d\\0GITERR\\0%s\\0\\0" "$i" "$GIT_ERR"',
    '          fi',
    '        fi',
    '      fi',
    '    fi',
    '  fi',
    '  i=$((i + 1))',
    'done',
  ].join("\n");
}

export function parseBatchStdout(cwds, stdout) {
  const results = new Map();
  if (typeof stdout !== "string" || stdout.length === 0) return results;

  const parts = stdout.split("\0");
  const completeFieldCount = stdout.endsWith("\0") ? parts.length - 1 : parts.length - (parts.length % 4 || 4);
  for (let i = 0; i + 3 < completeFieldCount; i += 4) {
    const idxStr = parts[i];
    if (!/^\d+$/.test(idxStr)) continue;
    const idx = Number(idxStr);
    if (!Number.isInteger(idx) || idx < 0 || idx >= cwds.length) continue;

    const cwd = cwds[idx];
    const status = parts[i + 1];
    const toplevel = parts[i + 2];
    const commonDir = parts[i + 3];

    if (status === "NODIR") {
      results.set(cwd, { kind: "missing" });
    } else if (status === "NOGIT") {
      results.set(cwd, { kind: "non-git" });
    } else if (status === "NOGITBIN") {
      results.set(cwd, { kind: "unavailable", error: "git not installed" });
    } else if (status === "GITERR") {
      results.set(cwd, { kind: "unavailable", error: toplevel || "git probe failed" });
    } else if (status === "OK" || /^OK:(\d+):(\d+)$/.test(status)) {
      if (toplevel && commonDir && (commonDir.startsWith("/") || /^[A-Za-z]:[\\/]/.test(commonDir))) {
        const entry = classifyGitPaths(toplevel, commonDir);
        const m = /^OK:(\d+):(\d+)$/.exec(status);
        if (m) {
          const ahead = Number(m[1]);
          const behind = Number(m[2]);
          if (ahead > 0 || behind > 0) {
            entry.ahead = ahead;
            entry.behind = behind;
          }
        }
        results.set(cwd, entry);
      } else {
        results.set(cwd, { kind: "unavailable", error: "incomplete git probe record" });
      }
    } else {
      results.set(cwd, { kind: "unavailable", error: `unexpected probe status: ${status}` });
    }
  }
  return results;
}

const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_RETRY_BACKOFF_MS = 10000;
const DEFAULT_STALE_MS = 60000;

export class ProbeManager {
  constructor({
    execFn,
    nowFn = () => Date.now(),
    onUpdate = () => {},
    canProbeFn = () => true,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    retryBackoffMs = DEFAULT_RETRY_BACKOFF_MS,
    staleMs = DEFAULT_STALE_MS,
  }) {
    this.execFn = execFn;
    this.nowFn = nowFn;
    this.onUpdate = onUpdate;
    this.canProbeFn = canProbeFn;
    this.timeoutMs = timeoutMs;
    this.retryBackoffMs = retryBackoffMs;
    this.staleMs = staleMs;

    this.cache = new Map();
    this.entries = new Map();
    this.machines = new Map();
    this.paused = false;
    this.disposed = false;
    this.script = buildBatchScript();
  }

  get(machine, cwd) {
    return this.entries.get(probeKey(machine, cwd)) ?? { kind: "pending" };
  }

  _machineState(machine) {
    const key = machine ?? null;
    let state = this.machines.get(key);
    if (!state) {
      state = {
        machine: key,
        inFlight: false,
        inFlightVersion: 0,
        version: 0,
        dirty: false,
        forceRefresh: false,
        pendingCwds: new Set(),
      };
      this.machines.set(key, state);
    }
    return state;
  }

  _needsProbe(machine, cwd, now, force) {
    if (force) return true;
    const rec = this.cache.get(probeKey(machine, cwd));
    if (!rec || rec.entry.kind === "pending") return true;
    if (rec.entry.kind === "unavailable") return now >= rec.retryAfter;
    if (rec.retryAfter > 0) return now >= rec.retryAfter;
    return now - rec.checkedAt >= this.staleMs;
  }

  sync(targets, { force = false, execOverride = null } = {}) {
    if (this.disposed || this.paused || !this.canProbeFn()) return;
    const now = this.nowFn();
    const byMachine = new Map();
    const activeKeys = new Set();

    for (const target of targets ?? []) {
      if (!target || typeof target.cwd !== "string" || !target.cwd) continue;
      const machine = target.machine ?? null;
      const key = probeKey(machine, target.cwd);
      activeKeys.add(key);
      if (!byMachine.has(machine)) byMachine.set(machine, new Set());
      byMachine.get(machine).add(target.cwd);
      if (!this.entries.has(key)) {
        this.entries.set(key, { kind: "pending" });
      }
    }

    for (const key of [...this.cache.keys()]) {
      if (!activeKeys.has(key)) this.cache.delete(key);
    }
    for (const key of [...this.entries.keys()]) {
      if (!activeKeys.has(key)) this.entries.delete(key);
    }

    for (const [machine, state] of this.machines) {
      if (!byMachine.has(machine)) {
        state.pendingCwds.clear();
        state.dirty = false;
        state.forceRefresh = false;
        if (state.inFlight) {
          state.version += 1;
        }
      }
    }

    for (const [machine, cwds] of byMachine) {
      const state = this._machineState(machine);
      state.pendingCwds = cwds;
      if (force) state.forceRefresh = true;

      let shouldRun = state.dirty;
      if (!shouldRun) {
        for (const cwd of cwds) {
          if (this._needsProbe(machine, cwd, now, state.forceRefresh)) {
            shouldRun = true;
            break;
          }
        }
      }
      if (!shouldRun) continue;

      if (state.inFlight) {
        state.dirty = true;
      } else {
        this._runMachine(machine, state, execOverride);
      }
    }
  }

  _runMachine(machine, state, execOverride) {
    if (this.disposed || this.paused || !this.canProbeFn() || state.inFlight) return;
    const now = this.nowFn();
    const force = state.forceRefresh;
    const cwdsToProbe = [...state.pendingCwds]
      .filter((cwd) => this._needsProbe(machine, cwd, now, force))
      .sort();

    if (cwdsToProbe.length === 0) {
      state.dirty = false;
      state.forceRefresh = false;
      return;
    }

    state.inFlight = true;
    state.dirty = false;
    state.forceRefresh = false;
    const runVersion = ++state.version;
    state.inFlightVersion = runVersion;

    for (const cwd of cwdsToProbe) {
      const key = probeKey(machine, cwd);
      if (!this.entries.has(key)) {
        this.entries.set(key, { kind: "pending" });
      }
    }

    const runner = execOverride ?? this.execFn;
    let pending;
    try {
      pending = Promise.resolve(
        runner("sh", ["-c", this.script, "_", ...cwdsToProbe], {
          on: machine,
          timeout: this.timeoutMs,
        })
      );
    } catch (error) {
      pending = Promise.reject(error);
    }
    pending.then(
      (result) => this._handleResult(machine, state, runVersion, cwdsToProbe, result, null),
      (error) => this._handleResult(machine, state, runVersion, cwdsToProbe, null, error)
    );
  }

  _handleResult(machine, state, runVersion, cwdsToProbe, result, error) {
    if (state.inFlightVersion === runVersion) {
      state.inFlight = false;
    }

    if (this.disposed || this.paused || !this.canProbeFn() || state.version !== runVersion) {
      return;
    }

    const now = this.nowFn();
    if (!error) {
      const { code, stdout, stderr } = result ?? {};
      if (code === 0 && typeof stdout === "string") {
        const parsed = parseBatchStdout(cwdsToProbe, stdout);
        for (const cwd of cwdsToProbe) {
          if (!state.pendingCwds.has(cwd)) continue;
          const key = probeKey(machine, cwd);
          const entry = parsed.get(cwd) ?? {
            kind: "unavailable",
            error: "missing probe record",
          };
          this._commitEntry(key, entry, now);
        }
      } else {
        const msg =
          (typeof stderr === "string" && stderr.trim()) ||
          `probe failed (exit ${code ?? "unknown"})`;
        for (const cwd of cwdsToProbe) {
          if (!state.pendingCwds.has(cwd)) continue;
          this._commitFailure(probeKey(machine, cwd), msg, now);
        }
      }
    } else {
      const msg = error?.message ?? String(error ?? "probe failed");
      for (const cwd of cwdsToProbe) {
        if (!state.pendingCwds.has(cwd)) continue;
        this._commitFailure(probeKey(machine, cwd), msg, now);
      }
    }

    this.onUpdate();
  }

  _commitEntry(key, entry, now) {
    if (entry.kind === "unavailable") {
      this._commitFailure(key, entry.error ?? "unavailable", now);
      return;
    }
    this.cache.set(key, { entry, checkedAt: now, retryAfter: 0 });
    this.entries.set(key, entry);
  }

  _commitFailure(key, error, now) {
    const prev = this.cache.get(key);
    const retryAfter = now + this.retryBackoffMs;
    if (prev && prev.entry.kind !== "pending" && prev.entry.kind !== "unavailable") {
      this.cache.set(key, { ...prev, retryAfter });
      return;
    }
    const entry = { kind: "unavailable", error };
    this.cache.set(key, { entry, checkedAt: 0, retryAfter });
    this.entries.set(key, entry);
  }

  pause() {
    this.paused = true;
    for (const state of this.machines.values()) {
      state.version += 1;
      state.dirty = false;
      state.forceRefresh = false;
    }
  }

  resume() {
    if (this.disposed) return;
    this.paused = false;
  }

  dispose() {
    this.disposed = true;
    this.pause();
  }
}
