export interface KitchenZone {
  id: string;
  label: string;
  displayLabel: string;
  shortLabel: string;
  note: string;
  defaultStandoffCm: number;
}

export interface MediaPictureSource {
  readonly avif: string;
  readonly webp: string;
  readonly thumbAvif?: string;
  readonly thumbWebp?: string;
}

export interface EngineeringSpecRow {
  id: string;
  label: string;
  value: string;
  detail: string;
}

export interface ProblemStatement {
  eyebrow: string;
  title: string;
  sentences: readonly [string, string];
  body: string;
}

export interface HowItWorksStep {
  step: number;
  title: string;
  detail: string;
}

export interface RoleView {
  title: string;
  bullets: string[];
}

export interface RoleViews {
  supervisor: RoleView;
  chef: RoleView;
}

export interface SafetyScope {
  title: string;
  summary: string;
  notice: string;
  points: string[];
}

export interface SignedCredit {
  names: string;
  role: string;
  line: string;
}

export interface TeamCredits {
  team: string;
  event: string;
  theme: string;
  label: string;
  attribution: string;
  hardwareNote: string;
  members: string[];
  signedCredits: readonly SignedCredit[];
}

export interface HighlightMetric {
  value: string;
  label: string;
}

export interface WhatIsPyro {
  /** @deprecated Empty compatibility field; chapter eyebrows were removed per SPEC §3.3. */
  eyebrow: string;
  heading: string;
  lead: string;
  /** @deprecated Empty compatibility field; What is Pyro keeps one sentence per SPEC §3.6. */
  body: string;
  ctaLabel: string;
  highlights: readonly HighlightMetric[];
}

export type BuildStageId = "assembled" | "disassemble" | "data-flow" | "reassemble";

export interface BuildStage {
  id: BuildStageId;
  index: string;
  title: string;
  label: string;
  summary: string;
  detail: string;
}

export interface SignalFlowStep {
  id: string;
  step: number;
  from: string;
  to: string;
  title: string;
  channel: string;
  detail: string;
  safetyLoop?: string;
}

export interface WhyChoosePillar {
  id: string;
  /** @deprecated Empty compatibility field; numbered pillar tags were removed per SPEC §3.3. */
  tag: string;
  title: string;
  summary: string;
  comparisonLabel: string;
  comparisonPoint: string;
}

export interface WhyChooseComparison {
  id: string;
  against: string;
  pyroAdvantage: string;
}

export interface WhyChoosePyro {
  /** @deprecated Empty compatibility field; chapter eyebrows were removed per SPEC §3.3. */
  eyebrow: string;
  heading: string;
  subtitle: string;
  demoLinkLabel: string;
  pillars: readonly WhyChoosePillar[];
  comparisons: readonly WhyChooseComparison[];
}

export const PRIMARY_CTA_LABEL = "Try the kitchen demo" as const;

export const HERO_COPY = {
  heading: "Meet Pyro",
  lead: "An edge-AI rover that locks onto small kitchen fires at 20% confidence, tracks with active 4WD tank-pivot turning to an exact 0.25\u00A0ft (7.62\u00A0cm) camera-to-fire stop so its front yellow passive AEGIS-DRAG fire blanket covers the fire directly — zero motorized arms and zero water.",
  primaryCta: PRIMARY_CTA_LABEL,
  prototypeMark: "Prototype No.\u00A001",
  prototypeTooltip: "Gaicom AI Hackathon — AI for Local Businesses (AEGIS-DRAG Edition)",
} as const;

export const WEBGL_FALLBACK_COPY = {
  heading: "3D isn’t available in this browser",
  body: "You can still read every chapter, check the full parts list, and run the phone console demo below.",
} as const;

export const PHONE_COPY = {
  deployButton: "Deploy blanket",
  deployingState: "AEGIS-DRAG deploying…",
  deployedState: "Blanket deployed",
  holdButton: "Hold",
  holdingState: "Holding. Pyro is still watching; E-stop stays ready.",
} as const;

