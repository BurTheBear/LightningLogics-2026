import "../styles/spec-drawer.css";
import { ROBOT_COMPONENTS } from "../data/components";
import { ENGINEERING_SPECS, type EngineeringSpecRow } from "../data/story";
import {
  cancelScramble,
  normalizeTelemetrySpacing,
  scrambleText,
} from "./telemetryScramble";

export interface SpecDrawerController {
  open: (highlightComponentId?: string) => void;
  close: () => void;
  isOpen: () => boolean;
  dispose: () => void;
}

export interface SpecDrawerOptions {
  onSelectPart: (componentId: string) => void;
  onFocusPart?: (componentId: string | null) => void;
  onExportGLB?: () => void | Promise<unknown>;
  onClose?: () => void;
}

interface MassGroupDefinition {
  readonly id: string;
  readonly label: string;
  readonly componentIds: readonly string[];
  readonly opacity: string;
}

interface ComputedMassGroup {
  readonly id: string;
  readonly label: string;
  readonly grams: number;
  readonly shareRatio: number;
  readonly sharePct: string;
  readonly partCount: number;
  readonly primaryComponentId: string;
  readonly opacity: string;
}

const BOM_TOTAL_LABEL = "Total assembled prototype, 296×242×305\u00A0mm";
const BOM_MASS_MIN_G = 900;
const BOM_MASS_MAX_G = 1500;
const CSV_CONFIRM_MS = 2200;
const GLB_STAGE_PACKING_MS = 650;
const GLB_CONFIRM_MS = 2600;
const DRAWER_EXIT_MS = 165;

const MASS_GROUP_DEFS: readonly MassGroupDefinition[] = [
  {
    id: "frame-drive",
    label: "Frame & Drive",
    componentIds: [
      "upper-deck",
      "lower-deck",
      "brass-standoffs",
      "tt-motors",
      "rubber-wheels",
      "freenove-shield",
      "battery-pack",
    ],
    opacity: "0.86",
  },
  {
    id: "ai-sensors",
    label: "AI & Sensors",
    componentIds: [
      "arduino-uno-q",
      "ai-camera",
      "ultrasonic-head",
      "led-and-ir",
    ],
    opacity: "0.52",
  },
  {
    id: "suppression-safety",
    label: "Suppression & Safety",
    componentIds: ["fire-blanket", "blanket-arm", "manual-stop"],
    opacity: "0.28",
  },
];

// Never return focus into the floating 3D component callout, hover pin,
// 3D canvas, Why Pyro focus cards, or a [data-component-id] part chip:
// focusing them re-triggers focusin/hover and can re-lock hover/pin state
// on that part (wheel hover -> click -> X -> scroll).
const UNSAFE_RETURN_FOCUS_SELECTOR = [
  "#component-callout",
  ".component-callout",
  "#callout-spec-btn",
  "#callout-mobile-close",
  "#hover-pin",
  ".hover-pin",
  "#sequential-part-label",
  ".sequential-part-label",
  "[data-sequential-part-label]",
  ".part-label-card",
  ".build-part-label",
  ".motion-part-label",
  "#part-rail",
  ".part-rail",
  ".part-chip",
  "#canvas-mount",
  ".canvas-mount",
  "canvas",
  "#why-pillars",
  ".why-pillar",
  "[data-signal-bus]",
  "[data-component-id]",
  "[data-inspect-part]",
  "[data-focus-part]",
].join(", ");


const PART_DETAIL_STYLE_ID = "spec-drawer-part-detail-styles";
let partDetailStyleRefCount = 0;

function acquirePartDetailStyles(): () => void {
  if (typeof document === "undefined" || !document.head) {
    return () => {};
  }
  partDetailStyleRefCount += 1;
  if (!document.getElementById(PART_DETAIL_STYLE_ID)) {
    const styleEl = document.createElement("style");
    styleEl.id = PART_DETAIL_STYLE_ID;
    styleEl.textContent = `
#spec-drawer .bom-part-detail {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  margin-top: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--sd-divider-subtle);
  cursor: default;
}
#spec-drawer .bom-part-detail[hidden] {
  display: none;
}
#spec-drawer .bom-part-detail-desc {
  margin: 0;
  max-width: none;
  font-size: var(--text-floor);
  line-height: 1.48;
  color: var(--sd-ink-secondary);
  text-wrap: pretty;
}
#spec-drawer .bom-ask-pyro-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 0;
  color: var(--sd-ink-secondary);
  font-size: var(--text-floor);
  font-weight: 500;
  letter-spacing: 0.005em;
  line-height: 1.35;
  text-decoration: none;
  text-underline-offset: 3px;
  text-decoration-thickness: 1px;
  text-decoration-color: var(--sd-ink-28);
  cursor: pointer;
  transition:
    color 160ms var(--ease-out-quint),
    text-decoration-color 160ms var(--ease-out-quint);
}
#spec-drawer .bom-ask-pyro-link:hover {
  color: var(--ink);
  text-decoration: underline;
  text-decoration-color: var(--sd-ink-36);
}
#spec-drawer .bom-ask-pyro-link:focus-visible {
  color: var(--ink);
  border-radius: var(--radius-chip);
  outline-offset: 4px;
}
@media screen and (max-width: 960px), (pointer: coarse) {
  #spec-drawer .bom-ask-pyro-link {
    min-height: 44px;
    min-width: 44px;
    padding: 8px 0;
  }
}
@media print {
  #spec-drawer .bom-ask-pyro-link {
    display: none;
  }
}
@media (prefers-reduced-motion: reduce) {
  #spec-drawer .bom-ask-pyro-link {
    transition: none;
  }
}
`;
    document.head.appendChild(styleEl);
  }
  let released = false;
  return () => {
    if (released) return;
    released = true;
    partDetailStyleRefCount = Math.max(0, partDetailStyleRefCount - 1);
    if (partDetailStyleRefCount === 0) {
      document.getElementById(PART_DETAIL_STYLE_ID)?.remove();
    }
  };
}

function ensureCloseButtonInlineSvg(closeBtn: HTMLButtonElement | null): void {
  if (!closeBtn) return;
  if (!closeBtn.getAttribute("aria-label")) {
    closeBtn.setAttribute("aria-label", "Close specifications drawer");
  }
  if (closeBtn.querySelector("svg")) return;

  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");

  const path = document.createElementNS(svgNs, "path");
  path.setAttribute("d", "M4 4L12 12M12 4L4 12");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.5");
  path.setAttribute("stroke-linecap", "round");
  svg.appendChild(path);

  closeBtn.replaceChildren(svg);
}

function formatDisplaySpecText(text: string): string {
  const cleaned = text
    .replace(/\s*[·•]\s*/g, ", ")
    .replace(/!+/g, ".")
    .replace(/\.\.\./g, "…")
    .replace(/(\d)\s*[xX]\s*(?=\d)/g, "$1×")
    .replace(/(\d)"/g, "$1″");
  return normalizeTelemetrySpacing(cleaned);
}

function normalizeSpecOverviewRow(spec: EngineeringSpecRow): {
  label: string;
  value: string;
  detail: string;
} {
  let value = spec.value;
  let detail = spec.detail;

  if (spec.id === "suppression" && !/aegis-?drag|passive|pre-spread/i.test(`${value} ${detail}`)) {
    value = "AEGIS-DRAG 14×14″ (35.5\u00A0cm) passive floor-dragging fiberglass fire blanket";
    detail =
      "Mounted flat on the passive AEGIS-DRAG carrier frame (0 arm motors) for dry smothering of small, contained pan fires at an exact 0.25\u00A0ft (7.62\u00A0cm) camera-to-fire stop so the front yellow fire blanket covers the fire directly, with zero water and no spill cleanup.";
  } else if (spec.id === "safety" && !/20%/i.test(`${value} ${detail}`)) {
    value = "Autonomous >20% fire lock + hardwired NC E-stop";
    detail =
      "Tracks with active 4WD tank-pivot turning to an exact 0.25\u00A0ft (7.62\u00A0cm) camera-to-fire stop once on-device fire confidence exceeds 20% (0 arm motors) so the front yellow fire blanket covers the fire directly; physical mushroom E-stop and <15\u00A0ms app E-stop cut 4WD drive power immediately.";
  }

  return {
    label: formatDisplaySpecText(spec.label),
    value: formatDisplaySpecText(value),
    detail: formatDisplaySpecText(detail),
  };
}

function isDocumentHidden(): boolean {
  return (
    typeof document !== "undefined" &&
    (document.visibilityState === "hidden" || document.hidden === true)
  );
}

type ExportVisualState = "idle" | "exporting" | "confirmed" | "error";

interface ExportButtonSlot {
  setState: (state: ExportVisualState, label: string, animate?: boolean) => void;
}

function createCheckSvg(): SVGSVGElement {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("class", "spec-export-icon");
  svg.setAttribute("width", "12");
  svg.setAttribute("height", "12");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");

  const path = document.createElementNS(svgNs, "path");
  path.setAttribute("d", "M3.25 8.5L6.5 11.75L12.75 4.75");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.75");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.appendChild(path);
  return svg;
}

function createAlertSvg(): SVGSVGElement {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("class", "spec-export-icon");
  svg.setAttribute("width", "12");
  svg.setAttribute("height", "12");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");

  const path = document.createElementNS(svgNs, "path");
  path.setAttribute("d", "M8 4.25V8.75M8 11.5H8.01");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.75");
  path.setAttribute("stroke-linecap", "round");
  svg.appendChild(path);
  return svg;
}

function createInspectArrowSvg(): SVGSVGElement {
  const svgNs = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgNs, "svg");
  svg.setAttribute("width", "12");
  svg.setAttribute("height", "12");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("fill", "none");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");

  const path = document.createElementNS(svgNs, "path");
  path.setAttribute("d", "M4.5 11.5L11.5 4.5M6.5 4.5H11.5V9.5");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.5");
  path.setAttribute("stroke-linecap", "round");
  path.setAttribute("stroke-linejoin", "round");
  svg.appendChild(path);
  return svg;
}

function createExportSpinner(): HTMLSpanElement {
  const spinner = document.createElement("span");
  spinner.className = "spec-export-spinner";
  spinner.setAttribute("aria-hidden", "true");
  return spinner;
}

function initExportButtonSlot(
  btn: HTMLButtonElement | null,
  idleLabel: string,
  sizerCandidates: ReadonlyArray<{ label: string; withIcon?: boolean }>,
): ExportButtonSlot | null {
  if (!btn) return null;

  const sizers: HTMLSpanElement[] = [];
  for (const candidate of [{ label: idleLabel, withIcon: false }, ...sizerCandidates]) {
    const sizer = document.createElement("span");
    sizer.className = "spec-export-sizer";
    sizer.setAttribute("aria-hidden", "true");
    if (candidate.withIcon) {
      sizer.appendChild(createCheckSvg());
    }
    const textSpan = document.createElement("span");
    textSpan.textContent = candidate.label;
    sizer.appendChild(textSpan);
    sizers.push(sizer);
  }

  const face = document.createElement("span");
  face.className = "spec-export-face";
  face.textContent = idleLabel;

  btn.dataset.exportState = "idle";
  btn.replaceChildren(...sizers, face);

  return {
    setState(state: ExportVisualState, label: string, animate = false) {
      btn.dataset.exportState = state;
      btn.classList.toggle("is-exporting", state === "exporting");
      btn.classList.toggle("is-confirmed", state === "confirmed");
      btn.classList.toggle("is-error", state === "error");

      const labelSpan = document.createElement("span");
      labelSpan.textContent = label;

      if (state === "exporting") {
        face.replaceChildren(createExportSpinner(), labelSpan);
      } else if (state === "confirmed") {
        face.replaceChildren(createCheckSvg(), labelSpan);
      } else if (state === "error") {
        face.replaceChildren(createAlertSvg(), labelSpan);
      } else {
        face.replaceChildren(labelSpan);
      }

      face.classList.remove("is-badge-enter");
      if (animate && !prefersReducedMotion()) {
        void face.offsetWidth;
        face.classList.add("is-badge-enter");
      }
    },
  };
}

