import "../styles/phone-vision.css";
import {
  createHardwareBridge,
  validateCompanionWsUrl,
  type HardwareBridgeError,
  type HardwareBridgeState,
  type HardwarePacket,
  type HardwarePacketMeta,
} from "../bridge/hardwareBridge";
import {
  BASE_FIRE_CONFIDENCE,
  INITIAL_SIM_STATE,
  QUICK_PROMPTS,
  buildDetectionEventJson,
  completeDeploymentState,
  computeEffectiveConfidence,
  processRobotQuery,
  type RobotCommand,
  type RobotRole,
  type RobotSimState,
  type SensitivityLevel,
} from "../data/assistant";
import { KITCHEN_ZONES } from "../data/story";
import {
  formatComplianceCSV,
  formatComplianceJSON,
  telemetryStore,
  type ComplianceEvent,
  type ComplianceEventType,
  type ShiftSummary,
} from "../data/telemetryStore";

export type ScrollChoreographyPhase =
  | "approach"
  | "fire"
  | "deploying"
  | "smothered";

export interface PhoneConsoleController {
  getState: () => RobotSimState;
  sendQuery: (text: string) => void;
  onDeploymentFinished: () => void;
  syncExternalFireToggle: (fireActive: boolean) => void;
  syncScrollChoreography: (
    phase: ScrollChoreographyPhase,
    scrollDeployProgress: number,
    fireActive: boolean,
    blanketDeployed: boolean,
  ) => void;
  setZone: (zoneId: string) => void;
  setLiveConfidence: (pct: number) => void;
  setLivePanTempC: (tempC: number, extinguished: boolean) => void;
  recordFalseAlarmRejected: (label: string, tempC: number, confidencePct: number) => void;
  refreshAlertThumb: () => void;
  setDetailsOpen?: (open: boolean) => void;
  dispose: () => void;
}

export interface PhoneConsoleOptions {
  onStateChange: (state: RobotSimState, command?: RobotCommand) => void;
  onZoneChange?: (zoneLabel: string, standoffCm: number) => void;
  onStandoffChange?: (cm: number) => void;
  onSensitivityChange?: (level: SensitivityLevel, effectiveConfidence: number) => void;
  onSlowMoChange?: (slow: boolean) => void;
  onDeployScrub?: (progress: number) => void;
  onQuickAction?: () => void;
  onRequestMobileExpand?: () => void;
  getLiveEyeCanvas?: () => HTMLCanvasElement | null;
  ensureKitchenEnvReady?: () => void | Promise<void>;
  onHardwarePacket?: (packet: HardwarePacket) => void;
  onHardwareEstop?: (reason?: string) => void;
}

type StatusTone = "is-ok" | "is-alert" | "is-deploy" | "is-stop";
type SupervisorTab = "console" | "config";
type ThumbStationKind = "grill" | "fryers" | "prep";

const STATUS_TONES: readonly StatusTone[] = ["is-ok", "is-alert", "is-deploy", "is-stop"];
const MAX_MESSAGES = 60;
const MAX_INCIDENTS = 50;
const CLOCK_MINUTE_MS = 60_000;
const CLOCK_TICK_PADDING_MS = 25;
const CLOCK_MIN_DELAY_MS = 250;
const MIN_STANDOFF_CM = 35;
const MAX_STANDOFF_CM = 60;
const REPLAY_DURATION_NORMAL_MS = 2_000;
const REPLAY_DURATION_SLOWMO_MS = 8_000;
const PUSH_THUMB_W = 64;
const PUSH_THUMB_H = 44;
const PUSH_THUMB_RETINA_SCALE = 2;
const PUSH_THUMB_BACKING_W = PUSH_THUMB_W * PUSH_THUMB_RETINA_SCALE;
const PUSH_THUMB_BACKING_H = PUSH_THUMB_H * PUSH_THUMB_RETINA_SCALE;
const PUSH_THUMB_INTERVAL_MS = 180;
const PUSH_THUMB_COLLAPSED_INTERVAL_MS = 500;
const PUSH_THUMB_LIVE_SKIP_RATIO = 0.75;
const MOBILE_SHEET_BREAKPOINT_PX = 960;
const MOBILE_SHEET_COMPACT_LANDSCAPE_MAX_H = 520;
const MOBILE_SHEET_SWIPE_DISTANCE_PX = 32;
const MOBILE_SHEET_FLICK_DISTANCE_PX = 16;
const MOBILE_SHEET_FLICK_VELOCITY_PX_MS = 0.28;
const MOBILE_SHEET_VELOCITY_WINDOW_MS = 90;
const MOBILE_SHEET_VELOCITY_STALE_MS = 110;
const MOBILE_SHEET_DRAG_ACTIVATE_PX = 8;
const MOBILE_SHEET_VERTICAL_DOMINANCE = 1.15;
const MOBILE_SHEET_CLICK_SUPPRESS_MS = 420;
const MOBILE_SHEET_FOLLOWUP_TAP_CLEAR_MS = 40;
const MOBILE_SHEET_SETTLE_MIN_MS = 185;
const MOBILE_SHEET_SETTLE_MAX_MS = 310;
const MOBILE_SHEET_SETTLE_FALLBACK_PAD_MS = 64;
const MOBILE_SHEET_POINTER_DEDUPE_MS = 90;
const MOBILE_SHEET_EXPAND_LABEL = "Swipe up for controls";
const MOBILE_SHEET_COLLAPSE_LABEL = "Swipe down to collapse";
const MOBILE_SHEET_RELEASE_EXPAND_LABEL = "Release to expand";
const MOBILE_SHEET_RELEASE_COLLAPSE_LABEL = "Release to collapse";
const TACTILE_PULSE_DURATION_MS = 240;
const SHEET_INTERACTIVE_SELECTOR =
  'button, select, option, input, textarea, a, summary, label, [contenteditable], [role="button"], [role="tab"], [role="slider"], #btn-confirm-deploy, #btn-hold-dismiss, #cmd-estop-btn, #phone-zone-select, #command-close, #deploy-scrubber';
const ACTIVE_FIRE_PAN_TEMP_C = 482;
const STEAM_PLUME_PAN_TEMP_C = 95;
const EXTINGUISHED_RESIDUAL_TEMP_C = 68;
const AMBIENT_PAN_TEMP_C = 27;
const COOLING_SETTLED_THRESHOLD_C = 72;
const POST_DEPLOY_COOLING_TAU_SEC = 1.65;
const POST_DEPLOY_EXTERNAL_GRACE_MS = 260;
const EXPORT_LOG_CONFIRM_MS = 2_000;
const HW_DETECTION_LOG_COOLDOWN_MS = 2_000;
const AUTO_DEPLOY_CONFIDENCE_THRESHOLD = 20;
const DEFAULT_FIRE_ALERT_CONFIDENCE = 94;
const APPROACH_STATUS_LABEL = "Rolling onto kitchen line";
const FIRE_DETECTED_STATUS_LABEL = "Pan fire detected (>20%)";
const DEPLOYING_STATUS_LABEL = "AEGIS-DRAG smother pass…";
const AUTO_DEPLOY_ALERT_TITLE = FIRE_DETECTED_STATUS_LABEL;
const AUTO_DEPLOY_STATUS_LABEL = FIRE_DETECTED_STATUS_LABEL;
const CONFIRM_DEPLOY_LABEL = "Smother with AEGIS-DRAG";
const DEMO_REPLAY_FIRE_LABEL = "Replay pan fire";
const DEMO_SIMULATE_FIRE_LABEL = "Replay pan fire";
const DEMO_RESET_CYCLE_LABEL = "Replay pan fire";
const HOLD_DISMISS_LABEL = "Hold";
const DEPLOYING_LABEL = "Deploying…";
const DEPLOYING_PROGRESS_TITLE = DEPLOYING_STATUS_LABEL;
const BLANKET_DEPLOYED_LABEL = "Blanket deployed";
const BLANKET_DEPLOYED_SUB_LABEL = "Passive AEGIS-DRAG blanket sealed over fire";
const OPS_BLANKET_READY = "Ready";
const OPS_BLANKET_DEPLOYING = DEPLOYING_LABEL;
const OPS_BLANKET_DEPLOYED = "Deployed";
const OPS_BLANKET_ESTOP = "E-Stop";
const HOLDING_COPY = "Holding. Pyro is still watching.";
const ESTOP_LABEL = "Manual E-stop";
const RESET_ESTOP_LABEL = "Reset manual stop";
const DETAILS_TOGGLE_LABEL = "Details";
const EXTINGUISHED_INPUT_PLACEHOLDER = "Blanket deployed — ask to reset or inspect…";
const DEPLOY_PROGRESS_STEPS = ["Approach", "0.25 ft Stop", "Drag Seal", "Clear"] as const;
const FALLBACK_STYLE_ID = "phone-console-disclosure-styles";
const STARTER_QUICK_REPLIES: readonly { label: string; prompt: string }[] = [
  { label: "Check standoff", prompt: "Check standoff" },
  { label: "Why dry blanket?", prompt: "Why dry blanket?" },
  { label: "Simulate false alarm", prompt: "False alarm — hold deployment" },
  { label: "UNO Q telemetry", prompt: "UNO Q telemetry" },
];

let fallbackStyleRefCount = 0;

function acquireDisclosureFallbackStyles(): () => void {
  if (typeof document === "undefined" || !document.head) {
    return () => {};
  }
  fallbackStyleRefCount += 1;
  if (!document.getElementById(FALLBACK_STYLE_ID)) {
    const styleEl = document.createElement("style");
    styleEl.id = FALLBACK_STYLE_ID;
    styleEl.textContent = `
:where(.command-panel .cmd-metric-label),
:where(.command-panel .cmd-estop-btn),
:where(.command-panel .supervisor-label),
:where(.command-panel .sup-kpi-label) {
  text-transform: none;
  letter-spacing: 0;
}
:where(.command-panel .alert-btn--confirm[data-accent="flame"]),
:where(.command-panel .phone-state-banner-action[data-accent="flame"]) {
  background: var(--flame, #FF6A1A);
  border: 1px solid var(--flame, #FF6A1A);
  color: #050608;
  box-shadow: none;
}
:where(.command-panel .push-alert-card.is-holding) {
  background: rgba(255, 255, 255, 0.04);
  border-color: var(--line, rgba(255, 255, 255, 0.08));
}
:where(.command-panel .push-alert-card.is-approach) {
  background: color-mix(in srgb, var(--amber-ink, #F59E0B) 6%, rgba(15, 23, 42, 0.56));
  border-color: color-mix(in srgb, var(--amber-ink, #F59E0B) 34%, rgba(148, 163, 184, 0.24));
}
:where(.command-panel .push-alert-card.is-approach .push-alert-sub) {
  color: color-mix(in srgb, var(--amber-ink, #F59E0B) 72%, var(--ink, #F3F4F6));
}
:where(.command-panel .push-alert-card.is-fire-alert) {
  border-color: rgba(255, 106, 26, 0.62);
  background: color-mix(in srgb, #FF6A1A 12%, var(--surface, #0D1015));
}
:where(.command-panel .push-alert-card.is-fire-alert .push-alert-sub) {
  display: inline-block;
  margin-top: 4px;
  padding: 5px 9px;
  border-radius: 6px;
  background: rgba(255, 106, 26, 0.16);
  border: 1px solid rgba(255, 106, 26, 0.52);
  color: #FF8C4A;
  font-weight: 600;
  line-height: 1.35;
}
:where(.command-panel[data-choreography-phase="approach"] .cmd-status-dot) {
  background: var(--amber-ink, #F59E0B);
  animation: none;
}
:where(.command-panel[data-choreography-phase="approach"] .cmd-status-text) {
  color: color-mix(in srgb, var(--amber-ink, #F59E0B) 82%, var(--ink, #F3F4F6));
}
:where(.command-panel .extinguished-check-card.is-locked) {
  opacity: 0.52;
  border-style: dashed;
  border-color: color-mix(in srgb, var(--ink, #F3F4F6) 14%, transparent);
  background: rgba(255, 255, 255, 0.02);
}
:where(.command-panel .extinguished-check-card.is-locked .extinguished-check-actions .alert-btn) {
  opacity: 0.45;
  pointer-events: none;
}
:where(.command-panel .phone-state-banner) {
  margin: 0;
  padding: 12px 16px;
  border: 0;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.045);
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex-shrink: 0;
}
:where(.command-panel .phone-state-banner[hidden]) {
  display: none;
}
:where(.command-panel .phone-state-banner.is-stop) {
  background: rgba(127, 29, 29, 0.24);
}
:where(.command-panel .phone-state-banner-text) {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.4;
  color: var(--ink, #F3F4F6);
}
.command-panel .phone-state-banner.is-deployed-cooling {
  gap: 6px;
}
:where(.command-panel .phone-state-banner-header) {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
}
:where(.command-panel .phone-cooling-temp) {
  font-size: 0.8125rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
  color: var(--ink-muted, #9AA3AE);
  white-space: nowrap;
  flex-shrink: 0;
}
:where(.command-panel .phone-cooling-temp.is-cooling),
:where(.command-panel .phone-cooling-temp.is-hot) {
  color: var(--flame, #FF6A1A);
}
:where(.command-panel .phone-cooling-sub) {
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  line-height: 1.4;
  color: var(--ink-muted, #9AA3AE);
  text-wrap: pretty;
}
:where(.command-panel .phone-cooling-track) {
  position: relative;
  width: 100%;
  height: 1px;
  margin-top: 2px;
  background: var(--line, rgba(255, 255, 255, 0.08));
  overflow: hidden;
}
:where(.command-panel .phone-cooling-fill) {
  width: 100%;
  height: 100%;
  background: rgba(243, 244, 246, 0.44);
  transform-origin: left center;
  transform: scaleX(0);
  will-change: transform;
  transition: transform 220ms cubic-bezier(0.16, 1, 0.3, 1);
}
:where(.command-panel .phone-cooling-fill.is-cooling),
:where(.command-panel .phone-cooling-fill.is-hot) {
  background: var(--flame, #FF6A1A);
}
:where(.command-panel .deploy-cooling-sub) {
  margin: 0;
  font-size: 0.8125rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  line-height: 1.35;
  color: var(--ink-muted, #9AA3AE);
}
:where(.command-panel .deploy-cooling-sub.is-cooling) {
  color: var(--flame, #FF6A1A);
}
:where(.command-panel .phone-cooling-temp[hidden]),
:where(.command-panel .phone-cooling-sub[hidden]),
:where(.command-panel .phone-cooling-track[hidden]),
:where(.command-panel .deploy-cooling-sub[hidden]) {
  display: none;
}
@keyframes phone-details-reveal {
  from {
    opacity: 0;
    transform: translate3d(0, -4px, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}
:where(.command-panel .phone-details-disclosure[open] > .phone-details-body),
:where(.command-panel .phone-details[open] > .phone-details-content) {
  animation: phone-details-reveal 220ms cubic-bezier(0.16, 1, 0.3, 1);
}
:where(.command-panel .phone-state-banner-action) {
  align-self: flex-start;
  border-radius: 8px;
  font-size: 0.875rem;
  font-weight: 600;
}
:where(.command-panel .phone-post-deploy-actions) {
  margin: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  flex-shrink: 0;
}
:where(.command-panel .phone-post-deploy-actions[hidden]) {
  display: none;
}
:where(.command-panel .phone-details) {
  margin: 0;
  border-radius: 12px;
  border: 1px solid var(--line, rgba(255, 255, 255, 0.08));
  background: rgba(13, 16, 21, 0.52);
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
:where(.command-panel .phone-details[open]) {
  flex: 1 1 auto;
  min-height: 0;
}
:where(.command-panel .phone-details-summary) {
  list-style: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.55rem 0.75rem;
  font-size: 0.8125rem;
  font-weight: 500;
  color: var(--ink-muted, #9AA3AE);
  cursor: pointer;
  user-select: none;
  flex-shrink: 0;
}
:where(.command-panel .phone-details-summary::-webkit-details-marker) {
  display: none;
}
:where(.command-panel .phone-details-summary:hover) {
  color: var(--ink, #F3F4F6);
}
:where(.command-panel .phone-details-summary:focus-visible),
:where(.command-panel .phone-state-banner-action:focus-visible) {
  outline: 2px solid var(--ink, #F3F4F6);
  outline-offset: 3px;
  border-radius: 8px;
}
:where(.command-panel .phone-details-chevron) {
  transition: transform 0.2s cubic-bezier(0.22, 1, 0.36, 1);
  flex-shrink: 0;
}
:where(.command-panel .phone-details[open] .phone-details-chevron) {
  transform: rotate(180deg);
}
:where(.command-panel .phone-details-content) {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  padding: 0 0 0.45rem;
  border-top: 1px solid var(--line, rgba(255, 255, 255, 0.08));
  scrollbar-width: thin;
  scrollbar-color: var(--line, rgba(255, 255, 255, 0.16)) transparent;
}
:where(.command-panel .phone-details-content::-webkit-scrollbar) {
  width: 6px;
}
:where(.command-panel .phone-details-content::-webkit-scrollbar-thumb) {
  background: var(--line, rgba(255, 255, 255, 0.16));
  border-radius: 3px;
}
:where(.command-panel .phone-details-content::-webkit-scrollbar-track) {
  background: transparent;
}
:where(.command-panel .phone-details-content .cmd-messages) {
  min-height: 5.5rem;
  max-height: 12.5rem;
  flex: 0 1 auto;
}
:where(.command-panel .phone-details-content .cmd-readiness-card),
:where(.command-panel .phone-details-content .cmd-starter-chips) {
  margin: 0 0.65rem;
}
:where(#phone-console-body) {
  overflow-anchor: none;
}
:where(.command-panel #btn-replay-deploy) {
  min-width: 3.85rem;
  justify-content: center;
}
:where(.command-panel #btn-slow-mo) {
  min-width: 3.1rem;
  justify-content: center;
}
:where(.command-panel #deploy-progress-pct) {
  min-width: 2.75rem;
  text-align: right;
}
:where(.command-panel .deploy-progress-meta) {
  display: inline-flex;
  align-items: baseline;
  gap: 8px;
  flex-shrink: 0;
}
:where(.command-panel .deploy-progress-eta) {
  min-width: 3.1rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
  font-weight: 500;
  color: var(--ink-muted, #9AA3AE);
}
:where(.command-panel #phone-cooling-temp) {
  min-width: 4.5rem;
  text-align: right;
}
:where(.command-panel #cmd-confidence) {
  min-width: 3.75rem;
}
:where(.command-panel .deploy-scrubber-row) {
  min-height: 36px;
}
:where(.command-panel .phone-state-banner.is-deployed-cooling) {
  min-height: 74px;
}
@keyframes phone-state-enter {
  from {
    opacity: 0;
    transform: translate3d(0, 4px, 0);
  }
  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}
@keyframes phone-tactile-confirm {
  0% {
    transform: scale(0.99);
    opacity: 0.9;
  }
  100% {
    transform: scale(1);
    opacity: 1;
  }
}
:where(.command-panel .deploy-progress-card.is-visible),
:where(.command-panel .phone-state-banner:not([hidden])),
:where(.command-panel .deploy-scrubber-bar.is-visible),
:where(.command-panel .phone-post-deploy-actions.is-visible) {
  animation: phone-state-enter 200ms cubic-bezier(0.16, 1, 0.3, 1);
}
:where(.command-panel [data-tactile-pulse="true"]) {
  animation: phone-tactile-confirm 220ms cubic-bezier(0.22, 1, 0.36, 1);
}
:where(#command-panel.is-sheet-dragging),
:where(#command-panel.is-sheet-settling) {
  will-change: transform;
}
:where(#command-panel .mobile-sheet-grip) {
  transition: transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease;
}
:where(#command-panel .mobile-sheet-label) {
  transition: opacity 160ms ease;
}
:where(#command-panel.is-sheet-dragging .mobile-sheet-grip) {
  transform: scaleX(calc(1 + var(--sheet-drag-progress, 0) * 0.24));
  opacity: calc(0.55 + var(--sheet-drag-progress, 0) * 0.45);
  transition: none;
}
:where(#command-panel .mobile-sheet-toggle:active .mobile-sheet-grip) {
  transform: scaleX(1.14);
  opacity: 0.92;
}
:where(#command-panel[data-sheet-commit="true"] .mobile-sheet-grip) {
  transform: scaleX(1.26);
  opacity: 1;
}
:where(#command-panel[data-sheet-commit="true"] .mobile-sheet-label) {
  color: var(--ink, #F3F4F6);
}
:where(.command-panel .phone-ops-chip.is-stop) {
  background: color-mix(in srgb, var(--estop-red, #B91C1C) 20%, rgba(255, 255, 255, 0.04));
  color: var(--ink, #F3F4F6);
}
:where(.command-panel .cmd-readiness-badge.is-deploy),
:where(.command-panel .cmd-readiness-badge.is-stop) {
  background: color-mix(in srgb, var(--amber-ink, #F59E0B) 14%, transparent);
  color: var(--amber-ink, #F59E0B);
}
:where(.command-panel :is(
  #btn-confirm-deploy,
  #btn-hold-dismiss,
  #btn-demo-extinguished-yes,
  #btn-demo-extinguished-no,
  #btn-demo-reset,
  #cmd-estop-btn,
  .role-btn,
  .supervisor-view-tab,
  #btn-reset-blanket-quick,
  #btn-reignite-quick,
  .deploy-mobile-btn,
  #command-close,
  .phone-details-summary,
  #btn-slow-mo,
  #btn-replay-deploy,
  .phone-state-banner-action,
  #phone-zone-select
)) {
  touch-action: manipulation;
  -webkit-tap-highlight-color: transparent;
}
@media (max-width: 960px), (pointer: coarse) {
  :where(.command-panel .phone-details-summary),
  :where(.command-panel .phone-state-banner-action),
  :where(.command-panel .alert-btn),
  :where(.command-panel .cmd-estop-btn),
  :where(.command-panel .role-btn),
  :where(.command-panel .supervisor-view-tab),
  :where(.command-panel .phone-post-deploy-actions > .cmd-tool-btn),
  :where(.command-panel .deploy-mobile-btn),
  :where(.command-panel #btn-reset-blanket-quick),
  :where(.command-panel #btn-reignite-quick),
  :where(.command-panel #btn-slow-mo),
  :where(.command-panel #btn-replay-deploy),
  :where(.command-panel #phone-zone-select) {
    min-height: 44px;
    min-width: 44px;
  }
  :where(.command-panel #command-close) {
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
  }
  :where(.command-panel .deploy-scrubber-row) {
    min-height: 44px;
  }
}
@media (max-width: 960px) {
  :where(#command-panel:not(.is-mobile-expanded) .phone-console-body) {
    overscroll-behavior-y: auto;
    touch-action: pan-y;
  }
  :where(#command-panel.is-mobile-expanded .cmd-header) {
    touch-action: none;
  }
  #command-panel.is-mobile-expanded .phone-details-disclosure[open] {
    display: flex;
    flex-direction: column;
    flex: 0 0 auto;
  }
  #command-panel.is-mobile-expanded .phone-details-body,
  #command-panel.is-mobile-expanded .phone-details-content {
    max-height: none;
    overflow-y: visible;
    overscroll-behavior: auto;
  }
}
@media screen and (max-width: 960px) and (min-height: 521px) {
  #command-panel:is(.is-sheet-dragging, .is-sheet-settling) .phone-bezel {
    overflow: visible;
  }
  #command-panel:is(.is-sheet-dragging, .is-sheet-settling) .phone-bezel::after {
    content: "";
    position: absolute;
    left: -1px;
    right: -1px;
    top: 100%;
    height: 420px;
    background: color-mix(in srgb, var(--surface, #0D1015) 94%, transparent);
    pointer-events: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  :where(#command-panel .mobile-sheet-grip),
  :where(#command-panel .mobile-sheet-label),
  :where(.command-panel .phone-cooling-fill) {
    transition: none;
  }
  :where(.command-panel .phone-details-disclosure[open] > .phone-details-body),
  :where(.command-panel .phone-details[open] > .phone-details-content),
  :where(.command-panel .deploy-progress-card.is-visible),
  :where(.command-panel .phone-state-banner:not([hidden])),
  :where(.command-panel .deploy-scrubber-bar.is-visible),
  :where(.command-panel .phone-post-deploy-actions.is-visible),
  :where(.command-panel [data-tactile-pulse="true"]) {
    animation: none;
  }
  :where(#command-panel.is-sheet-dragging),
  :where(#command-panel.is-sheet-settling) {
    will-change: auto;
  }
  :where(#command-panel.is-sheet-dragging .mobile-sheet-grip),
  :where(#command-panel[data-sheet-commit="true"] .mobile-sheet-grip),
  :where(#command-panel .mobile-sheet-toggle:active .mobile-sheet-grip) {
    transform: none;
  }
}
`;
    document.head.appendChild(styleEl);
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    fallbackStyleRefCount = Math.max(0, fallbackStyleRefCount - 1);
    if (fallbackStyleRefCount === 0) {
      document.getElementById(FALLBACK_STYLE_ID)?.remove();
    }
  };
}