export const MEDIA_ASSETS = {
  studioHero: "./media/pyro-studio-hero.webp",
  studioHeroAvif: "./media/pyro-studio-hero.avif",
  kitchenDetect: "./media/pyro-kitchen-1-detect.webp",
  kitchenDetectAvif: "./media/pyro-kitchen-1-detect.avif",
  kitchenDeploy: "./media/pyro-kitchen-2-deploy.webp",
  kitchenDeployAvif: "./media/pyro-kitchen-2-deploy.avif",
  kitchenSmothered: "./media/pyro-kitchen-3-smothered.webp",
  kitchenSmotheredAvif: "./media/pyro-kitchen-3-smothered.avif",
  actionPoster: "./media/pyro-action-poster.webp",
  actionPosterAvif: "./media/pyro-action-poster.avif",
  actionVideo: "./pyro-action.mp4",
  actionVideoWebm: "./pyro-action.webm",
} as const;

export type MediaAssets = typeof MEDIA_ASSETS;

export const MEDIA_SOURCES = {
  studioHero: {
    avif: MEDIA_ASSETS.studioHeroAvif,
    webp: MEDIA_ASSETS.studioHero,
  },
  kitchenDetect: {
    avif: MEDIA_ASSETS.kitchenDetectAvif,
    webp: MEDIA_ASSETS.kitchenDetect,
    thumbAvif: "./media/pyro-kitchen-1-detect-360.avif",
    thumbWebp: "./media/pyro-kitchen-1-detect-360.webp",
  },
  kitchenDeploy: {
    avif: MEDIA_ASSETS.kitchenDeployAvif,
    webp: MEDIA_ASSETS.kitchenDeploy,
    thumbAvif: "./media/pyro-kitchen-2-deploy-360.avif",
    thumbWebp: "./media/pyro-kitchen-2-deploy-360.webp",
  },
  kitchenSmothered: {
    avif: MEDIA_ASSETS.kitchenSmotheredAvif,
    webp: MEDIA_ASSETS.kitchenSmothered,
    thumbAvif: "./media/pyro-kitchen-3-smothered-360.avif",
    thumbWebp: "./media/pyro-kitchen-3-smothered-360.webp",
  },
  actionPoster: {
    avif: MEDIA_ASSETS.actionPosterAvif,
    webp: MEDIA_ASSETS.actionPoster,
  },
} as const satisfies Record<string, MediaPictureSource>;

export const WHAT_IS_PYRO: WhatIsPyro = {
  eyebrow: "",
  heading: "What is Pyro?",
  lead: "Pyro runs local YOLO26n fire vision on its Qualcomm Arduino UNO Q — locking on at 20% confidence, tracking with active 4WD tank-pivot turning even with people in view, halting cleanly at 0.25\u00A0ft (7.62\u00A0cm), and smothering small kitchen flames with its 100% passive AEGIS-DRAG floor-dragging fire blanket under a 70% thermal cap.",
  body: "",
  ctaLabel: "See how it’s built",
  highlights: [
    { value: "20%", label: "On-device fire lock" },
    { value: "0.25\u00A0ft", label: "7.62\u00A0cm standoff stop" },
    { value: "14″", label: "Passive AEGIS-DRAG" },
  ],
};

export const BUILD_STAGES: readonly BuildStage[] = [
  {
    id: "assembled",
    index: "1",
    title: "Assembled",
    label: "Assembled",
    summary: "A Freenove 4WD Smart Car (FNK0041) carrying the 100% passive AEGIS-DRAG floor-dragging fire blanket.",
    detail:
      "Dual acrylic decks house a dedicated 2″×3″ USB-C power bank bay and elevated Logitech C925e webcam mast over four geared traction wheels, carrying the pre-spread 14×14″ dry woven fiberglass fire blanket with zero motorized arms, zero actuator motors, and zero water.",
  },
  {
    id: "disassemble",
    index: "2",
    title: "Disassemble",
    label: "Disassemble",
    summary: "All 14 modular parts lift clear one by one so you can inspect every hardware layer.",
    detail:
      "Each assembly separates in sequence — from the pre-spread 14×14″ AEGIS-DRAG fiberglass blanket and passive drag frame down to the elevated Logitech C925e mast, Qualcomm Arduino UNO Q, FNK0041 shield, and isolated dual-rail power bay.",
  },
  {
    id: "data-flow",
    index: "3",
    title: "Data flow",
    label: "Data flow",
    summary: "On-board UNO Q vision locks on at 20% fire confidence for active 4WD tank-pivot pursuit to 0.25\u00A0ft (7.62\u00A0cm) camera-to-fire while sub-50\u00A0ms E-stop stays live.",
    detail:
      "Local YOLO26n inference runs under a 70% CPU & GPU thermal cap with zero cloud lag; crossing 20% fire confidence steers with active 4WD tank-pivot turning even with people in view, brakes proportionally to 0.25\u00A0ft (7.62\u00A0cm) camera-to-fire so the front yellow AEGIS-DRAG fire blanket covers the fire directly, and streams sub-50\u00A0ms /ws/camera and /ws/control E-stop telemetry.",
  },
  {
    id: "reassemble",
    index: "4",
    title: "Reassemble",
    label: "Reassemble",
    summary: "All 14 parts glide smoothly back together before Pyro rolls onto the kitchen line.",
    detail:
      "Brass standoffs align both FNK0041 acrylic decks as each assembly seats back home, the passive AEGIS-DRAG frame locks its pre-spread 14×14″ fiberglass blanket flush to the floor plane, and Pyro enters quiet standby ready for the kitchen line.",
  },
];