function renderBannerMetadata(
  container: HTMLElement,
  totalMassLabel: string,
  partCount: number,
): void {
  container.classList.add("spec-banner-meta");
  const pairs: ReadonlyArray<readonly [string, string]> = [
    ["Envelope", "296×242×305\u00A0mm"],
    ["Mass", totalMassLabel],
    ["Parts", `${partCount}\u00A0subsystems`],
    ["Deploy", "AEGIS-DRAG (0 arm motors, >20% lock)"],
  ];
  const nodes: HTMLSpanElement[] = [];
  for (const [key, value] of pairs) {
    const pair = document.createElement("span");
    pair.className = "spec-banner-pair";

    const keyEl = document.createElement("span");
    keyEl.className = "spec-banner-key";
    keyEl.textContent = key;

    const valEl = document.createElement("span");
    valEl.className = "spec-banner-val tabular";
    valEl.textContent = value;

    pair.appendChild(keyEl);
    pair.appendChild(valEl);
    nodes.push(pair);
  }
  container.replaceChildren(...nodes);
}

function createBomPartMeta(material: string, interfaceSpec: string): HTMLSpanElement {
  const metaWrap = document.createElement("span");
  metaWrap.className = "bom-part-meta";

  const pairs: ReadonlyArray<readonly [string, string]> = [
    ["Material", formatDisplaySpecText(material)],
    ["Interface", formatDisplaySpecText(interfaceSpec)],
  ];

  for (const [key, value] of pairs) {
    const row = document.createElement("span");
    row.className = "bom-meta-pair";

    const keyEl = document.createElement("span");
    keyEl.className = "bom-meta-key";
    keyEl.textContent = `${key}:`;

    const valEl = document.createElement("span");
    valEl.className = "bom-meta-val";
    valEl.textContent = value;

    row.appendChild(keyEl);
    row.appendChild(valEl);
    metaWrap.appendChild(row);
  }

  return metaWrap;
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

function isUnsafeReturnFocusTarget(el: HTMLElement | null): boolean {
  if (!el) return false;
  return Boolean(el.closest(UNSAFE_RETURN_FOCUS_SELECTOR));
}

function isEligibleReturnFocus(el: HTMLElement | null, drawer: HTMLElement): el is HTMLElement {
  if (!el || !el.isConnected) return false;
  if (el === document.body || el === document.documentElement) return false;
  if (drawer.contains(el)) return false;
  if (isUnsafeReturnFocusTarget(el)) {
    return false;
  }
  if (el.hasAttribute("hidden") || el.closest('[hidden], [aria-hidden="true"], [inert]')) {
    return false;
  }
  if ("disabled" in el && Boolean((el as HTMLButtonElement).disabled)) {
    return false;
  }
  if (el.getClientRects().length === 0) return false;
  if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
    const style = window.getComputedStyle(el);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.pointerEvents === "none" ||
      Number.parseFloat(style.opacity) === 0
    ) {
      return false;
    }
  }
  return true;
}

