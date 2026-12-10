'use strict';

const PANEL_CSS = `
#dmod-root {
  --dmod-bg: rgba(18, 19, 29, 0.94);
  --dmod-surface: rgba(31, 33, 49, 0.9);
  --dmod-surface-2: rgba(42, 45, 66, 0.72);
  --dmod-border: rgba(255, 255, 255, 0.09);
  --dmod-text: #f3f4f8;
  --dmod-muted: #9aa0b4;
  --dmod-accent: #fe2c55;
  --dmod-accent-hover: #ff4468;
  --dmod-cyan: #25f4ee;
  --dmod-green: #22c55e;
  --dmod-amber: #f59e0b;
  font-family: "Microsoft JhengHei UI", "Microsoft JhengHei", "PingFang TC", system-ui, -apple-system, sans-serif;
  color: var(--dmod-text);
  font-size: 13px;
  line-height: 1.45;
  box-sizing: border-box;
  -webkit-app-region: no-drag;
}

#dmod-root *, #dmod-root *::before, #dmod-root *::after {
  box-sizing: border-box;
}

/* Floating Toggle Pill */
#dmod-fab {
  position: fixed;
  top: 56px;
  right: 16px;
  z-index: 2147483600;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 11px;
  border-radius: 999px;
  background: rgba(22, 23, 34, 0.88);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #fff;
  cursor: pointer;
  user-select: none;
  font-size: 12px;
  font-weight: 600;
  box-shadow: 0 6px 20px rgba(0, 0, 0, 0.42);
  transition: opacity 0.22s ease, transform 0.16s ease, border-color 0.2s ease;
}

#dmod-fab.dmod-autofade {
  opacity: 0.26;
}

#dmod-fab:hover, #dmod-fab.dmod-open {
  opacity: 1 !important;
  border-color: var(--dmod-accent);
  transform: translateY(-1px);
}

#dmod-fab .dmod-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--dmod-green);
  box-shadow: 0 0 8px var(--dmod-green);
}

#dmod-fab .dmod-dot.off {
  background: #6b7280;
  box-shadow: none;
}

/* Quick Floating Action Dock */
#dmod-dock {
  position: fixed;
  top: 94px;
  right: 16px;
  z-index: 2147483590;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 6px;
  pointer-events: auto;
  transition: opacity 0.2s ease;
}

#dmod-dock.pos-top-right {
  top: 94px;
  right: 16px;
  left: auto;
  bottom: auto;
  align-items: flex-end;
}

#dmod-dock.pos-top-center {
  top: 62px;
  left: 50%;
  right: auto;
  bottom: auto;
  transform: translateX(-50%);
  align-items: center;
}

#dmod-dock.pos-top-center .dmod-dock-row {
  justify-content: center;
  max-width: 520px;
}

#dmod-dock.pos-top-left {
  top: 64px;
  left: 180px;
  right: auto;
  bottom: auto;
  align-items: flex-start;
}

#dmod-dock.pos-top-left .dmod-dock-row,
#dmod-dock.pos-bottom-left .dmod-dock-row,
#dmod-dock.pos-custom .dmod-dock-row {
  justify-content: flex-start;
}

#dmod-dock.pos-bottom-left {
  bottom: 92px;
  left: 180px;
  top: auto;
  right: auto;
  align-items: flex-start;
}

#dmod-dock.pos-custom {
  right: auto;
  bottom: auto;
  transform: none;
  align-items: flex-start;
}

#dmod-dock.dmod-dragging {
  transition: none !important;
  opacity: 1 !important;
  user-select: none;
}

#dmod-dock.dmod-autofade {
  opacity: 0.34;
}

#dmod-dock:hover {
  opacity: 1 !important;
}

.dmod-dock-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: flex-end;
  gap: 5px;
  max-width: 280px;
}

.dmod-dock-drag {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 4px 7px;
  border-radius: 999px;
  background: rgba(20, 22, 34, 0.82);
  border: 1px solid rgba(255, 255, 255, 0.13);
  color: var(--dmod-muted);
  font-size: 11px;
  cursor: grab;
  user-select: none;
}

.dmod-dock-drag:active {
  cursor: grabbing;
  color: #fff;
  border-color: var(--dmod-accent);
}

.dmod-dock-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 10px;
  border-radius: 999px;
  background: rgba(20, 22, 34, 0.86);
  backdrop-filter: blur(10px);
  border: 1px solid rgba(255, 255, 255, 0.13);
  color: #f3f4f8;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  box-shadow: 0 4px 12px rgba(0,0,0,0.35);
  transition: all 0.15s ease;
}

.dmod-dock-btn:hover {
  background: rgba(38, 41, 62, 0.96);
  border-color: var(--dmod-accent);
  transform: translateY(-1px);
}

.dmod-dock-btn.tpl-btn {
  border-left: 3px solid var(--tpl-color, #fe2c55);
}

#dmod-speed-hud {
  padding: 3px 9px;
  border-radius: 999px;
  background: rgba(15, 17, 26, 0.78);
  border: 1px solid rgba(255, 255, 255, 0.09);
  color: #cbd5e1;
  font-size: 11px;
  font-family: ui-monospace, Consolas, monospace;
  backdrop-filter: blur(8px);
}

/* Main Floating Window (Draggable & Resizable, Fullscreen-compatible) */
#dmod-drawer {
  position: fixed;
  top: 64px;
  left: calc(100vw - 476px);
  width: 456px;
  height: min(760px, calc(100vh - 96px));
  min-width: 340px;
  min-height: 320px;
  max-width: calc(100vw - 16px);
  max-height: calc(100vh - 16px);
  z-index: 2147483610;
  display: flex;
  flex-direction: column;
  background: var(--dmod-bg);
  backdrop-filter: blur(20px);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 16px;
  box-shadow: 0 22px 64px rgba(0, 0, 0, 0.68);
  overflow: hidden;
  transform: scale(0.96);
  opacity: 0;
  pointer-events: none;
  transition: transform 0.18s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.16s ease;
}

#dmod-drawer.open {
  transform: scale(1);
  opacity: 1;
  pointer-events: auto;
}

#dmod-drawer.dmod-interacting {
  transition: none !important;
  user-select: none !important;
}

/* 8-direction Resize Handles */
.dmod-resize-handle {
  position: absolute;
  z-index: 20;
}
.dmod-resize-handle.n  { top: 0; left: 10px; right: 10px; height: 6px; cursor: ns-resize; }
.dmod-resize-handle.s  { bottom: 0; left: 10px; right: 10px; height: 6px; cursor: ns-resize; }
.dmod-resize-handle.e  { top: 10px; bottom: 10px; right: 0; width: 6px; cursor: ew-resize; }
.dmod-resize-handle.w  { top: 10px; bottom: 10px; left: 0; width: 6px; cursor: ew-resize; }
.dmod-resize-handle.ne { top: 0; right: 0; width: 12px; height: 12px; cursor: nesw-resize; }
.dmod-resize-handle.nw { top: 0; left: 0; width: 12px; height: 12px; cursor: nwse-resize; }
.dmod-resize-handle.sw { bottom: 0; left: 0; width: 12px; height: 12px; cursor: nesw-resize; }
.dmod-resize-handle.se {
  bottom: 0;
  right: 0;
  width: 16px;
  height: 16px;
  cursor: nwse-resize;
}
.dmod-resize-handle.se::after {
  content: "";
  position: absolute;
  right: 4px;
  bottom: 4px;
  width: 8px;
  height: 8px;
  border-right: 2px solid rgba(255, 255, 255, 0.35);
  border-bottom: 2px solid rgba(255, 255, 255, 0.35);
  border-radius: 0 0 3px 0;
}

.dmod-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 13px 15px 11px;
  border-bottom: 1px solid var(--dmod-border);
  background: rgba(255, 255, 255, 0.03);
  cursor: move;
  user-select: none;
}

.dmod-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 0.2px;
}

.dmod-badge {
  font-size: 10.5px;
  padding: 2px 7px;
  border-radius: 999px;
  background: rgba(254, 44, 85, 0.18);
  color: #ff6b86;
  border: 1px solid rgba(254, 44, 85, 0.35);
}

.dmod-icon-btn {
  background: transparent;
  border: 1px solid transparent;
  color: var(--dmod-muted);
  border-radius: 8px;
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  font-size: 15px;
}

.dmod-icon-btn:hover {
  background: rgba(255, 255, 255, 0.08);
  color: #fff;
}

/* Tabs */
.dmod-tabs {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 4px;
  padding: 8px 10px;
  border-bottom: 1px solid var(--dmod-border);
  background: rgba(0, 0, 0, 0.16);
}

.dmod-tab {
  border: none;
  background: transparent;
  color: var(--dmod-muted);
  padding: 7px 4px;
  border-radius: 9px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
  text-align: center;
}

.dmod-tab:hover {
  color: #fff;
  background: rgba(255, 255, 255, 0.06);
}

.dmod-tab.active {
  color: #fff;
  background: var(--dmod-accent);
  box-shadow: 0 3px 12px rgba(254, 44, 85, 0.35);
}

/* Body */
.dmod-body {
  flex: 1;
  overflow-y: auto;
  padding: 14px 16px 20px;
}

.dmod-body::-webkit-scrollbar {
  width: 6px;
}
.dmod-body::-webkit-scrollbar-thumb {
  background: rgba(255, 255, 255, 0.16);
  border-radius: 999px;
}

.dmod-card {
  background: var(--dmod-surface);
  border: 1px solid var(--dmod-border);
  border-radius: 12px;
  padding: 12px 14px;
  margin-bottom: 12px;
}

.dmod-card-title {
  font-size: 13px;
  font-weight: 700;
  color: #fff;
  margin-bottom: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.dmod-hint {
  font-size: 11.5px;
  color: var(--dmod-muted);
  margin-bottom: 10px;
}

.dmod-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 7px 0;
  border-bottom: 1px solid rgba(255, 255, 255, 0.045);
}

.dmod-row:last-child {
  border-bottom: none;
  padding-bottom: 0;
}

.dmod-row-label {
  display: flex;
  flex-direction: column;
  gap: 2px;
  flex: 1;
  min-width: 0;
}

.dmod-row-label strong {
  font-size: 12.8px;
  font-weight: 600;
  color: var(--dmod-text);
}

.dmod-row-label span {
  font-size: 11px;
  color: var(--dmod-muted);
}

/* Toggle Switch */
.dmod-switch {
  position: relative;
  display: inline-block;
  width: 38px;
  height: 21px;
  flex-shrink: 0;
}

.dmod-switch input {
  opacity: 0;
  width: 0;
  height: 0;
}

.dmod-slider {
  position: absolute;
  cursor: pointer;
  inset: 0;
  background: rgba(255, 255, 255, 0.16);
  border-radius: 999px;
  transition: 0.18s ease;
}

.dmod-slider::before {
  content: "";
  position: absolute;
  height: 15px;
  width: 15px;
  left: 3px;
  bottom: 3px;
  background: #fff;
  border-radius: 50%;
  transition: 0.18s ease;
}

.dmod-switch input:checked + .dmod-slider {
  background: var(--dmod-accent);
}

.dmod-switch input:checked + .dmod-slider::before {
  transform: translateX(17px);
}

/* Range Slider */
.dmod-range-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 150px;
}

.dmod-range {
  flex: 1;
  accent-color: var(--dmod-accent);
  cursor: pointer;
}

.dmod-range-val {
  min-width: 40px;
  text-align: right;
  font-size: 11.5px;
  font-family: ui-monospace, Consolas, monospace;
  color: var(--dmod-cyan);
}

/* Segmented Control */
.dmod-seg {
  display: inline-flex;
  background: rgba(0, 0, 0, 0.28);
  border: 1px solid var(--dmod-border);
  border-radius: 8px;
  padding: 2px;
  gap: 2px;
  flex-shrink: 0;
}

.dmod-seg button {
  border: none;
  background: transparent;
  color: var(--dmod-muted);
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 600;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.14s ease;
}

.dmod-seg button:hover {
  color: #fff;
}

.dmod-seg button.active {
  background: var(--dmod-accent);
  color: #fff;
}

.dmod-seg button.active.mode-show {
  background: #16a34a;
}

.dmod-seg button.active.mode-transparent {
  background: #0ea5e9;
}

.dmod-seg button.active.mode-follow {
  background: rgba(255, 255, 255, 0.18);
}

/* Buttons & Inputs */
.dmod-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 7px 12px;
  border-radius: 9px;
  border: 1px solid var(--dmod-border);
  background: var(--dmod-surface-2);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.15s ease;
}

.dmod-btn:hover {
  background: rgba(255, 255, 255, 0.14);
}

.dmod-btn.primary {
  background: var(--dmod-accent);
  border-color: var(--dmod-accent);
}

.dmod-btn.primary:hover {
  background: var(--dmod-accent-hover);
}

.dmod-btn.cyan {
  background: rgba(37, 244, 238, 0.14);
  border-color: rgba(37, 244, 238, 0.35);
  color: var(--dmod-cyan);
}

.dmod-btn.danger {
  background: rgba(239, 68, 68, 0.14);
  border-color: rgba(239, 68, 68, 0.35);
  color: #f87171;
}

.dmod-btn.sm {
  padding: 4px 8px;
  font-size: 11px;
  border-radius: 7px;
}

.dmod-btn-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.dmod-input, .dmod-select {
  background: rgba(0, 0, 0, 0.32);
  border: 1px solid var(--dmod-border);
  border-radius: 8px;
  padding: 6px 9px;
  color: #fff;
  font-size: 12px;
  outline: none;
}

.dmod-input:focus, .dmod-select:focus {
  border-color: var(--dmod-accent);
}

/* Chips & Folder Checklist */
.dmod-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}

.dmod-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 9px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid var(--dmod-border);
  font-size: 11.5px;
  cursor: pointer;
  user-select: none;
}

.dmod-chip.selected {
  background: rgba(254, 44, 85, 0.22);
  border-color: var(--dmod-accent);
  color: #fff;
}

/* Telemetry Grid */
.dmod-stats-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
  margin-bottom: 10px;
}

.dmod-stat-box {
  background: rgba(0, 0, 0, 0.26);
  border: 1px solid var(--dmod-border);
  border-radius: 10px;
  padding: 8px 10px;
}

.dmod-stat-box .k {
  font-size: 11px;
  color: var(--dmod-muted);
}

.dmod-stat-box .v {
  font-size: 15px;
  font-weight: 700;
  color: var(--dmod-cyan);
  font-family: ui-monospace, Consolas, monospace;
}

/* Node Table */
.dmod-node-list {
  display: flex;
  flex-direction: column;
  gap: 5px;
  max-height: 180px;
  overflow-y: auto;
}

.dmod-node-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.24);
  font-size: 11.5px;
  font-family: ui-monospace, Consolas, monospace;
}

.dmod-node-item.cooldown {
  opacity: 0.55;
  border-left: 3px solid #ef4444;
}

.dmod-node-item.healthy {
  border-left: 3px solid var(--dmod-green);
}

/* Download Task List */
.dmod-dl-item {
  padding: 8px 10px;
  border-radius: 9px;
  background: rgba(0, 0, 0, 0.24);
  border: 1px solid var(--dmod-border);
  margin-bottom: 6px;
}

.dmod-progress {
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.1);
  overflow: hidden;
  margin-top: 6px;
}

.dmod-progress > div {
  height: 100%;
  background: linear-gradient(90deg, var(--dmod-accent), var(--dmod-cyan));
  transition: width 0.15s ease;
}

/* Top Collect Progress Bar (Visible in normal & Fullscreen) */
#dmod-top-progress {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 2147483645;
  pointer-events: none;
  opacity: 0;
  transform: translateY(-6px);
  transition: opacity 0.18s ease, transform 0.18s ease;
}

#dmod-top-progress.active {
  opacity: 1;
  transform: translateY(0);
}

#dmod-top-progress .dmod-top-line-track {
  width: 100%;
  height: 3px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}

#dmod-top-progress .dmod-top-line-fill {
  height: 100%;
  width: 0%;
  background: linear-gradient(90deg, #fe2c55, #25f4ee);
  box-shadow: 0 0 10px rgba(254, 44, 85, 0.75);
  transition: width 0.22s cubic-bezier(0.22, 1, 0.36, 1), background 0.2s ease;
}

#dmod-top-progress.success .dmod-top-line-fill {
  background: linear-gradient(90deg, #22c55e, #4ade80);
  box-shadow: 0 0 10px rgba(34, 197, 94, 0.75);
}

#dmod-top-progress.warn .dmod-top-line-fill {
  background: linear-gradient(90deg, #f59e0b, #fbbf24);
  box-shadow: 0 0 10px rgba(245, 158, 11, 0.75);
}

#dmod-top-progress.error .dmod-top-line-fill {
  background: linear-gradient(90deg, #ef4444, #f87171);
  box-shadow: 0 0 10px rgba(239, 68, 68, 0.75);
}

#dmod-top-progress .dmod-top-pill {
  margin: 10px auto 0;
  width: fit-content;
  min-width: 240px;
  max-width: 520px;
  padding: 8px 14px;
  border-radius: 12px;
  background: rgba(18, 19, 29, 0.94);
  backdrop-filter: blur(14px);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 10px 28px rgba(0, 0, 0, 0.52);
  display: flex;
  flex-direction: column;
  gap: 6px;
}

#dmod-top-progress.success .dmod-top-pill { border-color: rgba(34, 197, 94, 0.55); }
#dmod-top-progress.warn .dmod-top-pill { border-color: rgba(245, 158, 11, 0.55); }
#dmod-top-progress.error .dmod-top-pill { border-color: rgba(239, 68, 68, 0.65); }

#dmod-top-progress .dmod-top-pill-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 12.5px;
  font-weight: 600;
  color: #fff;
}

#dmod-top-progress .dmod-top-pill-pct {
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11.5px;
  color: var(--dmod-cyan);
  flex-shrink: 0;
}

#dmod-top-progress .dmod-top-pill-bar {
  width: 100%;
  height: 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.12);
  overflow: hidden;
}

#dmod-top-progress .dmod-top-pill-bar > div {
  height: 100%;
  width: 0%;
  border-radius: 999px;
  background: linear-gradient(90deg, #fe2c55, #25f4ee);
  transition: width 0.22s cubic-bezier(0.22, 1, 0.36, 1), background 0.2s ease;
}

#dmod-top-progress.success .dmod-top-pill-bar > div { background: linear-gradient(90deg, #22c55e, #4ade80); }
#dmod-top-progress.warn .dmod-top-pill-bar > div { background: linear-gradient(90deg, #f59e0b, #fbbf24); }
#dmod-top-progress.error .dmod-top-pill-bar > div { background: linear-gradient(90deg, #ef4444, #f87171); }

/* Right-Side Native Action Bar Injected One-Click Collect Buttons */
.dmod-rightbar-collects {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  margin: 6px 0;
  width: 100%;
  pointer-events: auto;
}

.dmod-rb-tpl-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  background: transparent;
  border: none;
  padding: 0;
  cursor: pointer;
  color: #fff;
  font-family: "Microsoft JhengHei UI", "Microsoft JhengHei", system-ui, sans-serif;
  transition: transform 0.14s ease, opacity 0.14s ease;
  user-select: none;
}

.dmod-rb-tpl-btn:hover {
  transform: scale(1.1);
}

.dmod-rb-tpl-btn:active {
  transform: scale(0.95);
}

.dmod-rb-tpl-icon {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(20, 22, 34, 0.72);
  border: 1.8px solid var(--tpl-color, #fe2c55);
  box-shadow: 0 3px 10px rgba(0, 0, 0, 0.42), inset 0 0 8px rgba(255, 255, 255, 0.06);
  color: var(--tpl-color, #fe2c55);
  font-size: 16px;
  line-height: 1;
  backdrop-filter: blur(6px);
}

.dmod-rb-tpl-label {
  font-size: 11px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.92);
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.78);
  max-width: 54px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  line-height: 1.2;
}

/* Injected Right-Click Menu Item inside Douyin's Native Context Menu */
.dmod-ctx-divider {
  height: 1px;
  margin: 4px 10px;
  background: rgba(255, 255, 255, 0.1);
  pointer-events: none;
}

.dmod-ctx-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  margin: 2px 4px;
  border-radius: 8px;
  color: #f3f4f8;
  font-size: 13px;
  font-weight: 500;
  font-family: "Microsoft JhengHei UI", "Microsoft JhengHei", system-ui, sans-serif;
  cursor: pointer;
  user-select: none;
  white-space: nowrap;
  transition: background 0.14s ease, color 0.14s ease;
}

.dmod-ctx-item:hover {
  background: rgba(254, 44, 85, 0.18);
  color: #fff;
}

.dmod-ctx-item .dmod-ctx-ico {
  color: #fe2c55;
  font-size: 14px;
  line-height: 1;
}

/* Toasts */
#dmod-toasts {
  position: fixed;
  top: 76px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 2147483640;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  pointer-events: none;
}

.dmod-toast {
  padding: 9px 16px;
  border-radius: 10px;
  background: rgba(20, 22, 34, 0.94);
  backdrop-filter: blur(12px);
  border: 1px solid rgba(255, 255, 255, 0.14);
  color: #fff;
  font-size: 12.5px;
  font-weight: 500;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.5);
  max-width: 480px;
  animation: dmodFadeIn 0.18s ease;
}

.dmod-toast.success { border-color: rgba(34, 197, 94, 0.55); }
.dmod-toast.warn { border-color: rgba(245, 158, 11, 0.55); }
.dmod-toast.error { border-color: rgba(239, 68, 68, 0.65); }

@keyframes dmodFadeIn {
  from { opacity: 0; transform: translateY(-6px); }
  to { opacity: 1; transform: translateY(0); }
}
`;

module.exports = { PANEL_CSS };