export const SIGNAL_FLOW_STEPS: readonly SignalFlowStep[] = [
  {
    id: "camera-to-unoq",
    step: 1,
    from: "Logitech C925e mast & HC-SR04",
    to: "Qualcomm Arduino UNO Q",
    title: "Local YOLO26n vision to UNO Q",
    channel: "USB-C UVC + D7/D8 HC-SR04",
    detail:
      "Dragonwing QRB2210 runs local YOLO26n fire detection under a 70% CPU cap (no cloud) alongside 80%-weighted HC-SR04 fusion to lock on at 20% confidence even with people in view.",
  },
  {
    id: "phone-to-actuators",
    step: 2,
    from: "Qualcomm Arduino UNO Q",
    to: "FNK0041 4WD drive & AEGIS-DRAG",
    title: "Active 4WD tank-pivot pursuit to 0.25\u00A0ft (7.62\u00A0cm)",
    channel: "STM32U585 D3–D6 PWM",
    detail:
      "At 20% fire confidence, STM32U585 drives symmetric straight PWM inside ±14% with forward arc-steering and ≥80% active 4WD tank-pivot turning to drag the passive 14×14″ AEGIS-DRAG fiberglass blanket and halt cleanly at 0.25\u00A0ft (7.62\u00A0cm) with zero actuator arms.",
  },
  {
    id: "unoq-to-phone",
    step: 3,
    from: "Qualcomm Arduino UNO Q",
    to: "Line console & clients",
    title: "Sub-50\u00A0ms /ws/camera & /ws/control",
    channel: "Binary WebSocket (<50\u00A0ms)",
    detail:
      "Credit-paced /ws/camera streams 720p MJPG frames with calibrated foot-and-centimeter distance boxes under a 70% GPU cap while /ws/control keeps sub-15\u00A0ms app Emergency Stop and Hold live.",
  },
  {
    id: "estop-power-loop",
    step: 4,
    from: "Isolated 2″×3″ USB-C bank + 2S 18650",
    to: "Latched E-stop & 650\u00A0ms watchdog",
    title: "Dual-rail power & hardware E-stop",
    channel: "A0 >5.80\u00A0V + NC interlock",
    detail:
      "The dedicated 2″×3″ power bank isolates UNO Q compute while the hardwired normally closed mushroom Emergency Stop, app E-stop, and 650\u00A0ms MCU dead-man watchdog cut 4WD motor power immediately.",
  },
];