function parseComponentMassGrams(massG: string): number {
  const match = /^\s*(\d+(?:\.\d+)?)\s*g\b/i.exec(massG) ?? /(\d+(?:\.\d+)?)/.exec(massG);
  if (!match) return 0;
  const parsed = Number.parseFloat(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function computeMassMetrics(): {
  totalMassG: number;
  maxComponentMassG: number;
  withinSpecRange: boolean;
  groups: ComputedMassGroup[];
  componentToGroupId: Map<string, string>;
} {
  let total = 0;
  let maxPart = 0;
  const massById = new Map<string, number>();

  for (const comp of ROBOT_COMPONENTS) {
    const grams = parseComponentMassGrams(comp.massG);
    massById.set(comp.id, grams);
    total += grams;
    if (grams > maxPart) maxPart = grams;
  }

  const totalMassG = Math.round(total) || 1134;
  const maxComponentMassG = maxPart || 148;
  const withinSpecRange = totalMassG >= BOM_MASS_MIN_G && totalMassG <= BOM_MASS_MAX_G;

  const assigned = new Set<string>();
  const componentToGroupId = new Map<string, string>();
  const groups: ComputedMassGroup[] = [];

  for (const def of MASS_GROUP_DEFS) {
    let groupGrams = 0;
    let partCount = 0;
    let primaryId = "";
    let primaryGrams = -1;

    for (const id of def.componentIds) {
      const grams = massById.get(id);
      if (grams === undefined) continue;
      assigned.add(id);
      componentToGroupId.set(id, def.id);
      groupGrams += grams;
      partCount += 1;
      if (grams > primaryGrams) {
        primaryGrams = grams;
        primaryId = id;
      }
    }

    if (partCount > 0 && primaryId) {
      const shareRatio = totalMassG > 0 ? groupGrams / totalMassG : 0;
      groups.push({
        id: def.id,
        label: def.label,
        grams: Math.round(groupGrams),
        shareRatio,
        sharePct: `${(shareRatio * 100).toFixed(1)}%`,
        partCount,
        primaryComponentId: primaryId,
        opacity: def.opacity,
      });
    }
  }

  // Account for any future ungrouped component so group totals always sum to 100%
  let otherGrams = 0;
  let otherCount = 0;
  let otherPrimaryId = "";
  let otherPrimaryGrams = -1;
  for (const comp of ROBOT_COMPONENTS) {
    if (assigned.has(comp.id)) continue;
    const grams = massById.get(comp.id) ?? 0;
    componentToGroupId.set(comp.id, "other");
    otherGrams += grams;
    otherCount += 1;
    if (grams > otherPrimaryGrams) {
      otherPrimaryGrams = grams;
      otherPrimaryId = comp.id;
    }
  }
  if (otherCount > 0 && otherPrimaryId) {
    const shareRatio = totalMassG > 0 ? otherGrams / totalMassG : 0;
    groups.push({
      id: "other",
      label: "Additional hardware",
      grams: Math.round(otherGrams),
      shareRatio,
      sharePct: `${(shareRatio * 100).toFixed(1)}%`,
      partCount: otherCount,
      primaryComponentId: otherPrimaryId,
      opacity: "0.18",
    });
  }

  return {
    totalMassG,
    maxComponentMassG,
    withinSpecRange,
    groups,
    componentToGroupId,
  };
}

function createMassCellContent(
  formattedMass: string,
  barRatio: number,
  sharePctLabel: string,
  isTotalRow = false,
  rowIndex = 0,
  totalMassLabel?: string,
): HTMLDivElement {
  const wrap = document.createElement("div");
  wrap.className = "bom-mass-cell";

  const valueEl = document.createElement("span");
  valueEl.className = "bom-mass-value tabular";
  valueEl.textContent = formattedMass;

  const shareRow = document.createElement("span");
  shareRow.className = "bom-mass-share";

  const trackEl = document.createElement("span");
  trackEl.className = "bom-mass-track";
  trackEl.setAttribute("aria-hidden", "true");

  const fillEl = document.createElement("span");
  fillEl.className = "bom-mass-fill";
  const clampedScale = isTotalRow
    ? 1
    : Math.max(0.06, Math.min(1, Number.isFinite(barRatio) ? barRatio : 0));
  fillEl.style.setProperty("--mass-share", clampedScale.toFixed(4));
  fillEl.style.setProperty("--mass-bar-delay", `${Math.min(240, rowIndex * 16)}ms`);
  trackEl.appendChild(fillEl);

  const pctEl = document.createElement("span");
  pctEl.className = "bom-mass-pct tabular";
  pctEl.textContent = sharePctLabel;
  pctEl.setAttribute(
    "aria-label",
    totalMassLabel
      ? `${sharePctLabel} of ${totalMassLabel} total mass`
      : `${sharePctLabel} of total mass`,
  );

  shareRow.appendChild(trackEl);
  shareRow.appendChild(pctEl);

  wrap.appendChild(valueEl);
  wrap.appendChild(shareRow);
  return wrap;
}

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(", ");

function getEl<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

function escapeCsvCell(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function downloadBomCsv(totalMassG: number): string {
  const header = [
    "#",
    "Component",
    "Subsystem",
    "Specification",
    "Material",
    "Interface",
    "Mass",
    "Mass Share (%)",
  ];
  const rows = ROBOT_COMPONENTS.map((comp, idx) => {
    const grams = parseComponentMassGrams(comp.massG);
    const pct = totalMassG > 0 ? ((grams / totalMassG) * 100).toFixed(1) : "0.0";
    return [
      String(idx + 1).padStart(2, "0"),
      formatDisplaySpecText(comp.name),
      formatDisplaySpecText(comp.subsystem),
      formatDisplaySpecText(comp.spec),
      formatDisplaySpecText(comp.material),
      formatDisplaySpecText(comp.interfaceSpec),
      formatDisplaySpecText(comp.massG),
      `${pct}%`,
    ];
  });
  const totalRow = [
    "",
    BOM_TOTAL_LABEL,
    `${ROBOT_COMPONENTS.length} subsystems`,
    "",
    "",
    "",
    `${totalMassG.toLocaleString("en-US")} g`,
    "100.0%",
  ];
  const csvLines = [header, ...rows, totalRow]
    .map((cols) => cols.map(escapeCsvCell).join(","))
    .join("\r\n");
  const blob = new Blob([`\uFEFF${csvLines}\r\n`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = "pyrobot-4wd-bom.csv";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  return url;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter((el) => {
    if (el.tabIndex < 0) return false;
    if (el.hasAttribute("hidden") || el.closest('[hidden], [aria-hidden="true"], [inert]')) {
      return false;
    }
    if (el.getClientRects().length === 0) return false;
    if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") {
        return false;
      }
    }
    return true;
  });
}

export function initSpecDrawer(options: SpecDrawerOptions): SpecDrawerController {
  const drawer = getEl<HTMLElement>("spec-drawer");
  const drawerPanel = drawer?.querySelector<HTMLElement>(".spec-drawer-panel") ?? null;
  const drawerBody = drawer?.querySelector<HTMLElement>(".spec-drawer-body") ?? null;
  const closeBtn = getEl<HTMLButtonElement>("spec-drawer-close");
  const overviewGrid = getEl<HTMLElement>("spec-overview-grid");
  const bomBody = getEl<HTMLTableSectionElement>("spec-bom-body");
  const exportCsvBtn = getEl<HTMLButtonElement>("btn-export-csv");
  const exportGlbBtn = getEl<HTMLButtonElement>("btn-export-glb");

  ensureCloseButtonInlineSvg(closeBtn);
  const releasePartDetailStyles = acquirePartDetailStyles();

  const listeners = new AbortController();
  const { signal } = listeners;

  const {
    totalMassG,
    maxComponentMassG,
    withinSpecRange,
    groups: massGroups,
    componentToGroupId,
  } = computeMassMetrics();
  const formattedTotalG = totalMassG.toLocaleString("en-US");
  const totalMassLabel = `${formattedTotalG}\u00A0g`;
  const rowMap = new Map<string, HTMLTableRowElement>();
  const buttonMap = new Map<string, HTMLButtonElement>();
  const detailMap = new Map<string, HTMLDivElement>();
  const groupButtonMap = new Map<string, HTMLButtonElement>();
  const segmentMap = new Map<string, HTMLSpanElement>();
  const groupById = new Map(massGroups.map((g) => [g.id, g]));
  const orderedGroupButtons: HTMLButtonElement[] = [];
  const componentMap = new Map(ROBOT_COMPONENTS.map((c) => [c.id, c]));
  const orderedComponentIds: string[] = [];

  let openState = false;
  let closingForSelection = false;
  let highlightedId: string | null = null;
  let activeGroupFilter: string | null = null;
  let hoveredGroupId: string | null = null;
  let allFilterBtn: HTMLButtonElement | null = null;
  let filterGroupsEl: HTMLDivElement | null = null;
  let filterIndicatorEl: HTMLSpanElement | null = null;
  let filterIndicatorObserver: ResizeObserver | null = null;
  let rowCountEl: HTMLSpanElement | null = null;
  let summaryPrefixEl: HTMLSpanElement | null = null;
  let summaryMassEl: HTMLSpanElement | null = null;
  let summaryContextEl: HTMLSpanElement | null = null;
  let totalLabelTd: HTMLTableCellElement | null = null;
  let totalCountTd: HTMLTableCellElement | null = null;
  let totalMassValEl: HTMLSpanElement | null = null;
  let totalMassFillEl: HTMLSpanElement | null = null;
  let totalMassPctEl: HTMLSpanElement | null = null;
  let lastSummaryMassText = "";
  let bomTableEl: HTMLTableElement | null = null;
  let activeRovingIndex = 0;
  let suppressNextFocusScroll = false;
  let lastFocusedPartId: string | null = null;
  let returnFocusEl: HTMLElement | null = null;
  let scrollFrameId: number | null = null;
  let barsFrameId: number | null = null;
  let statusFrameId: number | null = null;
  let closeTimerId: number | null = null;
  let closeAnimAbort: AbortController | null = null;
  let csvFeedbackTimerId: number | null = null;
  let glbStageTimerId: number | null = null;
  let glbFeedbackTimerId: number | null = null;
  let csvRevokeTimerId: number | null = null;
  let pendingCsvObjectUrl: string | null = null;
  let glbExporting = false;
  let glbExportSeq = 0;

  const defaultCsvLabel = exportCsvBtn?.textContent?.trim() || "Export CSV";
  const defaultGlbLabel = exportGlbBtn?.textContent?.trim() || "Export GLB";
  const csvButtonSlot = initExportButtonSlot(exportCsvBtn, defaultCsvLabel, [
    { label: "CSV saved", withIcon: true },
    { label: "CSV failed", withIcon: true },
  ]);
  const glbButtonSlot = initExportButtonSlot(exportGlbBtn, defaultGlbLabel, [
    { label: "Exporting…", withIcon: true },
    { label: "Packing GLB…", withIcon: true },
    { label: "GLB saved", withIcon: true },
    { label: "GLB failed", withIcon: true },
  ]);
  const massBudgetRangeLabel = `${BOM_MASS_MIN_G.toLocaleString("en-US")}–${BOM_MASS_MAX_G.toLocaleString("en-US")}\u00A0g`;

  // Keep the hero banner caption & alt single-source-of-truth synced as clean label/value pairs
  const bannerMetaEl = drawer?.querySelector<HTMLElement>(".spec-hero-banner figcaption .tabular");
  if (bannerMetaEl) {
    renderBannerMetadata(bannerMetaEl, totalMassLabel, ROBOT_COMPONENTS.length);
  }
  const bannerImg = drawer?.querySelector<HTMLImageElement>(".spec-hero-banner img");
  if (bannerImg && !/aegis-?drag/i.test(bannerImg.alt)) {
    bannerImg.alt =
      "PyroBot 4WD fire-blanket rover prototype in a dark studio showing the Qualcomm Arduino UNO Q, elevated Logitech C925e webcam mast, dedicated 2″×3″ USB-C power bank bay, and passive AEGIS-DRAG 14×14-inch fiberglass blanket (0 arm motors)";
  }

  // Dedicated screen-reader live region for crisp export & inspection status feedback
  let statusRegion: HTMLSpanElement | null = null;
  if (drawer) {
    statusRegion = drawer.querySelector<HTMLSpanElement>("#spec-drawer-status");
    if (!statusRegion) {
      statusRegion = document.createElement("span");
      statusRegion.id = "spec-drawer-status";
      statusRegion.className = "spec-sr-status";
      statusRegion.setAttribute("role", "status");
      statusRegion.setAttribute("aria-live", "polite");
      statusRegion.setAttribute("aria-atomic", "true");
      drawer.appendChild(statusRegion);
    }
  }

  const cancelAllPendingFrames = () => {
    if (scrollFrameId !== null) {
      window.cancelAnimationFrame(scrollFrameId);
      scrollFrameId = null;
    }
    if (barsFrameId !== null) {
      window.cancelAnimationFrame(barsFrameId);
      barsFrameId = null;
    }
    if (statusFrameId !== null) {
      window.cancelAnimationFrame(statusFrameId);
      statusFrameId = null;
    }
  };

  const cancelPendingCloseTransition = () => {
    if (closeTimerId !== null) {
      window.clearTimeout(closeTimerId);
      closeTimerId = null;
    }
    if (closeAnimAbort !== null) {
      closeAnimAbort.abort();
      closeAnimAbort = null;
    }
  };

  const resetCsvButtonState = () => {
    if (csvFeedbackTimerId !== null) {
      window.clearTimeout(csvFeedbackTimerId);
      csvFeedbackTimerId = null;
    }
    if (csvButtonSlot) {
      csvButtonSlot.setState("idle", defaultCsvLabel, false);
    }
  };

  const clearGlbStageTimer = () => {
    if (glbStageTimerId !== null) {
      window.clearTimeout(glbStageTimerId);
      glbStageTimerId = null;
    }
  };

  const resetGlbButtonState = (force = false) => {
    if (glbFeedbackTimerId !== null) {
      window.clearTimeout(glbFeedbackTimerId);
      glbFeedbackTimerId = null;
    }
    if (force || !glbExporting) {
      clearGlbStageTimer();
      if (exportGlbBtn) {
        exportGlbBtn.removeAttribute("aria-disabled");
        exportGlbBtn.removeAttribute("aria-busy");
        glbButtonSlot?.setState("idle", defaultGlbLabel, false);
      }
    }
  };

  const clearAllRowPulseAnimations = () => {
    for (const row of rowMap.values()) {
      row.classList.remove("is-sync-pulse", "is-filter-reveal");
    }
  };

  const revokePendingCsvUrl = () => {
    if (csvRevokeTimerId !== null) {
      window.clearTimeout(csvRevokeTimerId);
      csvRevokeTimerId = null;
    }
    if (pendingCsvObjectUrl !== null) {
      URL.revokeObjectURL(pendingCsvObjectUrl);
      pendingCsvObjectUrl = null;
    }
  };

  const hasHigherPriorityModalOpen = (): boolean => {
    const mediaModal = getEl<HTMLElement>("media-modal");
    const shortcutsModal = getEl<HTMLElement>("shortcuts-modal");
    return Boolean((mediaModal && !mediaModal.hidden) || (shortcutsModal && !shortcutsModal.hidden));
  };

  const syncFocusedPart = (componentId: string | null) => {
    if (lastFocusedPartId === componentId) return;
    lastFocusedPartId = componentId;
    options.onFocusPart?.(componentId);
    if (drawer && typeof CustomEvent === "function") {
      const idx = componentId ? orderedComponentIds.indexOf(componentId) : -1;
      drawer.dispatchEvent(
        new CustomEvent("pyrobot:spec-part-focus", {
          bubbles: true,
          detail: {
            componentId,
            index: idx,
            total: orderedComponentIds.length,
          },
        }),
      );
    }
  };

  const syncRovingTabIndex = (targetIndex: number) => {
    if (orderedComponentIds.length === 0) return;
    const clamped = Math.max(0, Math.min(orderedComponentIds.length - 1, targetIndex));
    activeRovingIndex = clamped;
    for (let i = 0; i < orderedComponentIds.length; i += 1) {
      const btn = buttonMap.get(orderedComponentIds[i]);
      if (btn) {
        btn.tabIndex = i === clamped ? 0 : -1;
      }
    }
  };

  const getNavigableComponentIds = (): string[] => {
    if (!activeGroupFilter) return orderedComponentIds;
    const filtered = orderedComponentIds.filter(
      (id) => componentToGroupId.get(id) === activeGroupFilter,
    );
    return filtered.length > 0 ? filtered : orderedComponentIds;
  };

  const syncFilterIndicator = (instant = false) => {
    if (!filterGroupsEl || !filterIndicatorEl) return;
    const activeBtn = activeGroupFilter
      ? (groupButtonMap.get(activeGroupFilter) ?? allFilterBtn)
      : allFilterBtn;
    if (!activeBtn) {
      filterGroupsEl.classList.remove("has-indicator");
      filterIndicatorEl.classList.remove("is-ready");
      return;
    }
    const w = activeBtn.offsetWidth;
    const h = activeBtn.offsetHeight;
    if (w <= 0 || h <= 0) {
      filterGroupsEl.classList.remove("has-indicator");
      filterIndicatorEl.classList.remove("is-ready");
      return;
    }
    const noMotion = instant || prefersReducedMotion() || !filterIndicatorEl.classList.contains("is-ready");
    if (noMotion) {
      filterIndicatorEl.classList.add("is-instant");
    }
    const nextW = `${w}px`;
    const nextH = `${h}px`;
    const nextTransform = `translate3d(${activeBtn.offsetLeft}px, ${activeBtn.offsetTop}px, 0)`;
    if (filterIndicatorEl.style.width !== nextW) {
      filterIndicatorEl.style.width = nextW;
    }
    if (filterIndicatorEl.style.height !== nextH) {
      filterIndicatorEl.style.height = nextH;
    }
    if (filterIndicatorEl.style.transform !== nextTransform) {
      filterIndicatorEl.style.transform = nextTransform;
    }
    filterIndicatorEl.classList.add("is-ready");
    filterGroupsEl.classList.add("has-indicator");
    if (noMotion) {
      void filterIndicatorEl.offsetWidth;
      filterIndicatorEl.classList.remove("is-instant");
    }
  };

  const syncFooterSubtotal = (activeGroup: ComputedMassGroup | null) => {
    if (!totalLabelTd || !totalCountTd || !totalMassValEl || !totalMassFillEl || !totalMassPctEl) {
      return;
    }
    if (activeGroup) {
      const groupMassLabel = `${activeGroup.grams.toLocaleString("en-US")}\u00A0g`;
      totalLabelTd.textContent = `${activeGroup.label} subtotal (${activeGroup.partCount} of ${ROBOT_COMPONENTS.length}\u00A0parts)`;
      totalCountTd.textContent = `${activeGroup.partCount}\u00A0${activeGroup.partCount === 1 ? "subsystem" : "subsystems"}`;
      totalMassValEl.textContent = groupMassLabel;
      totalMassFillEl.style.setProperty(
        "--mass-share",
        Math.max(0.06, Math.min(1, activeGroup.shareRatio)).toFixed(4),
      );
      totalMassPctEl.textContent = activeGroup.sharePct;
      totalMassPctEl.setAttribute(
        "aria-label",
        `${activeGroup.sharePct} of ${totalMassLabel} total mass`,
      );
    } else {
      totalLabelTd.textContent = BOM_TOTAL_LABEL;
      totalCountTd.textContent = `${ROBOT_COMPONENTS.length}\u00A0subsystems`;
      totalMassValEl.textContent = totalMassLabel;
      totalMassFillEl.style.setProperty("--mass-share", "1");
      totalMassPctEl.textContent = "100%";
      totalMassPctEl.setAttribute("aria-label", `100% of ${totalMassLabel} total mass`);
    }
  };

  const syncActiveMassGroup = (componentId?: string | null, animateSummary = false) => {
    const highlightedGroupId = componentId
      ? (componentToGroupId.get(componentId) ?? null)
      : null;

    if (allFilterBtn) {
      const isAllActive = activeGroupFilter === null;
      allFilterBtn.classList.toggle("is-active", isAllActive);
      allFilterBtn.setAttribute("aria-pressed", isAllActive ? "true" : "false");
    }

    for (const [groupId, btn] of groupButtonMap) {
      const isFilterActive = activeGroupFilter === groupId;
      const containsHighlighted =
        activeGroupFilter === null && highlightedGroupId === groupId;
      const isHoverPreview = hoveredGroupId === groupId;
      btn.classList.toggle("is-active", isFilterActive);
      btn.classList.toggle("is-contains-active", containsHighlighted);
      btn.classList.toggle("is-hover-preview", isHoverPreview);
      btn.setAttribute("aria-pressed", isFilterActive ? "true" : "false");
    }

    for (const [groupId, seg] of segmentMap) {
      const isFilterMatch = activeGroupFilter !== null && activeGroupFilter === groupId;
      const isFilterMuted = activeGroupFilter !== null && activeGroupFilter !== groupId;
      const isHoverPreview = hoveredGroupId === groupId;
      seg.classList.toggle("is-filter-match", isFilterMatch);
      seg.classList.toggle("is-filter-muted", isFilterMuted);
      seg.classList.toggle("is-hover-preview", isHoverPreview);
    }

    const activeGroup = activeGroupFilter ? (groupById.get(activeGroupFilter) ?? null) : null;

    if (rowCountEl) {
      const visibleCount = activeGroup ? activeGroup.partCount : ROBOT_COMPONENTS.length;
      const nextCountLabel = `${visibleCount}\u00A0/\u00A0${ROBOT_COMPONENTS.length}\u00A0parts`;
      if (rowCountEl.textContent !== nextCountLabel) {
        rowCountEl.textContent = nextCountLabel;
      }
      rowCountEl.dataset.visibleCount = String(visibleCount);
    }

    syncFooterSubtotal(activeGroup);

    if (summaryPrefixEl && summaryMassEl && summaryContextEl) {
      const nextMassText = activeGroup
        ? `${activeGroup.grams.toLocaleString("en-US")}\u00A0g`
        : totalMassLabel;

      if (activeGroup) {
        summaryPrefixEl.textContent = `${activeGroup.label}:`;
        summaryPrefixEl.hidden = false;
        summaryContextEl.textContent = `(${activeGroup.sharePct} of ${totalMassLabel} total)`;
      } else {
        summaryPrefixEl.textContent = "";
        summaryPrefixEl.hidden = true;
        summaryContextEl.textContent = `across ${ROBOT_COMPONENTS.length}\u00A0parts (${massBudgetRangeLabel} prototype range)`;
      }

      if (nextMassText !== lastSummaryMassText) {
        lastSummaryMassText = nextMassText;
        if (animateSummary && openState) {
          scrambleText(summaryMassEl, nextMassText, 220);
        } else {
          cancelScramble(summaryMassEl);
          summaryMassEl.textContent = nextMassText;
        }
      }
    }

    syncFilterIndicator(!animateSummary || !openState);
  };

  const applySubsystemFilter = (
    groupId: string | null,
    filterOptions: {
      focusFirst?: boolean;
      scrollFirst?: boolean;
      announce?: boolean;
    } = {},
  ) => {
    const nextGroup = groupId && groupById.has(groupId) ? groupId : null;
    const filterChanged = activeGroupFilter !== nextGroup;
    activeGroupFilter = nextGroup;

    if (bomTableEl) {
      if (nextGroup) {
        bomTableEl.dataset.activeFilter = nextGroup;
      } else {
        delete bomTableEl.dataset.activeFilter;
      }
    }

    const shouldRevealRows =
      filterChanged && openState && Boolean(filterOptions.announce) && !prefersReducedMotion();

    let firstMatchId: string | null = null;
    for (const compId of orderedComponentIds) {
      const row = rowMap.get(compId);
      if (!row) continue;
      row.classList.remove("is-filter-reveal");
      if (!nextGroup) {
        const wasHidden = row.classList.contains("is-filter-hidden");
        row.classList.remove("is-filter-match", "is-filter-hidden");
        row.removeAttribute("aria-hidden");
        delete row.dataset.filterMatch;
        if (shouldRevealRows && wasHidden) {
          void row.offsetWidth;
          row.classList.add("is-filter-reveal");
        }
        if (firstMatchId === null) {
          firstMatchId = compId;
        }
      } else {
        const isMatch = componentToGroupId.get(compId) === nextGroup;
        row.classList.toggle("is-filter-match", isMatch);
        row.classList.toggle("is-filter-hidden", !isMatch);
        if (isMatch) {
          row.removeAttribute("aria-hidden");
          if (shouldRevealRows) {
            void row.offsetWidth;
            row.classList.add("is-filter-reveal");
          }
        } else {
          row.setAttribute("aria-hidden", "true");
        }
        row.dataset.filterMatch = isMatch ? "true" : "false";
        if (isMatch && firstMatchId === null) {
          firstMatchId = compId;
        }
      }
    }

    if (nextGroup && highlightedId && componentToGroupId.get(highlightedId) !== nextGroup) {
      const hiddenRow = rowMap.get(highlightedId);
      if (hiddenRow) {
        hiddenRow.classList.remove("is-highlighted", "is-active", "is-sync-pulse");
        hiddenRow.removeAttribute("aria-current");
        delete hiddenRow.dataset.highlighted;
        const hiddenBtn = buttonMap.get(highlightedId);
        hiddenBtn?.removeAttribute("aria-current");
        hiddenBtn?.setAttribute("aria-pressed", "false");
        const hiddenDetail = detailMap.get(highlightedId);
        if (hiddenDetail) {
          hiddenDetail.hidden = true;
        }
      }
      highlightedId = null;
      syncFocusedPart(null);
    }

    if (nextGroup && firstMatchId) {
      const currentRovingId = orderedComponentIds[activeRovingIndex];
      if (componentToGroupId.get(currentRovingId) !== nextGroup) {
        const firstIdx = orderedComponentIds.indexOf(firstMatchId);
        if (firstIdx !== -1) {
          syncRovingTabIndex(firstIdx);
        }
      }
    }

    syncActiveMassGroup(highlightedId, Boolean(filterOptions.announce));

    if (nextGroup && firstMatchId && (filterOptions.scrollFirst || filterOptions.focusFirst)) {
      const targetIndex = orderedComponentIds.indexOf(firstMatchId);
      if (targetIndex !== -1) {
        if (filterOptions.focusFirst) {
          navigateToComponentIndex(targetIndex, {
            focus: true,
            scrollBlock: "nearest",
            announce: false,
            pulseSync: true,
          });
        } else {
          const firstRow = rowMap.get(firstMatchId);
          if (firstRow) {
            scrollRowIntoDrawer(firstRow, "nearest");
          }
        }
      }
    }

    if (filterOptions.announce) {
      const activeGroup = nextGroup ? (groupById.get(nextGroup) ?? null) : null;
      if (activeGroup) {
        const groupGramsLabel = `${activeGroup.grams.toLocaleString("en-US")}\u00A0g`;
        announceStatus(
          `Showing ${activeGroup.partCount} of ${ROBOT_COMPONENTS.length} parts in ${activeGroup.label}, ${groupGramsLabel} (${activeGroup.sharePct} of ${totalMassLabel} total).`,
          true,
        );
      } else {
        announceStatus(
          `Showing all ${ROBOT_COMPONENTS.length} parts, ${totalMassLabel} total (${massBudgetRangeLabel} prototype range).`,
          true,
        );
      }
    }
  };

  const scrollRowIntoDrawer = (
    row: HTMLTableRowElement,
    block: "center" | "nearest",
    instant = false,
  ) => {
    const behavior: ScrollBehavior = instant || prefersReducedMotion() ? "auto" : "smooth";
    if (drawerBody && drawerBody.scrollHeight > drawerBody.clientHeight + 1) {
      const bodyRect = drawerBody.getBoundingClientRect();
      const rowRect = row.getBoundingClientRect();
      const rowTopInBody = rowRect.top - bodyRect.top + drawerBody.scrollTop;
      const rowBottomInBody = rowTopInBody + rowRect.height;

      let targetScrollTop = drawerBody.scrollTop;
      if (block === "center") {
        targetScrollTop = rowTopInBody - (drawerBody.clientHeight - rowRect.height) * 0.5;
      } else {
        const margin = 16;
        if (rowTopInBody < drawerBody.scrollTop + margin) {
          targetScrollTop = rowTopInBody - margin;
        } else if (rowBottomInBody > drawerBody.scrollTop + drawerBody.clientHeight - margin) {
          targetScrollTop = rowBottomInBody - drawerBody.clientHeight + margin;
        } else {
          return;
        }
      }

      const maxScrollTop = Math.max(0, drawerBody.scrollHeight - drawerBody.clientHeight);
      const clampedTop = Math.max(0, Math.min(maxScrollTop, targetScrollTop));
      if (typeof drawerBody.scrollTo === "function") {
        drawerBody.scrollTo({ top: clampedTop, behavior });
      } else {
        drawerBody.scrollTop = clampedTop;
      }
      return;
    }

    row.scrollIntoView({ behavior, block });
  };

  const announceStatus = (message: string, immediate = false) => {
    if (!statusRegion || signal.aborted || !openState) return;
    if (statusFrameId !== null) {
      window.cancelAnimationFrame(statusFrameId);
      statusFrameId = null;
    }
    if (
      immediate ||
      prefersReducedMotion() ||
      isDocumentHidden() ||
      typeof window === "undefined" ||
      typeof window.requestAnimationFrame !== "function"
    ) {
      statusRegion.textContent = message;
      return;
    }
    // Clear then re-apply on next frame so repeated identical actions still announce cleanly
    statusRegion.textContent = "";
    statusFrameId = window.requestAnimationFrame(() => {
      statusFrameId = null;
      if (!statusRegion || signal.aborted || !openState) return;
      statusRegion.textContent = message;
    });
  };

  const setRowDetailExpanded = (componentId: string, expanded: boolean) => {
    const detailEl = detailMap.get(componentId);
    if (detailEl) {
      detailEl.hidden = !expanded;
    }
  };

  const setHighlightedRow = (
    componentId?: string,
    pulseSync = false,
  ): HTMLTableRowElement | null => {
    if (highlightedId && highlightedId !== componentId) {
      const prevRow = rowMap.get(highlightedId);
      if (prevRow) {
        prevRow.classList.remove("is-highlighted", "is-active", "is-sync-pulse");
        prevRow.removeAttribute("aria-current");
        delete prevRow.dataset.highlighted;
        const prevBtn = buttonMap.get(highlightedId);
        prevBtn?.removeAttribute("aria-current");
        prevBtn?.setAttribute("aria-pressed", "false");
      }
      setRowDetailExpanded(highlightedId, false);
      highlightedId = null;
    }

    if (!componentId) {
      if (highlightedId) {
        const prevRow = rowMap.get(highlightedId);
        if (prevRow) {
          prevRow.classList.remove("is-highlighted", "is-active", "is-sync-pulse");
          prevRow.removeAttribute("aria-current");
          delete prevRow.dataset.highlighted;
          const prevBtn = buttonMap.get(highlightedId);
          prevBtn?.removeAttribute("aria-current");
          prevBtn?.setAttribute("aria-pressed", "false");
        }
        setRowDetailExpanded(highlightedId, false);
        highlightedId = null;
      }
      syncActiveMassGroup(null);
      return null;
    }

    const nextRow = rowMap.get(componentId) ?? null;
    if (!nextRow) return null;

    nextRow.classList.remove("is-sync-pulse");
    nextRow.classList.add("is-highlighted", "is-active");
    if (pulseSync && !prefersReducedMotion()) {
      void nextRow.offsetWidth;
      nextRow.classList.add("is-sync-pulse");
    }
    nextRow.setAttribute("aria-current", "true");
    nextRow.dataset.highlighted = "true";
    const nextBtn = buttonMap.get(componentId);
    nextBtn?.setAttribute("aria-current", "true");
    nextBtn?.setAttribute("aria-pressed", "true");
    setRowDetailExpanded(componentId, true);
    highlightedId = componentId;

    const idx = orderedComponentIds.indexOf(componentId);
    if (idx !== -1) {
      syncRovingTabIndex(idx);
    }
    syncActiveMassGroup(componentId);
    return nextRow;
  };

  const activatePartSelection = (componentId: string) => {
    setHighlightedRow(componentId);
    syncFocusedPart(componentId);
    closingForSelection = true;
    try {
      options.onSelectPart(componentId);
    } finally {
      closingForSelection = false;
    }
  };

  const navigateToComponentIndex = (
    targetIndex: number,
    navOptions: {
      focus?: boolean;
      scrollBlock?: "center" | "nearest";
      instantScroll?: boolean;
      announce?: boolean;
      pulseSync?: boolean;
    } = {},
  ) => {
    if (orderedComponentIds.length === 0) return;
    const clamped = Math.max(0, Math.min(orderedComponentIds.length - 1, targetIndex));
    const targetId = orderedComponentIds[clamped];
    const targetRow = setHighlightedRow(targetId, Boolean(navOptions.pulseSync));
    if (!targetRow) return;

    syncFocusedPart(targetId);
    scrollRowIntoDrawer(
      targetRow,
      navOptions.scrollBlock ?? "nearest",
      Boolean(navOptions.instantScroll),
    );

    if (navOptions.focus !== false) {
      const targetBtn = buttonMap.get(targetId);
      if (targetBtn) {
        suppressNextFocusScroll = true;
        try {
          targetBtn.focus({ preventScroll: true });
        } finally {
          suppressNextFocusScroll = false;
        }
      }
    }

    if (navOptions.announce) {
      const comp = componentMap.get(targetId);
      if (comp) {
        const activeGroup = activeGroupFilter ? (groupById.get(activeGroupFilter) ?? null) : null;
        const navigable = getNavigableComponentIds();
        const posInNavigable = navigable.indexOf(targetId);
        const idxLabel = String((posInNavigable !== -1 ? posInNavigable : clamped) + 1).padStart(
          2,
          "0",
        );
        const totalInView = navigable.length;
        const scopeSuffix = activeGroup ? ` in ${activeGroup.label}` : "";
        const sharePct = targetRow.dataset.massSharePct;
        const massFormatted = formatDisplaySpecText(comp.massG);
        announceStatus(
          sharePct
            ? `${idxLabel} of ${totalInView}${scopeSuffix}: ${formatDisplaySpecText(comp.name)}, ${massFormatted}, ${sharePct}% of ${totalMassLabel} total. Press Enter to inspect in 3D.`
            : `${idxLabel} of ${totalInView}${scopeSuffix}: ${formatDisplaySpecText(comp.name)}, ${massFormatted}. Press Enter to inspect in 3D.`,
          true,
        );
      }
    }
  };

  // Populate #spec-overview-grid from ENGINEERING_SPECS
  if (overviewGrid) {
    overviewGrid.removeAttribute("aria-busy");
    overviewGrid.replaceChildren();
    for (const rawSpec of ENGINEERING_SPECS) {
      const spec = normalizeSpecOverviewRow(rawSpec);
      const card = document.createElement("div");
      card.className = "spec-overview-card";
      card.dataset.specId = rawSpec.id;

      const labelEl = document.createElement("span");
      labelEl.className = "spec-overview-label";
      labelEl.textContent = spec.label;

      const valueEl = document.createElement("strong");
      valueEl.className = "spec-overview-value";
      valueEl.textContent = spec.value;

      card.appendChild(labelEl);
      card.appendChild(valueEl);

      if (spec.detail) {
        const detailEl = document.createElement("span");
        detailEl.className = "spec-overview-detail";
        detailEl.textContent = spec.detail;
        card.appendChild(detailEl);
      }

      overviewGrid.appendChild(card);
    }
  }

  // Populate #spec-bom-body (<tbody>) with 5 clean columns matching <thead>:
  // # | Component (interactive button + Material/Interface subline) | Subsystem | Specification | Mass + hairline share bar
  if (bomBody) {
    bomBody.removeAttribute("aria-busy");
    bomBody.replaceChildren();
    bomBody.setAttribute(
      "aria-keyshortcuts",
      "ArrowUp ArrowDown Home End PageUp PageDown Enter Escape",
    );

    ROBOT_COMPONENTS.forEach((comp, idx) => {
      const grams = parseComponentMassGrams(comp.massG);
      const shareRatio = totalMassG > 0 ? grams / totalMassG : 0;
      const relativeBarRatio = maxComponentMassG > 0 ? grams / maxComponentMassG : shareRatio;
      const sharePct = (shareRatio * 100).toFixed(1);

      const tr = document.createElement("tr");
      tr.className = "spec-bom-row";
      tr.dataset.componentId = comp.id;
      const massGroupId = componentToGroupId.get(comp.id);
      if (massGroupId) {
        tr.dataset.massGroup = massGroupId;
      }
      tr.dataset.massGrams = String(Math.round(grams));
      tr.dataset.massSharePct = sharePct;
      tr.dataset.componentIndex = String(idx);

      const indexTd = document.createElement("td");
      indexTd.className = "spec-bom-index tabular";
      indexTd.style.fontVariantNumeric = "tabular-nums";
      indexTd.textContent = String(idx + 1).padStart(2, "0");

      const nameTd = document.createElement("td");
      nameTd.className = "spec-bom-name";

      const partBtn = document.createElement("button");
      partBtn.type = "button";
      partBtn.id = `spec-bom-part-${comp.id}`;
      partBtn.className = "bom-part-btn";
      partBtn.dataset.componentId = comp.id;
      partBtn.tabIndex = idx === 0 ? 0 : -1;
      partBtn.setAttribute("aria-pressed", "false");
      partBtn.setAttribute(
        "aria-keyshortcuts",
        "ArrowUp ArrowDown Home End PageUp PageDown Enter Escape",
      );
      partBtn.title = `Inspect ${formatDisplaySpecText(comp.name)} in 3D`;

      const partNameRow = document.createElement("span");
      partNameRow.className = "bom-part-name-row";

      const partNameEl = document.createElement("span");
      partNameEl.className = "bom-part-name";
      partNameEl.textContent = formatDisplaySpecText(comp.name);

      const inspectCueEl = document.createElement("span");
      inspectCueEl.className = "bom-part-inspect-cue";
      inspectCueEl.setAttribute("aria-hidden", "true");
      inspectCueEl.appendChild(createInspectArrowSvg());

      partNameRow.appendChild(partNameEl);
      partNameRow.appendChild(inspectCueEl);

      const partMetaEl = createBomPartMeta(comp.material, comp.interfaceSpec);

      partBtn.appendChild(partNameRow);
      partBtn.appendChild(partMetaEl);
      nameTd.appendChild(partBtn);

      const partDetailEl = document.createElement("div");
      partDetailEl.className = "bom-part-detail";
      partDetailEl.dataset.partDetail = comp.id;
      partDetailEl.hidden = true;

      if (comp.description) {
        const partDescEl = document.createElement("p");
        partDescEl.className = "bom-part-detail-desc";
        partDescEl.textContent = formatDisplaySpecText(comp.description);
        partDetailEl.appendChild(partDescEl);
      }

      const askPyroLink = document.createElement("a");
      askPyroLink.className = "bom-ask-pyro-link";
      askPyroLink.href = `./talk.html?part=${encodeURIComponent(comp.id)}`;
      askPyroLink.dataset.askPyroPart = comp.id;
      askPyroLink.setAttribute(
        "aria-label",
        `Ask Pyro about this part: ${formatDisplaySpecText(comp.name)}`,
      );
      askPyroLink.textContent = "Ask Pyro about this part →";
      partDetailEl.appendChild(askPyroLink);

      nameTd.appendChild(partDetailEl);

      const subsystemTd = document.createElement("td");
      subsystemTd.className = "spec-bom-subsystem";
      const subsystemBadge = document.createElement("span");
      subsystemBadge.className = "bom-subsystem";
      subsystemBadge.textContent = formatDisplaySpecText(comp.subsystem);
      subsystemTd.appendChild(subsystemBadge);

      const specTd = document.createElement("td");
      specTd.className = "spec-bom-spec";
      specTd.textContent = formatDisplaySpecText(comp.spec);

      const massTd = document.createElement("td");
      massTd.className = "spec-bom-mass tabular";
      massTd.style.fontVariantNumeric = "tabular-nums";
      massTd.appendChild(
        createMassCellContent(
          formatDisplaySpecText(comp.massG),
          relativeBarRatio,
          `${sharePct}%`,
          false,
          idx,
          totalMassLabel,
        ),
      );

      tr.appendChild(indexTd);
      tr.appendChild(nameTd);
      tr.appendChild(subsystemTd);
      tr.appendChild(specTd);
      tr.appendChild(massTd);

      partBtn.addEventListener(
        "click",
        () => {
          activatePartSelection(comp.id);
        },
        { signal },
      );

      partBtn.addEventListener(
        "focus",
        () => {
          if (!openState) return;
          if (highlightedId !== comp.id) {
            setHighlightedRow(comp.id);
            syncFocusedPart(comp.id);
          }
          if (!suppressNextFocusScroll) {
            scrollRowIntoDrawer(tr, "nearest");
          }
        },
        { signal },
      );

      askPyroLink.addEventListener(
        "focus",
        () => {
          if (!openState) return;
          if (highlightedId !== comp.id) {
            setHighlightedRow(comp.id);
            syncFocusedPart(comp.id);
          }
          if (!suppressNextFocusScroll) {
            scrollRowIntoDrawer(tr, "nearest");
          }
        },
        { signal },
      );

      tr.addEventListener(
        "click",
        (e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest(".bom-part-btn, .bom-part-detail, a")) return;
          if (typeof window !== "undefined" && window.getSelection?.()?.toString().trim()) {
            return;
          }
          activatePartSelection(comp.id);
        },
        { signal },
      );

      orderedComponentIds.push(comp.id);
      rowMap.set(comp.id, tr);
      buttonMap.set(comp.id, partBtn);
      detailMap.set(comp.id, partDetailEl);
      bomBody.appendChild(tr);
    });

    // Keep <tfoot> cleanly unified with index.html's 5-column .spec-bom-total row
    const bomTable = bomBody.closest("table");
    bomTableEl = bomTable;
    if (bomTable) {
      const existingFoots = Array.from(
        bomTable.querySelectorAll<HTMLTableSectionElement>(":scope > tfoot"),
      );
      const bomFoot = existingFoots[0] ?? bomTable.createTFoot();
      for (let i = 1; i < existingFoots.length; i += 1) {
        existingFoots[i].remove();
      }

      const subsystemCountLabel = `${ROBOT_COMPONENTS.length}\u00A0subsystems`;

      let totalRow = bomFoot.querySelector<HTMLTableRowElement>("tr.spec-bom-total");
      const existingCells = totalRow
        ? Array.from(totalRow.querySelectorAll<HTMLTableCellElement>(":scope > td"))
        : [];

      const totalMassCell = createMassCellContent(
        totalMassLabel,
        1,
        "100%",
        true,
        ROBOT_COMPONENTS.length,
        totalMassLabel,
      );
      totalMassValEl = totalMassCell.querySelector<HTMLSpanElement>(".bom-mass-value");
      totalMassFillEl = totalMassCell.querySelector<HTMLSpanElement>(".bom-mass-fill");
      totalMassPctEl = totalMassCell.querySelector<HTMLSpanElement>(".bom-mass-pct");

      if (totalRow && existingCells.length === 3) {
        // Remove any extraneous sibling rows and update the 3-cell (3 + 1 + 1 = 5 col) row in place
        for (const row of Array.from(bomFoot.rows)) {
          if (row !== totalRow) row.remove();
        }
        totalRow.dataset.totalMassGrams = String(totalMassG);
        totalRow.dataset.withinSpecRange = String(withinSpecRange);
        existingCells[0].colSpan = 3;
        existingCells[0].textContent = BOM_TOTAL_LABEL;
        totalLabelTd = existingCells[0];

        existingCells[1].colSpan = 1;
        existingCells[1].textContent = subsystemCountLabel;
        totalCountTd = existingCells[1];

        existingCells[2].colSpan = 1;
        existingCells[2].classList.add("spec-bom-mass", "tabular");
        existingCells[2].style.fontVariantNumeric = "tabular-nums";
        existingCells[2].replaceChildren(totalMassCell);
      } else {
        bomFoot.replaceChildren();
        totalRow = document.createElement("tr");
        totalRow.className = "spec-bom-total";
        totalRow.dataset.totalMassGrams = String(totalMassG);
        totalRow.dataset.withinSpecRange = String(withinSpecRange);

        const labelTd = document.createElement("td");
        labelTd.colSpan = 3;
        labelTd.textContent = BOM_TOTAL_LABEL;
        totalLabelTd = labelTd;

        const countTd = document.createElement("td");
        countTd.textContent = subsystemCountLabel;
        totalCountTd = countTd;

        const massTd = document.createElement("td");
        massTd.className = "spec-bom-mass tabular";
        massTd.style.fontVariantNumeric = "tabular-nums";
        massTd.appendChild(totalMassCell);

        totalRow.appendChild(labelTd);
        totalRow.appendChild(countTd);
        totalRow.appendChild(massTd);
        bomFoot.appendChild(totalRow);
      }
    }

    // Mount the interactive subsystem filter + proportional mass breakdown strip
    // directly above .spec-table-wrap so users can filter & compare subsystem mass immediately.
    const bomSection = bomBody.closest<HTMLElement>(".spec-bom-section");
    if (bomSection && massGroups.length > 0) {
      bomSection.querySelector(".bom-mass-breakdown")?.remove();

      const breakdown = document.createElement("div");
      breakdown.className = "bom-mass-breakdown";
      breakdown.dataset.totalMassGrams = String(totalMassG);
      breakdown.dataset.withinSpecRange = String(withinSpecRange);

      const head = document.createElement("div");
      head.className = "bom-mass-breakdown-head";

      const infoWrap = document.createElement("div");
      infoWrap.className = "bom-mass-breakdown-info";

      const titleEl = document.createElement("span");
      titleEl.className = "bom-mass-breakdown-title";
      titleEl.textContent = "Subsystem filter and mass budget";

      const summaryEl = document.createElement("span");
      summaryEl.className = "bom-mass-breakdown-total tabular";

      const prefixSpan = document.createElement("span");
      prefixSpan.className = "bom-summary-prefix";
      prefixSpan.hidden = true;
      summaryPrefixEl = prefixSpan;

      const massSpan = document.createElement("span");
      massSpan.className = "bom-summary-val tabular";
      massSpan.style.fontVariantNumeric = "tabular-nums";
      massSpan.textContent = totalMassLabel;
      summaryMassEl = massSpan;
      lastSummaryMassText = totalMassLabel;

      const contextSpan = document.createElement("span");
      contextSpan.className = "bom-summary-context tabular";
      contextSpan.textContent = `across ${ROBOT_COMPONENTS.length}\u00A0parts (${massBudgetRangeLabel} prototype range)`;
      summaryContextEl = contextSpan;

      summaryEl.appendChild(prefixSpan);
      summaryEl.appendChild(massSpan);
      summaryEl.appendChild(contextSpan);

      infoWrap.appendChild(titleEl);
      infoWrap.appendChild(summaryEl);

      const countPill = document.createElement("span");
      countPill.id = "spec-bom-row-count";
      countPill.className = "bom-row-count tabular";
      countPill.style.fontVariantNumeric = "tabular-nums";
      countPill.dataset.visibleCount = String(ROBOT_COMPONENTS.length);
      countPill.dataset.totalCount = String(ROBOT_COMPONENTS.length);
      countPill.textContent = `${ROBOT_COMPONENTS.length}\u00A0/\u00A0${ROBOT_COMPONENTS.length}\u00A0parts`;
      rowCountEl = countPill;

      head.appendChild(infoWrap);
      head.appendChild(countPill);

      const stackedTrack = document.createElement("div");
      stackedTrack.className = "bom-mass-stacked-track";
      stackedTrack.setAttribute("aria-hidden", "true");

      massGroups.forEach((group, groupIdx) => {
        const seg = document.createElement("span");
        seg.className = "bom-mass-stacked-seg";
        seg.dataset.massGroup = group.id;
        seg.title = `${group.label}: ${group.grams.toLocaleString("en-US")}\u00A0g (${group.sharePct})`;
        seg.style.flexGrow = String(group.grams);
        seg.style.flexBasis = "0%";
        seg.style.setProperty("--seg-opacity", group.opacity);
        seg.style.setProperty("--seg-delay", `${groupIdx * 45}ms`);
        seg.addEventListener(
          "pointerenter",
          () => {
            hoveredGroupId = group.id;
            syncActiveMassGroup(highlightedId);
          },
          { signal },
        );
        seg.addEventListener(
          "pointerleave",
          () => {
            if (hoveredGroupId === group.id) {
              hoveredGroupId = null;
              syncActiveMassGroup(highlightedId);
            }
          },
          { signal },
        );
        segmentMap.set(group.id, seg);
        stackedTrack.appendChild(seg);
      });

      stackedTrack.addEventListener(
        "click",
        (e) => {
          const target = e.target as HTMLElement | null;
          const seg = target?.closest<HTMLElement>(".bom-mass-stacked-seg");
          const clickedGroupId = seg?.dataset.massGroup;
          if (!clickedGroupId) return;
          const nextGroup = activeGroupFilter === clickedGroupId ? null : clickedGroupId;
          applySubsystemFilter(nextGroup, { scrollFirst: nextGroup !== null, announce: true });
        },
        { signal },
      );

      const groupsGrid = document.createElement("div");
      groupsGrid.className = "bom-mass-groups";
      groupsGrid.setAttribute("role", "group");
      groupsGrid.setAttribute(
        "aria-label",
        `Filter ${ROBOT_COMPONENTS.length} components by subsystem`,
      );
      filterGroupsEl = groupsGrid;

      const indicator = document.createElement("span");
      indicator.className = "bom-filter-indicator";
      indicator.setAttribute("aria-hidden", "true");
      filterIndicatorEl = indicator;
      groupsGrid.appendChild(indicator);

      const allBtn = document.createElement("button");
      allBtn.type = "button";
      allBtn.className = "bom-mass-group-btn bom-filter-all-btn is-active";
      allBtn.dataset.massGroup = "all";
      allBtn.setAttribute("aria-pressed", "true");
      allBtn.setAttribute("aria-controls", "spec-bom-body");
      allBtn.setAttribute(
        "aria-label",
        `Show all ${ROBOT_COMPONENTS.length} parts (${totalMassLabel} total, ${massBudgetRangeLabel} prototype range)`,
      );

      const allLabelWrap = document.createElement("span");
      allLabelWrap.className = "bom-mass-group-label";

      const allSwatch = document.createElement("span");
      allSwatch.className = "bom-mass-group-swatch";
      allSwatch.setAttribute("aria-hidden", "true");
      allSwatch.style.setProperty("--seg-opacity", "0.95");

      const allLabelText = document.createElement("span");
      allLabelText.textContent = "All";

      const allCountText = document.createElement("span");
      allCountText.className = "bom-mass-group-count tabular";
      allCountText.textContent = `(${ROBOT_COMPONENTS.length})`;

      allLabelWrap.appendChild(allSwatch);
      allLabelWrap.appendChild(allLabelText);
      allLabelWrap.appendChild(allCountText);

      const allValEl = document.createElement("span");
      allValEl.className = "bom-mass-group-val tabular";

      const allGramsEl = document.createElement("span");
      allGramsEl.className = "bom-mass-group-grams";
      allGramsEl.textContent = totalMassLabel;

      const allPctEl = document.createElement("span");
      allPctEl.className = "bom-mass-group-pct";
      allPctEl.textContent = "100%";

      allValEl.appendChild(allGramsEl);
      allValEl.appendChild(allPctEl);

      allBtn.appendChild(allLabelWrap);
      allBtn.appendChild(allValEl);

      allBtn.addEventListener(
        "click",
        () => {
          applySubsystemFilter(null, { announce: true });
        },
        { signal },
      );

      allFilterBtn = allBtn;
      orderedGroupButtons.push(allBtn);
      groupsGrid.appendChild(allBtn);

      for (const group of massGroups) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "bom-mass-group-btn";
        btn.dataset.massGroup = group.id;
        btn.setAttribute("aria-pressed", "false");
        btn.setAttribute("aria-controls", "spec-bom-body");
        btn.setAttribute(
          "aria-label",
          `Filter ${group.label}: ${group.partCount} of ${ROBOT_COMPONENTS.length} parts, ${group.grams.toLocaleString("en-US")}\u00A0g (${group.sharePct} of total mass).`,
        );

        const labelWrap = document.createElement("span");
        labelWrap.className = "bom-mass-group-label";

        const swatch = document.createElement("span");
        swatch.className = "bom-mass-group-swatch";
        swatch.setAttribute("aria-hidden", "true");
        swatch.style.setProperty("--seg-opacity", group.opacity);

        const labelText = document.createElement("span");
        labelText.textContent = group.label;

        const countText = document.createElement("span");
        countText.className = "bom-mass-group-count tabular";
        countText.textContent = `(${group.partCount})`;

        labelWrap.appendChild(swatch);
        labelWrap.appendChild(labelText);
        labelWrap.appendChild(countText);

        const valEl = document.createElement("span");
        valEl.className = "bom-mass-group-val tabular";

        const gramsEl = document.createElement("span");
        gramsEl.className = "bom-mass-group-grams";
        gramsEl.textContent = `${group.grams.toLocaleString("en-US")}\u00A0g`;

        const pctEl = document.createElement("span");
        pctEl.className = "bom-mass-group-pct";
        pctEl.textContent = group.sharePct;

        valEl.appendChild(gramsEl);
        valEl.appendChild(pctEl);

        btn.appendChild(labelWrap);
        btn.appendChild(valEl);

        btn.addEventListener(
          "click",
          () => {
            const nextGroup = activeGroupFilter === group.id ? null : group.id;
            applySubsystemFilter(nextGroup, {
              scrollFirst: nextGroup !== null,
              announce: true,
            });
          },
          { signal },
        );

        btn.addEventListener(
          "pointerenter",
          () => {
            hoveredGroupId = group.id;
            syncActiveMassGroup(highlightedId);
          },
          { signal },
        );

        btn.addEventListener(
          "pointerleave",
          () => {
            if (hoveredGroupId === group.id) {
              hoveredGroupId = null;
              syncActiveMassGroup(highlightedId);
            }
          },
          { signal },
        );

        groupButtonMap.set(group.id, btn);
        orderedGroupButtons.push(btn);
        groupsGrid.appendChild(btn);
      }

      if (typeof ResizeObserver === "function") {
        filterIndicatorObserver = new ResizeObserver(() => {
          if (openState && !signal.aborted) {
            syncFilterIndicator(true);
          }
        });
        filterIndicatorObserver.observe(groupsGrid);
      }

      breakdown.appendChild(head);
      breakdown.appendChild(stackedTrack);
      breakdown.appendChild(groupsGrid);

      const tableWrap = bomSection.querySelector<HTMLElement>(".spec-table-wrap");
      if (tableWrap) {
        bomSection.insertBefore(breakdown, tableWrap);
      } else {
        bomSection.appendChild(breakdown);
      }
    }
  }

  drawer?.removeAttribute("aria-busy");

  const open = (highlightComponentId?: string) => {
    if (!drawer) return;

    cancelPendingCloseTransition();
    const wasOpen = openState;
    if (!wasOpen) {
      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      returnFocusEl = isEligibleReturnFocus(active, drawer) ? active : null;
    }

    openState = true;
    hoveredGroupId = null;
    if (!wasOpen) {
      applySubsystemFilter(null);
    } else if (
      highlightComponentId &&
      activeGroupFilter !== null &&
      componentToGroupId.get(highlightComponentId) !== activeGroupFilter
    ) {
      applySubsystemFilter(null);
    }

    drawer.classList.remove("is-closing");
    drawer.hidden = false;
    drawer.setAttribute("aria-hidden", "false");
    drawer.classList.add("is-open");

    cancelAllPendingFrames();

    const canAnimateFrames =
      !prefersReducedMotion() &&
      !isDocumentHidden() &&
      typeof window !== "undefined" &&
      typeof window.requestAnimationFrame === "function";

    if (!canAnimateFrames || wasOpen) {
      drawer.classList.add("is-bars-ready");
      syncFilterIndicator(true);
    } else {
      drawer.classList.remove("is-bars-ready");
      barsFrameId = window.requestAnimationFrame(() => {
        barsFrameId = null;
        if (!openState || signal.aborted) return;
        drawer.classList.add("is-bars-ready");
        syncFilterIndicator(true);
      });
    }

    const targetRow = setHighlightedRow(highlightComponentId, Boolean(highlightComponentId));

    if (targetRow && highlightComponentId) {
      const comp = componentMap.get(highlightComponentId);
      syncFocusedPart(highlightComponentId);
      const focusTarget = buttonMap.get(highlightComponentId);
      if (focusTarget) {
        suppressNextFocusScroll = true;
        try {
          focusTarget.focus({ preventScroll: true });
        } finally {
          suppressNextFocusScroll = false;
        }
      } else {
        closeBtn?.focus({ preventScroll: true });
      }
      const settleHighlightedRow = () => {
        if (!openState || signal.aborted) return;
        scrollRowIntoDrawer(targetRow, "center");
        if (comp) {
          const sharePct = targetRow.dataset.massSharePct;
          const massFormatted = formatDisplaySpecText(comp.massG);
          announceStatus(
            sharePct
              ? `Highlighted ${formatDisplaySpecText(comp.name)}, ${massFormatted}, ${sharePct}% of ${totalMassLabel} total.`
              : `Highlighted ${formatDisplaySpecText(comp.name)}, ${massFormatted}.`,
            true,
          );
        }
      };
      if (canAnimateFrames) {
        scrollFrameId = window.requestAnimationFrame(() => {
          scrollFrameId = null;
          settleHighlightedRow();
        });
      } else {
        settleHighlightedRow();
      }
    } else {
      syncRovingTabIndex(0);
      syncFocusedPart(null);
      if (!wasOpen && drawerBody) {
        drawerBody.scrollTop = 0;
      }
      closeBtn?.focus({ preventScroll: true });
    }
  };

  const close = () => {
    if (!drawer) return;
    if (
      !openState &&
      drawer.hidden &&
      !drawer.classList.contains("is-open") &&
      !drawer.classList.contains("is-closing")
    ) {
      return;
    }

    if (!openState && drawer.classList.contains("is-closing")) {
      if (closingForSelection || prefersReducedMotion()) {
        cancelPendingCloseTransition();
        drawer.classList.remove("is-closing");
        drawer.hidden = true;
      }
      return;
    }

    openState = false;
    hoveredGroupId = null;
    cancelAllPendingFrames();
    cancelPendingCloseTransition();
    clearAllRowPulseAnimations();
    if (summaryMassEl) {
      cancelScramble(summaryMassEl);
    }
    resetCsvButtonState();
    resetGlbButtonState(false);

    applySubsystemFilter(null);
    setHighlightedRow(undefined);
    syncFocusedPart(null);
    if (statusRegion) {
      statusRegion.textContent = "";
    }

    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      (drawer.contains(active) || isUnsafeReturnFocusTarget(active))
    ) {
      active.blur();
    }

    drawer.classList.remove("is-open", "is-bars-ready");
    drawer.setAttribute("aria-hidden", "true");

    const shouldAnimateExit =
      !closingForSelection &&
      !prefersReducedMotion() &&
      !isDocumentHidden() &&
      typeof window !== "undefined" &&
      typeof window.setTimeout === "function";

    if (shouldAnimateExit) {
      drawer.classList.add("is-closing");
      const finishHide = () => {
        cancelPendingCloseTransition();
        if (!openState && !signal.aborted) {
          drawer.classList.remove("is-closing");
          drawer.hidden = true;
        }
      };

      if (drawerPanel && typeof AbortController !== "undefined") {
        closeAnimAbort = new AbortController();
        drawerPanel.addEventListener(
          "animationend",
          (ev) => {
            if (ev.target === drawerPanel) {
              finishHide();
            }
          },
          { signal: closeAnimAbort.signal },
        );
      }

      closeTimerId = window.setTimeout(finishHide, DRAWER_EXIT_MS);
    } else {
      drawer.classList.remove("is-closing");
      drawer.hidden = true;
    }

    const focusTarget = returnFocusEl;
    returnFocusEl = null;

    options.onClose?.();

    if (isEligibleReturnFocus(focusTarget, drawer)) {
      focusTarget.focus({ preventScroll: true });
    } else {
      const postCloseActive = document.activeElement;
      if (postCloseActive instanceof HTMLElement && isUnsafeReturnFocusTarget(postCloseActive)) {
        postCloseActive.blur();
      }
    }
  };

  // Unified drawer-level keyboard navigation across all 14 hardware components
  // (ArrowUp / ArrowDown / Home / End / PageUp / PageDown / Enter) and mass group strip.
  // Attached at document level while open so clicking non-focusable drawer copy never strands Arrow keys.
  document.addEventListener(
    "keydown",
    (e) => {
      if (!openState || !drawer || hasHigherPriorityModalOpen()) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;

      const target = e.target as HTMLElement | null;
      const activePartBtn = target?.closest<HTMLButtonElement>(".bom-part-btn") ?? null;

      if ((e.key === "Enter" || e.key === " ") && activePartBtn) {
        if (e.repeat) {
          e.preventDefault();
          return;
        }
        if (e.key === "Enter") {
          const compId = activePartBtn.dataset.componentId;
          if (compId && componentMap.has(compId)) {
            e.preventDefault();
            activatePartSelection(compId);
          }
          return;
        }
      }

      const activeGroupBtn =
        target?.closest<HTMLButtonElement>(".bom-mass-group-btn, .bom-filter-all-btn") ?? null;
      if (activeGroupBtn && orderedGroupButtons.length > 0) {
        const groupIdx = orderedGroupButtons.indexOf(activeGroupBtn);
        if (groupIdx !== -1) {
          if (e.key === "ArrowRight") {
            e.preventDefault();
            const nextBtn =
              orderedGroupButtons[(groupIdx + 1) % orderedGroupButtons.length];
            nextBtn?.focus({ preventScroll: true });
            return;
          }
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            const prevBtn =
              orderedGroupButtons[
                (groupIdx - 1 + orderedGroupButtons.length) % orderedGroupButtons.length
              ];
            prevBtn?.focus({ preventScroll: true });
            return;
          }
          if (e.key === "Home") {
            e.preventDefault();
            orderedGroupButtons[0]?.focus({ preventScroll: true });
            return;
          }
          if (e.key === "End") {
            e.preventDefault();
            orderedGroupButtons[orderedGroupButtons.length - 1]?.focus({
              preventScroll: true,
            });
            return;
          }
        }
      }

      if (
        e.key !== "ArrowDown" &&
        e.key !== "ArrowUp" &&
        e.key !== "Home" &&
        e.key !== "End" &&
        e.key !== "PageDown" &&
        e.key !== "PageUp"
      ) {
        return;
      }

      if (orderedComponentIds.length === 0) return;

      const navigableIds = getNavigableComponentIds();
      const activeAskLink = target?.closest<HTMLAnchorElement>(".bom-ask-pyro-link") ?? null;
      const activeRowCompId =
        activePartBtn?.dataset.componentId ?? activeAskLink?.dataset.askPyroPart ?? null;
      const inBomSection = Boolean(
        activePartBtn || activeAskLink || target?.closest(".spec-bom-section"),
      );
      if (!activeRowCompId) {
        // From header controls, filter bar, or elsewhere in the drawer,
        // ArrowDown/ArrowUp enters the active BOM rows immediately.
        if (e.key === "ArrowDown") {
          e.preventDefault();
          const preferredId =
            highlightedId && navigableIds.includes(highlightedId)
              ? highlightedId
              : navigableIds[0];
          const startIdx = orderedComponentIds.indexOf(preferredId);
          navigateToComponentIndex(startIdx !== -1 ? startIdx : activeRovingIndex, {
            focus: true,
            announce: true,
          });
          return;
        }
        if (e.key === "ArrowUp") {
          e.preventDefault();
          const preferredId =
            highlightedId && navigableIds.includes(highlightedId)
              ? highlightedId
              : navigableIds[navigableIds.length - 1];
          const startIdx = orderedComponentIds.indexOf(preferredId);
          navigateToComponentIndex(
            startIdx !== -1 ? startIdx : orderedComponentIds.length - 1,
            { focus: true, announce: true },
          );
          return;
        }
        if (inBomSection && e.key === "Home") {
          e.preventDefault();
          const firstIdx = orderedComponentIds.indexOf(navigableIds[0]);
          navigateToComponentIndex(firstIdx !== -1 ? firstIdx : 0, {
            focus: true,
            announce: true,
          });
          return;
        }
        if (inBomSection && e.key === "End") {
          e.preventDefault();
          const lastIdx = orderedComponentIds.indexOf(
            navigableIds[navigableIds.length - 1],
          );
          navigateToComponentIndex(
            lastIdx !== -1 ? lastIdx : orderedComponentIds.length - 1,
            { focus: true, announce: true },
          );
        }
        return;
      }

      const compId = activeRowCompId;
      const activeList = navigableIds.includes(compId) ? navigableIds : orderedComponentIds;
      const listIndex = activeList.indexOf(compId);
      if (listIndex === -1) return;

      let nextListIndex = listIndex;
      if (e.key === "ArrowDown") {
        nextListIndex = Math.min(activeList.length - 1, listIndex + 1);
      } else if (e.key === "ArrowUp") {
        nextListIndex = Math.max(0, listIndex - 1);
      } else if (e.key === "PageDown") {
        nextListIndex = Math.min(activeList.length - 1, listIndex + 4);
      } else if (e.key === "PageUp") {
        nextListIndex = Math.max(0, listIndex - 4);
      } else if (e.key === "Home") {
        nextListIndex = 0;
      } else if (e.key === "End") {
        nextListIndex = activeList.length - 1;
      }

      e.preventDefault();
      if (nextListIndex === listIndex) {
        if (activeAskLink) {
          buttonMap.get(compId)?.focus({ preventScroll: true });
        }
        return;
      }
      const targetIndex = orderedComponentIds.indexOf(activeList[nextListIndex]);
      if (targetIndex === -1) return;
      navigateToComponentIndex(targetIndex, {
        focus: true,
        announce: true,
        instantScroll: e.repeat,
      });
    },
    { signal },
  );

  // Let #spec-drawer-close and .spec-drawer-backdrop clicks bubble to document so
  // passive motion dismiss listeners clear sequential disassembly part previews cleanly.
  closeBtn?.addEventListener(
    "click",
    () => {
      close();
    },
    { signal },
  );

  exportCsvBtn?.addEventListener(
    "click",
    () => {
      if (csvFeedbackTimerId !== null) {
        window.clearTimeout(csvFeedbackTimerId);
        csvFeedbackTimerId = null;
      }

      try {
        revokePendingCsvUrl();
        const csvUrl = downloadBomCsv(totalMassG);
        pendingCsvObjectUrl = csvUrl;
        csvRevokeTimerId = window.setTimeout(() => {
          csvRevokeTimerId = null;
          if (pendingCsvObjectUrl === csvUrl) {
            URL.revokeObjectURL(csvUrl);
            pendingCsvObjectUrl = null;
          }
        }, 1000);
        csvButtonSlot?.setState("confirmed", "CSV saved", true);
        announceStatus(
          `${ROBOT_COMPONENTS.length}-component bill of materials CSV downloaded (${totalMassLabel} total).`,
        );
      } catch {
        csvButtonSlot?.setState("error", "CSV failed", true);
        announceStatus("CSV export failed. Please try again.");
      }

      if (openState && !signal.aborted) {
        csvFeedbackTimerId = window.setTimeout(() => {
          csvFeedbackTimerId = null;
          if (signal.aborted) return;
          csvButtonSlot?.setState("idle", defaultCsvLabel, false);
        }, CSV_CONFIRM_MS);
      }
    },
    { signal },
  );

  exportGlbBtn?.addEventListener(
    "click",
    () => {
      if (glbExporting) return;
      if (glbFeedbackTimerId !== null) {
        window.clearTimeout(glbFeedbackTimerId);
        glbFeedbackTimerId = null;
      }

      if (!options.onExportGLB) {
        glbButtonSlot?.setState("error", "GLB failed", true);
        announceStatus("3D model export is not available yet.");
        if (openState && !signal.aborted) {
          glbFeedbackTimerId = window.setTimeout(() => {
            glbFeedbackTimerId = null;
            if (signal.aborted) return;
            glbButtonSlot?.setState("idle", defaultGlbLabel, false);
          }, GLB_CONFIRM_MS);
        }
        return;
      }

      glbExporting = true;
      const runSeq = ++glbExportSeq;
      clearGlbStageTimer();
      // Use aria-disabled + aria-busy instead of hard `disabled` so keyboard focus stays
      // anchored on #btn-export-glb throughout the async GLB export lifecycle.
      exportGlbBtn.setAttribute("aria-disabled", "true");
      exportGlbBtn.setAttribute("aria-busy", "true");
      glbButtonSlot?.setState("exporting", "Exporting…", true);
      announceStatus("Exporting 3D GLB model…");

      glbStageTimerId = window.setTimeout(() => {
        glbStageTimerId = null;
        if (!glbExporting || signal.aborted || runSeq !== glbExportSeq || !openState) {
          return;
        }
        glbButtonSlot?.setState("exporting", "Packing GLB…", false);
        announceStatus("Packing 3D GLB binary model…");
      }, GLB_STAGE_PACKING_MS);

      void Promise.resolve()
        .then(() => options.onExportGLB?.())
        .then((result) => {
          clearGlbStageTimer();
          if (signal.aborted || runSeq !== glbExportSeq) return;
          if (result === false) {
            throw new Error("GLB export unavailable");
          }
          if (!openState) {
            glbButtonSlot?.setState("idle", defaultGlbLabel, false);
            return;
          }
          glbButtonSlot?.setState("confirmed", "GLB saved", true);
          announceStatus("3D GLB model pyrobot-4wd.glb exported.");
          glbFeedbackTimerId = window.setTimeout(() => {
            glbFeedbackTimerId = null;
            if (signal.aborted || runSeq !== glbExportSeq) return;
            glbButtonSlot?.setState("idle", defaultGlbLabel, false);
          }, GLB_CONFIRM_MS);
        })
        .catch(() => {
          clearGlbStageTimer();
          if (signal.aborted || runSeq !== glbExportSeq) return;
          if (!openState) {
            glbButtonSlot?.setState("idle", defaultGlbLabel, false);
            return;
          }
          glbButtonSlot?.setState("error", "GLB failed", true);
          announceStatus("3D GLB export unavailable while the 3D scene is loading.");
          glbFeedbackTimerId = window.setTimeout(() => {
            glbFeedbackTimerId = null;
            if (signal.aborted || runSeq !== glbExportSeq) return;
            glbButtonSlot?.setState("idle", defaultGlbLabel, false);
          }, GLB_CONFIRM_MS);
        })
        .finally(() => {
          clearGlbStageTimer();
          if (runSeq === glbExportSeq) {
            glbExporting = false;
          }
          if (!signal.aborted && runSeq === glbExportSeq) {
            exportGlbBtn.removeAttribute("aria-disabled");
            exportGlbBtn.removeAttribute("aria-busy");
            if (!openState && glbFeedbackTimerId === null) {
              glbButtonSlot?.setState("idle", defaultGlbLabel, false);
            }
          }
        });
    },
    { signal },
  );

  drawer?.addEventListener(
    "click",
    (e) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (closeBtn && target.closest("#spec-drawer-close") === closeBtn) {
        return;
      }
      if (
        target === drawer ||
        target.classList.contains("spec-drawer-backdrop") ||
        target.id === "spec-drawer-backdrop" ||
        target.dataset.closeSpecs === "true" ||
        target.hasAttribute("data-close-specs") ||
        Boolean(target.closest("[data-close-specs]")) ||
        Boolean(target.closest("#spec-drawer-close"))
      ) {
        close();
      }
    },
    { signal },
  );

  // Stop exit animations & pending frames immediately if the browser tab is hidden
  document.addEventListener(
    "visibilitychange",
    () => {
      if (!isDocumentHidden() || !drawer) return;
      cancelAllPendingFrames();
      if (!openState && drawer.classList.contains("is-closing")) {
        cancelPendingCloseTransition();
        drawer.classList.remove("is-closing");
        drawer.hidden = true;
      }
    },
    { signal },
  );

  // Tab focus trap inside #spec-drawer
  document.addEventListener(
    "keydown",
    (e) => {
      if (!openState || !drawer || e.key !== "Tab") return;
      if (hasHigherPriorityModalOpen()) return;
      const focusables = getFocusableElements(drawer);
      if (focusables.length === 0) {
        e.preventDefault();
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement as HTMLElement | null;

      if (e.shiftKey) {
        if (!active || active === first || !drawer.contains(active)) {
          e.preventDefault();
          last.focus();
        }
      } else if (!active || active === last || !drawer.contains(active)) {
        e.preventDefault();
        first.focus();
      }
    },
    { signal },
  );

  // Focus containment guard: keep programmatic or screen-reader focus inside the open modal drawer
  document.addEventListener(
    "focusin",
    (e) => {
      if (!openState || !drawer) return;
      const target = e.target as Node | null;
      if (!target || drawer.contains(target)) return;
      if (hasHigherPriorityModalOpen()) return;
      const focusables = getFocusableElements(drawer);
      (closeBtn && focusables.includes(closeBtn) ? closeBtn : focusables[0])?.focus({
        preventScroll: true,
      });
    },
    { signal },
  );

  // Fallback Escape handler in window bubble phase (runs after document-level
  // centralized Escape priority in main.ts so Escape always closes #spec-drawer
  // cleanly and invokes options.onClose?.() without double-closing lower layers).
  window.addEventListener(
    "keydown",
    (e) => {
      if (!openState || !drawer || e.key !== "Escape") return;
      if (document.fullscreenElement || e.defaultPrevented) return;
      if (hasHigherPriorityModalOpen()) return;
      e.preventDefault();
      close();
    },
    { signal },
  );

  return {
    open,
    close,
    isOpen: () => openState,
    dispose: () => {
      openState = false;
      closingForSelection = false;
      hoveredGroupId = null;
      glbExporting = false;
      glbExportSeq += 1;
      returnFocusEl = null;
      clearAllRowPulseAnimations();
      if (summaryMassEl) {
        cancelScramble(summaryMassEl);
      }
      if (filterIndicatorObserver) {
        filterIndicatorObserver.disconnect();
        filterIndicatorObserver = null;
      }
      applySubsystemFilter(null);
      setHighlightedRow(undefined);
      syncFocusedPart(null);
      cancelAllPendingFrames();
      cancelPendingCloseTransition();
      if (drawer) {
        drawer.classList.remove("is-open", "is-bars-ready", "is-closing");
        drawer.setAttribute("aria-hidden", "true");
        drawer.hidden = true;
      }
      resetCsvButtonState();
      resetGlbButtonState(true);
      revokePendingCsvUrl();
      if (statusRegion) {
        statusRegion.textContent = "";
      }
      releasePartDetailStyles();
      listeners.abort();
    },
  };
}
