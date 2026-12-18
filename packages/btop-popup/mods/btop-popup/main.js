// Hotkey popup for btop (keys.json: "cmd-shift-h": "mod.open:btop-popup").
// Opens btop in a centered dialog overlay; pressing the hotkey again, pressing `q` or `Esc`,
// clicking outside, or clicking Close closes the dialog and terminates btop cleanly.
import { View, div } from "gpui-kit";
import { h_flex } from "gpui-base";
import {
  checking,
  closeOverlay,
  hc,
  notify,
  openOverlay,
  props,
  run,
  shared,
  setShared,
  terminals,
  theme,
} from "herdr";

const SHARED_KEY = "btop-popup.active";
const LABEL_KEY = "herdr.btop_popup";

function findLiveBtop() {
  return terminals().filter((t) => t.labels?.[LABEL_KEY] === "1" && t.state !== "exited");
}

async function killBtop(addr) {
  if (!addr) return;
  try {
    await hc(["kill", addr]);
  } catch {}
}

export default class BtopPopup extends View {
  init(_props, cx) {
    const p = props() || {};
    this.bar = Boolean(p.bar);
    this.terminal = p.terminal || null;
    this.overlay = p.overlay || null;
    this.closed = false;

    if (this.bar) {
      this.handle = cx.focus_handle();
      this.handle.focus();
      cx.timer.after(50, () => {
        if (!this.closed) this.handle.focus();
      });
      return;
    }

    if (checking() || !this.overlay) return;

    // Launcher mode: toggle off if already open, else spawn btop and open dialog.
    const active = shared(SHARED_KEY);
    const live = findLiveBtop();
    if (active?.overlayId || live.length > 0) {
      cx.spawn(async () => {
        try {
          if (active?.overlayId) closeOverlay(active.overlayId);
          setShared(SHARED_KEY, null);
          const targets = new Set(live.map((t) => t.address));
          if (active?.terminal) targets.add(active.terminal);
          for (const addr of targets) await killBtop(addr);
        } finally {
          closeOverlay(this.overlay);
        }
      });
      return;
    }

    cx.spawn(async () => {
      try {
        // Wait for the dialog overlay to attach and resize the PTY before exec'ing btop,
        // avoiding a narrow/torn first frame from hc's initial default PTY size.
        const launchCmd = [
          'init=$(stty size 2>/dev/null || echo "")',
          'i=0',
          'while [ "$(stty size 2>/dev/null || echo "")" = "$init" ] && [ "$i" -lt 25 ]; do sleep 0.02; i=$((i+1)); done',
          'bin=$(command -v btop 2>/dev/null || echo /opt/homebrew/bin/btop)',
          'exec "$bin"',
        ].join("; ");
        const res = await hc([
          "run",
          "--bg",
          "--no-parent",
          "--no-notify",
          "--rm",
          "--json",
          "--label",
          `${LABEL_KEY}=1`,
          "--",
          "sh",
          "-c",
          launchCmd,
        ]);
        if (res.code !== 0) {
          notify({
            title: "Failed to start btop",
            body: (res.stderr || res.stdout || "btop not found").trim(),
            level: "error",
          });
          return;
        }
        const info = JSON.parse(res.stdout);
        const addr = info.address || info.id;
        if (!addr) {
          notify({ title: "Failed to start btop", body: "Missing terminal address", level: "error" });
          return;
        }
        const dialogId = openOverlay({
          kind: "dialog",
          width: 0.84,
          height: 0.84,
          layout: {
            id: "btop-dialog",
            type: "column",
            resizable: false,
            children: [
              {
                id: "btop-bar",
                type: "block",
                size: { px: 32 },
                content: { mod: "btop-popup", props: { bar: true, terminal: addr } },
              },
              {
                id: "btop-term",
                type: "block",
                content: { terminal: addr },
              },
            ],
          },
        });
        setShared(SHARED_KEY, { overlayId: dialogId, terminal: addr });
      } catch (err) {
        notify({ title: "btop error", body: String(err?.message || err), level: "error" });
      } finally {
        closeOverlay(this.overlay);
      }
    });
  }

  dismiss(cx) {
    this.closed = true;
    setShared(SHARED_KEY, null);
    if (this.overlay) closeOverlay(this.overlay);
    const addr = this.terminal;
    cx.spawn(() => killBtop(addr));
  }

  async close() {
    this.closed = true;
    if (!this.bar) return;
    const active = shared(SHARED_KEY);
    if (active?.terminal === this.terminal) setShared(SHARED_KEY, null);
    await killBtop(this.terminal);
  }

  render() {
    if (!this.bar) return div();
    const t = theme();
    const addr = this.terminal;
    return h_flex()
      .id("btop-bar")
      .track_focus(this.handle)
      .on_key_down((e, cx) => {
        if (e.modifiers?.platform) return;
        const noMod = !e.modifiers?.control && !e.modifiers?.alt;
        if (noMod && (e.key === "q" || e.key === "escape")) {
          this.dismiss(cx);
          cx.stop_propagation();
          return;
        }
        if (addr && e.keystroke) {
          try {
            run("terminal.send_key", { keys: e.keystroke, terminal: addr });
          } catch {}
          cx.stop_propagation();
        }
      })
      .size_full()
      .px(12)
      .gap(8)
      .items_center()
      .bg(t.surface)
      .border_b(1)
      .border_color(t.border)
      .text_size(12)
      .child(div().font_semibold().text_color(t.foreground).child("btop"))
      .child(div().text_color(t.dim).child("q / Esc / Cmd+Shift+H to close"))
      .child(div().flex_1())
      .child(
        div()
          .id("btop-close")
          .px(8)
          .py(2)
          .rounded(5)
          .text_color(t.muted)
          .cursor_pointer()
          .hover((s) => s.bg(t.hover).text_color(t.foreground))
          .on_click((_e, cx) => this.dismiss(cx))
          .child("✕"),
      );
  }
}