export const WHY_CHOOSE_PYRO: WhyChoosePyro = {
  eyebrow: "",
  heading: "Why Pyro",
  subtitle: "Made for small restaurant kitchens with 100% passive AEGIS-DRAG reliability and local edge AI.",
  demoLinkLabel: "Watch the demo",
  pillars: [
    {
      id: "unattended-pan-fires",
      tag: "",
      title: "20% local lock, tank-pivot to 0.25\u00A0ft",
      summary:
        "Runs YOLO26n locally on the Qualcomm Arduino UNO Q under a 70% thermal cap, tracking with active 4WD tank-pivot turning even with people in view and stopping cleanly at 0.25\u00A0ft (7.62\u00A0cm) camera-to-fire so the front yellow fire blanket covers the fire directly.",
      comparisonLabel: "vs. cloud cameras",
      comparisonPoint: "Acts locally in milliseconds with zero monthly fees.",
    },
    {
      id: "zero-water-grease",
      tag: "",
      title: "Passive AEGIS-DRAG, zero water",
      summary:
        "Drags a pre-spread 14×14″ dry woven fiberglass fire blanket along the floor plane with zero motorized arms and zero actuator motors — starving grease flames of oxygen with no boil-over and a 5-second reset.",
      comparisonLabel: "vs. active arms & water",
      comparisonPoint: "Zero actuator failure points and zero oil splatter.",
    },
    {
      id: "built-for-local-restaurants",
      tag: "",
      title: "Sub-50\u00A0ms E-stop & dual-rail safety",
      summary:
        "Isolates compute inside a dedicated 2″×3″ USB-C power bank bay and backs every autonomous move with a hardwired NC kill switch, sub-15\u00A0ms /ws/control app Emergency Stop, and a 650\u00A0ms MCU dead-man watchdog.",
      comparisonLabel: "vs. unguarded automation",
      comparisonPoint: "Hardware kill switch, live app E-stop, and dead-man brake.",
    },
  ],
  comparisons: [
    {
      id: "vs-unattended",
      against: "Unattended pan fires",
      pyroAdvantage:
        "Locks on locally at 20% fire confidence, tracks with active 4WD tank-pivot turning even with people in view, and stops cleanly at 0.25\u00A0ft (7.62\u00A0cm) camera-to-fire with zero cloud subscription.",
    },
    {
      id: "vs-water",
      against: "Water on grease & fragile arms",
      pyroAdvantage:
        "Carries zero water and zero actuator motors, dragging an attached pre-spread 14×14″ dry woven fiberglass AEGIS-DRAG blanket straight into position.",
    },
    {
      id: "local-restaurants",
      against: "Unguarded automation",
      pyroAdvantage:
        "Streams sub-50\u00A0ms /ws/camera alerts to staff and backs every move with a hardwired NC kill switch, live app E-stop, and 650\u00A0ms MCU dead-man watchdog.",
    },
  ],
};

export const KITCHEN_ZONES: KitchenZone[] = [
  {
    id: "grill",
    label: "Grill, pan 2",
    displayLabel: "Grill, pan 2",
    shortLabel: "Grill",
    note: "High-heat sauté and grill station monitored at 20% fire threshold for active 4WD tank-pivot pursuit to exact 0.25\u00A0ft (7.62\u00A0cm) camera-to-fire stop.",
    defaultStandoffCm: 42,
  },
  {
    id: "fryers",
    label: "Fryers, station 1",
    displayLabel: "Fryers, station 1",
    shortLabel: "Fryers",
    note: "Hot-oil fryer line protected by passive AEGIS-DRAG dry fiberglass smothering with zero water.",
    defaultStandoffCm: 48,
  },
  {
    id: "prep",
    label: "Prep line",
    displayLabel: "Prep line",
    shortLabel: "Prep line",
    note: "Active prep line where Pyro continues fire response even with kitchen staff in view.",
    defaultStandoffCm: 54,
  },
  {
    id: "pass",
    label: "Pass",
    displayLabel: "Pass",
    shortLabel: "Pass",
    note: "Plating pass watched from the elevated Logitech C925e mast without blocking service.",
    defaultStandoffCm: 52,
  },
  {
    id: "dish",
    label: "Dish",
    displayLabel: "Dish",
    shortLabel: "Dish",
    note: "Back-of-house dish perimeter used for standby patrol only — small fires only, zero spill cleanup.",
    defaultStandoffCm: 56,
  },
];