function formatZoneDisplayName(zoneLabel: string): string {
  const trimmed = zoneLabel.trim();
  if (!trimmed) return "Grill, pan 2";
  const normalized = trimmed.toLowerCase();
  if (normalized === "grill \u00b7 pan #2" || normalized === "grill, pan 2" || normalized === "grill") {
    return "Grill, pan 2";
  }
  if (
    normalized === "fryers \u00b7 station 1" ||
    normalized === "fryers, station 1" ||
    normalized === "fryers"
  ) {
    return "Fryers, station 1";
  }
  if (normalized === "prep line" || normalized === "prep") {
    return "Prep line";
  }
  return trimmed
    .replace(/\s*[\u00b7\u2022]\s*pan\s*#?/i, ", pan ")
    .replace(/\s*[\u00b7\u2022]\s*station\s*/i, ", station ")
    .replace(/\s*(?:[\u00b7\u2022]|&middot;)\s*/gi, ", ");
}

function sanitizeDisplayCopy(text: string): string {
  return text
    .replace(/Grill\s*[\u00b7\u2022]\s*Pan\s*#?2/gi, "Grill, pan 2")
    .replace(/Fryers?\s*[\u00b7\u2022]\s*Station\s*1/gi, "Fryers, station 1")
    .replace(/\bPrep Line\b/g, "Prep line")
    .replace(/\s*(?:[\u00b7\u2022]|&middot;)\s*/gi, ", ")
    .replace(/(\d+)\s+(ms|cm|mm|g|kg)\b/g, "$1\u00a0$2")
    .replace(/(\d+)\s+°C\b/g, "$1°C")
    .replace(/!/g, ".");
}

function formatAlertQuestion(
  zoneLabel: string,
  confidencePct = BASE_FIRE_CONFIDENCE,
): string {
  if (confidencePct > AUTO_DEPLOY_CONFIDENCE_THRESHOLD) {
    return AUTO_DEPLOY_ALERT_TITLE;
  }
  return `Pan fire at ${formatZoneDisplayName(zoneLabel)} (${confidencePct.toFixed(1)}%) — passive AEGIS-DRAG blanket activates above 20%`;
}

function sanitizeBotReply(text: string): string {
  return sanitizeDisplayCopy(text.replace(/!/g, "."));
}

function formatMessageBadge(
  command: RobotCommand | undefined,
  rawBadge?: string,
): string | undefined {
  switch (command) {
    case "deploy_blanket":
      return DEPLOYING_LABEL;
    case "dismiss_alert":
      return "Holding";
    case "manual_stop":
      return ESTOP_LABEL;
    case "reset_system":
      return "System reset";
    case "ignite_fire":
      return "Fire detected";
    default:
      break;
  }
  if (!rawBadge) return undefined;
  const cleaned = sanitizeDisplayCopy(rawBadge).trim();
  if (!cleaned) return undefined;
  // Convert legacy ALL CAPS badges to sentence case while preserving hardware acronyms.
  if (cleaned === cleaned.toUpperCase()) {
    const lower = cleaned.toLowerCase();
    const sentence = lower.charAt(0).toUpperCase() + lower.slice(1);
    return sentence
      .replace(/\buno q\b/gi, "UNO Q")
      .replace(/\be-stop\b/gi, "E-Stop")
      .replace(/\b4wd\b/gi, "4WD")
      .replace(/\bnc\b/gi, "NC")
      .replace(/\bai\b/gi, "AI")
      .replace(/\bjson\b/gi, "JSON");
  }
  return cleaned;
}

interface StatusPresentation {
  tone: StatusTone;
  text: string;
  blanket: string;
}

function getEl<T extends HTMLElement>(id: string): T | null {
  if (typeof document === "undefined") return null;
  return document.getElementById(id) as T | null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function computeScrubPanTempC(progress: number): number {
  const p = clamp(progress, 0, 1);
  if (p <= 0.54) return ACTIVE_FIRE_PAN_TEMP_C;
  if (p >= 1) return EXTINGUISHED_RESIDUAL_TEMP_C;
  const smotherT = easeInOutCubic((p - 0.54) / 0.46);
  return Math.round(
    ACTIVE_FIRE_PAN_TEMP_C -
      (ACTIVE_FIRE_PAN_TEMP_C - EXTINGUISHED_RESIDUAL_TEMP_C) * smotherT,
  );
}

// Updates a segmented button's label without destroying an attached GSAP FLIP .motion-flip-pill child.
function setButtonLabelPreservingFlipPill(
  btn: HTMLButtonElement | null,
  label: string,
): void {
  if (!btn) return;
  const flipPill = btn.querySelector<HTMLElement>(".motion-flip-pill");
  if (!flipPill) {
    if (btn.textContent?.trim() !== label) {
      btn.textContent = label;
    }
    return;
  }
  let updatedTextNode = false;
  for (const node of Array.from(btn.childNodes)) {
    if (node.nodeType === 3) {
      if (!updatedTextNode) {
        if (node.textContent?.trim() !== label) {
          node.textContent = label;
        }
        updatedTextNode = true;
      } else {
        node.remove();
      }
    }
  }
  if (!updatedTextNode) {
    btn.insertBefore(document.createTextNode(label), flipPill);
  }
}

function rubberBandOffset(distance: number, maxOffset: number): number {
  const abs = Math.abs(distance);
  if (abs === 0 || maxOffset <= 0) return 0;
  return maxOffset * (1 - 1 / (1 + abs / maxOffset));
}

// Tracks finger nearly 1:1 through the commit zone, then transitions smoothly into rubber-band damping.
function sheetFollowOffset(
  distance: number,
  directLimit: number,
  rubberMax: number,
): number {
  const abs = Math.abs(distance);
  if (abs === 0) return 0;
  if (abs <= directLimit) return abs;
  return directLimit + rubberBandOffset(abs - directLimit, rubberMax);
}

function isSensitivity(value: unknown): value is SensitivityLevel {
  return value === "low" || value === "medium" || value === "high";
}

function formatLocalClock(date: Date): string {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function formatLocalTimestamp(date: Date): string {
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `${hours}:${minutes}:${seconds}`;
}

function blurActiveInside(container: HTMLElement | null): void {
  if (!container) return;
  const active = document.activeElement;
  if (active instanceof HTMLElement && container.contains(active)) {
    active.blur();
  }
}

function setToggleAria(el: HTMLButtonElement | null, active: boolean): void {
  if (!el) return;
  el.classList.toggle("is-active", active);
  if (el.getAttribute("role") === "tab") {
    el.setAttribute("aria-selected", active ? "true" : "false");
    el.tabIndex = active ? 0 : -1;
  } else {
    el.setAttribute("aria-pressed", active ? "true" : "false");
  }
}

function findKitchenZone(zoneIdOrLabel: string) {
  const needle = zoneIdOrLabel.trim().toLowerCase();
  const formattedNeedle = formatZoneDisplayName(zoneIdOrLabel).toLowerCase();
  return (
    KITCHEN_ZONES.find((z) => z.id.toLowerCase() === needle) ??
    KITCHEN_ZONES.find((z) => z.label.toLowerCase() === needle) ??
    KITCHEN_ZONES.find((z) => formatZoneDisplayName(z.label).toLowerCase() === formattedNeedle) ??
    null
  );
}

function getStatusPresentation(
  state: RobotSimState,
  alertDismissed = false,
): StatusPresentation {
  if (state.manualStop || state.status === "estopped") {
    return {
      tone: "is-stop",
      text: "Manual E-Stop engaged",
      blanket: OPS_BLANKET_ESTOP,
    };
  }
  if (state.status === "deploying") {
    return {
      tone: "is-deploy",
      text: DEPLOYING_LABEL,
      blanket: OPS_BLANKET_DEPLOYING,
    };
  }
  if (state.status === "extinguished") {
    return {
      tone: "is-ok",
      text: BLANKET_DEPLOYED_LABEL,
      blanket: OPS_BLANKET_DEPLOYED,
    };
  }
  if (state.fireActive && alertDismissed) {
    return {
      tone: "is-ok",
      text: "Holding",
      blanket: state.blanketLoaded ? OPS_BLANKET_READY : OPS_BLANKET_DEPLOYED,
    };
  }
  if (state.fireActive || state.status === "fire_detected") {
    const autoDeploying =
      state.blanketLoaded && state.confidence > AUTO_DEPLOY_CONFIDENCE_THRESHOLD;
    return {
      tone: "is-alert",
      text: autoDeploying ? AUTO_DEPLOY_STATUS_LABEL : "Fire detected",
      blanket: state.blanketLoaded ? OPS_BLANKET_READY : OPS_BLANKET_DEPLOYED,
    };
  }
  if (state.status === "scanning") {
    return {
      tone: "is-deploy",
      text: "Patrolling",
      blanket: state.blanketLoaded ? OPS_BLANKET_READY : OPS_BLANKET_DEPLOYED,
    };
  }
  return {
    tone: "is-ok",
    text: "Patrolling",
    blanket: state.blanketLoaded ? OPS_BLANKET_READY : OPS_BLANKET_DEPLOYED,
  };
}

function applyToneClass(
  el: HTMLElement | null,
  tone: StatusTone,
  status: RobotSimState["status"],
): void {
  if (!el) return;
  el.classList.remove(...STATUS_TONES);
  el.classList.add(tone);
  el.dataset.status = status;
}

function formatIsoLocalTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) {
    return formatLocalTimestamp(new Date());
  }
  return formatLocalTimestamp(parsed);
}

function complianceTypeToTone(type: ComplianceEventType): StatusTone {
  switch (type) {
    case "detection":
      return "is-alert";
    case "human_confirm":
      return "is-deploy";
    case "manual_estop":
      return "is-stop";
    case "false_alarm_rejected":
    case "blanket_deployed":
    case "system_reset":
    case "zone_change":
    default:
      return "is-ok";
  }
}

function normalizeConfidenceRatio(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  const ratio = value > 1 ? value / 100 : value;
  return Number(clamp(ratio, 0, 1).toFixed(3));
}

function resolveThumbStation(zoneId: string, zoneLabel: string): ThumbStationKind {
  const id = zoneId.trim().toLowerCase();
  const label = zoneLabel.trim().toLowerCase();
  if (id === "fryers" || label.includes("fryer")) {
    return "fryers";
  }
  if (
    id === "prep" ||
    id === "pass" ||
    id === "dish" ||
    label.includes("prep") ||
    label.includes("pass") ||
    label.includes("dish")
  ) {
    return "prep";
  }
  return "grill";
}

function drawThumbEdgeVignette(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
): void {
  ctx.save();
  const radial = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    Math.min(w, h) * 0.28,
    w * 0.5,
    h * 0.5,
    Math.hypot(w, h) * 0.56,
  );
  radial.addColorStop(0, "rgba(6, 16, 32, 0)");
  radial.addColorStop(0.68, "rgba(6, 16, 32, 0.14)");
  radial.addColorStop(1, "rgba(6, 16, 32, 0.42)");
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, w, h);

  const vertical = ctx.createLinearGradient(0, 0, 0, h);
  vertical.addColorStop(0, "rgba(6, 16, 32, 0.22)");
  vertical.addColorStop(0.5, "rgba(6, 16, 32, 0)");
  vertical.addColorStop(1, "rgba(6, 16, 32, 0.26)");
  ctx.fillStyle = vertical;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawCrimsonReticle(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pulse: number,
): void {
  const padX = 11;
  const padY = 6;
  const arm = 6.5;

  ctx.save();
  ctx.strokeStyle = "#ef4444";
  ctx.globalAlpha = Number((0.86 + 0.14 * pulse).toFixed(3));
  ctx.lineWidth = 1.5;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  // Top-left bracket
  ctx.moveTo(padX, padY + arm);
  ctx.lineTo(padX, padY);
  ctx.lineTo(padX + arm, padY);
  // Top-right bracket
  ctx.moveTo(w - padX - arm, padY);
  ctx.lineTo(w - padX, padY);
  ctx.lineTo(w - padX, padY + arm);
  // Bottom-right bracket
  ctx.moveTo(w - padX, h - padY - arm);
  ctx.lineTo(w - padX, h - padY);
  ctx.lineTo(w - padX - arm, h - padY);
  // Bottom-left bracket
  ctx.moveTo(padX + arm, h - padY);
  ctx.lineTo(padX, h - padY);
  ctx.lineTo(padX, h - padY - arm);
  ctx.stroke();

  // Subtle top-left live capture dot
  ctx.fillStyle = "#ef4444";
  ctx.globalAlpha = Number((0.76 + 0.24 * pulse).toFixed(3));
  ctx.beginPath();
  ctx.arc(5.5, 5.5, 1.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function formatDeployScrubPhase(pct: number): string {
  if (pct < 32) return "Approach";
  if (pct < 52) return "Arm";
  if (pct < 85) return "Seal";
  return "Clear";
}

function hasValidLiveEyeCanvas(
  canvas: HTMLCanvasElement | null,
): canvas is HTMLCanvasElement {
  if (!canvas) return false;
  return (
    Number.isFinite(canvas.width) &&
    Number.isFinite(canvas.height) &&
    canvas.width > 0 &&
    canvas.height > 0 &&
    canvas.dataset.frameValid !== "false"
  );
}

function drawFallbackStationThumb(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  station: ThumbStationKind,
  pulse: number,
): void {
  // Refined dark-navy camera background
  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, "#050d1a");
  bgGrad.addColorStop(0.56, "#0a192f");
  bgGrad.addColorStop(1, "#081426");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizon / counter depth separation
  ctx.fillStyle = "#0e2240";
  ctx.fillRect(0, 26, w, h - 26);
  ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.moveTo(0, 26);
  ctx.lineTo(w, 26);
  ctx.stroke();

  // Soft warm ambient fire glow
  const glow = ctx.createRadialGradient(w * 0.5, 23, 2, w * 0.5, 24, 24);
  glow.addColorStop(0, `rgba(249, 115, 22, ${(0.34 + 0.08 * pulse).toFixed(3)})`);
  glow.addColorStop(0.55, "rgba(225, 29, 72, 0.14)");
  glow.addColorStop(1, "rgba(8, 20, 38, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  if (station === "fryers") {
    // Deep-fryer vat & perforated wire basket
    ctx.beginPath();
    ctx.moveTo(15, 26);
    ctx.lineTo(49, 26);
    ctx.lineTo(54, 38);
    ctx.lineTo(10, 38);
    ctx.closePath();
    ctx.fillStyle = "#112542";
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.36)";
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // Oil level shimmer
    ctx.beginPath();
    ctx.moveTo(18, 29);
    ctx.lineTo(46, 29);
    ctx.lineTo(49, 36);
    ctx.lineTo(15, 36);
    ctx.closePath();
    ctx.fillStyle = "rgba(180, 83, 9, 0.34)";
    ctx.fill();

    // Wire basket frame + rear twin handle rods
    ctx.strokeStyle = "rgba(203, 213, 225, 0.55)";
    ctx.lineWidth = 0.85;
    ctx.strokeRect(20, 24, 24, 9.5);
    ctx.beginPath();
    ctx.moveTo(24, 24);
    ctx.lineTo(24, 33.5);
    ctx.moveTo(29.3, 24);
    ctx.lineTo(29.3, 33.5);
    ctx.moveTo(34.7, 24);
    ctx.lineTo(34.7, 33.5);
    ctx.moveTo(40, 24);
    ctx.lineTo(40, 33.5);
    ctx.moveTo(44, 26);
    ctx.lineTo(54, 21.5);
    ctx.stroke();
  } else if (station === "prep") {
    // Clean stainless prep counter plane + compact burner ring
    const deck = ctx.createLinearGradient(0, 26, 0, h);
    deck.addColorStop(0, "#152b4a");
    deck.addColorStop(1, "#0b1a30");
    ctx.fillStyle = deck;
    ctx.fillRect(0, 26, w, h - 26);

    ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(12, 26.5);
    ctx.lineTo(4, 43);
    ctx.moveTo(52, 26.5);
    ctx.lineTo(60, 43);
    ctx.stroke();

    // Compact prep pan on counter
    ctx.beginPath();
    ctx.ellipse(32, 33.5, 13.5, 3.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#0b172a";
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.48)";
    ctx.lineWidth = 0.9;
    ctx.stroke();
  } else {
    // Grill station: burner grate bars + cast-iron skillet + handle
    ctx.strokeStyle = "rgba(148, 163, 184, 0.24)";
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(11, 35.5);
    ctx.lineTo(53, 35.5);
    ctx.moveTo(14, 38.5);
    ctx.lineTo(50, 38.5);
    ctx.stroke();

    // Skillet handle
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(46, 32.5);
    ctx.lineTo(57, 29.5);
    ctx.stroke();

    // Cast-iron skillet body & rim
    ctx.beginPath();
    ctx.ellipse(32, 33.2, 16, 4.4, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#13233b";
    ctx.fill();
    ctx.strokeStyle = "rgba(203, 213, 225, 0.42)";
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.beginPath();
    ctx.ellipse(32, 33.2, 12.2, 2.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(234, 88, 12, 0.26)";
    ctx.fill();
  }

  // Minimal layered flame plume (thermal ember -> amber -> hot core)
  const flameH = 15.5 + pulse * 2.2;
  const baseY = station === "fryers" ? 29.5 : 32.2;
  const outerGrad = ctx.createLinearGradient(32, baseY, 32, baseY - flameH);
  outerGrad.addColorStop(0, "rgba(234, 88, 12, 0.92)");
  outerGrad.addColorStop(0.55, "rgba(249, 115, 22, 0.85)");
  outerGrad.addColorStop(1, "rgba(251, 191, 36, 0.12)");
  ctx.fillStyle = outerGrad;
  ctx.beginPath();
  ctx.moveTo(25.5, baseY);
  ctx.quadraticCurveTo(25.5, baseY - flameH * 0.6, 32, baseY - flameH);
  ctx.quadraticCurveTo(38.5, baseY - flameH * 0.6, 38.5, baseY);
  ctx.closePath();
  ctx.fill();

  const coreGrad = ctx.createLinearGradient(32, baseY, 32, baseY - flameH * 0.68);
  coreGrad.addColorStop(0, "rgba(254, 243, 199, 0.95)");
  coreGrad.addColorStop(0.7, "rgba(251, 191, 36, 0.82)");
  coreGrad.addColorStop(1, "rgba(249, 115, 22, 0.08)");
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.moveTo(28.5, baseY);
  ctx.quadraticCurveTo(29, baseY - flameH * 0.42, 32, baseY - flameH * 0.68);
  ctx.quadraticCurveTo(35, baseY - flameH * 0.42, 35.5, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  drawThumbEdgeVignette(ctx, w, h);
  drawCrimsonReticle(ctx, w, h, pulse);
}

export function initPhoneConsole(options: PhoneConsoleOptions): PhoneConsoleController {
  const releaseFallbackStyles = acquireDisclosureFallbackStyles();
  const stageSticky = getEl<HTMLElement>("stage-sticky");
  const commandPanel = getEl<HTMLElement>("command-panel");
  const commandCloseBtn = getEl<HTMLButtonElement>("command-close");
  const btnMobileSheetToggle = getEl<HTMLButtonElement>("btn-mobile-sheet-toggle");
  const mobileSheetLabel =
    btnMobileSheetToggle?.querySelector<HTMLElement>(".mobile-sheet-label") ?? null;
  const cmdHeader = commandPanel?.querySelector<HTMLElement>(".cmd-header") ?? null;
  const cmdStatusRow = commandPanel?.querySelector<HTMLElement>(".cmd-status-row") ?? null;
  const cmdTelemetryRow = commandPanel?.querySelector<HTMLElement>(".cmd-telemetry") ?? null;
  const phoneClock = getEl<HTMLElement>("phone-clock");
  const phoneBattery = getEl<HTMLElement>("phone-battery");
  const phoneZoneSelect = getEl<HTMLSelectElement>("phone-zone-select");
  const roleBtnChef = getEl<HTMLButtonElement>("role-btn-chef");
  const roleBtnSupervisor = getEl<HTMLButtonElement>("role-btn-supervisor");
  const roleSwitcherWrap =
    roleBtnChef?.closest<HTMLElement>(".role-switcher") ??
    roleBtnSupervisor?.closest<HTMLElement>(".role-switcher") ??
    null;
  const supervisorViewTabs = getEl<HTMLElement>("supervisor-view-tabs");
  const supTabConsole = getEl<HTMLButtonElement>("sup-tab-console");
  const supTabConfig = getEl<HTMLButtonElement>("sup-tab-config");
  const phoneConsoleBody = getEl<HTMLElement>("phone-console-body");
  const supervisorTools = getEl<HTMLElement>("supervisor-tools");
  const supShiftSummary = getEl<HTMLElement>("sup-shift-summary");
  const kpiDetections = getEl<HTMLElement>("kpi-detections");
  const kpiRejected = getEl<HTMLElement>("kpi-rejected");
  const kpiDeployments = getEl<HTMLElement>("kpi-deployments");
  const kpiLatency = getEl<HTMLElement>("kpi-latency");
  const supervisorIncidentLog = getEl<HTMLElement>("supervisor-incident-log");
  let btnExportIncidentLog = getEl<HTMLButtonElement>("btn-export-incident-log");
  let btnExportIncidentCsv = getEl<HTMLButtonElement>("btn-export-incident-csv");
  let btnResetShift = getEl<HTMLButtonElement>("btn-reset-shift");
  const supervisorStandoffSlider = getEl<HTMLInputElement>("supervisor-standoff-slider");
  const supervisorStandoffVal = getEl<HTMLElement>("supervisor-standoff-val");
  const btnConnectHw = getEl<HTMLButtonElement>("btn-connect-hw");
  const hwWsUrlInput = getEl<HTMLInputElement>("hw-ws-url-input");
  const btnConnectWs = getEl<HTMLButtonElement>("btn-connect-ws");
  const hwBridgeStatus = getEl<HTMLElement>("hw-bridge-status");
  const cmdStatusDot = getEl<HTMLElement>("cmd-status-dot");
  const cmdStatusText = getEl<HTMLElement>("cmd-status-text");
  const cmdConfidence = getEl<HTMLElement>("cmd-confidence");
  const cmdBlanketState = getEl<HTMLElement>("cmd-blanket-state");
  const pushAlertCard = getEl<HTMLElement>("push-alert-card");
  const pushAlertThumbWrap =
    pushAlertCard?.querySelector<HTMLElement>(".push-alert-thumb") ?? null;
  let pushAlertCanvas = getEl<HTMLCanvasElement>("push-alert-canvas");
  const pushAlertTitle = getEl<HTMLElement>("push-alert-title");
  let pushAlertSub = getEl<HTMLElement>("push-alert-sub");
  const btnConfirmDeploy = getEl<HTMLButtonElement>("btn-confirm-deploy");
  const btnHoldDismiss = getEl<HTMLButtonElement>("btn-hold-dismiss");
  const cmdEstopBtn = getEl<HTMLButtonElement>("cmd-estop-btn");
  const extinguishedCheckCard = getEl<HTMLElement>("extinguished-check-card");
  const extinguishedCheckTitle = getEl<HTMLElement>("extinguished-check-title");
  const extinguishedCheckStatus = getEl<HTMLElement>("extinguished-check-status");
  const btnDemoExtinguishedYes = getEl<HTMLButtonElement>("btn-demo-extinguished-yes");
  const btnDemoExtinguishedNo = getEl<HTMLButtonElement>("btn-demo-extinguished-no");
  const btnDemoReset = getEl<HTMLButtonElement>("btn-demo-reset");
  const isMinimalDemoMode = Boolean(extinguishedCheckCard);
  let demoExtinguishedChoice: "pending" | "yes" | "no" = "pending";

  if (!pushAlertSub && pushAlertCard) {
    const copyWrap = pushAlertCard.querySelector<HTMLElement>(".push-alert-copy");
    if (copyWrap) {
      pushAlertSub = document.createElement("span");
      pushAlertSub.id = "push-alert-sub";
      pushAlertSub.className = "push-alert-sub tabular";
      copyWrap.appendChild(pushAlertSub);
    }
  }

  setButtonLabelPreservingFlipPill(roleBtnChef, "Line chef");
  setButtonLabelPreservingFlipPill(roleBtnSupervisor, "Supervisor");
  setButtonLabelPreservingFlipPill(supTabConsole, "Console");
  setButtonLabelPreservingFlipPill(supTabConfig, "Config");
  if (btnConfirmDeploy) {
    btnConfirmDeploy.textContent = CONFIRM_DEPLOY_LABEL;
    btnConfirmDeploy.dataset.accent = "flame";
  }
  if (btnHoldDismiss) {
    btnHoldDismiss.textContent = HOLD_DISMISS_LABEL;
  }
  if (cmdEstopBtn) {
    cmdEstopBtn.textContent = ESTOP_LABEL;
  }
  if (cmdConfidence) {
    const confidenceLabel = cmdConfidence
      .closest<HTMLElement>(".cmd-metric")
      ?.querySelector<HTMLElement>(".cmd-metric-label");
    if (confidenceLabel) {
      confidenceLabel.textContent = "Confidence";
    }
    // Streamlined default view shows a single tabular confidence number alongside manual E-Stop.
    const blanketMetric = cmdBlanketState?.closest<HTMLElement>(".cmd-metric") ?? null;
    if (blanketMetric && blanketMetric !== cmdConfidence.closest(".cmd-metric")) {
      blanketMetric.hidden = true;
      blanketMetric.setAttribute("aria-hidden", "true");
    }
  }
  const cmdMessages = getEl<HTMLElement>("cmd-messages");
  let deployProgressCard = getEl<HTMLElement>("deploy-progress-card");
  let btnResetBlanketQuick = getEl<HTMLButtonElement>("btn-reset-blanket-quick");
  let btnReigniteQuick = getEl<HTMLButtonElement>("btn-reignite-quick");
  const btnSlowMo = getEl<HTMLButtonElement>("btn-slow-mo");
  let btnAlertSlowMo =
    getEl<HTMLButtonElement>("btn-alert-slow-mo") ??
    getEl<HTMLButtonElement>("btn-slow-mo-quick");
  const deployScrubberBar = getEl<HTMLElement>("deploy-scrubber-bar");
  const deployReplayBar = getEl<HTMLElement>("deploy-replay-bar");
  const phoneOpsStrip = getEl<HTMLElement>("phone-ops-strip");
  let phoneOpsTemp = getEl<HTMLElement>("phone-ops-temp");
  const phoneOpsLatency = getEl<HTMLElement>("phone-ops-latency");
  const phoneOpsStandoff = getEl<HTMLElement>("phone-ops-standoff");
  const phoneOpsBlanketChip =
    getEl<HTMLElement>("phone-ops-blanket") ??
    cmdBlanketState?.closest<HTMLElement>(".phone-ops-chip") ??
    null;
  if (phoneOpsBlanketChip && !phoneOpsBlanketChip.id) {
    phoneOpsBlanketChip.id = "phone-ops-blanket";
  }

  if (!phoneOpsTemp && phoneOpsStrip) {
    phoneOpsTemp = document.createElement("span");
    phoneOpsTemp.className = "phone-ops-chip tabular is-alert";
    phoneOpsTemp.id = "phone-ops-temp";
    phoneOpsTemp.setAttribute("aria-label", "Live radiometric pan temperature");
    phoneOpsTemp.textContent = `Pan\u00a0${ACTIVE_FIRE_PAN_TEMP_C}°C`;

    if (phoneOpsLatency && phoneOpsLatency.parentElement === phoneOpsStrip) {
      phoneOpsStrip.insertBefore(phoneOpsTemp, phoneOpsLatency);
    } else {
      phoneOpsStrip.append(phoneOpsTemp);
    }
  }
  const deployScrubber = getEl<HTMLInputElement>("deploy-scrubber");
  let deployScrubberVal = getEl<HTMLElement>("deploy-scrubber-val");
  let btnReplayDeploy = getEl<HTMLButtonElement>("btn-replay-deploy");
  const btnToggleQuick = getEl<HTMLButtonElement>("btn-toggle-quick");
  const cmdQuickDrawer = getEl<HTMLElement>("cmd-quick-drawer");
  const cmdQuickPrompts = getEl<HTMLElement>("cmd-quick-prompts");
  const cmdForm = getEl<HTMLFormElement>("cmd-form");
  const cmdInput = getEl<HTMLInputElement>("cmd-input");
  const btnToggleJson = getEl<HTMLButtonElement>("btn-toggle-json");
  const cmdJsonDrawer = getEl<HTMLElement>("cmd-json-drawer");
  const cmdJsonPre = getEl<HTMLElement>("cmd-json-pre");

  // Ensure #push-alert-canvas replaces any static fallback SVG inside .push-alert-thumb
  if (!pushAlertCanvas && pushAlertCard) {
    const thumbWrap = pushAlertCard.querySelector<HTMLElement>(".push-alert-thumb");
    if (thumbWrap) {
      pushAlertCanvas = document.createElement("canvas");
      pushAlertCanvas.id = "push-alert-canvas";
      pushAlertCanvas.className = "push-alert-canvas";
      pushAlertCanvas.width = PUSH_THUMB_BACKING_W;
      pushAlertCanvas.height = PUSH_THUMB_BACKING_H;
      thumbWrap.replaceChildren(pushAlertCanvas);
    }
  }
  if (pushAlertCanvas) {
    pushAlertCanvas.style.display = "block";
    pushAlertCanvas.style.width = "100%";
    pushAlertCanvas.style.height = "100%";
  }
  const pushAlertCtx = pushAlertCanvas?.getContext("2d") ?? null;

  // Ensure #btn-export-incident-log exists inside Supervisor Config incident log header (with canonical .sup-export-btn class)
  if (!btnExportIncidentLog && supervisorIncidentLog) {
    const logWrap = supervisorIncidentLog.closest<HTMLElement>(".supervisor-log-wrap");
    if (logWrap) {
      btnExportIncidentLog = document.createElement("button");
      btnExportIncidentLog.type = "button";
      btnExportIncidentLog.id = "btn-export-incident-log";
      btnExportIncidentLog.className = "sup-export-btn";
      btnExportIncidentLog.textContent = "Export JSON";

      const labelEl = logWrap.querySelector<HTMLElement>(".supervisor-label");
      const headerRow = logWrap.querySelector<HTMLElement>(".supervisor-log-header");
      if (headerRow) {
        headerRow.appendChild(btnExportIncidentLog);
      } else if (labelEl && labelEl.parentElement === logWrap) {
        const row = document.createElement("div");
        row.className = "supervisor-log-header";
        row.style.display = "flex";
        row.style.alignItems = "center";
        row.style.justifyContent = "space-between";
        row.style.gap = "0.5rem";
        logWrap.insertBefore(row, labelEl);
        row.appendChild(labelEl);
        row.appendChild(btnExportIncidentLog);
      } else {
        logWrap.insertBefore(btnExportIncidentLog, supervisorIncidentLog);
      }
    }
  }

  // Ensure #btn-export-incident-csv and #btn-reset-shift exist if not already present in markup
  if (supervisorIncidentLog && (!btnExportIncidentCsv || !btnResetShift)) {
    const logWrap = supervisorIncidentLog.closest<HTMLElement>(".supervisor-log-wrap");
    const headerRow = logWrap?.querySelector<HTMLElement>(".supervisor-log-header") ?? null;
    if (headerRow) {
      let actionsGroup = headerRow.querySelector<HTMLElement>(".supervisor-log-actions");
      if (!actionsGroup && btnExportIncidentLog && btnExportIncidentLog.parentElement === headerRow) {
        actionsGroup = document.createElement("div");
        actionsGroup.className = "supervisor-log-actions";
        actionsGroup.style.display = "inline-flex";
        actionsGroup.style.alignItems = "center";
        actionsGroup.style.gap = "0.3rem";
        actionsGroup.style.flexWrap = "wrap";
        headerRow.insertBefore(actionsGroup, btnExportIncidentLog);
        actionsGroup.appendChild(btnExportIncidentLog);
      }
      const targetParent = actionsGroup ?? headerRow;
      if (!btnExportIncidentCsv) {
        btnExportIncidentCsv = document.createElement("button");
        btnExportIncidentCsv.type = "button";
        btnExportIncidentCsv.id = "btn-export-incident-csv";
        btnExportIncidentCsv.className = "sup-export-btn";
        btnExportIncidentCsv.textContent = "Export CSV";
        targetParent.appendChild(btnExportIncidentCsv);
      }
      if (!btnResetShift) {
        btnResetShift = document.createElement("button");
        btnResetShift.type = "button";
        btnResetShift.id = "btn-reset-shift";
        btnResetShift.className = "sup-export-btn";
        btnResetShift.textContent = "Reset shift";
        targetParent.appendChild(btnResetShift);
      }
    }
  }

  // Ensure #deploy-scrubber-val and #btn-replay-deploy exist inside #deploy-scrubber-bar
  if (deployScrubberBar) {
    const scrubberRow =
      deployScrubberBar.querySelector<HTMLElement>(".deploy-scrubber-row") ?? deployScrubberBar;
    if (!deployScrubberVal) {
      deployScrubberVal = document.createElement("span");
      deployScrubberVal.id = "deploy-scrubber-val";
      deployScrubberVal.className = "deploy-scrubber-val";
      deployScrubberVal.textContent = "100%";
      scrubberRow.appendChild(deployScrubberVal);
    }
    if (!btnReplayDeploy) {
      btnReplayDeploy = document.createElement("button");
      btnReplayDeploy.type = "button";
      btnReplayDeploy.id = "btn-replay-deploy";
      btnReplayDeploy.className = "deploy-replay-btn";
      btnReplayDeploy.textContent = "Replay";
      btnReplayDeploy.setAttribute("aria-pressed", "false");
      scrubberRow.appendChild(btnReplayDeploy);
    }
  }
  if (btnReplayDeploy && !btnReplayDeploy.hasAttribute("aria-pressed")) {
    btnReplayDeploy.setAttribute("aria-pressed", "false");
  }
  if (deployScrubber) {
    deployScrubber.style.setProperty("--scrub-pct", "100%");
  }

  // Keep .push-alert-actions strictly to two primary buttons ("Deploy blanket" and "Hold").
  // Relocate any legacy alert-row 0.25× toggle into Details tools when present so it remains functional without cluttering default state.
  const cmdFooter = commandPanel?.querySelector<HTMLElement>(".cmd-footer") ?? null;
  if (btnAlertSlowMo && pushAlertCard?.contains(btnAlertSlowMo)) {
    const footerTools = cmdFooter?.querySelector<HTMLElement>(".cmd-footer-tools") ?? null;
    if (footerTools) {
      btnAlertSlowMo.className = "cmd-tool-btn deploy-slowmo-btn";
      footerTools.appendChild(btnAlertSlowMo);
    } else {
      btnAlertSlowMo.hidden = true;
      btnAlertSlowMo.setAttribute("aria-hidden", "true");
    }
  }

  // Ensure primary confirmation/status banner (#phone-state-banner) exists for post-action default-view copy
  // and live monotonic pan cooling telemetry once the 14×14″ fiberglass blanket smothers the pan.
  let phoneStateBanner = getEl<HTMLElement>("phone-state-banner");
  let phoneStateBannerText = getEl<HTMLElement>("phone-state-banner-text");
  let phoneStateBannerAction = getEl<HTMLButtonElement>("phone-state-banner-action");
  let phoneCoolingTemp = getEl<HTMLElement>("phone-cooling-temp");
  let phoneCoolingSub = getEl<HTMLElement>("phone-cooling-sub");
  let phoneCoolingTrack = getEl<HTMLElement>("phone-cooling-track");
  let phoneCoolingFill = getEl<HTMLElement>("phone-cooling-fill");

  if (!isMinimalDemoMode && !phoneStateBanner && phoneConsoleBody) {
    phoneStateBanner = document.createElement("div");
    phoneStateBanner.id = "phone-state-banner";
    phoneStateBanner.className = "phone-state-banner";
    phoneStateBanner.setAttribute("role", "status");
    phoneStateBanner.setAttribute("aria-live", "polite");
    phoneStateBanner.hidden = true;
    phoneStateBanner.setAttribute("aria-hidden", "true");

    const bannerHeader = document.createElement("div");
    bannerHeader.className = "phone-state-banner-header";

    phoneStateBannerText = document.createElement("p");
    phoneStateBannerText.id = "phone-state-banner-text";
    phoneStateBannerText.className = "phone-state-banner-text";

    phoneCoolingTemp = document.createElement("span");
    phoneCoolingTemp.id = "phone-cooling-temp";
    phoneCoolingTemp.className = "phone-cooling-temp tabular";
    phoneCoolingTemp.setAttribute("aria-live", "off");
    phoneCoolingTemp.hidden = true;
    phoneCoolingTemp.setAttribute("aria-hidden", "true");

    bannerHeader.append(phoneStateBannerText, phoneCoolingTemp);

    phoneCoolingSub = document.createElement("p");
    phoneCoolingSub.id = "phone-cooling-sub";
    phoneCoolingSub.className = "phone-cooling-sub tabular";
    phoneCoolingSub.setAttribute("aria-live", "off");
    phoneCoolingSub.hidden = true;
    phoneCoolingSub.setAttribute("aria-hidden", "true");

    phoneCoolingTrack = document.createElement("div");
    phoneCoolingTrack.id = "phone-cooling-track";
    phoneCoolingTrack.className = "phone-cooling-track";
    phoneCoolingTrack.hidden = true;
    phoneCoolingTrack.setAttribute("aria-hidden", "true");

    phoneCoolingFill = document.createElement("div");
    phoneCoolingFill.id = "phone-cooling-fill";
    phoneCoolingFill.className = "phone-cooling-fill";
    phoneCoolingTrack.appendChild(phoneCoolingFill);

    phoneStateBannerAction = document.createElement("button");
    phoneStateBannerAction.type = "button";
    phoneStateBannerAction.id = "phone-state-banner-action";
    phoneStateBannerAction.className = "alert-btn phone-state-banner-action";
    phoneStateBannerAction.hidden = true;
    phoneStateBannerAction.setAttribute("aria-hidden", "true");

    phoneStateBanner.append(
      bannerHeader,
      phoneCoolingSub,
      phoneCoolingTrack,
      phoneStateBannerAction,
    );

    if (pushAlertCard && pushAlertCard.parentElement === phoneConsoleBody) {
      pushAlertCard.insertAdjacentElement("afterend", phoneStateBanner);
    } else {
      phoneConsoleBody.prepend(phoneStateBanner);
    }
  } else if (phoneStateBanner) {
    phoneStateBannerText =
      phoneStateBannerText ??
      phoneStateBanner.querySelector<HTMLElement>(".phone-state-banner-text");
    phoneStateBannerAction =
      phoneStateBannerAction ??
      phoneStateBanner.querySelector<HTMLButtonElement>(".phone-state-banner-action");

    let bannerHeader =
      phoneStateBanner.querySelector<HTMLElement>(".phone-state-banner-header");
    if (!bannerHeader && phoneStateBannerText) {
      bannerHeader = document.createElement("div");
      bannerHeader.className = "phone-state-banner-header";
      phoneStateBannerText.insertAdjacentElement("beforebegin", bannerHeader);
      bannerHeader.appendChild(phoneStateBannerText);
    }
    if (!phoneCoolingTemp && bannerHeader) {
      phoneCoolingTemp = document.createElement("span");
      phoneCoolingTemp.id = "phone-cooling-temp";
      phoneCoolingTemp.className = "phone-cooling-temp tabular";
      phoneCoolingTemp.setAttribute("aria-live", "off");
      phoneCoolingTemp.hidden = true;
      phoneCoolingTemp.setAttribute("aria-hidden", "true");
      bannerHeader.appendChild(phoneCoolingTemp);
    }
    if (!phoneCoolingSub) {
      phoneCoolingSub = document.createElement("p");
      phoneCoolingSub.id = "phone-cooling-sub";
      phoneCoolingSub.className = "phone-cooling-sub tabular";
      phoneCoolingSub.setAttribute("aria-live", "off");
      phoneCoolingSub.hidden = true;
      phoneCoolingSub.setAttribute("aria-hidden", "true");
      if (bannerHeader) {
        bannerHeader.insertAdjacentElement("afterend", phoneCoolingSub);
      } else {
        phoneStateBanner.appendChild(phoneCoolingSub);
      }
    }
    if (!phoneCoolingTrack) {
      phoneCoolingTrack = document.createElement("div");
      phoneCoolingTrack.id = "phone-cooling-track";
      phoneCoolingTrack.className = "phone-cooling-track";
      phoneCoolingTrack.hidden = true;
      phoneCoolingTrack.setAttribute("aria-hidden", "true");
      phoneCoolingFill = document.createElement("div");
      phoneCoolingFill.id = "phone-cooling-fill";
      phoneCoolingFill.className = "phone-cooling-fill";
      phoneCoolingTrack.appendChild(phoneCoolingFill);
      phoneCoolingSub.insertAdjacentElement("afterend", phoneCoolingTrack);
    } else if (!phoneCoolingFill) {
      phoneCoolingFill =
        phoneCoolingTrack.querySelector<HTMLElement>(".phone-cooling-fill") ??
        document.createElement("div");
      phoneCoolingFill.id = "phone-cooling-fill";
      phoneCoolingFill.className = "phone-cooling-fill";
      if (!phoneCoolingTrack.contains(phoneCoolingFill)) {
        phoneCoolingTrack.appendChild(phoneCoolingFill);
      }
    }
  }

  // Ensure 4-Step Live Deployment Progress Card (#deploy-progress-card) exists inside #phone-console-body
  if (!deployProgressCard && phoneConsoleBody) {
    deployProgressCard = document.createElement("div");
    deployProgressCard.id = "deploy-progress-card";
    deployProgressCard.className = "deploy-progress-card";
    deployProgressCard.hidden = true;
    deployProgressCard.setAttribute("aria-live", "polite");
    deployProgressCard.setAttribute("aria-hidden", "true");

    const header = document.createElement("div");
    header.className = "deploy-progress-header";

    const title = document.createElement("span");
    title.className = "deploy-progress-title";
    title.textContent = DEPLOYING_LABEL;

    const pctEl = document.createElement("span");
    pctEl.id = "deploy-progress-pct";
    pctEl.className = "deploy-progress-pct";
    pctEl.textContent = "0%";
    header.append(title, pctEl);

    const track = document.createElement("div");
    track.className = "deploy-progress-track";
    track.setAttribute("aria-hidden", "true");

    const fill = document.createElement("div");
    fill.id = "deploy-progress-fill";
    fill.className = "deploy-progress-fill";
    track.appendChild(fill);

    const stepsList = document.createElement("ol");
    stepsList.className = "deploy-progress-steps";
    stepsList.setAttribute("aria-label", "Blanket deployment stages");

    DEPLOY_PROGRESS_STEPS.forEach((stepLabel, idx) => {
      const li = document.createElement("li");
      li.className = "deploy-progress-step";
      li.dataset.deployStep = String(idx);
      li.dataset.state = idx === 0 ? "active" : "pending";

      const num = document.createElement("span");
      num.className = "deploy-step-num";
      num.textContent = String(idx + 1);

      const label = document.createElement("span");
      label.className = "deploy-step-label";
      label.textContent = stepLabel;

      li.append(num, label);
      stepsList.appendChild(li);
    });

    deployProgressCard.append(header, track, stepsList);

    const anchor = deployScrubberBar ?? cmdMessages;
    if (anchor && anchor.parentElement === phoneConsoleBody) {
      phoneConsoleBody.insertBefore(deployProgressCard, anchor);
    } else {
      phoneConsoleBody.appendChild(deployProgressCard);
    }
  }
  const deployProgressTitle =
    deployProgressCard?.querySelector<HTMLElement>(".deploy-progress-title") ?? null;
  if (deployProgressTitle) {
    deployProgressTitle.textContent = isMinimalDemoMode
      ? DEPLOYING_PROGRESS_TITLE
      : DEPLOYING_LABEL;
  }

  const deployProgressSteps: HTMLElement[] = deployProgressCard
    ? (() => {
        const byDeployAttr = Array.from(
          deployProgressCard.querySelectorAll<HTMLElement>("[data-deploy-step]"),
        );
        if (byDeployAttr.length > 0) return byDeployAttr.slice(0, 4);
        const byStepAttr = Array.from(
          deployProgressCard.querySelectorAll<HTMLElement>("[data-step]"),
        );
        if (byStepAttr.length > 0) return byStepAttr.slice(0, 4);
        const byClass = Array.from(
          deployProgressCard.querySelectorAll<HTMLElement>(".deploy-progress-step, .deploy-step"),
        );
        if (byClass.length > 0) return byClass.slice(0, 4);
        return Array.from(deployProgressCard.querySelectorAll<HTMLElement>("li")).slice(0, 4);
      })()
    : [];
  deployProgressSteps.forEach((stepEl, idx) => {
    const label = DEPLOY_PROGRESS_STEPS[idx];
    if (!label) return;
    const labelSpan = stepEl.querySelector<HTMLElement>(".deploy-step-label");
    if (labelSpan) {
      labelSpan.textContent = label;
    } else if (stepEl.children.length === 0) {
      stepEl.textContent = label;
    }
  });
  const deployProgressFill =
    deployProgressCard?.querySelector<HTMLElement>("#deploy-progress-fill, .deploy-progress-fill") ??
    null;
  const deployProgressPct =
    deployProgressCard?.querySelector<HTMLElement>("#deploy-progress-pct, .deploy-progress-pct") ??
    null;
  let deployProgressEta =
    deployProgressCard?.querySelector<HTMLElement>("#deploy-progress-eta, .deploy-progress-eta") ??
    null;
  if (deployProgressCard && deployProgressPct && !deployProgressEta) {
    const progressHeader = deployProgressCard.querySelector<HTMLElement>(
      ".deploy-progress-header",
    );
    if (progressHeader && deployProgressPct.parentElement === progressHeader) {
      const metaWrap = document.createElement("span");
      metaWrap.className = "deploy-progress-meta";

      deployProgressEta = document.createElement("span");
      deployProgressEta.id = "deploy-progress-eta";
      deployProgressEta.className = "deploy-progress-eta tabular";
      deployProgressEta.setAttribute("aria-live", "off");
      deployProgressEta.textContent = "2.0\u00a0s";

      progressHeader.insertBefore(metaWrap, deployProgressPct);
      metaWrap.append(deployProgressEta, deployProgressPct);
    }
  }
  let deployCoolingSub =
    deployProgressCard?.querySelector<HTMLElement>("#deploy-cooling-sub, .deploy-cooling-sub") ??
    null;
  if (deployProgressCard && !deployCoolingSub) {
    deployCoolingSub = document.createElement("p");
    deployCoolingSub.id = "deploy-cooling-sub";
    deployCoolingSub.className = "deploy-cooling-sub tabular";
    deployCoolingSub.setAttribute("aria-live", "off");
    deployCoolingSub.textContent = `Pan peak ${ACTIVE_FIRE_PAN_TEMP_C}°C, 4WD chassis stopping at 0.25 ft (7.62 cm) so front yellow fire blanket covers fire directly`;
    deployProgressCard.appendChild(deployCoolingSub);
  }

  if (deployProgressFill) {
    deployProgressFill.style.width = "100%";
    deployProgressFill.style.transformOrigin = "left center";
    deployProgressFill.style.willChange = "transform";
    deployProgressFill.style.transform = "scaleX(0)";
  }
  if (deployProgressPct) {
    deployProgressPct.style.fontVariantNumeric = "tabular-nums";
    deployProgressPct.setAttribute("aria-live", "off");
  }

  let liveAnnouncer = getEl<HTMLElement>("phone-console-live-announcer");
  if (!liveAnnouncer && commandPanel) {
    liveAnnouncer = document.createElement("div");
    liveAnnouncer.id = "phone-console-live-announcer";
    liveAnnouncer.className = "sr-only";
    liveAnnouncer.setAttribute("role", "status");
    liveAnnouncer.setAttribute("aria-live", "polite");
    liveAnnouncer.setAttribute("aria-atomic", "true");
    commandPanel.appendChild(liveAnnouncer);
  }

  // Ensure one-tap "Reset" & "Re-ignite" post-deploy actions sit outside Details (hidden until extinguished; skipped in minimal demo mode)
  let postDeployActionsWrap = getEl<HTMLElement>("phone-post-deploy-actions");
  if (!isMinimalDemoMode && !postDeployActionsWrap && phoneConsoleBody) {
    postDeployActionsWrap = document.createElement("div");
    postDeployActionsWrap.id = "phone-post-deploy-actions";
    postDeployActionsWrap.className = "phone-post-deploy-actions";
    postDeployActionsWrap.setAttribute("role", "group");
    postDeployActionsWrap.setAttribute("aria-label", "Post-deployment actions");
    postDeployActionsWrap.hidden = true;
    postDeployActionsWrap.setAttribute("aria-hidden", "true");

    if (deployScrubberBar && deployScrubberBar.parentElement === phoneConsoleBody) {
      deployScrubberBar.insertAdjacentElement("afterend", postDeployActionsWrap);
    } else if (phoneStateBanner && phoneStateBanner.parentElement === phoneConsoleBody) {
      phoneStateBanner.insertAdjacentElement("afterend", postDeployActionsWrap);
    } else {
      phoneConsoleBody.appendChild(postDeployActionsWrap);
    }
  }

  if (!btnResetBlanketQuick && postDeployActionsWrap) {
    btnResetBlanketQuick = document.createElement("button");
    btnResetBlanketQuick.type = "button";
    btnResetBlanketQuick.id = "btn-reset-blanket-quick";
    btnResetBlanketQuick.className = "cmd-tool-btn cmd-tool-btn--reset";
    btnResetBlanketQuick.hidden = true;
    btnResetBlanketQuick.setAttribute("aria-hidden", "true");
    postDeployActionsWrap.appendChild(btnResetBlanketQuick);
  } else if (
    btnResetBlanketQuick &&
    postDeployActionsWrap &&
    cmdFooter?.contains(btnResetBlanketQuick)
  ) {
    postDeployActionsWrap.appendChild(btnResetBlanketQuick);
  }
  if (btnResetBlanketQuick) {
    btnResetBlanketQuick.textContent = "Reset";
    btnResetBlanketQuick.title = "Reload blanket and return to patrol";
    btnResetBlanketQuick.setAttribute("aria-label", "Reset and reload 14×14″ fire blanket");
  }

  if (!btnReigniteQuick && postDeployActionsWrap) {
    btnReigniteQuick = document.createElement("button");
    btnReigniteQuick.type = "button";
    btnReigniteQuick.id = "btn-reignite-quick";
    btnReigniteQuick.className = "cmd-tool-btn cmd-tool-btn--reignite";
    btnReigniteQuick.hidden = true;
    btnReigniteQuick.setAttribute("aria-hidden", "true");
    postDeployActionsWrap.appendChild(btnReigniteQuick);
  } else if (
    btnReigniteQuick &&
    postDeployActionsWrap &&
    cmdFooter?.contains(btnReigniteQuick)
  ) {
    postDeployActionsWrap.appendChild(btnReigniteQuick);
  }
  if (btnReigniteQuick) {
    btnReigniteQuick.textContent = "Re-ignite";
    btnReigniteQuick.title = "Reload blanket and simulate a pan fire";
    btnReigniteQuick.setAttribute("aria-label", "Re-ignite pan fire simulation");
  }

  // Sync compact Reset / Re-Ignite chips inside #deploy-scrubber-bar (.deploy-mobile-actions) & #deploy-replay-bar (if present)
  const deployMobileActionsEls: HTMLElement[] = [];
  for (const bar of [deployScrubberBar, deployReplayBar]) {
    if (!bar) continue;
    bar.querySelectorAll<HTMLElement>(".deploy-mobile-actions").forEach((el) => {
      if (!deployMobileActionsEls.includes(el)) {
        deployMobileActionsEls.push(el);
      }
    });
  }

  const collectCompactQuickButtons = (
    selector: string,
    primary: HTMLButtonElement | null,
  ): HTMLButtonElement[] => {
    const found = new Set<HTMLButtonElement>();
    for (const bar of [deployScrubberBar, deployReplayBar]) {
      if (!bar) continue;
      bar.querySelectorAll<HTMLButtonElement>(selector).forEach((btn) => {
        if (btn !== primary) {
          found.add(btn);
        }
      });
    }
    return Array.from(found);
  };

  const compactResetButtons = collectCompactQuickButtons(
    '[data-mobile-reset], [data-quick-action="reset"], .cmd-tool-btn--reset',
    btnResetBlanketQuick,
  );
  const compactReigniteButtons = collectCompactQuickButtons(
    '[data-mobile-reignite], [data-quick-action="reignite"], .cmd-tool-btn--reignite',
    btnReigniteQuick,
  );

  if (deployReplayBar) {
    const hasReplayReset =
      compactResetButtons.some((btn) => deployReplayBar.contains(btn)) ||
      Boolean(btnResetBlanketQuick && deployReplayBar.contains(btnResetBlanketQuick));
    if (!hasReplayReset) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cmd-tool-btn cmd-tool-btn--reset deploy-mobile-btn";
      btn.dataset.mobileReset = "true";
      btn.textContent = "Reset";
      btn.setAttribute("aria-label", "Reset and reload 14×14″ fire blanket");
      btn.hidden = true;
      btn.setAttribute("aria-hidden", "true");
      deployReplayBar.appendChild(btn);
      compactResetButtons.push(btn);
    }

    const hasReplayReignite =
      compactReigniteButtons.some((btn) => deployReplayBar.contains(btn)) ||
      Boolean(btnReigniteQuick && deployReplayBar.contains(btnReigniteQuick));
    if (!hasReplayReignite) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cmd-tool-btn cmd-tool-btn--reignite deploy-mobile-btn";
      btn.dataset.mobileReignite = "true";
      btn.textContent = "Re-ignite";
      btn.setAttribute("aria-label", "Re-ignite pan fire simulation");
      btn.hidden = true;
      btn.setAttribute("aria-hidden", "true");
      deployReplayBar.appendChild(btn);
      compactReigniteButtons.push(btn);
    }
  }
  for (const btn of compactResetButtons) {
    btn.textContent = "Reset";
    btn.title = "Reload blanket and return to patrol";
    btn.setAttribute("aria-label", "Reset and reload 14×14″ fire blanket");
  }
  for (const btn of compactReigniteButtons) {
    btn.textContent = "Re-ignite";
    btn.title = "Reload blanket and simulate a pan fire";
    btn.setAttribute("aria-label", "Re-ignite pan fire simulation");
  }

  // Single "Details" disclosure toggle (Section 3.8):
  // Adopts pre-authored <details id="phone-details-disclosure"> / <details id="phone-details">
  // or button+panel (#btn-toggle-details / #phone-details-panel), or builds a clean accessible
  // <details class="phone-details" id="phone-details-disclosure"> (closed by default) wrapping
  // the chip row, pre-deploy safety checklist, quick-question buttons, chat log, Commands, and JSON.
  let phoneDetailsEl =
    getEl<HTMLDetailsElement>("phone-details-disclosure") ??
    getEl<HTMLDetailsElement>("phone-details") ??
    phoneConsoleBody?.querySelector<HTMLDetailsElement>(
      "details.phone-details-disclosure, details.phone-details, details.cmd-details, details[data-phone-details]",
    ) ??
    null;
  const btnToggleDetails = getEl<HTMLButtonElement>("btn-toggle-details");
  const externalDetailsPanel = getEl<HTMLElement>("phone-details-panel");
  let phoneDetailsContent: HTMLElement | null = null;

  if (phoneDetailsEl) {
    phoneDetailsEl.classList.add("phone-details");
    phoneDetailsEl.open = false;
    phoneDetailsContent = phoneDetailsEl.querySelector<HTMLElement>(
      ".phone-details-body, .cmd-details-body, #phone-details-content, .phone-details-content",
    );
    if (!phoneDetailsContent) {
      phoneDetailsContent = document.createElement("div");
      phoneDetailsContent.id = "phone-details-content";
      phoneDetailsContent.className = "phone-details-body phone-details-content";
      const summary = phoneDetailsEl.querySelector("summary");
      const childrenToMove = Array.from(phoneDetailsEl.children).filter(
        (child) => child !== summary,
      );
      for (const child of childrenToMove) {
        phoneDetailsContent.appendChild(child);
      }
      phoneDetailsEl.appendChild(phoneDetailsContent);
    }
  } else if (btnToggleDetails && externalDetailsPanel) {
    phoneDetailsContent = externalDetailsPanel;
  } else if (!isMinimalDemoMode && phoneConsoleBody) {
    phoneDetailsEl = document.createElement("details");
    phoneDetailsEl.id = "phone-details-disclosure";
    phoneDetailsEl.className = "phone-details-disclosure phone-details";
    phoneDetailsEl.open = false;

    const summary = document.createElement("summary");
    summary.id = "phone-details-summary";
    summary.className = "phone-details-summary";
    summary.textContent = DETAILS_TOGGLE_LABEL;

    phoneDetailsContent = document.createElement("div");
    phoneDetailsContent.id = "phone-details-content";
    phoneDetailsContent.className = "phone-details-body phone-details-content";

    phoneDetailsEl.append(summary, phoneDetailsContent);
    phoneConsoleBody.appendChild(phoneDetailsEl);
  }

  // Move secondary chrome (chip row, chat log, Commands/JSON footer) into the single Details disclosure.
  if (phoneDetailsContent) {
    if (phoneOpsStrip && !phoneDetailsContent.contains(phoneOpsStrip)) {
      phoneDetailsContent.appendChild(phoneOpsStrip);
    }
    if (cmdMessages && !phoneDetailsContent.contains(cmdMessages)) {
      phoneDetailsContent.appendChild(cmdMessages);
    }
    if (cmdFooter && !phoneDetailsContent.contains(cmdFooter)) {
      phoneDetailsContent.appendChild(cmdFooter);
    }
  }

  const supTabsWrap =
    supervisorViewTabs ??
    supTabConsole?.closest<HTMLElement>("[role='tablist'], .supervisor-view-tabs") ??
    null;

  const hasSupervisorTabs = Boolean(supTabConsole || supTabConfig);

  const sensitivityButtons = Array.from(
    (supervisorTools ?? document).querySelectorAll<HTMLButtonElement>("[data-sensitivity]"),
  );

  const statusPill =
    cmdStatusDot?.closest<HTMLElement>(".cmd-status-pill, .cmd-status-group") ?? null;

  const listeners = new AbortController();
  const { signal } = listeners;

  let simState: RobotSimState = {
    ...INITIAL_SIM_STATE,
    confidence: computeEffectiveConfidence(
      BASE_FIRE_CONFIDENCE,
      INITIAL_SIM_STATE.sensitivity,
      INITIAL_SIM_STATE.fireActive,
    ),
  };
  let alertDismissed = false;
  let alertCardVisible = false;
  let detailsOpen = false;
  let jsonOpen = false;
  let quickOpen = false;
  let supervisorTab: SupervisorTab = "console";
  let slowMoActive = false;
  let scrubberAvailable = false;
  let currentScrubPct = 100;
  let isPanelIntersecting = true;
  let isPageLifecycleHidden = false;
  let lastObservedChapter = stageSticky?.dataset.chapter ?? "";
  let clockTimeoutId: number | null = null;
  let scrollChoreographyPhase: ScrollChoreographyPhase | null = null;
  let lastScrollSyncPhase: ScrollChoreographyPhase | null = null;
  let lastScrollSyncProgress = -1;
  let lastScrollSyncFire = false;
  let lastScrollSyncDeployed = false;
  let manualInteractionLockedScroll = false;
  let manualDeployInFlight = false;
  let replayRafId: number | null = null;
  let replayActive = false;
  let replayPausedByVisibility = false;
  let deployProgressRafId: number | null = null;
  let deployAnimProgress = 0;
  let deployLastTickMs = 0;
  let coolingRafId: number | null = null;
  let coolingGraceTimerId: number | null = null;
  let coolingLastTickMs = 0;
  let awaitingPostDeploySync = false;
  let externalLiveConfidenceDriven = false;
  let liveConfidenceOverride: number | null = null;
  let livePanTempC: number | null = null;
  let livePanTempExtinguished = false;
  let coolingMonotonicTempC: number | null = null;
  let externalLivePanTempDriven = false;
  let isApplyingScrub = false;
  let lastRenderedPanTempText = "";
  let lastRenderedPanTempTone: StatusTone | "" = "";
  let thumbRafId: number | null = null;
  let thumbTimerId: number | null = null;
  let thumbScheduledIntervalMs = 0;
  let lastThumbDrawMs = 0;
  let exportLogTimerId: number | null = null;
  let exportCsvTimerId: number | null = null;
  let resetShiftTimerId: number | null = null;
  let mobileSheetDragSuppressTimerId: number | null = null;
  let lastSheetDragEndMs = 0;
  let sheetSettleTimerId: number | null = null;
  let tactilePulseTimerId: number | null = null;
  let tactilePulseTarget: HTMLElement | null = null;
  let suppressSheetToggleClick = false;
  let isSyntheticSheetToggleClick = false;
  let isSheetDraggingActive = false;
  let isSheetSettlingActive = false;
  let lastObservedPanelOpen = false;
  let lastObservedMobileExpanded = false;
  let pendingTapFlipBeforeTop: number | null = null;
  let pendingTapFlipPrevExpanded = false;
  let lastPointerDownMs = 0;
  let lastAnnouncedText = "";
  let activeSheetGestureReset: (() => void) | null = null;
  let hwConnecting = false;
  let suppressBridgeEstopEcho = false;
  let lastHwDetectionLogMs = 0;
  let kitchenIblWarmTriggered = false;
  const warmKitchenIblIfNeeded = () => {
    if (kitchenIblWarmTriggered || signal.aborted) return;
    if (typeof options.ensureKitchenEnvReady !== "function") return;
    kitchenIblWarmTriggered = true;
    try {
      void Promise.resolve(options.ensureKitchenEnvReady()).catch(() => {
        // Non-fatal: runtime PMREM or Studio IBL fallback remains active
        kitchenIblWarmTriggered = false;
      });
    } catch {
      kitchenIblWarmTriggered = false;
    }
  };
  const defaultInputPlaceholder =
    cmdInput?.getAttribute("placeholder") || "Ask Pyro: Is there a fire?…";
  const defaultHwBtnLabel = btnConnectHw?.textContent?.trim() || "Connect UNO Q";
  const defaultWsBtnLabel = btnConnectWs?.textContent?.trim() || "Connect WS";
  const defaultReplayBtnLabel = btnReplayDeploy?.textContent?.trim() || "Replay";
  const defaultExportLogLabel = btnExportIncidentLog?.textContent?.trim() || "Export JSON";
  const defaultExportCsvLabel = btnExportIncidentCsv?.textContent?.trim() || "Export CSV";
  const defaultResetShiftLabel = btnResetShift?.textContent?.trim() || "Reset shift";
  const prefersReducedMotionQuery =
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)")
      : null;

  const initialZone =
    findKitchenZone(simState.zoneId) ??
    findKitchenZone(simState.fireZone) ??
    KITCHEN_ZONES[0] ??
    null;

  if (initialZone) {
    simState = {
      ...simState,
      zoneId: initialZone.id,
      fireZone: initialZone.label,
      standoffCm: simState.standoffCm || initialZone.defaultStandoffCm,
    };
  }

  if (cmdMessages) {
    cmdMessages.style.overscrollBehavior = "contain";
  }
  if (supervisorIncidentLog) {
    supervisorIncidentLog.style.overscrollBehavior = "contain";
  }
  for (const tabularEl of [
    phoneClock,
    phoneBattery,
    cmdConfidence,
    phoneOpsTemp,
    phoneOpsLatency,
    phoneOpsStandoff,
    supervisorStandoffVal,
    deployScrubberVal,
    deployProgressEta,
    deployProgressPct,
    phoneCoolingTemp,
    phoneCoolingSub,
    deployCoolingSub,
    kpiDetections,
    kpiRejected,
    kpiDeployments,
    kpiLatency,
  ]) {
    if (tabularEl) {
      tabularEl.style.fontVariantNumeric = "tabular-nums";
    }
  }

  const isConfigPaneActive = (): boolean =>
    simState.role === "supervisor" && (hasSupervisorTabs ? supervisorTab === "config" : true);

  const currentOperatorLabel = (): string =>
    simState.role === "supervisor" ? "Supervisor" : "Line chef";

  const announceConsoleState = (rawMessage: string) => {
    if (!liveAnnouncer || signal.aborted) return;
    const message = sanitizeDisplayCopy(rawMessage).trim();
    if (!message) return;
    if (message === lastAnnouncedText && liveAnnouncer.textContent === message) {
      liveAnnouncer.textContent = "";
      queueMicrotask(() => {
        if (!signal.aborted && liveAnnouncer) {
          liveAnnouncer.textContent = message;
        }
      });
      return;
    }
    lastAnnouncedText = message;
    liveAnnouncer.textContent = message;
  };

  const clearTactilePulse = () => {
    if (tactilePulseTimerId !== null) {
      window.clearTimeout(tactilePulseTimerId);
      tactilePulseTimerId = null;
    }
    if (tactilePulseTarget) {
      delete tactilePulseTarget.dataset.tactilePulse;
      tactilePulseTarget = null;
    }
  };

  const triggerTactilePulse = (el: HTMLElement | null) => {
    clearTactilePulse();
    if (!el || prefersReducedMotionQuery?.matches || signal.aborted) return;
    el.dataset.tactilePulse = "true";
    tactilePulseTarget = el;
    tactilePulseTimerId = window.setTimeout(() => {
      tactilePulseTimerId = null;
      if (tactilePulseTarget === el) {
        delete el.dataset.tactilePulse;
        tactilePulseTarget = null;
      }
    }, TACTILE_PULSE_DURATION_MS);
  };

  const updateClock = (now = new Date()) => {
    if (phoneClock) {
      const nextText = formatLocalClock(now);
      if (phoneClock.textContent !== nextText) {
        phoneClock.textContent = nextText;
      }
    }
  };

  const renderTelemetry = (
    events: readonly ComplianceEvent[],
    summary: ShiftSummary,
  ) => {
    if (supShiftSummary) {
      supShiftSummary.dataset.totalEvents = String(summary.totalEvents);
    }
    if (kpiDetections) {
      kpiDetections.textContent = String(summary.totalDetections);
    }
    if (kpiRejected) {
      kpiRejected.textContent = String(summary.falseAlarmsRejected);
    }
    if (kpiDeployments) {
      kpiDeployments.textContent = String(summary.confirmedDeployments);
    }
    if (kpiLatency) {
      kpiLatency.textContent =
        summary.avgInferenceMs > 0 ? `~${summary.avgInferenceMs}\u00a0ms` : "—";
    }

    if (!supervisorIncidentLog) return;

    const tagName = supervisorIncidentLog.tagName;
    const itemTag = tagName === "UL" || tagName === "OL" ? "li" : "div";
    const frag = document.createDocumentFragment();

    if (events.length === 0) {
      const emptyEntry = document.createElement(itemTag);
      emptyEntry.className = "incident-entry is-ok";

      const timeEl = document.createElement("span");
      timeEl.className = "incident-time";
      timeEl.style.fontVariantNumeric = "tabular-nums";
      timeEl.textContent = "--:--:--";

      const textEl = document.createElement("span");
      textEl.className = "incident-text";
      textEl.textContent = "Shift log clear, monitoring active";

      emptyEntry.appendChild(timeEl);
      emptyEntry.appendChild(textEl);
      frag.appendChild(emptyEntry);
    } else {
      const recent = events.slice(-MAX_INCIDENTS);
      for (let i = recent.length - 1; i >= 0; i -= 1) {
        const evt = recent[i];
        const entry = document.createElement(itemTag);
        entry.className = `incident-entry ${complianceTypeToTone(evt.type)}`;
        entry.dataset.eventType = evt.type;

        const timeEl = document.createElement("span");
        timeEl.className = "incident-time";
        timeEl.style.fontVariantNumeric = "tabular-nums";
        timeEl.textContent = formatIsoLocalTimestamp(evt.timestamp);

        const textEl = document.createElement("span");
        textEl.className = "incident-text";
        textEl.textContent = sanitizeDisplayCopy(evt.detail);

        entry.appendChild(timeEl);
        entry.appendChild(textEl);
        frag.appendChild(entry);
      }
    }

    supervisorIncidentLog.replaceChildren(frag);
  };

  const unsubscribeTelemetry = telemetryStore.subscribe(renderTelemetry);

  const recordComplianceEvent = (
    type: ComplianceEventType,
    detail: string,
    extra?: {
      confidence?: number;
      peakTempC?: number;
      inferenceMs?: number;
      operator?: string;
      metadata?: Record<string, string | number | boolean | null>;
    },
  ) => {
    telemetryStore.record({
      type,
      zone: formatZoneDisplayName(simState.fireZone),
      detail: sanitizeDisplayCopy(detail),
      confidence:
        extra?.confidence !== undefined
          ? normalizeConfidenceRatio(extra.confidence)
          : simState.fireActive
            ? normalizeConfidenceRatio(simState.confidence)
            : undefined,
      peakTempC: extra?.peakTempC,
      inferenceMs:
        extra?.inferenceMs !== undefined ? extra.inferenceMs : simState.inferenceMs,
      operator: extra?.operator ?? currentOperatorLabel(),
      metadata: {
        zoneId: simState.zoneId,
        standoffCm: simState.standoffCm,
        sensitivity: simState.sensitivity,
        ...extra?.metadata,
      },
    });
  };

  const recordFalseAlarmRejected = (
    label: string,
    tempC: number,
    confidencePct: number,
  ) => {
    const cleanLabel = label.trim() || "Non-fire thermal decoy";
    const cleanTemp = Number.isFinite(tempC) ? Math.round(tempC) : undefined;
    const pctDisplay = (
      confidencePct > 1 ? confidencePct : confidencePct * 100
    ).toFixed(1);
    const detail =
      cleanTemp !== undefined
        ? `False alarm rejected: ${cleanLabel} (${cleanTemp}°C, ${pctDisplay}%)`
        : `False alarm rejected: ${cleanLabel} (${pctDisplay}%)`;

    recordComplianceEvent("false_alarm_rejected", detail, {
      confidence: confidencePct,
      peakTempC: cleanTemp,
      inferenceMs: simState.inferenceMs,
      operator: "Local UNO Q AI",
      metadata: {
        decoyLabel: cleanLabel,
      },
    });
  };

  const triggerFileDownload = (
    content: string,
    mimeType: string,
    filename: string,
  ) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const downloadComplianceJson = () => {
    const json = formatComplianceJSON(
      telemetryStore.getEvents(),
      telemetryStore.getSummary(),
    );
    triggerFileDownload(
      `${json}\n`,
      "application/json;charset=utf-8",
      "pyrobot-compliance-log.json",
    );
  };

  const downloadComplianceCsv = () => {
    const csv = formatComplianceCSV(telemetryStore.getEvents());
    triggerFileDownload(
      csv,
      "text/csv;charset=utf-8",
      "pyrobot-compliance-log.csv",
    );
  };

  const renderPushAlertThumb = (nowMs: number) => {
    if (!pushAlertCanvas || !pushAlertCtx) return;

    if (
      pushAlertCanvas.width !== PUSH_THUMB_BACKING_W ||
      pushAlertCanvas.height !== PUSH_THUMB_BACKING_H
    ) {
      pushAlertCanvas.width = PUSH_THUMB_BACKING_W;
      pushAlertCanvas.height = PUSH_THUMB_BACKING_H;
    }

    pushAlertCtx.setTransform(
      PUSH_THUMB_RETINA_SCALE,
      0,
      0,
      PUSH_THUMB_RETINA_SCALE,
      0,
      0,
    );
    pushAlertCtx.clearRect(0, 0, PUSH_THUMB_W, PUSH_THUMB_H);

    const reducedMotion = prefersReducedMotionQuery?.matches ?? false;
    const pulse = reducedMotion ? 0.5 : 0.5 + 0.5 * Math.sin(nowMs * 0.0055);

    const activeChapter = stageSticky?.dataset.chapter ?? "";
    const canUseLiveEye = activeChapter === "" || activeChapter === "in-action";
    const liveEye = canUseLiveEye ? (options.getLiveEyeCanvas?.() ?? null) : null;
    let drewLiveFrame = false;

    if (hasValidLiveEyeCanvas(liveEye)) {
      try {
        const srcW = liveEye.width;
        const srcH = liveEye.height;
        const srcAspect = srcW / srcH;
        const dstAspect = PUSH_THUMB_W / PUSH_THUMB_H;
        let sx = 0;
        let sy = 0;
        let sw = srcW;
        let sh = srcH;
        if (srcAspect > dstAspect) {
          sw = srcH * dstAspect;
          sx = (srcW - sw) * 0.5;
        } else if (srcAspect < dstAspect) {
          sh = srcW / dstAspect;
          sy = (srcH - sh) * 0.5;
        }

        pushAlertCtx.imageSmoothingEnabled = true;
        pushAlertCtx.imageSmoothingQuality = "high";
        pushAlertCtx.drawImage(
          liveEye,
          sx,
          sy,
          sw,
          sh,
          0,
          0,
          PUSH_THUMB_W,
          PUSH_THUMB_H,
        );

        drawThumbEdgeVignette(pushAlertCtx, PUSH_THUMB_W, PUSH_THUMB_H);
        drawCrimsonReticle(pushAlertCtx, PUSH_THUMB_W, PUSH_THUMB_H, pulse);
        drewLiveFrame = true;
      } catch {
        pushAlertCtx.clearRect(0, 0, PUSH_THUMB_W, PUSH_THUMB_H);
        drewLiveFrame = false;
      }
    }

    if (!drewLiveFrame) {
      const station = resolveThumbStation(simState.zoneId, simState.fireZone);
      drawFallbackStationThumb(pushAlertCtx, PUSH_THUMB_W, PUSH_THUMB_H, station, pulse);
    }
  };

  const isDocumentVisible = (): boolean => {
    if (typeof document === "undefined") return false;
    if (document.hidden) return false;
    if (
      typeof document.visibilityState === "string" &&
      document.visibilityState !== "visible"
    ) {
      return false;
    }
    return true;
  };

  const isPanelOpen = (): boolean => {
    if (!commandPanel || !commandPanel.isConnected) return false;
    if (
      commandPanel.hidden ||
      commandPanel.getAttribute("aria-hidden") === "true" ||
      commandPanel.hasAttribute("inert") ||
      commandPanel.style.display === "none" ||
      commandPanel.style.visibility === "hidden" ||
      Boolean(commandPanel.closest("[hidden], [aria-hidden='true'], [inert]"))
    ) {
      return false;
    }
    return (
      commandPanel.classList.contains("is-visible") ||
      commandPanel.classList.contains("is-open")
    );
  };

  const isSwitchedAwayFrom3DAction = (): boolean => {
    if (!stageSticky) return false;
    const actionMode = stageSticky.dataset.actionMode;
    return Boolean(actionMode && actionMode !== "3d");
  };

  const isPanelActiveOnScreen = (): boolean => {
    if (signal.aborted || isPageLifecycleHidden) return false;
    if (!isDocumentVisible()) {
      return false;
    }
    if (isSwitchedAwayFrom3DAction()) {
      return false;
    }
    if (!isPanelOpen()) {
      return false;
    }
    if (!isPanelIntersecting) {
      return false;
    }
    return true;
  };

  const isCommandPanelThumbVisible = (): boolean => {
    if (!pushAlertCanvas || !pushAlertCanvas.isConnected) return false;
    if (isConfigPaneActive() || Boolean(phoneConsoleBody?.hidden)) {
      return false;
    }
    if (
      pushAlertCard &&
      (pushAlertCard.hidden || pushAlertCard.getAttribute("aria-hidden") === "true")
    ) {
      return false;
    }
    if (
      pushAlertThumbWrap &&
      (pushAlertThumbWrap.hidden ||
        pushAlertThumbWrap.getAttribute("aria-hidden") === "true")
    ) {
      return false;
    }
    return isPanelActiveOnScreen();
  };

  const isMobileViewport = (): boolean =>
    typeof window !== "undefined" && window.innerWidth <= MOBILE_SHEET_BREAKPOINT_PX;

  const isMobileExpanded = (): boolean =>
    Boolean(commandPanel?.classList.contains("is-mobile-expanded"));

  const isCollapsedMobileSheet = (): boolean =>
    Boolean(commandPanel && isMobileViewport() && !isMobileExpanded());

  const syncSheetScrollContainment = () => {
    for (const innerScrollable of [
      phoneDetailsContent,
      supervisorTools,
      cmdMessages,
      supervisorIncidentLog,
    ]) {
      if (innerScrollable && !innerScrollable.hasAttribute("data-lenis-prevent")) {
        innerScrollable.setAttribute("data-lenis-prevent", "");
      }
    }

    const mobile = isMobileViewport();
    const expanded = isMobileExpanded();
    const needsPanelPrevent = mobile
      ? expanded
      : detailsOpen || isConfigPaneActive();

    if (commandPanel) {
      if (needsPanelPrevent) {
        if (!commandPanel.hasAttribute("data-lenis-prevent")) {
          commandPanel.setAttribute("data-lenis-prevent", "");
        }
      } else if (commandPanel.hasAttribute("data-lenis-prevent")) {
        commandPanel.removeAttribute("data-lenis-prevent");
      }

      if (mobile && !expanded) {
        if (commandPanel.style.touchAction !== "pan-y") {
          commandPanel.style.touchAction = "pan-y";
        }
      } else if (commandPanel.style.touchAction) {
        commandPanel.style.touchAction = "";
      }
    }

    if (btnMobileSheetToggle) {
      if (!btnMobileSheetToggle.hasAttribute("aria-controls") && commandPanel?.id) {
        btnMobileSheetToggle.setAttribute("aria-controls", commandPanel.id);
      }
      const nextAriaExpanded = expanded ? "true" : "false";
      if (btnMobileSheetToggle.getAttribute("aria-expanded") !== nextAriaExpanded) {
        btnMobileSheetToggle.setAttribute("aria-expanded", nextAriaExpanded);
      }
      const nextAriaLabel = expanded
        ? `${MOBILE_SHEET_COLLAPSE_LABEL}, phone console`
        : `${MOBILE_SHEET_EXPAND_LABEL}, phone console`;
      if (btnMobileSheetToggle.getAttribute("aria-label") !== nextAriaLabel) {
        btnMobileSheetToggle.setAttribute("aria-label", nextAriaLabel);
      }
      btnMobileSheetToggle.classList.toggle("is-expanded", expanded);
    }

    if (mobileSheetLabel && !isSheetDraggingActive) {
      const restingLabel = expanded
        ? MOBILE_SHEET_COLLAPSE_LABEL
        : MOBILE_SHEET_EXPAND_LABEL;
      if (mobileSheetLabel.textContent !== restingLabel) {
        mobileSheetLabel.textContent = restingLabel;
      }
    }

    if (mobile && !expanded) {
      const active = document.activeElement;
      const focusInsideCollapsedChrome =
        active instanceof HTMLElement &&
        Boolean(
          (phoneDetailsEl && phoneDetailsEl.contains(active)) ||
            (phoneDetailsContent && phoneDetailsContent.contains(active)) ||
            (supTabsWrap && supTabsWrap.contains(active)),
        );
      if (focusInsideCollapsedChrome) {
        if (isPanelOpen() && btnMobileSheetToggle && !btnMobileSheetToggle.hidden) {
          btnMobileSheetToggle.focus({ preventScroll: true });
        } else {
          active.blur();
        }
      }
    }

    if (phoneConsoleBody) {
      if (mobile && !expanded) {
        phoneConsoleBody.style.overscrollBehavior = "auto";
        phoneConsoleBody.style.overscrollBehaviorY = "auto";
        phoneConsoleBody.style.touchAction = "pan-y";
      } else {
        phoneConsoleBody.style.overscrollBehavior = "contain";
        phoneConsoleBody.style.overscrollBehaviorY = "contain";
        phoneConsoleBody.style.touchAction = "";
      }
    }
  };

  const clearSheetSettleTimer = () => {
    if (sheetSettleTimerId !== null) {
      window.clearTimeout(sheetSettleTimerId);
      sheetSettleTimerId = null;
    }
  };

  const finishSheetSettle = () => {
    clearSheetSettleTimer();
    isSheetSettlingActive = false;
    if (!commandPanel) return;
    commandPanel.classList.remove("is-sheet-settling", "no-transition");
    commandPanel.style.removeProperty("--sheet-drag-progress");
    if (commandPanel.style.transition) {
      commandPanel.style.transition = "";
    }
    if (commandPanel.style.transform) {
      commandPanel.style.transform = "";
    }
  };

  const clearSheetDragOffset = (animateSnapBack = false) => {
    isSheetDraggingActive = false;
    if (!commandPanel) return;
    delete commandPanel.dataset.sheetCommit;
    commandPanel.style.removeProperty("--sheet-drag-progress");
    const hadTransform = Boolean(commandPanel.style.transform);
    const hadDragging =
      commandPanel.classList.contains("is-sheet-dragging") ||
      commandPanel.classList.contains("is-sheet-settling") ||
      commandPanel.classList.contains("no-transition");
    if (!hadTransform && !hadDragging && !commandPanel.style.transition) return;

    clearSheetSettleTimer();
    commandPanel.classList.remove("is-sheet-dragging", "no-transition");
    if (animateSnapBack && hadTransform && !prefersReducedMotionQuery?.matches) {
      isSheetSettlingActive = true;
      commandPanel.classList.add("is-sheet-settling");
      commandPanel.style.transition = "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)";
      // Commit transition re-enable before clearing inline transform so drags glide smoothly to rest.
      void commandPanel.offsetHeight;
      commandPanel.style.transform = "translate3d(0, 0, 0)";
      sheetSettleTimerId = window.setTimeout(() => {
        sheetSettleTimerId = null;
        finishSheetSettle();
      }, 220 + MOBILE_SHEET_SETTLE_FALLBACK_PAD_MS);
    } else {
      isSheetSettlingActive = false;
      commandPanel.classList.remove("is-sheet-settling");
      commandPanel.style.transition = "";
      commandPanel.style.transform = "";
    }
    syncSheetScrollContainment();
  };

  const animateSheetFlipTransition = (
    beforeTop: number,
    releaseVelocityPxMs = 0,
  ) => {
    isSheetDraggingActive = false;
    if (!commandPanel) return;
    delete commandPanel.dataset.sheetCommit;
    clearSheetSettleTimer();

    if (
      prefersReducedMotionQuery?.matches ||
      !isMobileViewport() ||
      window.innerHeight <= MOBILE_SHEET_COMPACT_LANDSCAPE_MAX_H ||
      !isPanelOpen()
    ) {
      finishSheetSettle();
      syncSheetScrollContainment();
      return;
    }

    // Measure natural resting position in the target state without inline transform.
    commandPanel.classList.remove("is-sheet-dragging");
    commandPanel.classList.add("is-sheet-settling", "no-transition");
    commandPanel.style.transition = "";
    commandPanel.style.transform = "";
    const afterTop = commandPanel.getBoundingClientRect().top;
    const deltaY = beforeTop - afterTop;

    if (!Number.isFinite(deltaY) || Math.abs(deltaY) < 2) {
      finishSheetSettle();
      syncSheetScrollContainment();
      return;
    }

    const clampedDeltaY = clamp(deltaY, -380, 420);
    const speedBoost = Math.min(Math.abs(releaseVelocityPxMs), 1.4) * 85;
    const durationMs = clamp(
      Math.round(300 - speedBoost),
      MOBILE_SHEET_SETTLE_MIN_MS,
      MOBILE_SHEET_SETTLE_MAX_MS,
    );

    isSheetSettlingActive = true;
    commandPanel.style.transform = `translate3d(0, ${clampedDeltaY.toFixed(1)}px, 0)`;
    void commandPanel.offsetHeight;
    commandPanel.style.transition = `transform ${durationMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
    commandPanel.classList.remove("no-transition");
    commandPanel.style.transform = "translate3d(0, 0, 0)";

    sheetSettleTimerId = window.setTimeout(() => {
      sheetSettleTimerId = null;
      finishSheetSettle();
      syncSheetScrollContainment();
    }, durationMs + MOBILE_SHEET_SETTLE_FALLBACK_PAD_MS);
  };

  const stopClockTimer = () => {
    if (clockTimeoutId !== null) {
      window.clearTimeout(clockTimeoutId);
      clockTimeoutId = null;
    }
  };

  const getEffectiveFireConfidence = (): number => {
    if (!simState.fireActive) return 0;
    if (liveConfidenceOverride !== null && simState.status !== "deploying") {
      return liveConfidenceOverride;
    }
    return simState.confidence;
  };

  const getDisplayFireConfidencePct = (): number => {
    if (
      liveConfidenceOverride !== null &&
      liveConfidenceOverride > AUTO_DEPLOY_CONFIDENCE_THRESHOLD
    ) {
      return Math.round(liveConfidenceOverride);
    }
    if (
      scrollChoreographyPhase === "fire" ||
      simState.confidence === DEFAULT_FIRE_ALERT_CONFIDENCE
    ) {
      return DEFAULT_FIRE_ALERT_CONFIDENCE;
    }
    if (simState.confidence > AUTO_DEPLOY_CONFIDENCE_THRESHOLD) {
      return DEFAULT_FIRE_ALERT_CONFIDENCE;
    }
    return Math.round(clamp(simState.confidence, 0, 100));
  };

  const isScrollDrivenDeploy = (): boolean =>
    scrollChoreographyPhase === "deploying" && !manualDeployInFlight;

  const getEffectiveChoreographyPhase = (): ScrollChoreographyPhase | null => {
    if (simState.manualStop || simState.status === "estopped") return null;
    if (simState.status === "deploying") return "deploying";
    if (scrollChoreographyPhase !== null) return scrollChoreographyPhase;
    if (!simState.blanketLoaded || simState.status === "extinguished") return "smothered";
    if (simState.fireActive && simState.blanketLoaded) return "fire";
    return null;
  };

  // Minute-aligned one-shot clock updater (zero setInterval): runs strictly while panel is open and tab is visible.
  const syncClockTimer = () => {
    if (phoneClock && isPanelActiveOnScreen()) {
      const now = new Date();
      updateClock(now);
      if (clockTimeoutId === null) {
        const msIntoMinute = now.getSeconds() * 1000 + now.getMilliseconds();
        const delayMs = Math.max(
          CLOCK_MIN_DELAY_MS,
          CLOCK_MINUTE_MS - msIntoMinute + CLOCK_TICK_PADDING_MS,
        );
        clockTimeoutId = window.setTimeout(() => {
          clockTimeoutId = null;
          if (!isPanelActiveOnScreen()) return;
          syncClockTimer();
        }, delayMs);
      }
    } else {
      stopClockTimer();
    }
  };

  const stopThumbLoop = () => {
    if (thumbRafId !== null) {
      window.cancelAnimationFrame(thumbRafId);
      thumbRafId = null;
    }
    if (thumbTimerId !== null) {
      window.clearTimeout(thumbTimerId);
      thumbTimerId = null;
    }
    thumbScheduledIntervalMs = 0;
  };

  const getDesiredThumbIntervalMs = (): number =>
    isCollapsedMobileSheet()
      ? PUSH_THUMB_COLLAPSED_INTERVAL_MS
      : PUSH_THUMB_INTERVAL_MS;

  const startThumbLoop = () => {
    if (
      !pushAlertCanvas ||
      !pushAlertCtx ||
      !alertCardVisible ||
      !isCommandPanelThumbVisible()
    ) {
      stopThumbLoop();
      return;
    }

    // Under prefers-reduced-motion, paint a single static frame rather than spinning a timer/rAF.
    if (prefersReducedMotionQuery?.matches) {
      stopThumbLoop();
      lastThumbDrawMs = performance.now();
      renderPushAlertThumb(lastThumbDrawMs);
      return;
    }

    const desiredIntervalMs = getDesiredThumbIntervalMs();
    if (
      (thumbTimerId !== null || thumbRafId !== null) &&
      thumbScheduledIntervalMs === desiredIntervalMs
    ) {
      return;
    }
    if (thumbTimerId !== null || thumbRafId !== null) {
      stopThumbLoop();
    }

    const scheduleNextThumbPaint = () => {
      if (
        !alertCardVisible ||
        !isCommandPanelThumbVisible() ||
        prefersReducedMotionQuery?.matches
      ) {
        stopThumbLoop();
        return;
      }
      const intervalMs = getDesiredThumbIntervalMs();
      thumbScheduledIntervalMs = intervalMs;
      thumbTimerId = window.setTimeout(() => {
        thumbTimerId = null;
        if (!alertCardVisible || !isCommandPanelThumbVisible()) {
          thumbScheduledIntervalMs = 0;
          return;
        }
        // If PyroBotExperience already pushed a fresh robot-eye frame via refreshAlertThumb(), skip redundant rAF paint.
        if (performance.now() - lastThumbDrawMs < intervalMs * PUSH_THUMB_LIVE_SKIP_RATIO) {
          scheduleNextThumbPaint();
          return;
        }
        thumbRafId = window.requestAnimationFrame((nowMs: number) => {
          thumbRafId = null;
          if (!alertCardVisible || !isCommandPanelThumbVisible()) {
            thumbScheduledIntervalMs = 0;
            return;
          }
          lastThumbDrawMs = nowMs;
          renderPushAlertThumb(nowMs);
          if (!prefersReducedMotionQuery?.matches) {
            scheduleNextThumbPaint();
          } else {
            thumbScheduledIntervalMs = 0;
          }
        });
      }, intervalMs);
    };

    scheduleNextThumbPaint();
  };

  const syncActivityLoops = () => {
    // Reconcile intersection immediately when the panel opens without waiting for an async IO tick.
    if (commandPanel && isPanelOpen() && !isPanelIntersecting) {
      const rect = commandPanel.getBoundingClientRect();
      if (
        rect.width > 0 &&
        rect.height > 0 &&
        rect.bottom > 0 &&
        rect.top < window.innerHeight &&
        rect.right > 0 &&
        rect.left < window.innerWidth
      ) {
        isPanelIntersecting = true;
      }
    }

    syncSheetScrollContainment();
    syncScrubberUI();
    syncClockTimer();

    if (
      !isMobileViewport() ||
      window.innerHeight <= MOBILE_SHEET_COMPACT_LANDSCAPE_MAX_H ||
      !isPanelOpen()
    ) {
      activeSheetGestureReset?.();
      clearSheetDragOffset(false);
      if (!isPanelOpen() && mobileSheetDragSuppressTimerId !== null) {
        window.clearTimeout(mobileSheetDragSuppressTimerId);
        mobileSheetDragSuppressTimerId = null;
        suppressSheetToggleClick = false;
      }
    }

    const activeOnScreen = isPanelActiveOnScreen();

    if (!activeOnScreen) {
      stopThumbLoop();
      stopDeployProgressLoop();
      stopStandaloneCoolingLoop();
      const canResumeAfterVisibility =
        isPanelOpen() && !isSwitchedAwayFrom3DAction();
      if (replayActive) {
        if (replayRafId !== null) {
          window.cancelAnimationFrame(replayRafId);
          replayRafId = null;
        }
        replayActive = false;
        // Auto-resume replay only after tab-hide/scroll-away while the console stays open in 3D Action.
        replayPausedByVisibility = canResumeAfterVisibility;
        if (btnReplayDeploy) {
          btnReplayDeploy.classList.remove("is-active");
          btnReplayDeploy.setAttribute("aria-pressed", "false");
          btnReplayDeploy.textContent = defaultReplayBtnLabel;
          btnReplayDeploy.setAttribute("aria-label", "Replay blanket deployment");
        }
      } else if (!canResumeAfterVisibility) {
        replayPausedByVisibility = false;
      }
      return;
    }

    if (alertCardVisible && isCommandPanelThumbVisible()) {
      if (prefersReducedMotionQuery?.matches) {
        stopThumbLoop();
        lastThumbDrawMs = performance.now();
        renderPushAlertThumb(lastThumbDrawMs);
      } else {
        const desiredIntervalMs = getDesiredThumbIntervalMs();
        const needsRestart =
          (thumbTimerId === null && thumbRafId === null) ||
          thumbScheduledIntervalMs !== desiredIntervalMs;
        if (needsRestart) {
          stopThumbLoop();
          lastThumbDrawMs = performance.now();
          renderPushAlertThumb(lastThumbDrawMs);
          startThumbLoop();
        }
      }
    } else {
      stopThumbLoop();
    }

    if (
      simState.status === "deploying" &&
      !simState.manualStop &&
      !isConfigPaneActive()
    ) {
      renderDeployProgress(deployAnimProgress);
      if (!isScrollDrivenDeploy() && deployAnimProgress < 0.98) {
        startDeployProgressLoop(false);
      } else {
        stopDeployProgressLoop();
      }
    } else {
      stopDeployProgressLoop();
    }

    if (replayPausedByVisibility) {
      replayPausedByVisibility = false;
      if (scrubberAvailable && !isConfigPaneActive() && !simState.manualStop) {
        startReplayAnimation();
      } else {
        stopReplayAnimation();
      }
    }

    if (
      simState.status === "extinguished" &&
      !simState.manualStop &&
      !isConfigPaneActive() &&
      !replayActive &&
      (!scrubberAvailable || currentScrubPct >= 99) &&
      (coolingMonotonicTempC ?? livePanTempC ?? EXTINGUISHED_RESIDUAL_TEMP_C) >
        EXTINGUISHED_RESIDUAL_TEMP_C + 0.45
    ) {
      if (coolingRafId === null && coolingGraceTimerId === null) {
        scheduleStandaloneCoolingFallback();
      }
    } else if (simState.status !== "extinguished" || simState.manualStop) {
      stopStandaloneCoolingLoop();
    }
  };

  const refreshAlertThumb = () => {
    if (!alertCardVisible || !isCommandPanelThumbVisible()) return;
    const nowMs = performance.now();
    lastThumbDrawMs = nowMs;
    renderPushAlertThumb(nowMs);
  };

  const stopReplayAnimation = () => {
    if (replayRafId !== null) {
      window.cancelAnimationFrame(replayRafId);
      replayRafId = null;
    }
    replayActive = false;
    replayPausedByVisibility = false;
    if (btnReplayDeploy) {
      btnReplayDeploy.classList.remove("is-active");
      btnReplayDeploy.setAttribute("aria-pressed", "false");
      btnReplayDeploy.textContent = defaultReplayBtnLabel;
      btnReplayDeploy.setAttribute("aria-label", "Replay blanket deployment");
    }
  };

  const syncMessagesScrollState = () => {
    if (!cmdMessages) return;
    if (!detailsOpen || isConfigPaneActive() || !isPanelOpen()) {
      if (cmdMessages.classList.contains("is-scrolled")) {
        cmdMessages.classList.remove("is-scrolled");
      }
      return;
    }
    cmdMessages.classList.toggle("is-scrolled", cmdMessages.scrollTop > 4);
  };

  const setLiveConfidence = (pct: number) => {
    if (!Number.isFinite(pct)) return;
    const clamped = clamp(pct, 0, 100);
    const prevAbove =
      simState.fireActive &&
      getEffectiveFireConfidence() > AUTO_DEPLOY_CONFIDENCE_THRESHOLD;
    liveConfidenceOverride = clamped;
    if (simState.status === "deploying") {
      externalLiveConfidenceDriven = true;
    } else if (
      simState.fireActive &&
      !simState.manualStop &&
      simState.status !== "extinguished"
    ) {
      simState = {
        ...simState,
        confidence: Number(clamped.toFixed(1)),
      };
    }
    if (cmdConfidence) {
      cmdConfidence.textContent = `${clamped.toFixed(1)}%`;
    }
    if (
      simState.fireActive &&
      !simState.manualStop &&
      simState.status !== "deploying" &&
      simState.status !== "extinguished"
    ) {
      const nextAbove = clamped > AUTO_DEPLOY_CONFIDENCE_THRESHOLD;
      if (nextAbove !== prevAbove) {
        const pres = getStatusPresentation(simState, alertDismissed);
        applyToneClass(cmdStatusDot, pres.tone, simState.status);
        applyToneClass(statusPill, pres.tone, simState.status);
        applyToneClass(cmdStatusText, pres.tone, simState.status);
        if (cmdStatusText) cmdStatusText.textContent = pres.text;
        syncPushAlertCard();
      } else if (pushAlertSub && !cmdConfidence) {
        const activePhase = getEffectiveChoreographyPhase();
        if (activePhase === "fire") {
          pushAlertSub.textContent = `Fire confidence ${getDisplayFireConfidencePct()}%, >20% threshold reached — AEGIS-DRAG passive blanket ready`;
        } else if (activePhase !== "approach") {
          pushAlertSub.textContent =
            nextAbove && simState.blanketLoaded
              ? `Fire confidence ${Math.round(clamped)}%, >20% threshold reached — AEGIS-DRAG passive blanket ready`
              : `${clamped.toFixed(1)}% confidence — threshold >20% for AEGIS-DRAG passive blanket`;
        }
      }
    }
  };

  const renderPanTempPill = (tempC: number, extinguished: boolean) => {
    if (!Number.isFinite(tempC)) return;
    if (!phoneOpsTemp || !phoneOpsTemp.isConnected) {
      phoneOpsTemp = getEl<HTMLElement>("phone-ops-temp");
    }
    if (!phoneOpsTemp) return;

    const rounded = Math.round(clamp(tempC, 0, 999));
    const isCooling = extinguished && rounded > COOLING_SETTLED_THRESHOLD_C;
    const nextText = isCooling ? `Pan\u00a0${rounded}°C\u00a0↓` : `Pan\u00a0${rounded}°C`;
    const nextTone: StatusTone = extinguished
      ? isCooling
        ? "is-deploy"
        : "is-ok"
      : rounded >= 200
        ? "is-alert"
        : rounded >= STEAM_PLUME_PAN_TEMP_C - 15
          ? "is-deploy"
          : "is-ok";

    const nextKey = `${nextText}|${extinguished ? 1 : 0}|${isCooling ? 1 : 0}`;
    if (lastRenderedPanTempText !== nextKey || phoneOpsTemp.textContent !== nextText) {
      phoneOpsTemp.textContent = nextText;
      phoneOpsTemp.dataset.tempC = String(rounded);
      phoneOpsTemp.dataset.extinguished = extinguished ? "true" : "false";
      phoneOpsTemp.dataset.cooling = isCooling ? "true" : "false";
      lastRenderedPanTempText = nextKey;
    }
    if (lastRenderedPanTempTone !== nextTone || !phoneOpsTemp.classList.contains(nextTone)) {
      for (const toneClass of STATUS_TONES) {
        phoneOpsTemp.classList.remove(toneClass);
      }
      phoneOpsTemp.classList.add(nextTone);
      lastRenderedPanTempTone = nextTone;
    }
  };

  const renderBlanketOpsChip = (
    blanketStatus: string,
    statusKey: RobotSimState["status"],
  ) => {
    const normalized = blanketStatus.trim() || OPS_BLANKET_READY;
    if (cmdBlanketState) {
      if (cmdBlanketState.textContent !== normalized) {
        cmdBlanketState.textContent = normalized;
      }
    } else if (phoneOpsBlanketChip) {
      const fullText = `Blanket: ${normalized}`;
      if (phoneOpsBlanketChip.textContent !== fullText) {
        phoneOpsBlanketChip.textContent = fullText;
      }
    }
    if (phoneOpsBlanketChip) {
      const stateSlug =
        normalized === OPS_BLANKET_ESTOP
          ? "estop"
          : normalized === OPS_BLANKET_DEPLOYING
            ? "deploying"
            : normalized === OPS_BLANKET_DEPLOYED
              ? "deployed"
              : "ready";
      phoneOpsBlanketChip.dataset.blanketState = stateSlug;
      phoneOpsBlanketChip.dataset.status = statusKey;
      for (const toneClass of STATUS_TONES) {
        phoneOpsBlanketChip.classList.remove(toneClass);
      }
      if (normalized === OPS_BLANKET_DEPLOYING) {
        phoneOpsBlanketChip.classList.add("is-deploy");
      } else if (normalized === OPS_BLANKET_DEPLOYED) {
        phoneOpsBlanketChip.classList.add("is-ok");
      } else if (normalized === OPS_BLANKET_ESTOP) {
        phoneOpsBlanketChip.classList.add("is-stop");
      }
    }
  };

  const updateDeployCoolingSub = (tempC: number, progress = deployAnimProgress) => {
    if (!deployCoolingSub) return;
    const rounded = Math.round(clamp(tempC, 0, 999));
    const p = clamp(progress, 0, 1);
    if (isMinimalDemoMode) {
      const pct = Math.round(p * 100);
      deployCoolingSub.textContent =
        p >= 0.72
          ? `AEGIS-DRAG pass ${pct}% — passive fiberglass blanket sealing pan`
          : `4WD tank-pivot pursuit (${pct}%) — passive AEGIS-DRAG blanket gliding in`;
      deployCoolingSub.classList.toggle("is-cooling", p >= 0.72);
      return;
    }
    const isCooling = rounded < ACTIVE_FIRE_PAN_TEMP_C - 2;
    if (isCooling) {
      deployCoolingSub.textContent = `Pan cooling from ${ACTIVE_FIRE_PAN_TEMP_C}°C to ${rounded}°C under pre-spread dry fiberglass`;
    } else if (p < 0.32) {
      deployCoolingSub.textContent = `Pan peak ${ACTIVE_FIRE_PAN_TEMP_C}°C, approaching to ${Math.round(simState.standoffCm)}\u00a0cm standoff`;
    } else if (p < 0.52) {
      deployCoolingSub.textContent = `Pan peak ${ACTIVE_FIRE_PAN_TEMP_C}°C, dragging passive AEGIS-DRAG pre-spread blanket`;
    } else {
      deployCoolingSub.textContent = `Pan peak ${ACTIVE_FIRE_PAN_TEMP_C}°C, sealing under pre-spread dry fiberglass`;
    }
    deployCoolingSub.classList.toggle("is-cooling", isCooling && rounded > COOLING_SETTLED_THRESHOLD_C);
  };

  const hideDeployedCoolingChrome = () => {
    if (phoneStateBanner) {
      phoneStateBanner.classList.remove("is-deployed-cooling");
      delete phoneStateBanner.dataset.panTempC;
      delete phoneStateBanner.dataset.coolingProgress;
      phoneStateBanner.setAttribute("aria-live", "polite");
    }
    if (phoneCoolingTemp) {
      phoneCoolingTemp.hidden = true;
      phoneCoolingTemp.setAttribute("aria-hidden", "true");
      phoneCoolingTemp.classList.remove("is-cooling", "is-hot");
    }
    if (phoneCoolingSub) {
      phoneCoolingSub.hidden = true;
      phoneCoolingSub.setAttribute("aria-hidden", "true");
    }
    if (phoneCoolingTrack) {
      phoneCoolingTrack.hidden = true;
      phoneCoolingTrack.setAttribute("aria-hidden", "true");
    }
    if (phoneCoolingFill) {
      phoneCoolingFill.classList.remove("is-cooling", "is-hot");
    }
  };

  const renderDeployedCoolingCard = (tempC: number, scrubPct: number) => {
    if (!phoneStateBanner || simState.manualStop || simState.status !== "extinguished") return;
    if (isConfigPaneActive()) return;

    const clampedPct = clamp(Math.round(scrubPct), 0, 100);
    const rounded = Math.round(clamp(tempC, 0, 999));
    const tempSpan = Math.max(1, ACTIVE_FIRE_PAN_TEMP_C - EXTINGUISHED_RESIDUAL_TEMP_C);
    const coolingFraction = clamp((ACTIVE_FIRE_PAN_TEMP_C - rounded) / tempSpan, 0, 1);
    const isScrubbedBack = scrubberAvailable && clampedPct < 99;
    const isAtPeakTemp = rounded >= ACTIVE_FIRE_PAN_TEMP_C - 2;
    const isHotPreSmother = isScrubbedBack && isAtPeakTemp;
    const isActivelyCooling = !isHotPreSmother && rounded > COOLING_SETTLED_THRESHOLD_C;

    const heading =
      isScrubbedBack && clampedPct < 35
        ? "Fire detected"
        : isScrubbedBack && clampedPct < 70
          ? DEPLOYING_LABEL
          : BLANKET_DEPLOYED_LABEL;
    const tone: StatusTone = isHotPreSmother
      ? "is-alert"
      : isActivelyCooling
        ? "is-deploy"
        : "is-ok";
    const statusKey: RobotSimState["status"] =
      isScrubbedBack && clampedPct < 35
        ? "fire_detected"
        : isScrubbedBack && clampedPct < 70
          ? "deploying"
          : "extinguished";

    phoneStateBanner.classList.add("is-deployed-cooling");
    phoneStateBanner.dataset.panTempC = String(rounded);
    phoneStateBanner.dataset.coolingProgress = coolingFraction.toFixed(3);
    phoneStateBanner.setAttribute(
      "aria-live",
      replayActive || isScrubbedBack ? "off" : "polite",
    );
    applyToneClass(phoneStateBanner, tone, statusKey);

    if (phoneStateBannerText) {
      phoneStateBannerText.textContent = heading;
    }

    if (phoneCoolingTemp) {
      phoneCoolingTemp.hidden = false;
      phoneCoolingTemp.setAttribute("aria-hidden", "false");
      phoneCoolingTemp.textContent = isActivelyCooling ? `${rounded}°C\u00a0↓` : `${rounded}°C`;
      phoneCoolingTemp.classList.toggle("is-hot", isHotPreSmother);
      phoneCoolingTemp.classList.toggle("is-cooling", isActivelyCooling);
    }

    if (phoneCoolingSub) {
      phoneCoolingSub.hidden = false;
      phoneCoolingSub.setAttribute("aria-hidden", "false");
      if (isHotPreSmother) {
        phoneCoolingSub.textContent =
          clampedPct < 35
            ? `Pan peak ${ACTIVE_FIRE_PAN_TEMP_C}°C, staged for dry smother`
            : clampedPct < 54
              ? `Pan peak ${ACTIVE_FIRE_PAN_TEMP_C}°C, dragging passive AEGIS-DRAG pre-spread blanket`
              : `Pan peak ${ACTIVE_FIRE_PAN_TEMP_C}°C, sealing under pre-spread dry fiberglass`;
      } else if (isAtPeakTemp) {
        phoneCoolingSub.textContent = `Pan peak ${ACTIVE_FIRE_PAN_TEMP_C}°C, sealing under pre-spread dry fiberglass`;
      } else if (isActivelyCooling) {
        phoneCoolingSub.textContent = `Pan cooling from ${ACTIVE_FIRE_PAN_TEMP_C}°C to ${rounded}°C under pre-spread dry fiberglass`;
      } else {
        phoneCoolingSub.textContent = `Pan cooled from ${ACTIVE_FIRE_PAN_TEMP_C}°C to ${rounded}°C under pre-spread dry fiberglass`;
      }
    }

    if (phoneCoolingTrack && phoneCoolingFill) {
      phoneCoolingTrack.hidden = false;
      phoneCoolingTrack.setAttribute("aria-hidden", "false");
      const barScale = isHotPreSmother ? 0.04 : Math.max(0.04, coolingFraction);
      phoneCoolingFill.style.transform = `scaleX(${barScale.toFixed(4)})`;
      phoneCoolingFill.classList.toggle("is-hot", isHotPreSmother);
      phoneCoolingFill.classList.toggle("is-cooling", isActivelyCooling);
    }
  };

  const stopStandaloneCoolingLoop = () => {
    if (coolingGraceTimerId !== null) {
      window.clearTimeout(coolingGraceTimerId);
      coolingGraceTimerId = null;
    }
    if (coolingRafId !== null) {
      window.cancelAnimationFrame(coolingRafId);
      coolingRafId = null;
    }
    coolingLastTickMs = 0;
  };

  const startStandaloneCoolingLoop = () => {
    if (
      coolingRafId !== null ||
      simState.status !== "extinguished" ||
      simState.manualStop ||
      isApplyingScrub ||
      replayActive ||
      (scrubberAvailable && currentScrubPct < 99) ||
      !isPanelActiveOnScreen()
    ) {
      return;
    }

    const currentTemp =
      coolingMonotonicTempC ?? livePanTempC ?? EXTINGUISHED_RESIDUAL_TEMP_C;
    if (currentTemp <= EXTINGUISHED_RESIDUAL_TEMP_C + 0.45) {
      coolingMonotonicTempC = EXTINGUISHED_RESIDUAL_TEMP_C;
      livePanTempC = EXTINGUISHED_RESIDUAL_TEMP_C;
      livePanTempExtinguished = true;
      renderPanTempPill(EXTINGUISHED_RESIDUAL_TEMP_C, true);
      renderDeployedCoolingCard(EXTINGUISHED_RESIDUAL_TEMP_C, 100);
      return;
    }

    if (prefersReducedMotionQuery?.matches) {
      coolingMonotonicTempC = EXTINGUISHED_RESIDUAL_TEMP_C;
      livePanTempC = EXTINGUISHED_RESIDUAL_TEMP_C;
      livePanTempExtinguished = true;
      renderPanTempPill(EXTINGUISHED_RESIDUAL_TEMP_C, true);
      renderDeployedCoolingCard(EXTINGUISHED_RESIDUAL_TEMP_C, 100);
      return;
    }

    coolingLastTickMs = performance.now();

    const stepCooling = (nowMs: number) => {
      coolingRafId = null;
      if (
        simState.status !== "extinguished" ||
        simState.manualStop ||
        isApplyingScrub ||
        replayActive ||
        (scrubberAvailable && currentScrubPct < 99) ||
        !isPanelActiveOnScreen()
      ) {
        return;
      }

      const dtSec = Math.min(0.05, Math.max(0, (nowMs - coolingLastTickMs) / 1000));
      coolingLastTickMs = nowMs;
      const base = coolingMonotonicTempC ?? livePanTempC ?? ACTIVE_FIRE_PAN_TEMP_C;
      const decay = Math.exp(-dtSec / POST_DEPLOY_COOLING_TAU_SEC);
      let nextTemp =
        EXTINGUISHED_RESIDUAL_TEMP_C +
        (base - EXTINGUISHED_RESIDUAL_TEMP_C) * decay;
      nextTemp = Math.min(base, nextTemp);

      if (nextTemp <= EXTINGUISHED_RESIDUAL_TEMP_C + 0.45) {
        nextTemp = EXTINGUISHED_RESIDUAL_TEMP_C;
      }

      coolingMonotonicTempC = nextTemp;
      livePanTempC = nextTemp;
      livePanTempExtinguished = true;
      renderPanTempPill(nextTemp, true);
      renderDeployedCoolingCard(nextTemp, 100);

      if (nextTemp > EXTINGUISHED_RESIDUAL_TEMP_C) {
        coolingRafId = window.requestAnimationFrame(stepCooling);
      }
    };

    coolingRafId = window.requestAnimationFrame(stepCooling);
  };

  const scheduleStandaloneCoolingFallback = () => {
    stopStandaloneCoolingLoop();
    if (
      simState.status !== "extinguished" ||
      simState.manualStop ||
      !isPanelActiveOnScreen()
    ) {
      return;
    }
    if (prefersReducedMotionQuery?.matches) {
      coolingMonotonicTempC = EXTINGUISHED_RESIDUAL_TEMP_C;
      livePanTempC = EXTINGUISHED_RESIDUAL_TEMP_C;
      livePanTempExtinguished = true;
      renderPanTempPill(EXTINGUISHED_RESIDUAL_TEMP_C, true);
      renderDeployedCoolingCard(EXTINGUISHED_RESIDUAL_TEMP_C, 100);
      return;
    }
    // Wait briefly for main.ts's synchronized gsap.ticker cooling; only spin standalone rAF if silent.
    coolingGraceTimerId = window.setTimeout(() => {
      coolingGraceTimerId = null;
      if (signal.aborted) return;
      startStandaloneCoolingLoop();
    }, POST_DEPLOY_EXTERNAL_GRACE_MS);
  };

  const setLivePanTempC = (tempC: number, extinguished: boolean) => {
    if (!Number.isFinite(tempC)) return;
    const isExtinguished = Boolean(extinguished);
    const clampedInput = clamp(tempC, 0, 999);
    const isUnextinguishedActiveFire =
      simState.fireActive &&
      !isExtinguished &&
      simState.status !== "deploying" &&
      simState.status !== "extinguished";

    if (isUnextinguishedActiveFire) {
      stopStandaloneCoolingLoop();
      livePanTempC = ACTIVE_FIRE_PAN_TEMP_C;
      livePanTempExtinguished = false;
      renderPanTempPill(livePanTempC, false);
      return;
    }

    if (simState.status === "deploying" && !simState.manualStop) {
      if (clampedInput < ACTIVE_FIRE_PAN_TEMP_C - 1 || isExtinguished) {
        externalLivePanTempDriven = true;
      }
      const ceiling = coolingMonotonicTempC ?? ACTIVE_FIRE_PAN_TEMP_C;
      const monotonicTemp = clamp(clampedInput, EXTINGUISHED_RESIDUAL_TEMP_C, ceiling);
      coolingMonotonicTempC = monotonicTemp;
      livePanTempC = monotonicTemp;
      livePanTempExtinguished = isExtinguished || monotonicTemp <= COOLING_SETTLED_THRESHOLD_C;
      renderPanTempPill(livePanTempC, livePanTempExtinguished);
      updateDeployCoolingSub(livePanTempC, deployAnimProgress);
      return;
    }

    if (simState.status === "extinguished" && !simState.manualStop) {
      // External cooling feed takes authority over standalone fallback so there is never a duplicate rAF.
      stopStandaloneCoolingLoop();
      const scrubDriven =
        isApplyingScrub ||
        replayActive ||
        (scrubberAvailable && currentScrubPct < 99);
      if (scrubDriven) {
        awaitingPostDeploySync = false;
        livePanTempC = clampedInput;
        livePanTempExtinguished = isExtinguished;
        if (currentScrubPct >= 99) {
          coolingMonotonicTempC = clampedInput;
        }
        renderPanTempPill(livePanTempC, livePanTempExtinguished);
        renderDeployedCoolingCard(livePanTempC, currentScrubPct);
      } else {
        const coolingFloor = isExtinguished
          ? EXTINGUISHED_RESIDUAL_TEMP_C
          : AMBIENT_PAN_TEMP_C;
        const ceiling = awaitingPostDeploySync
          ? ACTIVE_FIRE_PAN_TEMP_C
          : (coolingMonotonicTempC ?? ACTIVE_FIRE_PAN_TEMP_C);
        awaitingPostDeploySync = false;
        const monotonicTemp = clamp(clampedInput, coolingFloor, ceiling);
        coolingMonotonicTempC = monotonicTemp;
        livePanTempC = monotonicTemp;
        livePanTempExtinguished = true;
        renderPanTempPill(livePanTempC, true);
        renderDeployedCoolingCard(livePanTempC, 100);
      }
      return;
    }

    livePanTempC = clampedInput;
    livePanTempExtinguished = isExtinguished;
    renderPanTempPill(livePanTempC, livePanTempExtinguished);
  };

  const renderDeployProgress = (progress: number) => {
    const p = clamp(progress, 0, 1);
    const pct = Math.round(p * 100);
    const activeStep = p < 0.32 ? 0 : p < 0.52 ? 1 : p < 0.85 ? 2 : 3;
    const scrollDriven = isScrollDrivenDeploy();
    const totalDurationSec =
      (slowMoActive ? REPLAY_DURATION_SLOWMO_MS : REPLAY_DURATION_NORMAL_MS) / 1000;
    const remainingSec = Math.max(0, (1 - p) * totalDurationSec);

    if (deployProgressCard) {
      deployProgressCard.dataset.step = String(activeStep);
      deployProgressCard.style.setProperty("--deploy-progress", `${pct}%`);
    }
    if (deployProgressTitle) {
      deployProgressTitle.textContent = isMinimalDemoMode
        ? DEPLOYING_STATUS_LABEL
        : DEPLOYING_LABEL;
    }
    if (deployProgressFill) {
      deployProgressFill.style.transition = scrollDriven ? "none" : "";
      deployProgressFill.style.transform = `scaleX(${p.toFixed(4)})`;
    }
    if (deployProgressPct) {
      deployProgressPct.textContent = `${pct}%`;
    }
    if (deployProgressEta) {
      deployProgressEta.textContent =
        scrollDriven || isMinimalDemoMode
          ? p >= 0.995
            ? "0.25 ft"
            : `${Math.round(clamp(42 - p * 34.38, 7.62, 42))}\u00a0cm`
          : p >= 0.995
            ? "0.0\u00a0s"
            : `${remainingSec.toFixed(1)}\u00a0s`;
    }

    deployProgressSteps.forEach((stepEl, idx) => {
      const isComplete = idx < activeStep || p >= 0.995;
      const isActive = !isComplete && idx === activeStep;
      stepEl.classList.toggle("is-complete", isComplete);
      stepEl.classList.toggle("is-done", isComplete);
      stepEl.classList.toggle("is-active", isActive);
      stepEl.dataset.state = isComplete ? "done" : isActive ? "active" : "pending";
      if (isActive) {
        stepEl.setAttribute("aria-current", "step");
      } else {
        stepEl.removeAttribute("aria-current");
      }
    });
  };

  const stopDeployProgressLoop = () => {
    if (deployProgressRafId !== null) {
      window.cancelAnimationFrame(deployProgressRafId);
      deployProgressRafId = null;
    }
  };

  const startDeployProgressLoop = (reset = true) => {
    if (
      deployProgressRafId !== null ||
      isScrollDrivenDeploy() ||
      !isPanelActiveOnScreen() ||
      isConfigPaneActive() ||
      simState.status !== "deploying" ||
      simState.manualStop
    ) {
      return;
    }
    if (reset) {
      deployAnimProgress = 0;
      renderDeployProgress(0);
    }
    if (deployAnimProgress >= 0.98) {
      renderDeployProgress(deployAnimProgress);
      return;
    }
    deployLastTickMs = performance.now();

    const scheduleDeployFrame = () => {
      if (
        !isPanelActiveOnScreen() ||
        isConfigPaneActive() ||
        simState.status !== "deploying" ||
        simState.manualStop
      ) {
        stopDeployProgressLoop();
        return;
      }
      deployProgressRafId = window.requestAnimationFrame(step);
    };

    const step = (nowMs: number) => {
      deployProgressRafId = null;
      if (
        !isPanelActiveOnScreen() ||
        isConfigPaneActive() ||
        simState.status !== "deploying" ||
        simState.manualStop
      ) {
        return;
      }

      const dtMs = Math.min(Math.max(nowMs - deployLastTickMs, 0), 100);
      deployLastTickMs = nowMs;
      const durationMs = slowMoActive ? REPLAY_DURATION_SLOWMO_MS : REPLAY_DURATION_NORMAL_MS;
      deployAnimProgress = Math.min(0.98, deployAnimProgress + dtMs / durationMs);
      renderDeployProgress(deployAnimProgress);

      // Smoothly ramp confidence toward 0.0% as the blanket seals the flame unless driven externally
      if (!externalLiveConfidenceDriven && cmdConfidence) {
        let liveConf = simState.confidence;
        if (deployAnimProgress >= 0.58) {
          liveConf = 0;
        } else if (deployAnimProgress > 0.46) {
          const t = (deployAnimProgress - 0.46) / 0.12;
          const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
          liveConf = Math.max(0, simState.confidence * (1 - eased));
        }
        liveConfidenceOverride = liveConf;
        cmdConfidence.textContent = `${liveConf.toFixed(1)}%`;
      }

      // Keep pan temperature phase-accurate during live deployment without prematurely collapsing
      // coolingMonotonicTempC to 68°C before post-smother Newton's-law cooling starts.
      if (!externalLivePanTempDriven) {
        const sealCoolingFloor = 180;
        const simTempC =
          deployAnimProgress <= 0.54
            ? ACTIVE_FIRE_PAN_TEMP_C
            : Math.round(
                ACTIVE_FIRE_PAN_TEMP_C -
                  (ACTIVE_FIRE_PAN_TEMP_C - sealCoolingFloor) *
                    easeInOutCubic((deployAnimProgress - 0.54) / 0.44),
              );
        const ceiling = coolingMonotonicTempC ?? ACTIVE_FIRE_PAN_TEMP_C;
        const monotonicTemp = clamp(simTempC, sealCoolingFloor, ceiling);
        coolingMonotonicTempC = monotonicTemp;
        livePanTempC = monotonicTemp;
        livePanTempExtinguished = deployAnimProgress >= 0.72;
        renderPanTempPill(livePanTempC, livePanTempExtinguished);
        updateDeployCoolingSub(livePanTempC, deployAnimProgress);
      } else {
        updateDeployCoolingSub(livePanTempC ?? ACTIVE_FIRE_PAN_TEMP_C, deployAnimProgress);
      }

      // Stop spinning once capped at 98% until onDeploymentFinished() completes it to 100%.
      if (deployAnimProgress < 0.98) {
        scheduleDeployFrame();
      }
    };

    scheduleDeployFrame();
  };

  const syncDeployProgressUI = () => {
    const showProgress =
      simState.status === "deploying" && !simState.manualStop && !isConfigPaneActive();

    if (deployProgressCard) {
      if (!showProgress) {
        blurActiveInside(deployProgressCard);
      }
      deployProgressCard.hidden = !showProgress;
      deployProgressCard.classList.toggle("is-visible", showProgress);
      deployProgressCard.setAttribute("aria-hidden", showProgress ? "false" : "true");
    }

    if (showProgress && isPanelActiveOnScreen()) {
      if (isScrollDrivenDeploy()) {
        stopDeployProgressLoop();
        renderDeployProgress(deployAnimProgress);
        updateDeployCoolingSub(livePanTempC ?? ACTIVE_FIRE_PAN_TEMP_C, deployAnimProgress);
      } else if (deployAnimProgress < 0.98) {
        startDeployProgressLoop(deployAnimProgress === 0);
      } else {
        renderDeployProgress(deployAnimProgress);
      }
    } else if (!showProgress || !isPanelActiveOnScreen()) {
      stopDeployProgressLoop();
      if (simState.status !== "deploying") {
        deployAnimProgress = 0;
      }
    }
  };

  const syncScrubberUI = () => {
    const showScrubber =
      scrubberAvailable && !isConfigPaneActive() && !simState.manualStop;
    const showResetQuick =
      (simState.status === "extinguished" ||
        (scrubberAvailable && !simState.blanketLoaded && !simState.fireActive)) &&
      !simState.manualStop &&
      !isConfigPaneActive();

    if (!showScrubber) {
      stopReplayAnimation();
    }
    if (deployScrubberBar) {
      if (!showScrubber) {
        blurActiveInside(deployScrubberBar);
      }
      deployScrubberBar.hidden = !showScrubber;
      deployScrubberBar.classList.toggle("is-visible", showScrubber);
      deployScrubberBar.setAttribute("aria-hidden", showScrubber ? "false" : "true");
    }
    if (btnAlertSlowMo) {
      if (showScrubber && document.activeElement === btnAlertSlowMo) {
        btnAlertSlowMo.blur();
      }
      btnAlertSlowMo.hidden = showScrubber;
      btnAlertSlowMo.setAttribute("aria-hidden", showScrubber ? "true" : "false");
    }
    const showCollapsedMobileQuick = showResetQuick && isCollapsedMobileSheet();
    const useInlineMobileQuickActions =
      showCollapsedMobileQuick && deployMobileActionsEls.length > 0;
    const showPostDeployActionsWrap =
      showResetQuick && !useInlineMobileQuickActions;

    if (postDeployActionsWrap) {
      if (!showPostDeployActionsWrap) {
        blurActiveInside(postDeployActionsWrap);
      }
      postDeployActionsWrap.hidden = !showPostDeployActionsWrap;
      postDeployActionsWrap.classList.toggle("is-visible", showPostDeployActionsWrap);
      postDeployActionsWrap.setAttribute(
        "aria-hidden",
        showPostDeployActionsWrap ? "false" : "true",
      );
    }
    if (btnResetBlanketQuick) {
      if (!showPostDeployActionsWrap) {
        blurActiveInside(btnResetBlanketQuick);
      }
      btnResetBlanketQuick.hidden = !showPostDeployActionsWrap;
      btnResetBlanketQuick.classList.toggle("is-visible", showPostDeployActionsWrap);
      btnResetBlanketQuick.setAttribute(
        "aria-hidden",
        showPostDeployActionsWrap ? "false" : "true",
      );
    }
    if (btnReigniteQuick) {
      if (!showPostDeployActionsWrap) {
        blurActiveInside(btnReigniteQuick);
      }
      btnReigniteQuick.hidden = !showPostDeployActionsWrap;
      btnReigniteQuick.classList.toggle("is-visible", showPostDeployActionsWrap);
      btnReigniteQuick.setAttribute(
        "aria-hidden",
        showPostDeployActionsWrap ? "false" : "true",
      );
    }

    if (deployReplayBar) {
      if (!showResetQuick) {
        blurActiveInside(deployReplayBar);
      }
      deployReplayBar.hidden = !showResetQuick;
      deployReplayBar.classList.toggle("is-visible", showResetQuick);
      deployReplayBar.setAttribute("aria-hidden", showResetQuick ? "false" : "true");
    }

    for (const actionsWrap of deployMobileActionsEls) {
      if (!useInlineMobileQuickActions) {
        blurActiveInside(actionsWrap);
      }
      actionsWrap.hidden = !useInlineMobileQuickActions;
      actionsWrap.classList.toggle("is-visible", useInlineMobileQuickActions);
      actionsWrap.setAttribute(
        "aria-hidden",
        useInlineMobileQuickActions ? "false" : "true",
      );
      if (useInlineMobileQuickActions) {
        actionsWrap.style.display = "flex";
        actionsWrap.style.width = "100%";
        actionsWrap.style.gap = "0.5rem";
        actionsWrap.style.paddingTop = "0.25rem";
      } else {
        actionsWrap.style.display = "";
        actionsWrap.style.width = "";
        actionsWrap.style.gap = "";
        actionsWrap.style.paddingTop = "";
      }
    }

    for (const btn of [...compactResetButtons, ...compactReigniteButtons]) {
      const inReplayBar = Boolean(deployReplayBar && deployReplayBar.contains(btn));
      const showBtn = inReplayBar ? showResetQuick : useInlineMobileQuickActions;
      if (!showBtn) {
        blurActiveInside(btn);
      }
      btn.hidden = !showBtn;
      btn.classList.toggle("is-visible", showBtn);
      btn.setAttribute("aria-hidden", showBtn ? "false" : "true");
    }
  };

  const syncScrubTelemetryUI = (pct: number) => {
    if (!scrubberAvailable || simState.manualStop) return;
    const clampedPct = clamp(Math.round(pct), 0, 100);
    const scrubProgress = clampedPct / 100;
    const scrubTempC = computeScrubPanTempC(scrubProgress);
    const scrubExtinguished = scrubProgress >= 0.72;
    const activeConf = computeEffectiveConfidence(
      BASE_FIRE_CONFIDENCE,
      simState.sensitivity,
      true,
    );

    livePanTempC = scrubTempC;
    livePanTempExtinguished = scrubExtinguished;
    if (clampedPct >= 99) {
      coolingMonotonicTempC = scrubTempC;
    }
    renderPanTempPill(scrubTempC, scrubExtinguished);

    if (clampedPct >= 98) {
      const pres = getStatusPresentation(simState, alertDismissed);
      applyToneClass(cmdStatusDot, pres.tone, simState.status);
      applyToneClass(statusPill, pres.tone, simState.status);
      applyToneClass(cmdStatusText, pres.tone, simState.status);
      applyToneClass(phoneZoneSelect, pres.tone, simState.status);
      if (cmdStatusText) cmdStatusText.textContent = pres.text;
      renderBlanketOpsChip(pres.blanket, simState.status);
      if (cmdConfidence) cmdConfidence.textContent = `${simState.confidence.toFixed(1)}%`;
      renderDeployedCoolingCard(scrubTempC, clampedPct);
      return;
    }

    let tone: StatusTone;
    let statusKey: RobotSimState["status"];
    let statusLabel: string;
    let blanketLabel: string;
    let confValue: number;

    if (clampedPct < 35) {
      tone = "is-alert";
      statusKey = "fire_detected";
      statusLabel = isMinimalDemoMode ? FIRE_DETECTED_STATUS_LABEL : "Fire detected";
      blanketLabel = OPS_BLANKET_READY;
      confValue = activeConf;
    } else if (clampedPct < 70) {
      tone = "is-deploy";
      statusKey = "deploying";
      statusLabel = isMinimalDemoMode ? DEPLOYING_STATUS_LABEL : DEPLOYING_LABEL;
      blanketLabel = OPS_BLANKET_DEPLOYING;
      const p = clampedPct / 100;
      if (p >= 0.58) {
        confValue = 0;
      } else if (p > 0.46) {
        const t = (p - 0.46) / 0.12;
        const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        confValue = Math.max(0, activeConf * (1 - eased));
      } else {
        confValue = activeConf;
      }
    } else {
      tone = "is-ok";
      statusKey = "extinguished";
      statusLabel = BLANKET_DEPLOYED_LABEL;
      blanketLabel = OPS_BLANKET_DEPLOYED;
      confValue = 0;
    }

    applyToneClass(cmdStatusDot, tone, statusKey);
    applyToneClass(statusPill, tone, statusKey);
    applyToneClass(cmdStatusText, tone, statusKey);
    applyToneClass(phoneZoneSelect, tone, statusKey);
    if (cmdStatusText) cmdStatusText.textContent = statusLabel;
    renderBlanketOpsChip(blanketLabel, statusKey);
    if (cmdConfidence) cmdConfidence.textContent = `${confValue.toFixed(1)}%`;
    renderDeployedCoolingCard(scrubTempC, clampedPct);
  };

  const setScrubberProgress = (pct: number) => {
    const clampedPct = clamp(Math.round(pct), 0, 100);
    currentScrubPct = clampedPct;
    if (deployScrubber) {
      deployScrubber.min = "0";
      deployScrubber.max = "100";
      deployScrubber.value = String(clampedPct);
      deployScrubber.style.setProperty("--scrub-pct", `${clampedPct}%`);
      deployScrubber.setAttribute(
        "aria-valuetext",
        clampedPct >= 100
          ? "100%, blanket deployed"
          : `${clampedPct}%, ${formatDeployScrubPhase(clampedPct).toLowerCase()}`,
      );
    }
    if (deployScrubberVal) {
      deployScrubberVal.textContent = `${clampedPct}%`;
    }
  };

  const startReplayAnimation = () => {
    if (
      !scrubberAvailable ||
      simState.manualStop ||
      isConfigPaneActive() ||
      !isPanelActiveOnScreen()
    ) {
      return;
    }
    stopReplayAnimation();
    stopStandaloneCoolingLoop();
    awaitingPostDeploySync = false;

    replayActive = true;
    if (btnReplayDeploy) {
      btnReplayDeploy.classList.add("is-active");
      btnReplayDeploy.setAttribute("aria-pressed", "true");
      btnReplayDeploy.textContent = "Pause";
      btnReplayDeploy.setAttribute("aria-label", "Pause blanket deployment replay");
    }

    let progress = currentScrubPct >= 99 ? 0 : currentScrubPct / 100;
    let lastTickMs = performance.now();
    const applyReplayFrame = (p: number) => {
      const pct = p * 100;
      isApplyingScrub = true;
      try {
        setScrubberProgress(pct);
        syncScrubTelemetryUI(pct);
        options.onDeployScrub?.(p);
      } finally {
        isApplyingScrub = false;
      }
    };
    applyReplayFrame(progress);

    const scheduleReplayFrame = () => {
      if (
        !replayActive ||
        !scrubberAvailable ||
        simState.manualStop ||
        isConfigPaneActive() ||
        !isPanelActiveOnScreen()
      ) {
        stopReplayAnimation();
        return;
      }
      replayRafId = window.requestAnimationFrame(step);
    };

    const step = (nowMs: number) => {
      replayRafId = null;
      if (
        !replayActive ||
        !scrubberAvailable ||
        simState.manualStop ||
        isConfigPaneActive() ||
        !isPanelActiveOnScreen()
      ) {
        stopReplayAnimation();
        return;
      }

      const dtMs = Math.min(Math.max(nowMs - lastTickMs, 0), 100);
      lastTickMs = nowMs;
      const durationMs = slowMoActive ? REPLAY_DURATION_SLOWMO_MS : REPLAY_DURATION_NORMAL_MS;
      progress = Math.min(1, progress + dtMs / durationMs);

      applyReplayFrame(progress);

      if (progress >= 1) {
        stopReplayAnimation();
        renderDeployedCoolingCard(
          livePanTempC ?? EXTINGUISHED_RESIDUAL_TEMP_C,
          100,
        );
        return;
      }
      scheduleReplayFrame();
    };

    scheduleReplayFrame();
  };

  const syncSlowMoUI = () => {
    const label = slowMoActive
      ? "0.25× slow-motion enabled, switch to normal speed"
      : "Enable 0.25× slow-motion blanket deployment";
    for (const btn of [btnSlowMo, btnAlertSlowMo]) {
      if (!btn) continue;
      btn.classList.toggle("is-active", slowMoActive);
      btn.setAttribute("aria-pressed", slowMoActive ? "true" : "false");
      btn.setAttribute("aria-label", label);
    }
  };

  const syncPushAlertCard = () => {
    const isDeploying = simState.status === "deploying" && !simState.manualStop;
    const isStopped = simState.manualStop;
    const effectiveConf = getEffectiveFireConfidence();
    const activePhase = getEffectiveChoreographyPhase();
    const isApproachPhase = isMinimalDemoMode && !isStopped && activePhase === "approach";
    const isFirePhase =
      isMinimalDemoMode &&
      !isStopped &&
      !isDeploying &&
      demoExtinguishedChoice !== "no" &&
      activePhase === "fire";
    const isSmotheredPhase =
      isMinimalDemoMode &&
      !isStopped &&
      !isDeploying &&
      demoExtinguishedChoice !== "no" &&
      (activePhase === "smothered" || !simState.blanketLoaded);
    const isAutoDeployAlert = isMinimalDemoMode
      ? isFirePhase
      : simState.fireActive &&
        !isStopped &&
        !isDeploying &&
        simState.blanketLoaded &&
        !alertDismissed &&
        demoExtinguishedChoice !== "no" &&
        effectiveConf > AUTO_DEPLOY_CONFIDENCE_THRESHOLD;
    const isStillActiveEscalation =
      !isStopped && !isDeploying && demoExtinguishedChoice === "no";
    const isCycleReady =
      isMinimalDemoMode &&
      !isStopped &&
      !isDeploying &&
      !isApproachPhase &&
      !isFirePhase &&
      !isStillActiveEscalation &&
      (isSmotheredPhase || !simState.fireActive || !simState.blanketLoaded);
    const showAlert = isMinimalDemoMode
      ? !isConfigPaneActive() && !isDeploying
      : !isConfigPaneActive() &&
        simState.fireActive &&
        !isStopped &&
        !isDeploying;
    const isHolding = showAlert && !isMinimalDemoMode && alertDismissed;
    const showThumb =
      showAlert &&
      !isStopped &&
      (isApproachPhase || isFirePhase || simState.fireActive);

    alertCardVisible = showAlert;

    if (pushAlertCard) {
      if (!showAlert) {
        blurActiveInside(pushAlertCard);
      }
      pushAlertCard.hidden = !showAlert;
      pushAlertCard.classList.toggle("is-visible", showAlert);
      pushAlertCard.classList.toggle("is-hidden", !showAlert);
      pushAlertCard.classList.toggle("is-holding", isHolding);
      pushAlertCard.classList.toggle("is-approach", isApproachPhase);
      pushAlertCard.classList.toggle("is-fire-alert", isFirePhase);
      pushAlertCard.classList.toggle("is-auto-deploy", isAutoDeployAlert);
      pushAlertCard.classList.toggle("is-cycle-ready", isCycleReady);
      pushAlertCard.classList.toggle("is-still-active", isStillActiveEscalation);
      pushAlertCard.classList.toggle("is-stop", isMinimalDemoMode && isStopped);
      pushAlertCard.dataset.holding = isHolding ? "true" : "false";
      pushAlertCard.dataset.autoDeploy = isAutoDeployAlert ? "true" : "false";
      pushAlertCard.dataset.choreographyPhase = activePhase ?? "";
      pushAlertCard.setAttribute("aria-hidden", showAlert ? "false" : "true");
    }

    if (pushAlertThumbWrap) {
      pushAlertThumbWrap.hidden = !showThumb;
      pushAlertThumbWrap.setAttribute("aria-hidden", showThumb ? "false" : "true");
    }

    if (pushAlertTitle) {
      if (isMinimalDemoMode) {
        if (isStopped) {
          pushAlertTitle.textContent = "Manual E-stop engaged — 4WD locked";
        } else if (isApproachPhase) {
          pushAlertTitle.textContent = APPROACH_STATUS_LABEL;
        } else if (isFirePhase) {
          pushAlertTitle.textContent = FIRE_DETECTED_STATUS_LABEL;
        } else if (isStillActiveEscalation) {
          pushAlertTitle.textContent = "Fire still active — escalate to Class K";
        } else if (isSmotheredPhase || !simState.blanketLoaded) {
          pushAlertTitle.textContent = BLANKET_DEPLOYED_LABEL;
        } else {
          pushAlertTitle.textContent = "Pan clear — AEGIS-DRAG blanket armed (>20%)";
        }
      } else {
        pushAlertTitle.textContent = isHolding
          ? HOLDING_COPY
          : formatAlertQuestion(simState.fireZone, effectiveConf);
      }
    }
    if (pushAlertSub) {
      if (cmdConfidence && !isMinimalDemoMode) {
        pushAlertSub.hidden = true;
        pushAlertSub.setAttribute("aria-hidden", "true");
      } else {
        pushAlertSub.hidden = false;
        pushAlertSub.setAttribute("aria-hidden", "false");
        pushAlertSub.style.fontVariantNumeric = "tabular-nums";
        if (isMinimalDemoMode) {
          if (isStopped) {
            pushAlertSub.textContent =
              "All 4WD drive motors cut. Reset manual stop to resume.";
          } else if (isApproachPhase) {
            pushAlertSub.textContent =
              "Fire burning ahead — passive AEGIS-DRAG blanket staged (0 arm motors)";
          } else if (isFirePhase) {
            const confPct = getDisplayFireConfidencePct();
            pushAlertSub.textContent =
              `Fire confidence ${confPct}%, >20% threshold reached — 4WD tank-pivot pursuit to 0.25 ft stop`;
          } else if (isStillActiveEscalation) {
            pushAlertSub.textContent = simState.blanketLoaded
              ? `${effectiveConf.toFixed(1)}% confidence — evacuate and use a UL-listed Class K extinguisher`
              : `${BLANKET_DEPLOYED_SUB_LABEL} — evacuate and use Class K, or replay pan fire`;
          } else if (isSmotheredPhase || !simState.blanketLoaded) {
            pushAlertSub.textContent = BLANKET_DEPLOYED_SUB_LABEL;
          } else {
            pushAlertSub.textContent =
              "Passive AEGIS-DRAG fire blanket staged — scroll or tap Replay pan fire.";
          }
        } else {
          pushAlertSub.textContent =
            isAutoDeployAlert
              ? `Fire confidence ${getDisplayFireConfidencePct()}%, >20% threshold reached`
              : `${effectiveConf.toFixed(1)}% confidence`;
        }
      }
    }

    if (showThumb && isCommandPanelThumbVisible()) {
      lastThumbDrawMs = performance.now();
      renderPushAlertThumb(lastThumbDrawMs);
      startThumbLoop();
    } else {
      stopThumbLoop();
    }

    if (btnConfirmDeploy) {
      if (isMinimalDemoMode) {
        if (isStopped) {
          btnConfirmDeploy.textContent = "4WD locked (E-stop)";
          btnConfirmDeploy.dataset.accent = "neutral";
        } else if (isApproachPhase) {
          btnConfirmDeploy.textContent = CONFIRM_DEPLOY_LABEL;
          btnConfirmDeploy.dataset.accent = "neutral";
        } else if (isFirePhase || (simState.fireActive && simState.blanketLoaded)) {
          btnConfirmDeploy.textContent = CONFIRM_DEPLOY_LABEL;
          btnConfirmDeploy.dataset.accent = "flame";
        } else if (isStillActiveEscalation) {
          btnConfirmDeploy.textContent = DEMO_RESET_CYCLE_LABEL;
          btnConfirmDeploy.dataset.accent = "neutral";
        } else if (isSmotheredPhase || !simState.blanketLoaded) {
          btnConfirmDeploy.textContent = DEMO_REPLAY_FIRE_LABEL;
          btnConfirmDeploy.dataset.accent = "neutral";
        } else {
          btnConfirmDeploy.textContent = DEMO_SIMULATE_FIRE_LABEL;
          btnConfirmDeploy.dataset.accent = "flame";
        }
      } else {
        btnConfirmDeploy.textContent = CONFIRM_DEPLOY_LABEL;
        btnConfirmDeploy.dataset.accent = "flame";
      }
      btnConfirmDeploy.hidden = !showAlert;
      btnConfirmDeploy.setAttribute("aria-hidden", showAlert ? "false" : "true");
      btnConfirmDeploy.disabled =
        simState.manualStop ||
        simState.status === "deploying" ||
        (!isMinimalDemoMode && (!simState.fireActive || !simState.blanketLoaded));
    }

    if (btnHoldDismiss) {
      const showHold = showAlert && !isHolding && !isMinimalDemoMode;
      if (!showHold) {
        if (
          document.activeElement === btnHoldDismiss &&
          showAlert &&
          btnConfirmDeploy &&
          !btnConfirmDeploy.disabled
        ) {
          btnConfirmDeploy.focus({ preventScroll: true });
        } else {
          blurActiveInside(btnHoldDismiss);
        }
      }
      btnHoldDismiss.hidden = !showHold;
      btnHoldDismiss.setAttribute("aria-hidden", showHold ? "false" : "true");
      btnHoldDismiss.disabled =
        !simState.fireActive || simState.manualStop || simState.status === "deploying";
    }

    if (extinguishedCheckCard) {
      const isUnlockedDeployed =
        !isStopped &&
        !isDeploying &&
        !isApproachPhase &&
        !isFirePhase &&
        (isSmotheredPhase || !simState.blanketLoaded || demoExtinguishedChoice !== "pending");
      const isLockedUntilDeployed = !isStopped && !isUnlockedDeployed;
      const isAwaitingConfirm =
        isUnlockedDeployed && demoExtinguishedChoice === "pending";
      const isConfirmed = isUnlockedDeployed && demoExtinguishedChoice === "yes";
      const isStillActive = isUnlockedDeployed && demoExtinguishedChoice === "no";
      const isStandbyAfterReset =
        !isStopped &&
        !isDeploying &&
        !isApproachPhase &&
        !isFirePhase &&
        simState.blanketLoaded &&
        !simState.fireActive &&
        demoExtinguishedChoice === "pending";

      extinguishedCheckCard.classList.toggle("is-locked", isLockedUntilDeployed);
      extinguishedCheckCard.classList.toggle("is-awaiting-confirm", isAwaitingConfirm);
      extinguishedCheckCard.classList.toggle("is-confirmed", isConfirmed);
      extinguishedCheckCard.classList.toggle("is-still-active", isStillActive);
      extinguishedCheckCard.classList.toggle("is-stop", isStopped);
      extinguishedCheckCard.setAttribute(
        "aria-disabled",
        isLockedUntilDeployed || isStopped ? "true" : "false",
      );

      if (btnDemoExtinguishedYes) {
        btnDemoExtinguishedYes.disabled = isStopped || isLockedUntilDeployed;
        btnDemoExtinguishedYes.classList.toggle("is-active", isConfirmed);
        btnDemoExtinguishedYes.setAttribute(
          "aria-pressed",
          isConfirmed ? "true" : "false",
        );
      }
      if (btnDemoExtinguishedNo) {
        btnDemoExtinguishedNo.disabled = isStopped || isLockedUntilDeployed;
        btnDemoExtinguishedNo.classList.toggle("is-active", isStillActive);
        btnDemoExtinguishedNo.setAttribute(
          "aria-pressed",
          isStillActive ? "true" : "false",
        );
      }
      if (extinguishedCheckTitle) {
        extinguishedCheckTitle.textContent = isConfirmed
          ? "Fire confirmed extinguished"
          : isStillActive
            ? "Fire still active"
            : "Is the fire extinguished?";
      }
      if (extinguishedCheckStatus) {
        if (isStopped) {
          extinguishedCheckStatus.textContent =
            "Manual E-stop active. All 4WD drive motors locked. Reset manual stop to resume.";
        } else if (isDeploying) {
          const pct = Math.round(clamp(deployAnimProgress, 0, 1) * 100);
          extinguishedCheckStatus.textContent =
            `AEGIS-DRAG smother pass active (${pct}%) — unlocks once blanket seals fire.`;
        } else if (isConfirmed) {
          extinguishedCheckStatus.textContent =
            "Line chef confirmed the fire is out. Pyro is holding safe standby.";
        } else if (isStillActive) {
          extinguishedCheckStatus.textContent =
            "Alert stays active. Evacuate and use a UL-listed Class K extinguisher.";
        } else if (isAwaitingConfirm) {
          extinguishedCheckStatus.textContent =
            `${BLANKET_DEPLOYED_SUB_LABEL}. Confirm whether the fire is out.`;
        } else if (isApproachPhase) {
          extinguishedCheckStatus.textContent =
            "Passive AEGIS-DRAG blanket staged — unlocks once blanket seals over the fire.";
        } else if (isFirePhase) {
          extinguishedCheckStatus.textContent =
            "Blanket not deployed yet — scroll to complete the AEGIS-DRAG pass or tap Smother with AEGIS-DRAG.";
        } else if (isStandbyAfterReset) {
          extinguishedCheckStatus.textContent =
            "Manual stop cleared. Scroll or tap Replay pan fire to run the AEGIS-DRAG cycle.";
        } else {
          extinguishedCheckStatus.textContent =
            "Locked until the passive AEGIS-DRAG fire blanket seals over the flame.";
        }
      }
      if (btnDemoReset) {
        const showReset =
          !isStopped &&
          !isDeploying &&
          (demoExtinguishedChoice !== "pending" || isStandbyAfterReset);
        btnDemoReset.hidden = !showReset;
      }
    }
  };

  let stateBannerCommand: "deploy" | "ignite" | null = null;

  const syncStateBanner = () => {
    if (!phoneStateBanner) return;

    const inConfig = isConfigPaneActive();
    const isDeploying = simState.status === "deploying" && !simState.manualStop;
    const alertCardMountedAndVisible = Boolean(pushAlertCard && alertCardVisible);
    const showBanner = !inConfig && !alertCardMountedAndVisible && !isDeploying;

    if (!showBanner) {
      blurActiveInside(phoneStateBanner);
      hideDeployedCoolingChrome();
      phoneStateBanner.hidden = true;
      phoneStateBanner.setAttribute("aria-hidden", "true");
      stateBannerCommand = null;
      return;
    }

    let copy = "";
    let tone: StatusTone = "is-ok";
    let actionLabel: string | null = null;
    let actionAccentFlame = false;
    let showCoolingTelemetry = false;
    stateBannerCommand = null;

    if (simState.manualStop || simState.status === "estopped") {
      copy = "Manual E-Stop engaged. All 4WD drive motors locked.";
      tone = "is-stop";
    } else if (simState.status === "extinguished") {
      copy = BLANKET_DEPLOYED_LABEL;
      tone = "is-ok";
      showCoolingTelemetry = true;
    } else if (simState.fireActive && alertDismissed) {
      copy = HOLDING_COPY;
      tone = "is-ok";
      actionLabel = CONFIRM_DEPLOY_LABEL;
      actionAccentFlame = true;
      stateBannerCommand = "deploy";
    } else {
      copy = "Kitchen clear. Pyro is watching.";
      tone = "is-ok";
      actionLabel = "Simulate pan fire";
      stateBannerCommand = "ignite";
    }

    if (showCoolingTelemetry) {
      const displayTempC =
        livePanTempC ?? coolingMonotonicTempC ?? EXTINGUISHED_RESIDUAL_TEMP_C;
      renderDeployedCoolingCard(displayTempC, scrubberAvailable ? currentScrubPct : 100);
    } else {
      hideDeployedCoolingChrome();
      applyToneClass(phoneStateBanner, tone, simState.status);
      if (phoneStateBannerText) {
        phoneStateBannerText.textContent = copy;
      }
    }
    if (phoneStateBannerAction) {
      if (actionLabel) {
        phoneStateBannerAction.textContent = actionLabel;
        phoneStateBannerAction.hidden = false;
        phoneStateBannerAction.setAttribute("aria-hidden", "false");
        phoneStateBannerAction.classList.toggle("alert-btn--confirm", actionAccentFlame);
        phoneStateBannerAction.classList.toggle("alert-btn--dismiss", !actionAccentFlame);
        if (actionAccentFlame) {
          phoneStateBannerAction.dataset.accent = "flame";
        } else {
          delete phoneStateBannerAction.dataset.accent;
        }
      } else {
        blurActiveInside(phoneStateBannerAction);
        phoneStateBannerAction.hidden = true;
        phoneStateBannerAction.setAttribute("aria-hidden", "true");
        delete phoneStateBannerAction.dataset.accent;
      }
    }

    phoneStateBanner.hidden = false;
    phoneStateBanner.setAttribute("aria-hidden", "false");
  };

  const syncDetailsDisclosureUI = () => {
    const isOpen = phoneDetailsEl ? phoneDetailsEl.open : detailsOpen;
    detailsOpen = isOpen;

    if (commandPanel) {
      commandPanel.classList.toggle("is-details-open", isOpen);
      commandPanel.dataset.detailsOpen = isOpen ? "true" : "false";
    }
    if (!phoneDetailsEl && btnToggleDetails && externalDetailsPanel) {
      if (!isOpen) {
        blurActiveInside(externalDetailsPanel);
      }
      externalDetailsPanel.hidden = !isOpen;
      externalDetailsPanel.classList.toggle("is-open", isOpen);
      externalDetailsPanel.setAttribute("aria-hidden", isOpen ? "false" : "true");
      btnToggleDetails.setAttribute("aria-expanded", isOpen ? "true" : "false");
      btnToggleDetails.classList.toggle("is-open", isOpen);
    } else if (!isOpen && phoneDetailsContent) {
      blurActiveInside(phoneDetailsContent);
    }
    if (isOpen) {
      if (isMobileViewport() && !isMobileExpanded()) {
        options.onRequestMobileExpand?.();
      }
      if (cmdMessages) {
        if (cmdMessages.querySelectorAll(".cmd-msg").length <= 1) {
          cmdMessages.scrollTop = 0;
        } else {
          cmdMessages.scrollTop = cmdMessages.scrollHeight;
        }
      }
      syncMessagesScrollState();
      if (isMobileViewport() && isMobileExpanded() && phoneDetailsEl) {
        const reduced = prefersReducedMotionQuery?.matches ?? false;
        phoneDetailsEl.scrollIntoView({
          block: "nearest",
          behavior: reduced ? "auto" : "smooth",
        });
      }
    }
    syncSheetScrollContainment();
  };

  const setDetailsOpen = (open: boolean) => {
    const next = Boolean(open);
    detailsOpen = next;
    if (next) {
      requestMobileExpandIfCollapsed();
    }
    if (phoneDetailsEl && phoneDetailsEl.open !== next) {
      phoneDetailsEl.open = next;
    }
    syncDetailsDisclosureUI();
  };

  const syncRoleUI = (deferChildSync = false) => {
    const isSupervisor = simState.role === "supervisor";
    const showConfig = isConfigPaneActive();

    if (commandPanel) {
      commandPanel.dataset.role = simState.role;
      commandPanel.dataset.supTab = isSupervisor ? supervisorTab : "console";
      commandPanel.classList.toggle("is-sup-config", showConfig);
    }
    if (roleBtnChef) {
      roleBtnChef.classList.toggle("is-active", !isSupervisor);
      roleBtnChef.setAttribute("aria-pressed", !isSupervisor ? "true" : "false");
    }
    if (roleBtnSupervisor) {
      roleBtnSupervisor.classList.toggle("is-active", isSupervisor);
      roleBtnSupervisor.setAttribute("aria-pressed", isSupervisor ? "true" : "false");
    }
    if (supTabsWrap) {
      if (!supTabsWrap.hasAttribute("role")) {
        supTabsWrap.setAttribute("role", "tablist");
      }
      if (!isSupervisor) {
        const active = document.activeElement;
        if (
          active instanceof HTMLElement &&
          (supTabsWrap.contains(active) || Boolean(supervisorTools?.contains(active)))
        ) {
          if (roleBtnChef && !roleBtnChef.hidden && !roleBtnChef.disabled) {
            roleBtnChef.focus({ preventScroll: true });
          } else {
            active.blur();
          }
        }
      }
      supTabsWrap.hidden = !isSupervisor;
      supTabsWrap.classList.toggle("is-visible", isSupervisor);
      supTabsWrap.setAttribute("aria-hidden", isSupervisor ? "false" : "true");
    }

    setToggleAria(supTabConsole, supervisorTab === "console");
    setToggleAria(supTabConfig, supervisorTab === "config");

    // Cleanly swap #phone-console-body out when Supervisor Config tab is active so #cmd-messages is never crushed.
    // Manage role="tabpanel" only while Supervisor view tabs are visible so Line Chef mode never exposes an orphaned tabpanel.
    const supervisorTabsVisible =
      isSupervisor && hasSupervisorTabs && Boolean(!supTabsWrap || !supTabsWrap.hidden);
    const hideConsoleForConfig = supervisorTabsVisible && showConfig;

    if (supervisorTools) {
      if (supervisorTabsVisible) {
        supervisorTools.setAttribute("role", "tabpanel");
        if (supTabConfig?.id) {
          supervisorTools.setAttribute("aria-labelledby", supTabConfig.id);
        }
      } else {
        supervisorTools.removeAttribute("role");
        supervisorTools.removeAttribute("aria-labelledby");
      }
      const wasConfigHidden = supervisorTools.hidden;
      if (!showConfig) {
        blurActiveInside(supervisorTools);
      }
      supervisorTools.hidden = !showConfig;
      supervisorTools.classList.toggle("is-open", showConfig);
      supervisorTools.setAttribute("aria-hidden", showConfig ? "false" : "true");
      if (showConfig && wasConfigHidden) {
        supervisorTools.scrollTop = 0;
      }
    }

    if (phoneConsoleBody) {
      if (supervisorTabsVisible) {
        phoneConsoleBody.setAttribute("role", "tabpanel");
        if (supTabConsole?.id) {
          phoneConsoleBody.setAttribute("aria-labelledby", supTabConsole.id);
        }
      } else {
        phoneConsoleBody.removeAttribute("role");
        phoneConsoleBody.removeAttribute("aria-labelledby");
      }
      if (hideConsoleForConfig) {
        blurActiveInside(phoneConsoleBody);
      }
      phoneConsoleBody.hidden = hideConsoleForConfig;
      phoneConsoleBody.setAttribute("aria-hidden", hideConsoleForConfig ? "true" : "false");
    } else {
      if (cmdMessages) {
        if (hideConsoleForConfig) {
          blurActiveInside(cmdMessages);
        }
        cmdMessages.hidden = hideConsoleForConfig;
        cmdMessages.setAttribute("aria-hidden", hideConsoleForConfig ? "true" : "false");
      }
      if (cmdFooter) {
        if (hideConsoleForConfig) {
          blurActiveInside(cmdFooter);
        }
        cmdFooter.hidden = hideConsoleForConfig;
        cmdFooter.setAttribute("aria-hidden", hideConsoleForConfig ? "true" : "false");
      }
    }

    if (deferChildSync) {
      return;
    }

    syncPushAlertCard();
    syncStateBanner();
    syncDeployProgressUI();
    syncScrubberUI();
    syncSheetScrollContainment();
    syncMessagesScrollState();
    syncActivityLoops();
  };

  const requestMobileExpandIfCollapsed = () => {
    if (isMobileViewport() && !isMobileExpanded()) {
      options.onRequestMobileExpand?.();
    }
  };

  const setRole = (nextRole: RobotRole) => {
    const resolvedRole: RobotRole = isMinimalDemoMode ? "chef" : nextRole;
    if (simState.role === resolvedRole) {
      if (resolvedRole === "supervisor") {
        requestMobileExpandIfCollapsed();
      }
      return;
    }
    simState = { ...simState, role: resolvedRole };
    if (resolvedRole === "chef") {
      supervisorTab = "console";
    }
    syncRoleUI();
    if (resolvedRole === "supervisor" || isConfigPaneActive()) {
      requestMobileExpandIfCollapsed();
    }
  };

  const setSupervisorTab = (nextTab: SupervisorTab) => {
    const unchanged = supervisorTab === nextTab && simState.role === "supervisor";
    if (nextTab === "config") {
      requestMobileExpandIfCollapsed();
    }
    if (unchanged) return;
    if (simState.role !== "supervisor") {
      simState = { ...simState, role: "supervisor" };
    }
    supervisorTab = nextTab;
    syncRoleUI();
  };

  const syncSensitivityUI = () => {
    for (const btn of sensitivityButtons) {
      const value = btn.dataset.sensitivity;
      const isSelected = value === simState.sensitivity;
      btn.classList.toggle("is-active", isSelected);
      btn.setAttribute("aria-pressed", isSelected ? "true" : "false");
    }
  };

  const syncStandoffControls = () => {
    const clampedCm = clamp(Math.round(simState.standoffCm), MIN_STANDOFF_CM, MAX_STANDOFF_CM);
    if (supervisorStandoffSlider) {
      supervisorStandoffSlider.min = String(MIN_STANDOFF_CM);
      supervisorStandoffSlider.max = String(MAX_STANDOFF_CM);
      supervisorStandoffSlider.value = String(clampedCm);
      supervisorStandoffSlider.setAttribute("aria-valuetext", `${clampedCm}\u00a0cm`);
    }
    if (supervisorStandoffVal) {
      supervisorStandoffVal.textContent = `${clampedCm}\u00a0cm`;
    }
  };

  const syncQuickDrawerVisibility = () => {
    if (cmdQuickDrawer) {
      if (!quickOpen) {
        blurActiveInside(cmdQuickDrawer);
      }
      cmdQuickDrawer.hidden = !quickOpen;
      cmdQuickDrawer.classList.toggle("is-open", quickOpen);
      cmdQuickDrawer.setAttribute("aria-hidden", quickOpen ? "false" : "true");
    }
    if (btnToggleQuick) {
      btnToggleQuick.setAttribute("aria-expanded", quickOpen ? "true" : "false");
      btnToggleQuick.classList.toggle("is-open", quickOpen);
    }
  };

  const syncJsonDrawerVisibility = () => {
    if (cmdJsonDrawer) {
      if (!jsonOpen) {
        blurActiveInside(cmdJsonDrawer);
      }
      cmdJsonDrawer.hidden = !jsonOpen;
      cmdJsonDrawer.classList.toggle("is-open", jsonOpen);
      cmdJsonDrawer.setAttribute("aria-hidden", jsonOpen ? "false" : "true");
    }
    if (btnToggleJson) {
      btnToggleJson.setAttribute("aria-expanded", jsonOpen ? "true" : "false");
      btnToggleJson.classList.toggle("is-open", jsonOpen);
    }
  };

  const syncJsonPayload = () => {
    if (!cmdJsonPre) return;
    const payload = buildDetectionEventJson(simState);
    cmdJsonPre.textContent = JSON.stringify(
      { ...payload, zone: formatZoneDisplayName(payload.zone) },
      null,
      2,
    );
  };

  const syncReadinessChecklist = () => {
    const scope = phoneDetailsContent ?? phoneConsoleBody ?? commandPanel;
    if (!scope) return;

    const checklist = scope.querySelector<HTMLElement>("#cmd-readiness-card, .cmd-readiness-card");
    if (!checklist) return;

    const badge = checklist.querySelector<HTMLElement>(".cmd-readiness-badge");
    if (badge) {
      const isEstop = simState.manualStop;
      const isDeploying = !isEstop && simState.status === "deploying";
      badge.classList.toggle("is-stop", isEstop);
      badge.classList.toggle("is-deploy", isDeploying);
      badge.textContent = isEstop
        ? "E-Stop active"
        : isDeploying
          ? DEPLOYING_LABEL
          : !simState.blanketLoaded
            ? BLANKET_DEPLOYED_LABEL
            : "4/4 ready";
    }

    const latencyVal = checklist.querySelector<HTMLElement>("[data-checklist-latency-val]");
    if (latencyVal) {
      latencyVal.textContent = `~${Math.round(simState.inferenceMs)}\u00a0ms`;
    }

    const standoffEl = checklist.querySelector<HTMLElement>("[data-checklist-standoff]");
    if (standoffEl) {
      standoffEl.textContent = `${Math.round(simState.standoffCm)}\u00a0cm standoff`;
    }

    const estopItem = checklist.querySelector<HTMLElement>("[data-checklist-estop-item]");
    const estopVal = checklist.querySelector<HTMLElement>("[data-checklist-estop-val]");
    if (estopItem && estopVal) {
      estopItem.classList.toggle("is-ok", !simState.manualStop);
      estopItem.classList.toggle("is-stop", simState.manualStop);
      estopVal.classList.toggle("is-ok", !simState.manualStop);
      estopVal.classList.toggle("is-stop", simState.manualStop);
      estopVal.textContent = simState.manualStop ? "Engaged" : "Armed";
    }

    const blanketItem = checklist.querySelector<HTMLElement>("[data-checklist-blanket-item]");
    const blanketVal = checklist.querySelector<HTMLElement>("[data-checklist-blanket-val]");
    if (blanketItem && blanketVal) {
      const isDeploying = simState.status === "deploying";
      blanketItem.classList.toggle("is-deploy", isDeploying);
      blanketItem.classList.toggle("is-ok", !isDeploying);
      blanketVal.classList.toggle("is-deploy", isDeploying);
      blanketVal.classList.toggle("is-ok", !isDeploying);
      blanketVal.textContent = isDeploying
        ? DEPLOYING_LABEL
        : simState.blanketLoaded
          ? "Loaded"
          : "Deployed";
    }
  };

  const ensureDetailsAuxContent = () => {
    if (isMinimalDemoMode) return;
    const container = phoneDetailsContent ?? cmdMessages;
    if (!container) return;

    const anchor =
      cmdMessages && cmdMessages.parentElement === container ? cmdMessages : null;

    if (!container.querySelector("#cmd-readiness-card, .cmd-readiness-card")) {
      const checklist = document.createElement("section");
      checklist.id = "cmd-readiness-card";
      checklist.className = "cmd-readiness-card";
      checklist.setAttribute("aria-label", "Pre-deploy safety checklist");

      const header = document.createElement("div");
      header.className = "cmd-readiness-header";

      const title = document.createElement("h3");
      title.className = "cmd-readiness-title";
      title.textContent = "Pre-deploy safety checklist";

      const badge = document.createElement("span");
      badge.className = "cmd-readiness-badge";
      badge.textContent = "4/4 ready";

      header.append(title, badge);

      const list = document.createElement("ul");
      list.className = "cmd-readiness-list";

      const entries: readonly {
        label: string;
        value: string;
        kind: "latency" | "standoff" | "estop" | "blanket";
      }[] = [
        {
          label: "UNO Q local vision",
          value: `~${Math.round(simState.inferenceMs)}\u00a0ms`,
          kind: "latency",
        },
        {
          label: `${Math.round(simState.standoffCm)}\u00a0cm standoff`,
          value: "Clear",
          kind: "standoff",
        },
        {
          label: "Hardwired E-Stop",
          value: "Armed",
          kind: "estop",
        },
        {
          label: "14×14″ pre-spread blanket",
          value: "Loaded",
          kind: "blanket",
        },
      ];

      for (const entry of entries) {
        const li = document.createElement("li");
        li.className = "cmd-readiness-item is-ok";
        if (entry.kind === "estop") li.dataset.checklistEstopItem = "true";
        if (entry.kind === "blanket") li.dataset.checklistBlanketItem = "true";

        const check = document.createElement("span");
        check.className = "cmd-readiness-check";
        check.setAttribute("aria-hidden", "true");
        check.textContent = "✓";

        const labelEl = document.createElement("span");
        labelEl.className = "cmd-readiness-label";
        if (entry.kind === "standoff") {
          labelEl.dataset.checklistStandoff = "true";
        }
        labelEl.textContent = entry.label;

        const valEl = document.createElement("strong");
        valEl.className = "cmd-readiness-val is-ok";
        valEl.style.fontVariantNumeric = "tabular-nums";
        if (entry.kind === "latency") valEl.dataset.checklistLatencyVal = "true";
        if (entry.kind === "estop") valEl.dataset.checklistEstopVal = "true";
        if (entry.kind === "blanket") valEl.dataset.checklistBlanketVal = "true";
        valEl.textContent = entry.value;

        li.append(check, labelEl, valEl);
        list.appendChild(li);
      }

      checklist.append(header, list);
      if (anchor) {
        container.insertBefore(checklist, anchor);
      } else {
        container.appendChild(checklist);
      }
    }

    if (!container.querySelector(".cmd-starter-chips")) {
      const wrap = document.createElement("div");
      wrap.className = "cmd-starter-chips";
      wrap.setAttribute("role", "group");
      wrap.setAttribute("aria-label", "Quick questions");

      for (const item of STARTER_QUICK_REPLIES) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "cmd-chip cmd-starter-chip";
        chip.textContent = item.label;
        chip.addEventListener("click", () => sendQuery(item.prompt), { signal });
        wrap.appendChild(chip);
      }

      if (anchor) {
        container.insertBefore(wrap, anchor);
      } else {
        container.appendChild(wrap);
      }
    }

    syncReadinessChecklist();
  };

  const syncUI = (overrideStatusText?: string) => {
    const pres = getStatusPresentation(simState, alertDismissed);
    const activePhase = getEffectiveChoreographyPhase();
    let displayTone: StatusTone = pres.tone;
    let displayText = overrideStatusText
      ? sanitizeDisplayCopy(overrideStatusText)
      : pres.text;

    if (isMinimalDemoMode && !overrideStatusText && !simState.manualStop) {
      if (activePhase === "approach") {
        displayTone = "is-deploy";
        displayText = APPROACH_STATUS_LABEL;
      } else if (activePhase === "fire") {
        displayTone = "is-alert";
        displayText = FIRE_DETECTED_STATUS_LABEL;
      } else if (activePhase === "deploying") {
        displayTone = "is-deploy";
        displayText = DEPLOYING_STATUS_LABEL;
      } else if (activePhase === "smothered") {
        if (demoExtinguishedChoice === "no") {
          displayTone = "is-alert";
          displayText = "Fire still active";
        } else if (demoExtinguishedChoice === "yes") {
          displayTone = "is-ok";
          displayText = "Fire confirmed extinguished";
        } else {
          displayTone = "is-ok";
          displayText = BLANKET_DEPLOYED_LABEL;
        }
      }
    }

    if (commandPanel) {
      commandPanel.dataset.choreographyPhase = activePhase ?? "";
    }

    applyToneClass(cmdStatusDot, displayTone, simState.status);
    applyToneClass(statusPill, displayTone, simState.status);
    applyToneClass(cmdStatusText, displayTone, simState.status);
    applyToneClass(phoneZoneSelect, displayTone, simState.status);

    if (cmdStatusText) {
      cmdStatusText.textContent = displayText;
    }
    if (phoneBattery) {
      phoneBattery.textContent = `${simState.batteryPct}%`;
    }
    if (phoneZoneSelect) {
      if (simState.zoneId && phoneZoneSelect.value !== simState.zoneId) {
        phoneZoneSelect.value = simState.zoneId;
      }
      const isDeploying = simState.status === "deploying";
      phoneZoneSelect.disabled = isDeploying;
      phoneZoneSelect.setAttribute("aria-disabled", isDeploying ? "true" : "false");
    }
    if (cmdConfidence) {
      const shownConfidence =
        liveConfidenceOverride !== null && simState.status === "deploying"
          ? liveConfidenceOverride
          : simState.confidence;
      cmdConfidence.textContent = `${shownConfidence.toFixed(1)}%`;
    }
    renderBlanketOpsChip(pres.blanket, simState.status);
    if (phoneOpsLatency) {
      phoneOpsLatency.textContent = `~${Math.round(simState.inferenceMs)}\u00a0ms`;
    }
    if (phoneOpsStandoff) {
      phoneOpsStandoff.textContent = `${Math.round(simState.standoffCm)}\u00a0cm`;
    }
    if (
      simState.fireActive &&
      simState.status !== "deploying" &&
      simState.status !== "extinguished"
    ) {
      livePanTempC = ACTIVE_FIRE_PAN_TEMP_C;
      livePanTempExtinguished = false;
      renderPanTempPill(ACTIVE_FIRE_PAN_TEMP_C, false);
    } else if (livePanTempC !== null) {
      renderPanTempPill(livePanTempC, livePanTempExtinguished);
    } else if (simState.fireActive) {
      renderPanTempPill(ACTIVE_FIRE_PAN_TEMP_C, false);
    } else if (simState.status === "extinguished") {
      renderPanTempPill(EXTINGUISHED_RESIDUAL_TEMP_C, true);
    } else {
      renderPanTempPill(AMBIENT_PAN_TEMP_C, false);
    }
    if (cmdEstopBtn) {
      cmdEstopBtn.hidden = false;
      cmdEstopBtn.disabled = false;
      cmdEstopBtn.setAttribute("aria-hidden", "false");
      cmdEstopBtn.textContent = simState.manualStop ? RESET_ESTOP_LABEL : ESTOP_LABEL;
      cmdEstopBtn.classList.toggle("is-engaged", simState.manualStop);
      cmdEstopBtn.classList.toggle("is-active", simState.manualStop);
      cmdEstopBtn.setAttribute("aria-pressed", simState.manualStop ? "true" : "false");
    }
    if (cmdInput) {
      cmdInput.placeholder =
        simState.status === "extinguished"
          ? EXTINGUISHED_INPUT_PLACEHOLDER
          : defaultInputPlaceholder;
    }

    syncSensitivityUI();
    syncStandoffControls();
    syncPushAlertCard();
    syncStateBanner();
    syncDeployProgressUI();
    syncScrubberUI();
    syncJsonPayload();
    syncReadinessChecklist();
    syncMessagesScrollState();
  };

  const appendMessage = (
    role: "user" | "bot",
    text: string,
    badgeText?: string,
    tone?: StatusTone,
  ) => {
    if (!cmdMessages) return;

    const item = document.createElement("div");
    item.className = role === "user" ? "cmd-msg cmd-msg--user" : "cmd-msg cmd-msg--bot";

    if (role === "bot" && badgeText) {
      const badge = document.createElement("span");
      badge.className = tone ? `cmd-msg-badge ${tone}` : "cmd-msg-badge";
      badge.textContent = badgeText;
      item.appendChild(badge);
    }

    const body = document.createElement("p");
    body.className = "cmd-msg-text";
    body.textContent = role === "bot" ? sanitizeBotReply(text) : text;
    item.appendChild(body);

    cmdMessages.appendChild(item);

    while (cmdMessages.childElementCount > MAX_MESSAGES && cmdMessages.firstElementChild) {
      cmdMessages.removeChild(cmdMessages.firstElementChild);
    }

    if (detailsOpen && !isConfigPaneActive() && isPanelOpen()) {
      if (cmdMessages.querySelectorAll(".cmd-msg").length <= 1) {
        cmdMessages.scrollTop = 0;
      } else {
        cmdMessages.scrollTop = cmdMessages.scrollHeight;
      }
      syncMessagesScrollState();
    }
  };

  // Real Hardware Bridge (Web Serial USB-C UNO Q + Opt-In wss:// Companion Bridge)
  const syncHwBridgeControls = (bridgeState: HardwareBridgeState) => {
    const isSerialConnected = bridgeState.connected && bridgeState.mode === "web_serial";
    const isWsConnected = bridgeState.connected && bridgeState.mode === "websocket";

    if (hwBridgeStatus) {
      if (bridgeState.connected) {
        hwBridgeStatus.textContent = sanitizeDisplayCopy(bridgeState.statusLabel);
        hwBridgeStatus.classList.add("is-connected");
        hwBridgeStatus.classList.remove("is-error");
      } else if (bridgeState.status === "connecting") {
        hwBridgeStatus.textContent = sanitizeDisplayCopy(bridgeState.statusLabel);
        hwBridgeStatus.classList.remove("is-connected", "is-error");
      } else if (bridgeState.lastError) {
        hwBridgeStatus.textContent = sanitizeDisplayCopy(bridgeState.lastError);
        hwBridgeStatus.classList.remove("is-connected");
        hwBridgeStatus.classList.toggle("is-error", bridgeState.status === "error");
      } else {
        hwBridgeStatus.textContent = sanitizeDisplayCopy(bridgeState.statusLabel);
        hwBridgeStatus.classList.remove("is-connected", "is-error");
      }
    }

    if (btnConnectHw) {
      btnConnectHw.classList.toggle("is-connected", bridgeState.connected);
      btnConnectHw.setAttribute("aria-pressed", bridgeState.connected ? "true" : "false");
      btnConnectHw.textContent = isSerialConnected
        ? "Disconnect UNO Q"
        : isWsConnected
          ? "Disconnect bridge"
          : defaultHwBtnLabel;
    }

    if (btnConnectWs) {
      btnConnectWs.classList.toggle("is-connected", isWsConnected);
      btnConnectWs.setAttribute("aria-pressed", isWsConnected ? "true" : "false");
      btnConnectWs.textContent = isWsConnected ? "Disconnect WS" : defaultWsBtnLabel;
    }
  };

  const applyHardwareZoneAndMetrics = (packet: HardwarePacket) => {
    const prevZoneId = simState.zoneId;
    const prevZoneLabel = simState.fireZone;
    let nextZoneId = simState.zoneId;
    let nextFireZone = simState.fireZone;

    if (packet.zone) {
      const matched = findKitchenZone(packet.zone);
      if (matched) {
        nextZoneId = matched.id;
        nextFireZone = matched.label;
      } else {
        nextFireZone = formatZoneDisplayName(packet.zone);
      }
    }

    const nextStandoffCm = Math.round(packet.standoff_cm);
    const nextBatteryPct =
      packet.battery_pct !== undefined ? Math.round(packet.battery_pct) : simState.batteryPct;
    const nextInferenceMs =
      packet.inference_ms !== undefined ? Math.round(packet.inference_ms) : simState.inferenceMs;
    const zoneChanged = nextZoneId !== prevZoneId || nextFireZone !== prevZoneLabel;

    return {
      nextZoneId,
      nextFireZone,
      nextStandoffCm,
      nextBatteryPct,
      nextInferenceMs,
      zoneChanged,
    };
  };

  const initialQueryWsUrl = (() => {
    try {
      const raw =
        hwWsUrlInput?.value.trim() ||
        btnConnectWs?.dataset.wsUrl?.trim() ||
        btnConnectHw?.dataset.wsUrl?.trim() ||
        hwBridgeStatus?.dataset.wsUrl?.trim() ||
        new URLSearchParams(window.location.search).get("bridge")?.trim() ||
        "";
      return validateCompanionWsUrl(raw) ?? "";
    } catch {
      return "";
    }
  })();

  if (hwWsUrlInput && !hwWsUrlInput.value.trim() && initialQueryWsUrl) {
    hwWsUrlInput.value = initialQueryWsUrl;
  }

  const hwBridge = createHardwareBridge({
    websocketUrl: initialQueryWsUrl || undefined,
    onEstop: (packet: HardwarePacket, meta: HardwarePacketMeta) => {
      if (suppressBridgeEstopEcho) return;

      const {
        nextZoneId,
        nextFireZone,
        nextStandoffCm,
        nextBatteryPct,
        nextInferenceMs,
      } = applyHardwareZoneAndMetrics(packet);

      simState = {
        ...simState,
        status: "estopped",
        manualStop: true,
        zoneId: nextZoneId,
        fireZone: nextFireZone,
        standoffCm: nextStandoffCm,
        batteryPct: nextBatteryPct,
        inferenceMs: nextInferenceMs,
      };
      scrubberAvailable = false;
      replayPausedByVisibility = false;
      deployAnimProgress = 0;
      liveConfidenceOverride = null;
      externalLiveConfidenceDriven = false;
      externalLivePanTempDriven = false;
      awaitingPostDeploySync = false;
      coolingMonotonicTempC = null;
      manualDeployInFlight = false;
      stopDeployProgressLoop();
      stopStandaloneCoolingLoop();
      stopReplayAnimation();
      syncUI();
      triggerTactilePulse(phoneStateBanner ?? cmdEstopBtn);
      announceConsoleState("Manual E-Stop engaged by Arduino UNO Q. All 4WD drive motors locked.");

      recordComplianceEvent(
        "manual_estop",
        packet.reason
          ? `Hardware E-Stop: ${packet.reason}`
          : "Hardware E-Stop latched by Arduino UNO Q",
        {
          confidence: simState.confidence,
          inferenceMs: nextInferenceMs,
          operator: "UNO Q Hardware",
          metadata: {
            source: meta.source,
            hardwareEstop: true,
            reason: packet.reason ?? null,
          },
        },
      );

      options.onHardwareEstop?.(packet.reason);
    },
    onPacket: (packet: HardwarePacket, meta: HardwarePacketMeta) => {
      if (suppressBridgeEstopEcho && packet.type === "estop") return;

      const prevFireActive = simState.fireActive;
      const {
        nextZoneId,
        nextFireZone,
        nextStandoffCm,
        nextBatteryPct,
        nextInferenceMs,
        zoneChanged,
      } = applyHardwareZoneAndMetrics(packet);

      const confidencePct = Number((clamp(packet.confidence, 0, 1) * 100).toFixed(1));
      let emittedCommand: RobotCommand | undefined;

      if (packet.type === "estop") {
        simState = {
          ...simState,
          status: "estopped",
          manualStop: true,
          zoneId: nextZoneId,
          fireZone: nextFireZone,
          standoffCm: nextStandoffCm,
          batteryPct: nextBatteryPct,
          inferenceMs: nextInferenceMs,
        };
        if (!meta.estopOverrideApplied) {
          emittedCommand = "manual_stop";
        }
      } else if (packet.type === "fire") {
        const nextStatus = simState.manualStop
          ? "estopped"
          : simState.status === "deploying"
            ? "deploying"
            : "fire_detected";
        simState = {
          ...simState,
          status: nextStatus,
          fireActive: true,
          zoneId: nextZoneId,
          fireZone: nextFireZone,
          confidence: confidencePct,
          standoffCm: nextStandoffCm,
          batteryPct: nextBatteryPct,
          inferenceMs: nextInferenceMs,
        };
        if (!prevFireActive) {
          alertDismissed = false;
          scrubberAvailable = false;
          livePanTempC = null;
          livePanTempExtinguished = false;
        }
        const nowMs = Date.now();
        if (
          !prevFireActive ||
          zoneChanged ||
          nowMs - lastHwDetectionLogMs >= HW_DETECTION_LOG_COOLDOWN_MS
        ) {
          lastHwDetectionLogMs = nowMs;
          recordComplianceEvent(
            "detection",
            `${formatZoneDisplayName(nextFireZone)} hardware flare-up, ${confidencePct.toFixed(1)}% (${nextStandoffCm}\u00a0cm)`,
            {
              confidence: packet.confidence,
              inferenceMs: nextInferenceMs,
              operator: "UNO Q Hardware",
              metadata: {
                source: meta.source,
                standoffCm: nextStandoffCm,
              },
            },
          );
        }
      } else {
        const nextStatus = simState.manualStop
          ? "estopped"
          : simState.status === "deploying"
            ? "deploying"
            : simState.blanketLoaded
              ? "patrolling"
              : "extinguished";
        simState = {
          ...simState,
          status: nextStatus,
          fireActive: false,
          zoneId: nextZoneId,
          fireZone: nextFireZone,
          confidence: 0,
          standoffCm: nextStandoffCm,
          batteryPct: nextBatteryPct,
          inferenceMs: nextInferenceMs,
        };
        if (prevFireActive) {
          livePanTempC = null;
          livePanTempExtinguished = false;
        }
        if (zoneChanged) {
          recordComplianceEvent(
            "zone_change",
            `Hardware zone switched to ${formatZoneDisplayName(nextFireZone)}, ${nextStandoffCm}\u00a0cm standoff`,
            {
              confidence: 0,
              inferenceMs: nextInferenceMs,
              operator: "UNO Q Hardware",
              metadata: { source: meta.source },
            },
          );
        }
      }

      syncUI();
      if (zoneChanged) {
        options.onZoneChange?.(simState.fireZone, simState.standoffCm);
      }
      options.onHardwarePacket?.(packet);
      options.onStateChange({ ...simState }, emittedCommand);
    },
    onStateChange: (bridgeState: HardwareBridgeState) => {
      syncHwBridgeControls(bridgeState);
    },
    onError: (err: HardwareBridgeError) => {
      if (!hwBridgeStatus) return;
      hwBridgeStatus.textContent = sanitizeDisplayCopy(err.message);
      hwBridgeStatus.classList.remove("is-connected");
      hwBridgeStatus.classList.toggle("is-error", err.code !== "serial_cancelled");
    },
  });

  const setHwControlsBusy = (busy: boolean) => {
    hwConnecting = busy;
    if (btnConnectHw) btnConnectHw.disabled = busy;
    if (btnConnectWs) btnConnectWs.disabled = busy;
  };

  const handleConnectSerial = async () => {
    if (hwConnecting) return;

    if (hwBridge.isConnected()) {
      setHwControlsBusy(true);
      try {
        await hwBridge.disconnect();
      } finally {
        setHwControlsBusy(false);
      }
      return;
    }

    setHwControlsBusy(true);
    try {
      await hwBridge.connectSerial();
    } finally {
      setHwControlsBusy(false);
    }
  };

  const handleConnectWebSocket = async () => {
    if (hwConnecting) return;

    if (hwBridge.isConnected() && hwBridge.getMode() === "websocket") {
      setHwControlsBusy(true);
      try {
        await hwBridge.disconnect();
      } finally {
        setHwControlsBusy(false);
      }
      return;
    }

    const rawUrl =
      hwWsUrlInput?.value.trim() ||
      btnConnectWs?.dataset.wsUrl?.trim() ||
      btnConnectHw?.dataset.wsUrl?.trim() ||
      hwBridgeStatus?.dataset.wsUrl?.trim() ||
      "";

    const validatedUrl = validateCompanionWsUrl(rawUrl);
    if (!validatedUrl) {
      if (hwWsUrlInput) {
        hwWsUrlInput.setAttribute("aria-invalid", "true");
        hwWsUrlInput.focus({ preventScroll: true });
      }
      if (hwBridgeStatus) {
        hwBridgeStatus.textContent = rawUrl
          ? "Invalid Companion URL — use secure wss:// (e.g. wss://host:port/ws)."
          : "Enter a secure wss:// Companion Bridge URL first.";
        hwBridgeStatus.classList.remove("is-connected");
        hwBridgeStatus.classList.add("is-error");
      }
      return;
    }

    if (hwWsUrlInput) {
      hwWsUrlInput.removeAttribute("aria-invalid");
      hwWsUrlInput.value = validatedUrl;
    }

    setHwControlsBusy(true);
    try {
      await hwBridge.connectWebSocket(validatedUrl);
    } finally {
      setHwControlsBusy(false);
    }
  };

  const setZone = (zoneId: string) => {
    const zone = findKitchenZone(zoneId);
    if (!zone) return;

    const zoneChanged = zone.id !== simState.zoneId;
    simState = {
      ...simState,
      zoneId: zone.id,
      fireZone: zone.label,
      standoffCm: zone.defaultStandoffCm,
    };

    if (zoneChanged && simState.fireActive) {
      alertDismissed = false;
    }

    if (phoneZoneSelect) {
      phoneZoneSelect.value = zone.id;
    }

    syncUI();
    if (zoneChanged) {
      announceConsoleState(`Kitchen zone set to ${formatZoneDisplayName(zone.label)}.`);
    }
    recordComplianceEvent(
      "zone_change",
      `Zone switched to ${formatZoneDisplayName(zone.label)}, ${zone.defaultStandoffCm}\u00a0cm standoff`,
    );
    options.onStandoffChange?.(zone.defaultStandoffCm);
    options.onZoneChange?.(zone.label, zone.defaultStandoffCm);
    options.onStateChange({ ...simState });
  };

  const sendQuery = (rawText: string) => {
    const text = rawText.trim();
    if (!text) return;

    const wasFireActive = simState.fireActive;
    const prevZoneId = simState.zoneId;
    appendMessage("user", text);

    const result = processRobotQuery(text, simState);
    simState = { ...result.nextState };
    if (hwBridge.isEstopLatched() && result.robotCommand !== "reset_system") {
      simState = {
        ...simState,
        manualStop: true,
        status: "estopped",
      };
    }

    if (
      result.robotCommand === "reset_system" ||
      result.robotCommand === "ignite_fire" ||
      result.robotCommand === "deploy_blanket"
    ) {
      scrubberAvailable = false;
      replayPausedByVisibility = false;
      liveConfidenceOverride = null;
      externalLiveConfidenceDriven = false;
      externalLivePanTempDriven = false;
      awaitingPostDeploySync = false;
      stopStandaloneCoolingLoop();
      if (result.robotCommand === "deploy_blanket") {
        manualInteractionLockedScroll = true;
        manualDeployInFlight = true;
        scrollChoreographyPhase = "deploying";
        deployAnimProgress = 0;
        coolingMonotonicTempC = ACTIVE_FIRE_PAN_TEMP_C;
        livePanTempC = ACTIVE_FIRE_PAN_TEMP_C;
        livePanTempExtinguished = false;
        updateDeployCoolingSub(ACTIVE_FIRE_PAN_TEMP_C, 0);
      }
      if (result.robotCommand === "reset_system" || result.robotCommand === "ignite_fire") {
        manualDeployInFlight = false;
        if (result.robotCommand === "ignite_fire") {
          manualInteractionLockedScroll = true;
          scrollChoreographyPhase = "fire";
        } else {
          manualInteractionLockedScroll = false;
          scrollChoreographyPhase = null;
        }
        demoExtinguishedChoice = "pending";
        coolingMonotonicTempC = null;
        livePanTempC = null;
        livePanTempExtinguished = false;
      }
    }
    if (result.robotCommand === "manual_stop" || simState.status !== "deploying") {
      stopDeployProgressLoop();
      liveConfidenceOverride = null;
      externalLiveConfidenceDriven = false;
      externalLivePanTempDriven = false;
    }
    if (result.robotCommand === "manual_stop") {
      manualDeployInFlight = false;
      scrubberAvailable = false;
      replayPausedByVisibility = false;
      deployAnimProgress = 0;
      awaitingPostDeploySync = false;
      coolingMonotonicTempC = null;
      stopStandaloneCoolingLoop();
      stopReplayAnimation();
    }

    if (result.robotCommand === "dismiss_alert") {
      alertDismissed = true;
      if (simState.fireActive) {
        livePanTempC = ACTIVE_FIRE_PAN_TEMP_C;
        livePanTempExtinguished = false;
      }
    } else if (
      result.robotCommand === "deploy_blanket" ||
      result.robotCommand === "ignite_fire" ||
      (!wasFireActive && simState.fireActive) ||
      !simState.fireActive
    ) {
      alertDismissed = false;
    }

    const messageTone: StatusTone = `is-${result.badgeTone}`;

    const inferredComplianceType: ComplianceEventType | null =
      result.complianceType ??
      (result.robotCommand === "ignite_fire"
        ? "detection"
        : result.robotCommand === "deploy_blanket"
          ? "human_confirm"
          : result.robotCommand === "dismiss_alert"
            ? "false_alarm_rejected"
            : result.robotCommand === "manual_stop"
              ? "manual_estop"
              : result.robotCommand === "reset_system"
                ? "system_reset"
                : null);

    if (simState.zoneId !== prevZoneId) {
      recordComplianceEvent(
        "zone_change",
        `Zone switched to ${formatZoneDisplayName(simState.fireZone)}, ${simState.standoffCm}\u00a0cm standoff`,
      );
    }

    if (inferredComplianceType) {
      const displayZone = formatZoneDisplayName(simState.fireZone);
      const detail =
        result.logEvent ??
        (inferredComplianceType === "detection"
          ? `${displayZone} flare-up detected, ${simState.confidence.toFixed(1)}%`
          : inferredComplianceType === "human_confirm"
            ? `Autonomous >20% trigger, passive AEGIS-DRAG 4WD smother pass (${displayZone})`
            : inferredComplianceType === "false_alarm_rejected"
              ? `Alert held (${displayZone})`
              : inferredComplianceType === "manual_estop"
                ? "Manual E-Stop engaged, all 4WD drive motors halted"
                : "System reset, passive AEGIS-DRAG fire blanket staged");
      recordComplianceEvent(inferredComplianceType, detail);
    }

    // Forward operator safety/actuation commands to physical UNO Q bridge when connected
    if (result.robotCommand === "deploy_blanket" && hwBridge.isConnected()) {
      const confirmToken = hwBridge.issueHumanConfirmationToken({
        action: "deploy_blanket",
        zone: simState.zoneId,
      });
      if (confirmToken) {
        void hwBridge.sendConfirmedDeploy({
          confirmationToken: confirmToken,
          cmd: "deploy_blanket",
          zone: simState.zoneId,
          standoffCm: simState.standoffCm,
          sensitivity: simState.sensitivity,
          timestamp: new Date().toISOString(),
        });
      }
    } else if (result.robotCommand === "manual_stop") {
      suppressBridgeEstopEcho = true;
      try {
        void hwBridge.triggerEstop("Operator Manual E-Stop");
      } finally {
        suppressBridgeEstopEcho = false;
      }
    } else if (result.robotCommand === "reset_system") {
      hwBridge.clearEstop();
      if (hwBridge.isConnected()) {
        void hwBridge.sendCommand({
          type: "command",
          cmd: "reload_blanket",
          zone: simState.zoneId,
          standoff_cm: simState.standoffCm,
          timestamp: new Date().toISOString(),
        });
      }
    }

    syncUI();
    if (result.robotCommand === "deploy_blanket") {
      triggerTactilePulse(deployProgressCard);
      announceConsoleState(
        "Executing passive AEGIS-DRAG floor-dragging fire blanket smother pass (zero arm motors).",
      );
    } else if (result.robotCommand === "dismiss_alert") {
      triggerTactilePulse(pushAlertCard ?? phoneStateBanner);
      announceConsoleState(HOLDING_COPY);
    } else if (result.robotCommand === "manual_stop") {
      triggerTactilePulse(phoneStateBanner ?? cmdEstopBtn);
      announceConsoleState("Manual E-Stop engaged. All 4WD drive motors locked.");
    } else if (result.robotCommand === "reset_system") {
      triggerTactilePulse(phoneStateBanner);
      announceConsoleState(
        "System reset. Passive AEGIS-DRAG fire blanket staged and Pyro is watching.",
      );
    } else if (result.robotCommand === "ignite_fire") {
      triggerTactilePulse(pushAlertCard);
      announceConsoleState(formatAlertQuestion(simState.fireZone, simState.confidence));
    }
    const displayReply =
      result.robotCommand === "dismiss_alert" ? HOLDING_COPY : result.reply;
    appendMessage(
      "bot",
      displayReply,
      formatMessageBadge(result.robotCommand, result.badgeText),
      messageTone,
    );

    if (simState.zoneId !== prevZoneId) {
      options.onStandoffChange?.(simState.standoffCm);
      options.onZoneChange?.(simState.fireZone, simState.standoffCm);
    }
    options.onStateChange({ ...simState }, result.robotCommand);
  };

  const onDeploymentFinished = () => {
    if (
      simState.manualStop ||
      hwBridge.isEstopLatched() ||
      simState.status !== "deploying"
    ) {
      return;
    }

    manualDeployInFlight = false;
    scrollChoreographyPhase = "smothered";
    stopDeployProgressLoop();
    stopStandaloneCoolingLoop();
    renderDeployProgress(1);
    liveConfidenceOverride = null;
    externalLiveConfidenceDriven = false;
    externalLivePanTempDriven = false;
    awaitingPostDeploySync = true;
    if (livePanTempC === null) {
      livePanTempC = ACTIVE_FIRE_PAN_TEMP_C;
    } else {
      livePanTempC = clamp(
        livePanTempC,
        EXTINGUISHED_RESIDUAL_TEMP_C,
        coolingMonotonicTempC ?? ACTIVE_FIRE_PAN_TEMP_C,
      );
    }
    coolingMonotonicTempC = livePanTempC;
    livePanTempExtinguished = true;
    simState = { ...completeDeploymentState(simState) };
    alertDismissed = false;
    scrubberAvailable = true;
    stopReplayAnimation();
    setScrubberProgress(100);
    syncUI();
    scheduleStandaloneCoolingFallback();
    triggerTactilePulse(extinguishedCheckCard ?? phoneStateBanner);
    announceConsoleState(
      isMinimalDemoMode
        ? `${BLANKET_DEPLOYED_SUB_LABEL}. Is the fire extinguished?`
        : `Blanket deployed. Pan cooling from ${ACTIVE_FIRE_PAN_TEMP_C}°C to ${EXTINGUISHED_RESIDUAL_TEMP_C}°C.`,
    );
    recordComplianceEvent(
      "blanket_deployed",
      `Passive AEGIS-DRAG blanket sealed over ${formatZoneDisplayName(simState.fireZone)} (0.25 ft / 7.62 cm stop)`,
      {
        confidence: 0,
        metadata: { blanketSize: "14x14", smothered: true },
      },
    );
    appendMessage(
      "bot",
      `Passive AEGIS-DRAG floor-dragging fire blanket sealed over ${formatZoneDisplayName(simState.fireZone)} with zero actuator motors. Local UNO Q vision confirms zero active flame.`,
      BLANKET_DEPLOYED_LABEL,
      "is-ok",
    );
    options.onStateChange({ ...simState });
  };

  // Calm Chat Log Hygiene (r4_06): sync scenario state, status pill, push-alert card, and telemetryStore
  // WITHOUT spamming verbose duplicate bot chat bubbles into #cmd-messages.
  const syncExternalFireToggle = (fireActive: boolean) => {
    const activeZone = findKitchenZone(simState.zoneId) ?? KITCHEN_ZONES[0] ?? null;
    manualDeployInFlight = false;
    stopDeployProgressLoop();
    stopStandaloneCoolingLoop();
    liveConfidenceOverride = null;
    externalLiveConfidenceDriven = false;
    externalLivePanTempDriven = false;
    awaitingPostDeploySync = false;
    coolingMonotonicTempC = null;

    if (fireActive) {
      const alreadyDetecting =
        simState.fireActive && simState.status === "fire_detected" && !simState.manualStop;
      alertDismissed = false;
      scrubberAvailable = false;
      demoExtinguishedChoice = "pending";
      if (scrollChoreographyPhase === "smothered" || scrollChoreographyPhase === "deploying") {
        scrollChoreographyPhase = "fire";
      }
      if (
        !alreadyDetecting ||
        livePanTempExtinguished ||
        (livePanTempC !== null && livePanTempC < 200)
      ) {
        livePanTempC = null;
        livePanTempExtinguished = false;
      }
      if (alreadyDetecting) {
        syncUI();
        return;
      }

      const zoneLabel = activeZone ? activeZone.label : "Grill, pan 2";
      const zoneStandoff = clamp(
        simState.standoffCm || (activeZone ? activeZone.defaultStandoffCm : 42),
        MIN_STANDOFF_CM,
        MAX_STANDOFF_CM,
      );
      const effectiveConf = computeEffectiveConfidence(
        BASE_FIRE_CONFIDENCE,
        simState.sensitivity,
        true,
      );

      simState = {
        ...simState,
        status: simState.manualStop ? "estopped" : "fire_detected",
        fireActive: true,
        zoneId: activeZone ? activeZone.id : simState.zoneId,
        fireZone: zoneLabel,
        confidence: effectiveConf,
        blanketLoaded: true,
        standoffCm: zoneStandoff,
      };
      syncUI();
      recordComplianceEvent(
        "detection",
        `${formatZoneDisplayName(zoneLabel)} flare-up detected, ${effectiveConf.toFixed(1)}%`,
        {
          confidence: effectiveConf,
          operator: "Local UNO Q AI",
          metadata: { source: "vision_scenario" },
        },
      );
      return;
    }

    const alreadyClear =
      !simState.fireActive &&
      simState.status === "patrolling" &&
      simState.blanketLoaded &&
      !simState.manualStop;
    alertDismissed = false;
    scrubberAvailable = false;
    livePanTempC = null;
    livePanTempExtinguished = false;
    if (alreadyClear) {
      syncUI();
      return;
    }

    simState = {
      ...simState,
      status: simState.manualStop ? "estopped" : "patrolling",
      fireActive: false,
      fireZone: activeZone ? activeZone.label : "Kitchen patrol zone",
      confidence: 0,
      blanketLoaded: true,
      standoffCm: clamp(
        simState.standoffCm || (activeZone ? activeZone.defaultStandoffCm : 58),
        MIN_STANDOFF_CM,
        MAX_STANDOFF_CM,
      ),
    };
    syncUI();
    recordComplianceEvent("system_reset", "Camera feed clear, patrol standby", {
      confidence: 0,
      operator: "Local UNO Q AI",
      metadata: { source: "vision_scenario" },
    });
  };

  // True Scroll-Triggered Choreography (0.62..0.91): drives Line Chef UI directly from 3D scroll phase & arm progress.
  const syncScrollChoreography = (
    phase: ScrollChoreographyPhase,
    scrollDeployProgress: number,
    fireActive: boolean,
    blanketDeployed: boolean,
  ) => {
    if (signal.aborted) return;

    const clampedProgress = clamp(
      Number.isFinite(scrollDeployProgress) ? scrollDeployProgress : 0,
      0,
      1,
    );
    const nextFire = Boolean(fireActive);
    const nextDeployed = Boolean(blanketDeployed);

    const phaseChanged = phase !== lastScrollSyncPhase;
    const progressDelta =
      lastScrollSyncProgress < 0
        ? 1
        : Math.abs(clampedProgress - lastScrollSyncProgress);
    const progressChanged = progressDelta >= 0.001;
    const meaningfulScrollMove = phaseChanged || progressDelta >= 0.02;
    const flagsChanged =
      nextFire !== lastScrollSyncFire || nextDeployed !== lastScrollSyncDeployed;

    // Never clear or override an engaged Manual E-stop latch.
    if (simState.manualStop || hwBridge.isEstopLatched()) {
      lastScrollSyncPhase = phase;
      lastScrollSyncProgress = clampedProgress;
      lastScrollSyncFire = nextFire;
      lastScrollSyncDeployed = nextDeployed;
      return;
    }

    // Preserve active manual button/scrubber interactions until the user actually scrolls to a new phase/progress.
    if (manualInteractionLockedScroll) {
      if (!meaningfulScrollMove) {
        return;
      }
      manualInteractionLockedScroll = false;
      manualDeployInFlight = false;
      stopReplayAnimation();
    }

    if (
      lastScrollSyncPhase !== null &&
      !phaseChanged &&
      !progressChanged &&
      !flagsChanged
    ) {
      return;
    }

    const prevChoreoPhase = scrollChoreographyPhase;
    lastScrollSyncPhase = phase;
    lastScrollSyncProgress = clampedProgress;
    lastScrollSyncFire = nextFire;
    lastScrollSyncDeployed = nextDeployed;
    scrollChoreographyPhase = phase;

    stopDeployProgressLoop();
    stopReplayAnimation();

    if (phase === "approach") {
      demoExtinguishedChoice = "pending";
      alertDismissed = false;
      scrubberAvailable = false;
      deployAnimProgress = 0;
      externalLiveConfidenceDriven = false;
      externalLivePanTempDriven = false;
      awaitingPostDeploySync = false;
      coolingMonotonicTempC = null;
      stopStandaloneCoolingLoop();
      livePanTempC = nextFire ? ACTIVE_FIRE_PAN_TEMP_C : AMBIENT_PAN_TEMP_C;
      livePanTempExtinguished = false;
      simState = {
        ...simState,
        status: nextFire ? "scanning" : "patrolling",
        fireActive: nextFire,
        blanketLoaded: !nextDeployed,
        confidence: nextFire ? 74 : 0,
      };
      syncUI();
      return;
    }

    if (phase === "fire") {
      demoExtinguishedChoice = "pending";
      alertDismissed = false;
      scrubberAvailable = false;
      deployAnimProgress = 0;
      externalLiveConfidenceDriven = false;
      externalLivePanTempDriven = false;
      awaitingPostDeploySync = false;
      coolingMonotonicTempC = null;
      stopStandaloneCoolingLoop();
      const fireConf =
        liveConfidenceOverride !== null &&
        liveConfidenceOverride > AUTO_DEPLOY_CONFIDENCE_THRESHOLD
          ? Number(liveConfidenceOverride.toFixed(1))
          : DEFAULT_FIRE_ALERT_CONFIDENCE;
      livePanTempC = ACTIVE_FIRE_PAN_TEMP_C;
      livePanTempExtinguished = false;
      simState = {
        ...simState,
        status: "fire_detected",
        fireActive: true,
        blanketLoaded: !nextDeployed,
        confidence: fireConf,
      };
      syncUI();
      return;
    }

    if (phase === "deploying") {
      demoExtinguishedChoice = "pending";
      alertDismissed = false;
      scrubberAvailable = false;
      awaitingPostDeploySync = false;
      stopStandaloneCoolingLoop();
      deployAnimProgress = clampedProgress;
      const scrubTemp = computeScrubPanTempC(clampedProgress);
      livePanTempC = scrubTemp;
      livePanTempExtinguished = clampedProgress >= 0.72;
      coolingMonotonicTempC = scrubTemp;
      const liveConf =
        clampedProgress >= 0.58
          ? 0
          : clampedProgress > 0.46
            ? Number(
                (
                  DEFAULT_FIRE_ALERT_CONFIDENCE *
                  (1 - easeInOutCubic((clampedProgress - 0.46) / 0.12))
                ).toFixed(1),
              )
            : DEFAULT_FIRE_ALERT_CONFIDENCE;
      simState = {
        ...simState,
        status: "deploying",
        fireActive: clampedProgress < 0.72 ? true : nextFire,
        blanketLoaded: !nextDeployed,
        confidence: liveConf,
      };
      if (prevChoreoPhase !== "deploying") {
        syncUI();
      } else {
        renderDeployProgress(clampedProgress);
        updateDeployCoolingSub(scrubTemp, clampedProgress);
        renderPanTempPill(scrubTemp, livePanTempExtinguished);
        if (extinguishedCheckStatus && isMinimalDemoMode) {
          extinguishedCheckStatus.textContent =
            `AEGIS-DRAG passive blanket gliding (${Math.round(clampedProgress * 100)}%) — unlocks once blanket is draped.`;
        }
        if (cmdConfidence) {
          cmdConfidence.textContent = `${liveConf.toFixed(1)}%`;
        }
      }
      return;
    }

    // phase === "smothered"
    if (prevChoreoPhase !== "smothered") {
      demoExtinguishedChoice = "pending";
    }
    alertDismissed = false;
    deployAnimProgress = 1;
    scrubberAvailable = true;
    setScrubberProgress(100);
    liveConfidenceOverride = null;
    externalLiveConfidenceDriven = false;
    externalLivePanTempDriven = false;
    livePanTempExtinguished = true;
    if (prevChoreoPhase !== "smothered") {
      livePanTempC = EXTINGUISHED_RESIDUAL_TEMP_C;
      coolingMonotonicTempC = EXTINGUISHED_RESIDUAL_TEMP_C;
    }
    simState = {
      ...simState,
      status: "extinguished",
      fireActive: false,
      blanketLoaded: false,
      confidence: 0,
    };
    syncUI();
    if (prevChoreoPhase !== "smothered") {
      triggerTactilePulse(extinguishedCheckCard ?? phoneStateBanner);
    }
  };

  // Populate Multi-Zone Kitchen Selector from KITCHEN_ZONES
  if (phoneZoneSelect) {
    phoneZoneSelect.replaceChildren();
    for (const zone of KITCHEN_ZONES) {
      const option = document.createElement("option");
      option.value = zone.id;
      option.textContent = formatZoneDisplayName(zone.label);
      phoneZoneSelect.appendChild(option);
    }
    if (simState.zoneId) {
      phoneZoneSelect.value = simState.zoneId;
    }
    phoneZoneSelect.addEventListener(
      "change",
      () => {
        if (simState.status === "deploying") {
          phoneZoneSelect.value = simState.zoneId;
          return;
        }
        setZone(phoneZoneSelect.value);
      },
      { signal },
    );
  }

  cmdMessages?.addEventListener("scroll", syncMessagesScrollState, {
    passive: true,
    signal,
  });

  const handleQuickResetClick = () => {
    options.onQuickAction?.();
    sendQuery("Reset & reload blanket");
  };

  const handleQuickReigniteClick = () => {
    options.onQuickAction?.();
    sendQuery("Simulate a small pan fire");
  };

  btnResetBlanketQuick?.addEventListener("click", handleQuickResetClick, { signal });
  btnReigniteQuick?.addEventListener("click", handleQuickReigniteClick, { signal });
  for (const btn of compactResetButtons) {
    btn.addEventListener("click", handleQuickResetClick, { signal });
  }
  for (const btn of compactReigniteButtons) {
    btn.addEventListener("click", handleQuickReigniteClick, { signal });
  }

  // Supervisor vs. Line Chef Role Switcher (click + ArrowLeft/ArrowRight/Home/End keyboard parity)
  roleBtnChef?.addEventListener("click", () => setRole("chef"), { signal });
  roleBtnSupervisor?.addEventListener("click", () => setRole("supervisor"), { signal });

  roleSwitcherWrap?.addEventListener(
    "keydown",
    (e: KeyboardEvent) => {
      const roles = [roleBtnChef, roleBtnSupervisor].filter(
        (btn): btn is HTMLButtonElement => Boolean(btn && !btn.hidden && !btn.disabled),
      );
      if (roles.length < 2) return;

      const currentIdx = roles.findIndex(
        (btn) => btn === e.target || btn === document.activeElement,
      );
      if (currentIdx === -1) return;

      let nextIdx: number | null = null;
      if (e.key === "ArrowRight") {
        nextIdx = (currentIdx + 1) % roles.length;
      } else if (e.key === "ArrowLeft") {
        nextIdx = (currentIdx - 1 + roles.length) % roles.length;
      } else if (e.key === "Home") {
        nextIdx = 0;
      } else if (e.key === "End") {
        nextIdx = roles.length - 1;
      }

      if (nextIdx === null) return;
      e.preventDefault();
      const targetBtn = roles[nextIdx];
      setRole(targetBtn === roleBtnSupervisor ? "supervisor" : "chef");
      targetBtn.focus({ preventScroll: true });
    },
    { signal },
  );

  // Supervisor Sub-Tabs (Console | Config) with roving tabindex + ArrowLeft/ArrowRight/Home/End keyboard navigation
  supTabConsole?.addEventListener("click", () => setSupervisorTab("console"), { signal });
  supTabConfig?.addEventListener("click", () => setSupervisorTab("config"), { signal });

  supTabsWrap?.addEventListener(
    "keydown",
    (e: KeyboardEvent) => {
      if (supTabsWrap.hidden || simState.role !== "supervisor") return;
      const tabs = [supTabConsole, supTabConfig].filter(
        (btn): btn is HTMLButtonElement => Boolean(btn && !btn.hidden && !btn.disabled),
      );
      if (tabs.length < 2) return;

      const currentIdx = tabs.findIndex(
        (btn) => btn === e.target || btn === document.activeElement,
      );
      if (currentIdx === -1) return;

      let nextIdx: number | null = null;
      if (e.key === "ArrowRight") {
        nextIdx = (currentIdx + 1) % tabs.length;
      } else if (e.key === "ArrowLeft") {
        nextIdx = (currentIdx - 1 + tabs.length) % tabs.length;
      } else if (e.key === "Home") {
        nextIdx = 0;
      } else if (e.key === "End") {
        nextIdx = tabs.length - 1;
      }

      if (nextIdx === null) return;
      e.preventDefault();
      const targetBtn = tabs[nextIdx];
      const nextTab: SupervisorTab = targetBtn === supTabConfig ? "config" : "console";
      setSupervisorTab(nextTab);
      targetBtn.focus({ preventScroll: true });
    },
    { signal },
  );

  // Supervisor detection sensitivity buttons — live-scaled confidence via computeEffectiveConfidence
  for (const btn of sensitivityButtons) {
    btn.addEventListener(
      "click",
      () => {
        const next = btn.dataset.sensitivity;
        if (!isSensitivity(next) || next === simState.sensitivity) return;
        const effectiveConf = computeEffectiveConfidence(
          BASE_FIRE_CONFIDENCE,
          next,
          simState.fireActive,
        );
        simState = {
          ...simState,
          sensitivity: next,
          confidence: effectiveConf,
        };
        syncUI();
        const label = `${next.charAt(0).toUpperCase()}${next.slice(1)}`;
        recordComplianceEvent(
          "zone_change",
          simState.fireActive
            ? `AI sensitivity set to ${label} (${effectiveConf.toFixed(1)}% confidence)`
            : `AI sensitivity set to ${label}`,
        );
        options.onSensitivityChange?.(next, effectiveConf);
        options.onStateChange({ ...simState });
      },
      { signal },
    );
  }

  // Supervisor standoff range slider (35–60 cm)
  supervisorStandoffSlider?.addEventListener(
    "input",
    () => {
      const parsed = Number.parseInt(supervisorStandoffSlider.value, 10);
      if (!Number.isFinite(parsed)) return;
      const cm = clamp(parsed, MIN_STANDOFF_CM, MAX_STANDOFF_CM);
      simState = {
        ...simState,
        standoffCm: cm,
      };
      supervisorStandoffSlider.setAttribute("aria-valuetext", `${cm}\u00a0cm`);
      if (supervisorStandoffVal) {
        supervisorStandoffVal.textContent = `${cm}\u00a0cm`;
      }
      if (phoneOpsStandoff) {
        phoneOpsStandoff.textContent = `${cm}\u00a0cm`;
      }
      syncReadinessChecklist();
      syncJsonPayload();
      options.onStandoffChange?.(cm);
      options.onZoneChange?.(simState.fireZone, cm);
      options.onStateChange({ ...simState });
    },
    { signal },
  );

  // Real Hardware Bridge controls: USB-C Web Serial (#btn-connect-hw) + wss:// Companion WS (#hw-ws-url-input / #btn-connect-ws)
  btnConnectHw?.addEventListener(
    "click",
    () => {
      void handleConnectSerial();
    },
    { signal },
  );

  btnConnectWs?.addEventListener(
    "click",
    () => {
      void handleConnectWebSocket();
    },
    { signal },
  );

  hwWsUrlInput?.addEventListener(
    "input",
    () => {
      hwWsUrlInput.removeAttribute("aria-invalid");
      if (hwBridgeStatus?.classList.contains("is-error")) {
        hwBridgeStatus.classList.remove("is-error");
        syncHwBridgeControls(hwBridge.getState());
      }
    },
    { signal },
  );

  hwWsUrlInput?.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        void handleConnectWebSocket();
      }
    },
    { signal },
  );

  // 0.25× Slow-Mo deployment toggle (single visible control at a time across pre-deploy Details & post-deploy scrubber bar)
  const handleToggleSlowMo = () => {
    slowMoActive = !slowMoActive;
    syncSlowMoUI();
    if (simState.status === "deploying" && !simState.manualStop) {
      renderDeployProgress(deployAnimProgress);
    }
    announceConsoleState(
      slowMoActive ? "0.25× slow-motion enabled." : "Normal playback speed restored.",
    );
    options.onSlowMoChange?.(slowMoActive);
  };
  btnSlowMo?.addEventListener("click", handleToggleSlowMo, { signal });
  btnAlertSlowMo?.addEventListener("click", handleToggleSlowMo, { signal });

  // Post-deployment frame-by-frame scrubber (0–100 -> normalized 0..1 progress)
  deployScrubber?.addEventListener(
    "input",
    () => {
      stopReplayAnimation();
      stopStandaloneCoolingLoop();
      awaitingPostDeploySync = false;
      if (simState.manualStop || hwBridge.isEstopLatched()) {
        return;
      }
      const raw = Number.parseFloat(deployScrubber.value);
      if (!Number.isFinite(raw)) return;
      manualInteractionLockedScroll = true;
      const pct = clamp(raw, 0, 100);
      isApplyingScrub = true;
      try {
        setScrubberProgress(pct);
        syncScrubTelemetryUI(pct);
        options.onDeployScrub?.(pct / 100);
      } finally {
        isApplyingScrub = false;
      }
    },
    { signal },
  );

  // Supervisor Compliance Log JSON Export (#btn-export-incident-log)
  btnExportIncidentLog?.addEventListener(
    "click",
    () => {
      downloadComplianceJson();
      if (exportLogTimerId !== null) {
        window.clearTimeout(exportLogTimerId);
        exportLogTimerId = null;
      }
      if (!btnExportIncidentLog) return;
      btnExportIncidentLog.textContent = "Exported ✓";
      btnExportIncidentLog.classList.add("is-confirmed");
      exportLogTimerId = window.setTimeout(() => {
        exportLogTimerId = null;
        if (signal.aborted || !btnExportIncidentLog) return;
        btnExportIncidentLog.textContent = defaultExportLogLabel;
        btnExportIncidentLog.classList.remove("is-confirmed");
      }, EXPORT_LOG_CONFIRM_MS);
    },
    { signal },
  );

  // Supervisor Compliance Log CSV Export (#btn-export-incident-csv)
  btnExportIncidentCsv?.addEventListener(
    "click",
    () => {
      downloadComplianceCsv();
      if (exportCsvTimerId !== null) {
        window.clearTimeout(exportCsvTimerId);
        exportCsvTimerId = null;
      }
      if (!btnExportIncidentCsv) return;
      btnExportIncidentCsv.textContent = "CSV ✓";
      btnExportIncidentCsv.classList.add("is-confirmed");
      exportCsvTimerId = window.setTimeout(() => {
        exportCsvTimerId = null;
        if (signal.aborted || !btnExportIncidentCsv) return;
        btnExportIncidentCsv.textContent = defaultExportCsvLabel;
        btnExportIncidentCsv.classList.remove("is-confirmed");
      }, EXPORT_LOG_CONFIRM_MS);
    },
    { signal },
  );

  // Supervisor Shift Reset (#btn-reset-shift) — clears persisted shift log with confirmation flash
  btnResetShift?.addEventListener(
    "click",
    () => {
      telemetryStore.resetShift();
      if (resetShiftTimerId !== null) {
        window.clearTimeout(resetShiftTimerId);
        resetShiftTimerId = null;
      }
      if (!btnResetShift) return;
      btnResetShift.textContent = "Shift cleared ✓";
      btnResetShift.classList.add("is-confirmed");
      resetShiftTimerId = window.setTimeout(() => {
        resetShiftTimerId = null;
        if (signal.aborted || !btnResetShift) return;
        btnResetShift.textContent = defaultResetShiftLabel;
        btnResetShift.classList.remove("is-confirmed");
      }, EXPORT_LOG_CONFIRM_MS);
    },
    { signal },
  );

  const stopAllAnimationLoops = () => {
    stopThumbLoop();
    stopDeployProgressLoop();
    stopStandaloneCoolingLoop();
    stopReplayAnimation();
    stopClockTimer();
    clearSheetSettleTimer();
    clearTactilePulse();
  };

  // Pause ALL internal rAF loops and timers whenever the panel is hidden, offscreen, or the tab is backgrounded
  document.addEventListener(
    "visibilitychange",
    () => {
      if (!isDocumentVisible()) {
        stopThumbLoop();
        stopDeployProgressLoop();
        stopStandaloneCoolingLoop();
        stopClockTimer();
        if (replayRafId !== null) {
          window.cancelAnimationFrame(replayRafId);
          replayRafId = null;
        }
        activeSheetGestureReset?.();
      } else {
        isPageLifecycleHidden = false;
      }
      syncActivityLoops();
    },
    { signal },
  );
  document.addEventListener(
    "freeze",
    () => {
      isPageLifecycleHidden = true;
      stopAllAnimationLoops();
      activeSheetGestureReset?.();
      syncActivityLoops();
    },
    { signal },
  );
  document.addEventListener(
    "resume",
    () => {
      isPageLifecycleHidden = false;
      syncActivityLoops();
    },
    { signal },
  );
  commandCloseBtn?.addEventListener(
    "click",
    () => {
      stopAllAnimationLoops();
      activeSheetGestureReset?.();
      queueMicrotask(syncActivityLoops);
    },
    { signal },
  );
  window.addEventListener(
    "pagehide",
    () => {
      isPageLifecycleHidden = true;
      stopAllAnimationLoops();
      activeSheetGestureReset?.();
      syncActivityLoops();
    },
    { signal },
  );
  window.addEventListener(
    "pageshow",
    () => {
      isPageLifecycleHidden = false;
      syncActivityLoops();
    },
    { signal },
  );
  window.addEventListener(
    "blur",
    () => {
      activeSheetGestureReset?.();
    },
    { signal },
  );
  window.addEventListener("resize", syncActivityLoops, { passive: true, signal });
  prefersReducedMotionQuery?.addEventListener?.("change", syncActivityLoops, { signal });
  commandPanel?.addEventListener(
    "transitionend",
    (e: TransitionEvent) => {
      if (e.target !== commandPanel) return;
      if (e.propertyName === "transform" && isSheetSettlingActive) {
        finishSheetSettle();
        syncSheetScrollContainment();
      }
      if (e.propertyName === "transform" || e.propertyName === "opacity") {
        syncActivityLoops();
      }
    },
    { passive: true, signal },
  );

  // Mobile bottom-sheet drag-handle ergonomics:
  // Zero-jump deadzone compensation + 1:1 follow through commit zone + progressive rubber-band damping
  // + 90ms sliding-window instantaneous flick velocity + FLIP velocity-aware settle glide, synchronized
  // cleanly with main.ts's sheet state without double-toggling, synthetic click leaks, accidental drag
  // on Deploy blanket / Hold / Manual E-Stop, or trapping page scroll outside the sheet.
  const applySheetDragOffset = (
    rawDeltaY: number,
    expanded: boolean,
    willCommit = false,
  ) => {
    if (!commandPanel) return;
    isSheetDraggingActive = true;
    clearSheetSettleTimer();
    isSheetSettlingActive = false;
    const intendedDir = expanded ? rawDeltaY > 0 : rawDeltaY < 0;
    const effectiveDy =
      Math.sign(rawDeltaY) * Math.max(0, Math.abs(rawDeltaY) - MOBILE_SHEET_DRAG_ACTIVATE_PX);
    const dragProgress = intendedDir
      ? clamp(Math.abs(effectiveDy) / MOBILE_SHEET_SWIPE_DISTANCE_PX, 0, 1)
      : 0;
    commandPanel.style.setProperty("--sheet-drag-progress", dragProgress.toFixed(3));
    if (willCommit) {
      commandPanel.dataset.sheetCommit = "true";
    } else {
      delete commandPanel.dataset.sheetCommit;
    }
    if (mobileSheetLabel) {
      const nextLabel = willCommit
        ? expanded
          ? MOBILE_SHEET_RELEASE_COLLAPSE_LABEL
          : MOBILE_SHEET_RELEASE_EXPAND_LABEL
        : expanded
          ? MOBILE_SHEET_COLLAPSE_LABEL
          : MOBILE_SHEET_EXPAND_LABEL;
      if (mobileSheetLabel.textContent !== nextLabel) {
        mobileSheetLabel.textContent = nextLabel;
      }
    }
    if (prefersReducedMotionQuery?.matches) return;
    const offset = expanded
      ? effectiveDy >= 0
        ? sheetFollowOffset(effectiveDy, 110, 88)
        : -rubberBandOffset(Math.abs(effectiveDy) * 0.42, 18)
      : effectiveDy <= 0
        ? -sheetFollowOffset(Math.abs(effectiveDy), 56, 48)
        : rubberBandOffset(effectiveDy * 0.42, 18);
    commandPanel.classList.remove("is-sheet-settling");
    commandPanel.classList.add("is-sheet-dragging", "no-transition");
    commandPanel.style.transition = "";
    commandPanel.style.transform = `translate3d(0, ${offset.toFixed(1)}px, 0)`;
  };

  const clearSuppressSheetToggleClick = () => {
    suppressSheetToggleClick = false;
    if (mobileSheetDragSuppressTimerId !== null) {
      window.clearTimeout(mobileSheetDragSuppressTimerId);
      mobileSheetDragSuppressTimerId = null;
    }
  };

  const armSuppressSheetToggleClick = () => {
    lastSheetDragEndMs = performance.now();
    suppressSheetToggleClick = true;
    if (mobileSheetDragSuppressTimerId !== null) {
      window.clearTimeout(mobileSheetDragSuppressTimerId);
    }
    mobileSheetDragSuppressTimerId = window.setTimeout(() => {
      mobileSheetDragSuppressTimerId = null;
      suppressSheetToggleClick = false;
    }, MOBILE_SHEET_CLICK_SUPPRESS_MS);
  };

  // Fresh intentional taps >40ms after drag release immediately re-arm click delivery (zero sluggishness).
  commandPanel?.addEventListener(
    "pointerdown",
    () => {
      if (
        suppressSheetToggleClick &&
        performance.now() - lastSheetDragEndMs > MOBILE_SHEET_FOLLOWUP_TAP_CLEAR_MS
      ) {
        clearSuppressSheetToggleClick();
      }
    },
    { capture: true, passive: true, signal },
  );

  // Capture-phase click shield across the entire sheet prevents any post-drag trailing click from leaking
  // into Deploy blanket, Hold, Manual E-Stop, or the sheet toggle handle.
  commandPanel?.addEventListener(
    "click",
    (e: MouseEvent) => {
      if (isSyntheticSheetToggleClick) return;
      if (suppressSheetToggleClick) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
      }
    },
    { capture: true, signal },
  );

  const requestMobileSheetState = (
    nextExpanded: boolean,
    optionsOverride?: {
      beforeTop?: number;
      releaseVelocityY?: number;
      announce?: boolean;
    },
  ) => {
    if (!commandPanel || !isMobileViewport()) return;
    if (nextExpanded && window.innerHeight <= MOBILE_SHEET_COMPACT_LANDSCAPE_MAX_H) return;
    if (isMobileExpanded() === nextExpanded) return;

    const beforeTop =
      optionsOverride?.beforeTop ?? commandPanel.getBoundingClientRect().top;
    const releaseVelocityY = optionsOverride?.releaseVelocityY ?? 0.2;

    if (nextExpanded && options.onRequestMobileExpand) {
      options.onRequestMobileExpand();
    } else if (btnMobileSheetToggle) {
      isSyntheticSheetToggleClick = true;
      try {
        btnMobileSheetToggle.click();
      } finally {
        isSyntheticSheetToggleClick = false;
      }
    }

    lastObservedMobileExpanded = isMobileExpanded();
    animateSheetFlipTransition(beforeTop, releaseVelocityY);
    syncSheetScrollContainment();
    if (optionsOverride?.announce) {
      announceConsoleState(
        nextExpanded ? "Kitchen console expanded." : "Kitchen console collapsed.",
      );
    }
  };

  btnMobileSheetToggle?.addEventListener(
    "click",
    (e: MouseEvent) => {
      if (isSyntheticSheetToggleClick) return;
      if (suppressSheetToggleClick) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        return;
      }
      if (
        commandPanel &&
        isMobileViewport() &&
        window.innerHeight > MOBILE_SHEET_COMPACT_LANDSCAPE_MAX_H &&
        !prefersReducedMotionQuery?.matches
      ) {
        pendingTapFlipBeforeTop = commandPanel.getBoundingClientRect().top;
        pendingTapFlipPrevExpanded = isMobileExpanded();
      }
    },
    { capture: true, signal },
  );

  // Prevent our programmatic collapse toggle click from bubbling above #btn-mobile-sheet-toggle.
  btnMobileSheetToggle?.addEventListener(
    "click",
    (e: MouseEvent) => {
      if (isSyntheticSheetToggleClick) {
        e.stopPropagation();
      }
    },
    { signal },
  );

  btnMobileSheetToggle?.addEventListener(
    "keydown",
    (e: KeyboardEvent) => {
      if (!isMobileViewport() || !isPanelOpen()) return;
      if (e.key === "ArrowUp") {
        e.preventDefault();
        requestMobileSheetState(true, { announce: true });
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        requestMobileSheetState(false, { announce: true });
      }
    },
    { signal },
  );

  const attachSheetDragGesture = (
    handle: HTMLElement | null,
    capturePointer: boolean,
  ) => {
    if (!handle) return;

    let activePointerId: number | null = null;
    let activeTouchId: number | null = null;
    let startX = 0;
    let startY = 0;
    let startTimeMs = 0;
    let lastMoveTimeMs = 0;
    let velocitySamples: Array<{ y: number; t: number }> = [];
    let dragging = false;

    const recordVelocitySample = (y: number, t: number) => {
      velocitySamples.push({ y, t });
      const cutoff = t - MOBILE_SHEET_VELOCITY_WINDOW_MS;
      while (velocitySamples.length > 2 && velocitySamples[0].t < cutoff) {
        velocitySamples.shift();
      }
      if (velocitySamples.length > 8) {
        velocitySamples.shift();
      }
    };

    const computeWindowVelocityY = (now: number, fallbackDy: number): number => {
      if (now - lastMoveTimeMs > MOBILE_SHEET_VELOCITY_STALE_MS) {
        return 0;
      }
      if (velocitySamples.length >= 2) {
        const oldest = velocitySamples[0];
        const newest = velocitySamples[velocitySamples.length - 1];
        const spanMs = newest.t - oldest.t;
        if (spanMs >= 8) {
          return (newest.y - oldest.y) / spanMs;
        }
      }
      const elapsedMs = Math.max(1, now - startTimeMs);
      return fallbackDy / elapsedMs;
    };

    const resetGesture = (
      pointerId?: number,
      animateSnapBack = false,
      preserveTransformForCommit = false,
    ) => {
      const releaseId = pointerId ?? activePointerId ?? undefined;
      if (
        capturePointer &&
        releaseId !== undefined &&
        typeof handle.hasPointerCapture === "function" &&
        handle.hasPointerCapture(releaseId)
      ) {
        try {
          handle.releasePointerCapture(releaseId);
        } catch {
          // Ignore release failures when pointer is already detached.
        }
      }
      activePointerId = null;
      activeTouchId = null;
      dragging = false;
      velocitySamples = [];
      if (activeSheetGestureReset === forceReset) {
        activeSheetGestureReset = null;
      }
      if (!preserveTransformForCommit) {
        clearSheetDragOffset(animateSnapBack);
      } else {
        isSheetDraggingActive = false;
      }
    };

    const forceReset = () => {
      if (activePointerId !== null || activeTouchId !== null || dragging) {
        resetGesture(activePointerId ?? undefined, true);
      }
    };

    const canStartGestureOnTarget = (target: EventTarget | null): boolean => {
      if (
        !isMobileViewport() ||
        window.innerHeight <= MOBILE_SHEET_COMPACT_LANDSCAPE_MAX_H ||
        !isPanelOpen()
      ) {
        return false;
      }
      if (
        !capturePointer &&
        target instanceof Element &&
        target.closest(SHEET_INTERACTIVE_SELECTOR)
      ) {
        return false;
      }
      return true;
    };

    const beginGesture = (clientX: number, clientY: number) => {
      const now = performance.now();
      activeSheetGestureReset = forceReset;
      startX = clientX;
      startY = clientY;
      startTimeMs = now;
      lastMoveTimeMs = now;
      velocitySamples = [{ y: clientY, t: now }];
      dragging = false;
    };

    const moveGesture = (
      clientX: number,
      clientY: number,
      pointerIdToCapture?: number,
    ): boolean => {
      if (
        !isMobileViewport() ||
        window.innerHeight <= MOBILE_SHEET_COMPACT_LANDSCAPE_MAX_H
      ) {
        return false;
      }
      const now = performance.now();
      const dx = clientX - startX;
      const dy = clientY - startY;
      recordVelocitySample(clientY, now);
      lastMoveTimeMs = now;

      const expanded = isMobileExpanded();
      // When collapsed, let downward swipes over non-grip chrome fall through naturally to page scroll.
      if (!capturePointer && !expanded && dy > 0) {
        if (dragging) {
          dragging = false;
          clearSheetDragOffset(true);
        }
        return false;
      }

      if (!dragging) {
        if (
          Math.abs(dy) >= MOBILE_SHEET_DRAG_ACTIVATE_PX &&
          Math.abs(dy) > Math.abs(dx) * MOBILE_SHEET_VERTICAL_DOMINANCE
        ) {
          dragging = true;
          if (
            capturePointer &&
            pointerIdToCapture !== undefined &&
            typeof handle.setPointerCapture === "function"
          ) {
            try {
              handle.setPointerCapture(pointerIdToCapture);
            } catch {
              // Ignore capture failures on synthetic pointer events.
            }
          }
        } else {
          return false;
        }
      }
      const velocityY = computeWindowVelocityY(now, dy);
      const intendedDir = expanded ? dy > 0 : dy < 0;
      const velocityAligned =
        velocityY !== 0 && Math.sign(velocityY) === Math.sign(dy);
      const willCommit =
        intendedDir &&
        (Math.abs(dy) >= MOBILE_SHEET_SWIPE_DISTANCE_PX ||
          (Math.abs(dy) >= MOBILE_SHEET_FLICK_DISTANCE_PX &&
            velocityAligned &&
            Math.abs(velocityY) >= MOBILE_SHEET_FLICK_VELOCITY_PX_MS));
      applySheetDragOffset(dy, expanded, willCommit);
      return true;
    };

    const endGesture = (
      clientX: number,
      clientY: number,
      pointerId?: number,
    ) => {
      const now = performance.now();
      const dx = clientX - startX;
      const dy = clientY - startY;
      const wasDragging = dragging;
      const releaseVelocityY = computeWindowVelocityY(now, dy);

      const isVertical = Math.abs(dy) > Math.abs(dx);
      const velocityAligned =
        releaseVelocityY !== 0 && Math.sign(releaseVelocityY) === Math.sign(dy);
      const meetsDistance = Math.abs(dy) >= MOBILE_SHEET_SWIPE_DISTANCE_PX;
      const meetsFlick =
        Math.abs(dy) >= MOBILE_SHEET_FLICK_DISTANCE_PX &&
        velocityAligned &&
        Math.abs(releaseVelocityY) >= MOBILE_SHEET_FLICK_VELOCITY_PX_MS;
      const meetsThreshold = isVertical && (meetsDistance || meetsFlick);
      const nextExpanded = dy < 0;
      const willChangeState = meetsThreshold && isMobileExpanded() !== nextExpanded;
      const beforeTop = commandPanel
        ? commandPanel.getBoundingClientRect().top
        : 0;

      resetGesture(pointerId, wasDragging && !willChangeState, willChangeState);

      if (!wasDragging && !willChangeState) return;
      armSuppressSheetToggleClick();
      if (!willChangeState) return;

      requestMobileSheetState(nextExpanded, {
        beforeTop,
        releaseVelocityY,
        announce: true,
      });
    };

    handle.addEventListener(
      "pointerdown",
      (e: PointerEvent) => {
        if (!canStartGestureOnTarget(e.target)) return;
        if (e.isPrimary === false) return;
        if (e.pointerType === "mouse" && e.button !== 0) return;
        lastPointerDownMs = performance.now();
        activePointerId = e.pointerId;
        activeTouchId = null;
        beginGesture(e.clientX, e.clientY);
      },
      { passive: true, signal },
    );

    handle.addEventListener(
      "pointermove",
      (e: PointerEvent) => {
        if (activePointerId !== e.pointerId) return;
        moveGesture(e.clientX, e.clientY, e.pointerId);
      },
      { passive: true, signal },
    );

    handle.addEventListener(
      "pointerup",
      (e: PointerEvent) => {
        if (activePointerId !== e.pointerId) return;
        endGesture(e.clientX, e.clientY, e.pointerId);
      },
      { passive: true, signal },
    );

    handle.addEventListener(
      "pointercancel",
      (e: PointerEvent) => {
        if (activePointerId !== e.pointerId) return;
        resetGesture(e.pointerId, dragging);
      },
      { passive: true, signal },
    );

    if (capturePointer) {
      handle.addEventListener(
        "lostpointercapture",
        (e: PointerEvent) => {
          if (activePointerId !== e.pointerId) return;
          resetGesture(e.pointerId, dragging);
        },
        { passive: true, signal },
      );
    }

    // TouchEvent fallback strictly for environments or synthetic touch dispatches without PointerEvent precedence.
    handle.addEventListener(
      "touchstart",
      (e: TouchEvent) => {
        if (e.touches.length > 1) {
          forceReset();
          return;
        }
        if (
          activePointerId !== null ||
          performance.now() - lastPointerDownMs < MOBILE_SHEET_POINTER_DEDUPE_MS
        ) {
          return;
        }
        if (e.touches.length !== 1 || !canStartGestureOnTarget(e.target)) return;
        const touch = e.touches[0];
        if (!touch) return;
        activeTouchId = touch.identifier;
        beginGesture(touch.clientX, touch.clientY);
      },
      { passive: true, signal },
    );

    handle.addEventListener(
      "touchmove",
      (e: TouchEvent) => {
        if (activeTouchId === null) return;
        if (e.touches.length > 1) {
          forceReset();
          return;
        }
        const touch = Array.from(e.touches).find((t) => t.identifier === activeTouchId);
        if (!touch) return;
        const activeDrag = moveGesture(touch.clientX, touch.clientY);
        if (capturePointer && activeDrag && e.cancelable) {
          e.preventDefault();
        }
      },
      { passive: !capturePointer, signal },
    );

    handle.addEventListener(
      "touchend",
      (e: TouchEvent) => {
        if (activeTouchId === null) return;
        const touch = Array.from(e.changedTouches).find(
          (t) => t.identifier === activeTouchId,
        );
        if (!touch) return;
        endGesture(touch.clientX, touch.clientY);
      },
      { passive: true, signal },
    );

    handle.addEventListener(
      "touchcancel",
      () => {
        forceReset();
      },
      { passive: true, signal },
    );
  };

  attachSheetDragGesture(btnMobileSheetToggle, true);
  attachSheetDragGesture(cmdHeader, false);
  attachSheetDragGesture(cmdStatusRow, false);
  attachSheetDragGesture(cmdTelemetryRow, false);

  lastObservedPanelOpen = isPanelOpen();
  lastObservedMobileExpanded = isMobileExpanded();

  let commandPanelObserver: MutationObserver | null = null;
  if (commandPanel && typeof MutationObserver !== "undefined") {
    commandPanelObserver = new MutationObserver((records) => {
      const nextOpen = isPanelOpen();
      const nextExpanded = isMobileExpanded();
      const openChanged = nextOpen !== lastObservedPanelOpen;
      const expandedChanged = nextExpanded !== lastObservedMobileExpanded;

      // Skip zero-change inline transform mutations during 60–120fps drag/settle frames.
      if (!openChanged && !expandedChanged) {
        if (isSheetDraggingActive || isSheetSettlingActive) return;
        if (records.every((record) => record.attributeName === "style")) return;
      }

      lastObservedPanelOpen = nextOpen;
      lastObservedMobileExpanded = nextExpanded;

      if (openChanged && nextOpen) {
        warmKitchenIblIfNeeded();
      }
      if (openChanged && !nextOpen) {
        stopAllAnimationLoops();
        activeSheetGestureReset?.();
        clearSheetDragOffset(false);
        blurActiveInside(commandPanel);
      }

      if (
        expandedChanged &&
        pendingTapFlipBeforeTop !== null &&
        nextExpanded !== pendingTapFlipPrevExpanded
      ) {
        const beforeTop = pendingTapFlipBeforeTop;
        pendingTapFlipBeforeTop = null;
        animateSheetFlipTransition(beforeTop, 0.2);
      } else if (pendingTapFlipBeforeTop !== null && !expandedChanged) {
        pendingTapFlipBeforeTop = null;
      }

      syncActivityLoops();
    });
    commandPanelObserver.observe(commandPanel, {
      attributes: true,
      attributeFilter: ["class", "hidden", "aria-hidden", "inert", "style"],
    });
  }

  let stageStickyObserver: MutationObserver | null = null;
  if (stageSticky && typeof MutationObserver !== "undefined") {
    stageStickyObserver = new MutationObserver(() => {
      const nextChapter = stageSticky.dataset.chapter ?? "";
      const exitedActionChapter =
        lastObservedChapter === "in-action" &&
        nextChapter !== "" &&
        nextChapter !== "in-action";
      const enteredActionChapter =
        lastObservedChapter !== "in-action" && nextChapter === "in-action";
      lastObservedChapter = nextChapter;
      if (enteredActionChapter) {
        warmKitchenIblIfNeeded();
      }
      if ((exitedActionChapter || isSwitchedAwayFrom3DAction()) && !isPanelActiveOnScreen()) {
        stopAllAnimationLoops();
      }
      syncActivityLoops();
      if (enteredActionChapter && alertCardVisible && isCommandPanelThumbVisible()) {
        refreshAlertThumb();
      }
    });
    stageStickyObserver.observe(stageSticky, {
      attributes: true,
      attributeFilter: ["data-action-mode", "data-chapter"],
    });
  }

  let commandPanelIntersectionObserver: IntersectionObserver | null = null;
  if (commandPanel && typeof IntersectionObserver !== "undefined") {
    commandPanelIntersectionObserver = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        if (!entry) return;
        const nextIntersecting = entry.isIntersecting && entry.intersectionRatio > 0;
        if (nextIntersecting !== isPanelIntersecting) {
          isPanelIntersecting = nextIntersecting;
          syncActivityLoops();
        }
      },
      { threshold: [0, 0.01] },
    );
    commandPanelIntersectionObserver.observe(commandPanel);
  }

  // Details disclosure toggle listener (<details> native toggle or accessible button+panel)
  phoneDetailsEl?.addEventListener(
    "toggle",
    () => {
      syncDetailsDisclosureUI();
    },
    { signal },
  );
  if (!phoneDetailsEl && btnToggleDetails && externalDetailsPanel) {
    btnToggleDetails.addEventListener(
      "click",
      () => {
        setDetailsOpen(!detailsOpen);
      },
      { signal },
    );
  }

  // Primary state banner contextual action (e.g., "Deploy 180° arm now" after Hold, or "Simulate pan fire" when clear)
  phoneStateBannerAction?.addEventListener(
    "click",
    () => {
      if (stateBannerCommand === "deploy") {
        sendQuery("Deploy the fire blanket");
      } else if (stateBannerCommand === "ignite") {
        sendQuery("Simulate a pan fire");
      }
    },
    { signal },
  );

  // Smooth deployment replay button (0 -> 1 over 2s, or 8s with 0.25× Slow-Mo)
  btnReplayDeploy?.addEventListener(
    "click",
    () => {
      if (replayActive) {
        stopReplayAnimation();
      } else {
        manualInteractionLockedScroll = true;
        startReplayAnimation();
      }
    },
    { signal },
  );

  // Populate quick-prompt chips from QUICK_PROMPTS
  if (cmdQuickPrompts) {
    cmdQuickPrompts.replaceChildren();
    for (const item of QUICK_PROMPTS) {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = item.accent ? "cmd-chip cmd-chip--accent" : "cmd-chip";
      chip.textContent = item.label;
      chip.addEventListener("click", () => sendQuery(item.prompt), { signal });
      cmdQuickPrompts.appendChild(chip);
    }
  }

  // Push-alert quick action button (Deploy 180° arm now / Replay pan fire on demand)
  btnConfirmDeploy?.addEventListener(
    "click",
    () => {
      if (simState.manualStop || simState.status === "deploying") {
        return;
      }
      if (
        simState.blanketLoaded &&
        (simState.fireActive ||
          scrollChoreographyPhase === "approach" ||
          scrollChoreographyPhase === "fire")
      ) {
        manualInteractionLockedScroll = true;
        manualDeployInFlight = true;
        scrollChoreographyPhase = "deploying";
        demoExtinguishedChoice = "pending";
        if (!simState.fireActive) {
          simState = {
            ...simState,
            fireActive: true,
            status: "fire_detected",
            confidence: DEFAULT_FIRE_ALERT_CONFIDENCE,
          };
        }
        sendQuery("Deploy the fire blanket");
        return;
      }
      if (isMinimalDemoMode) {
        manualInteractionLockedScroll = true;
        manualDeployInFlight = false;
        scrollChoreographyPhase = "fire";
        demoExtinguishedChoice = "pending";
        sendQuery("Simulate a pan fire");
      }
    },
    { signal },
  );

  btnHoldDismiss?.addEventListener(
    "click",
    () => {
      if (
        alertDismissed ||
        !simState.fireActive ||
        simState.manualStop ||
        simState.status === "deploying"
      ) {
        return;
      }
      sendQuery("Hold / Dismiss");
    },
    { signal },
  );

  // Prominent Manual E-Stop / Reset toggle button
  cmdEstopBtn?.addEventListener(
    "click",
    () => {
      manualDeployInFlight = false;
      if (simState.manualStop) {
        manualInteractionLockedScroll = false;
        scrollChoreographyPhase = null;
        demoExtinguishedChoice = "pending";
        sendQuery("Reset manual stop and reload blanket");
      } else {
        sendQuery("Trigger manual emergency stop now");
      }
    },
    { signal },
  );

  // Minimal Main-Page Demo: "Is the fire extinguished?" Yes / No / Reset handlers
  btnDemoExtinguishedYes?.addEventListener(
    "click",
    () => {
      if (
        simState.manualStop ||
        simState.status === "deploying" ||
        simState.blanketLoaded
      ) {
        return;
      }
      manualInteractionLockedScroll = true;
      const wasDeployed = !simState.blanketLoaded;
      demoExtinguishedChoice = "yes";
      stopReplayAnimation();
      if (wasDeployed && currentScrubPct < 100) {
        setScrubberProgress(100);
        options.onDeployScrub?.(1);
      }
      simState = {
        ...simState,
        fireActive: false,
        status: "extinguished",
        confidence: 0,
      };
      livePanTempExtinguished = true;
      livePanTempC = EXTINGUISHED_RESIDUAL_TEMP_C;
      syncUI();
      triggerTactilePulse(extinguishedCheckCard);
      announceConsoleState("Fire confirmed extinguished. Pyro is holding safe standby.");
      // Keep the draped blanket intact when already deployed; otherwise clear active 3D flames via reset_system.
      options.onStateChange({ ...simState }, wasDeployed ? undefined : "reset_system");
    },
    { signal },
  );

  btnDemoExtinguishedNo?.addEventListener(
    "click",
    () => {
      if (
        simState.manualStop ||
        simState.status === "deploying" ||
        simState.blanketLoaded
      ) {
        return;
      }
      manualInteractionLockedScroll = true;
      demoExtinguishedChoice = "no";
      scrollChoreographyPhase = "fire";
      scrubberAvailable = false;
      stopReplayAnimation();
      stopStandaloneCoolingLoop();
      setScrubberProgress(0);
      simState = {
        ...simState,
        fireActive: true,
        blanketLoaded: true,
        status: "fire_detected",
        confidence: computeEffectiveConfidence(BASE_FIRE_CONFIDENCE, simState.sensitivity, true),
      };
      livePanTempExtinguished = false;
      livePanTempC = ACTIVE_FIRE_PAN_TEMP_C;
      syncUI();
      triggerTactilePulse(extinguishedCheckCard);
      announceConsoleState(
        "Fire still active. Evacuate and use a UL-listed Class K extinguisher.",
      );
      options.onStateChange({ ...simState }, "ignite_fire");
    },
    { signal },
  );

  btnDemoReset?.addEventListener(
    "click",
    () => {
      if (simState.manualStop) return;
      manualInteractionLockedScroll = true;
      manualDeployInFlight = false;
      scrollChoreographyPhase = "fire";
      demoExtinguishedChoice = "pending";
      sendQuery("Simulate a pan fire");
    },
    { signal },
  );

  // Chat form submission
  cmdForm?.addEventListener(
    "submit",
    (e) => {
      e.preventDefault();
      if (!cmdInput) return;
      const text = cmdInput.value.trim();
      if (!text) return;
      cmdInput.value = "";
      sendQuery(text);
      cmdInput.focus({ preventScroll: true });
    },
    { signal },
  );

  // Decluttered Quick-Prompts ("Commands") drawer toggle
  btnToggleQuick?.addEventListener(
    "click",
    () => {
      quickOpen = !quickOpen;
      syncQuickDrawerVisibility();
    },
    { signal },
  );

  // Collapsible raw JSON detection event viewer
  btnToggleJson?.addEventListener(
    "click",
    () => {
      jsonOpen = !jsonOpen;
      syncJsonDrawerVisibility();
    },
    { signal },
  );

  // Initialize live clock (only ticks while panel is onscreen & tab foregrounded), persistent telemetry,
  // Details disclosure, hardware bridge state, role switcher, drawers, scrubber, and welcome message
  updateClock();
  warmKitchenIblIfNeeded();

  if (telemetryStore.getEvents().length === 0 && simState.fireActive) {
    recordComplianceEvent(
      "detection",
      `${formatZoneDisplayName(simState.fireZone)} flare-up detected, ${simState.confidence.toFixed(1)}%`,
      {
        confidence: simState.confidence,
        operator: "Local UNO Q AI",
        metadata: { source: "initial_demo" },
      },
    );
  } else {
    renderTelemetry(telemetryStore.getEvents(), telemetryStore.getSummary());
  }

  syncHwBridgeControls(hwBridge.getState());
  ensureDetailsAuxContent();
  syncDetailsDisclosureUI();

  setScrubberProgress(100);
  syncSlowMoUI();
  syncRoleUI(true);
  syncQuickDrawerVisibility();
  syncJsonDrawerVisibility();
  syncUI();
  syncActivityLoops();

  if (cmdMessages) {
    cmdMessages.replaceChildren();
    if (simState.fireActive && !simState.manualStop) {
      appendMessage(
        "bot",
        formatAlertQuestion(simState.fireZone, simState.confidence),
        simState.confidence > AUTO_DEPLOY_CONFIDENCE_THRESHOLD
          ? AUTO_DEPLOY_STATUS_LABEL
          : "Fire detected",
        "is-alert",
      );
    } else {
      appendMessage(
        "bot",
        "Kitchen clear. Pyro is watching.",
        "Patrolling",
        "is-ok",
      );
    }
  }

  return {
    getState: () => ({ ...simState }),
    sendQuery,
    onDeploymentFinished,
    syncExternalFireToggle,
    syncScrollChoreography,
    setZone,
    setLiveConfidence,
    setLivePanTempC,
    recordFalseAlarmRejected,
    refreshAlertThumb,
    setDetailsOpen,
    dispose: () => {
      // Abort listeners and disconnect observers FIRST so DOM cleanup cannot re-trigger syncActivityLoops().
      listeners.abort();
      commandPanelObserver?.disconnect();
      commandPanelObserver = null;
      stageStickyObserver?.disconnect();
      stageStickyObserver = null;
      commandPanelIntersectionObserver?.disconnect();
      commandPanelIntersectionObserver = null;
      stopAllAnimationLoops();
      activeSheetGestureReset = null;
      pendingTapFlipBeforeTop = null;
      clearSheetDragOffset(false);
      finishSheetSettle();
      clearTactilePulse();
      if (commandPanel) {
        commandPanel.style.touchAction = "";
      }
      if (liveAnnouncer) {
        liveAnnouncer.textContent = "";
      }
      if (exportLogTimerId !== null) {
        window.clearTimeout(exportLogTimerId);
        exportLogTimerId = null;
      }
      if (exportCsvTimerId !== null) {
        window.clearTimeout(exportCsvTimerId);
        exportCsvTimerId = null;
      }
      if (resetShiftTimerId !== null) {
        window.clearTimeout(resetShiftTimerId);
        resetShiftTimerId = null;
      }
      if (mobileSheetDragSuppressTimerId !== null) {
        window.clearTimeout(mobileSheetDragSuppressTimerId);
        mobileSheetDragSuppressTimerId = null;
      }
      unsubscribeTelemetry();
      releaseFallbackStyles();
      void hwBridge.dispose();
    },
  };
}