export function formatKitchenZoneLabel(
  zoneOrLabel: Pick<KitchenZone, "label" | "displayLabel"> | string,
): string {
  if (typeof zoneOrLabel !== "string") {
    return zoneOrLabel.displayLabel;
  }
  const trimmed = zoneOrLabel.trim();
  if (!trimmed) {
    return KITCHEN_ZONES[0].displayLabel;
  }
  const normalized = trimmed.toLowerCase();
  const matched = KITCHEN_ZONES.find(
    (z) =>
      z.id === normalized ||
      z.label.toLowerCase() === normalized ||
      z.displayLabel.toLowerCase() === normalized,
  );
  if (matched) {
    return matched.displayLabel;
  }
  return trimmed
    .replace(/\s*\u00B7\s*pan\s*#?/i, ", pan ")
    .replace(/\s*\u00B7\s*station\s*/i, ", station ")
    .replace(/\s*\u00B7\s*/g, ", ");
}

export const PRODUCT_LINKS = {
  webAppUrl: "https://pyrobot-six.vercel.app",
  repoUrl: "https://github.com/BurTheBear/LightningLogics-2026",
  demoVideoFile: "pyro-action.mp4",
} as const;

export type ProductLinks = typeof PRODUCT_LINKS;

const PROBLEM_SENTENCES: readonly [string, string] = [
  "In small local restaurants, crowded prep lines and high-heat pans turn brief grease flare-ups into real hazards before staff can step away.",
  "One kitchen fire can injure staff or close a business, yet independent kitchens rarely have the budget for dedicated safety systems.",
];

export const PROBLEM_STATEMENT: ProblemStatement = {
  eyebrow: "AI for Local Businesses",
  title: "Small kitchens move fast — grease flare-ups move faster…",
  sentences: PROBLEM_SENTENCES,
  body: PROBLEM_SENTENCES.join(" "),
};

export const HOW_IT_WORKS_STEPS: HowItWorksStep[] = [
  {
    step: 1,
    title: "On-device UNO Q vision",
    detail:
      "Elevated Logitech C925e mast feeds local YOLO26n fire detection on the Qualcomm Arduino UNO Q under a 70% CPU & GPU thermal cap — zero cloud latency.",
  },
  {
    step: 2,
    title: "20% lock & active 4WD tank-pivot turning",
    detail:
      "At 20% fire confidence, Pyro locks on with symmetric straight PWM inside ±14%, forward arc-steering, and ≥80% active 4WD tank-pivot turning — always moving to respond even when people are in view.",
  },
  {
    step: 3,
    title: "0.25\u00A0ft (7.62\u00A0cm) passive AEGIS-DRAG",
    detail:
      "Proportional braking halts the Freenove 4WD Smart Car (FNK0041) cleanly at 0.25\u00A0ft (7.62\u00A0cm), deploying its 100% passive floor-dragging 14×14″ (35.5\u00A0cm) dry woven fiberglass fire blanket with zero motorized arms and zero water.",
  },
  {
    step: 4,
    title: "Sub-50\u00A0ms link & instant E-stop",
    detail:
      "Streams sub-50\u00A0ms /ws/camera video and /ws/control telemetry while a hardwired NC mushroom kill switch, <15\u00A0ms app E-stop, and 650\u00A0ms MCU dead-man watchdog stand ready at all times.",
  },
];

export const ROLE_VIEWS: RoleViews = {
  supervisor: {
    title: "Supervisor view",
    bullets: [
      "Set active kitchen zones and alert sensitivity around the 20% on-device fire threshold",
      "Monitor sub-50\u00A0ms /ws/camera distance boxes, 70% thermal budget, and dual-rail battery health",
      "Review timestamped incident logs, autonomous AEGIS-DRAG runs, and saved alert frames",
      "Manage supervisor-gated Emergency Stop clear and <5\u00A0s passive blanket reset logs",
    ],
  },
  chef: {
    title: "Line chef view",
    bullets: [
      "Get sub-50\u00A0ms live station fire alerts, 20%-lock pursuit status, and calibrated 0.25\u00A0ft (7.62\u00A0cm) camera-to-fire distance telemetry",
      "Trigger manual AEGIS-DRAG blanket deployment or pause on Hold right from the line",
      "Hit the instant /ws/control app or hardwired deck E-stop at any moment to halt all four drive motors",
    ],
  },
};

export const SAFETY_SCOPE: SafetyScope = {
  title: "Prototype safety and scope",
  summary:
    "Hackathon prototype for small, contained kitchen fires only: zero water, no spill cleanup, 100% passive AEGIS-DRAG yellow fire blanket deployment at 20% fire confidence with exact 0.25\u00A0ft (7.62\u00A0cm) camera-to-fire braking so the front yellow blanket covers the fire directly, and an instant hardware and app E-stop always ready.",
  notice:
    "Not a substitute for UL-300 commercial hood suppression systems, UL-listed fire extinguishers, or calling 911 and emergency evacuation.",
  points: [
    "Built as a prototype for small, contained kitchen pan fires only.",
    "Zero spill cleanup. Pyro does not detect, mop, or wipe liquids.",
    "Zero water (water spreads grease and electrical fires). Uses the 100% passive AEGIS-DRAG floor-dragging pre-spread 14×14″ dry woven fiberglass fire blanket with zero motorized arms and zero actuator motors.",
    "Locks on at 20% local UNO Q vision confidence, steers with active 4WD tank-pivot turning even with people in view, and brakes cleanly to 0.25\u00A0ft (7.62\u00A0cm) camera-to-fire so the front yellow fire blanket covers the fire directly — backed at all times by a hardwired NC kill switch, <15\u00A0ms /ws/control app Emergency Stop, 650\u00A0ms MCU dead-man watchdog, <26\u00A0cm HC-SR04 patrol guard, and <5.80\u00A0V battery lockout.",
    "Not a substitute for UL-300 commercial hood suppression systems, certified fire extinguishers, or emergency evacuation and calling 911.",
  ],
};

export const TEAM_CREDITS: TeamCredits = {
  team: "Team LightningLogics",
  event: "Gaicom AI Hackathon",
  theme: "AI for Local Businesses",
  label: "Built by Team LightningLogics for the Gaicom AI Hackathon — AI for Local Businesses",
  attribution:
    "Built by Team LightningLogics for the Gaicom AI Hackathon — AI for Local Businesses.",
  hardwareNote:
    "Built on Qualcomm Arduino UNO Q and a Freenove 4WD Smart Car (FNK0041) with the 100% passive AEGIS-DRAG fire blanket.",
  members: ["Vivan", "Shreyansh", "Atharv", "Pranav", "Abhi"],
  signedCredits: [
    { names: "Vivan and Shreyansh", role: "hardware", line: "Vivan and Shreyansh: hardware" },
    { names: "Atharv", role: "AI vision", line: "Atharv: AI vision" },
    { names: "Pranav", role: "web app", line: "Pranav: web app" },
    {
      names: "Abhi",
      role: "presentation and the in-app assistant",
      line: "Abhi: presentation and the in-app assistant",
    },
  ],
};

export const ENGINEERING_SPECS: EngineeringSpecRow[] = [
  {
    id: "compute",
    label: "Compute",
    value: "Qualcomm Arduino UNO Q (Dragonwing QRB2210 + STM32U585, ≤70% thermal cap)",
    detail:
      "Dual-architecture edge controller running local YOLO26n ONNX under bounded CPU/GPU thread & duty caps with zero cloud dependency.",
  },
  {
    id: "base",
    label: "Base",
    value: "Freenove 4WD Smart Car (FNK0041, Ø65\u00A0mm wheels, Logitech C925e mast)",
    detail:
      "Dual laser-cut acrylic decks, 4×\u00A01:48 TT gearmotors (D3–D6), 16.0\u00A0cm elevated Logitech C925e 720p webcam mast (70.42° HFOV), and fixed HC-SR04 sonar (D7–D8).",
  },
  {
    id: "suppression",
    label: "Suppression",
    value: "AEGIS-DRAG 14×14″ (35.5\u00A0cm) passive floor-dragging fiberglass fire blanket",
    detail:
      "100% passive floor-dragging pre-spread woven E-glass fiberglass blanket bolted directly to the FNK0041 frame — zero motorized arms, zero actuator motors, zero water, no spill cleanup, and <5\u00A0s manual reset.",
  },
  {
    id: "power",
    label: "Power",
    value: "Isolated 2″×3″ USB-C power bank bay + 2×\u00A018650 drive pack (7.4\u00A0V, A0 >5.80\u00A0V)",
    detail:
      "Dedicated 2″×3″ USB-C power bank isolates clean 5\u00A0V power for the UNO Q and Logitech C925e while the 2S 18650 pack drives all four 4WD motors brownout-free.",
  },
  {
    id: "safety",
    label: "Safety",
    value: "Hardwired NC E-stop + <15\u00A0ms /ws/control E-stop + 650\u00A0ms MCU watchdog",
    detail:
      "Instant hardware and app E-stop latch overrides 20%-confidence pursuit at any moment, backed by a 650\u00A0ms STM32 dead-man brake, <26\u00A0cm HC-SR04 forward patrol guard, and <5.80\u00A0V battery cutoff.",
  },
  {
    id: "inference",
    label: "Inference",
    value: "On-device YOLO26n (20% lock, active 4WD tank-pivot turning, 0.25\u00A0ft / 7.62\u00A0cm stop, <50\u00A0ms WS)",
    detail:
      "Always moves to respond to fire even when people are in view, braking smoothly to calibrated 0.25\u00A0ft (7.62\u00A0cm) standoff while streaming sub-50\u00A0ms /ws/camera and /ws/control under a 70% CPU & GPU cap.",
  },
];
