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
  lead: "A small rover that spots pan fires locally and swings its 180° fire-blanket arm down automatically above 80% confidence.",
  primaryCta: PRIMARY_CTA_LABEL,
  prototypeMark: "Prototype No.\u00A001",
  prototypeTooltip: "Gaicom AI Hackathon — AI for Local Businesses",
} as const;

export const WEBGL_FALLBACK_COPY = {
  heading: "3D isn’t available in this browser",
  body: "You can still read every chapter, check the full parts list, and run the phone console demo below.",
} as const;

export const PHONE_COPY = {
  deployButton: "Deploy blanket",
  deployingState: "Auto-deploying…",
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
  lead: "Pyro watches the line on its own board, no cloud, and automatically swings its straight 180° fire-blanket arm down above 80% confidence — no human permission needed, with an instant hardware and app E-stop always ready.",
  body: "",
  ctaLabel: "See how it’s built",
  highlights: [
    { value: "~18\u00A0ms", label: "Local detection" },
    { value: ">80%", label: "Auto-deploy trigger" },
    { value: "14″", label: "Pre-spread dry blanket" },
  ],
};

export const BUILD_STAGES: readonly BuildStage[] = [
  {
    id: "assembled",
    index: "1",
    title: "Assembled",
    label: "Assembled",
    summary: "A modified Freenove 4WD rover carrying a single straight 180° fire-blanket arm.",
    detail:
      "Dual acrylic decks keep the center of gravity low over four geared traction wheels, leaving clear sightlines for the front camera, ultrasonic rangefinder, and the pre-spread 14×14″ dry fiberglass fire blanket attached to the straight 180° arm.",
  },
  {
    id: "disassemble",
    index: "2",
    title: "Disassemble",
    label: "Disassemble",
    summary: "All 14 parts lift clear one by one so you can inspect every hardware layer.",
    detail:
      "Each assembly separates in sequence — from the attached, pre-spread 14×14″ fiberglass blanket and straight 180° pivoting arm down to the onboard UNO Q board, motor shield, and dual-cell 18650 battery bay.",
  },
  {
    id: "data-flow",
    index: "3",
    title: "Data flow",
    label: "Data flow",
    summary: "On-board vision runs locally; >80% fire confidence auto-deploys the straight 180° arm while E-stop stays live.",
    detail:
      "Burner frames stay on the UNO Q (~18\u00A0ms); crossing 80% pan-fire confidence automatically swings the straight 180° blanket arm down onto the fire while streaming a live alert and keeping hardware and app E-stop ready.",
  },
  {
    id: "reassemble",
    index: "4",
    title: "Reassemble",
    label: "Reassemble",
    summary: "All 14 parts glide smoothly back together before Pyro rolls onto the kitchen line.",
    detail:
      "Brass standoffs align both acrylic decks as each assembly seats back home, the straight 180° arm parks upright with its pre-spread 14×14″ fiberglass blanket attached, and Pyro enters quiet standby ready for the line.",
  },
];

export const SIGNAL_FLOW_STEPS: readonly SignalFlowStep[] = [
  {
    id: "camera-to-unoq",
    step: 1,
    from: "Front camera and rangefinder",
    to: "Qualcomm Arduino UNO Q",
    title: "Local vision to UNO Q",
    channel: "MIPI-CSI + HC-SR04",
    detail:
      "Dragonwing QRB2210 scores burner frames locally (~18\u00A0ms, no cloud) alongside HC-SR04 standoff against the >80% auto-deploy threshold.",
  },
  {
    id: "phone-to-actuators",
    step: 2,
    from: "Qualcomm Arduino UNO Q",
    to: "Straight 180° blanket-arm servo",
    title: "Autonomous >80% 180° arm swing",
    channel: "STM32U585 PWM bus",
    detail:
      "Above 80% confidence, STM32 PWM automatically swings the single straight 180° arm and its attached, pre-spread 14×14″ fiberglass blanket straight onto the pan fire.",
  },
  {
    id: "unoq-to-phone",
    step: 3,
    from: "Qualcomm Arduino UNO Q",
    to: "Line console",
    title: "Live line alert and app E-stop",
    channel: "Local Wi-Fi telemetry",
    detail:
      "Streams the live burner frame, station, and fire confidence to staff while keeping the instant app Emergency Stop and Hold override live.",
  },
  {
    id: "estop-power-loop",
    step: 4,
    from: "2×\u00A018650 battery bay (7.4\u00A0V)",
    to: "Normally closed kill loop",
    title: "7.4\u00A0V rail and hardware E-stop",
    channel: "7.4\u00A0V rail + NC interlock",
    detail:
      "The hardwired normally closed mushroom Emergency Stop opens the 7.4\u00A0V kill loop in hardware (<1\u00A0ms), cutting drive and 180° arm power immediately.",
  },
];

export const WHY_CHOOSE_PYRO: WhyChoosePyro = {
  eyebrow: "",
  heading: "Why Pyro",
  subtitle: "Made for small restaurant kitchens, where a pan fire is the most likely fire.",
  demoLinkLabel: "Watch the demo",
  pillars: [
    {
      id: "unattended-pan-fires",
      tag: "",
      title: "Auto-deploys above 80%, no cloud",
      summary:
        "Spots small pan flare-ups locally on the board and swings its straight 180° blanket arm down automatically above 80% confidence — no cloud delay or monthly fees.",
      comparisonLabel: "vs. cloud cameras",
      comparisonPoint: "Acts locally in milliseconds with no monthly fees.",
    },
    {
      id: "zero-water-grease",
      tag: "",
      title: "Dry smother, no water on grease",
      summary:
        "Swings a pre-spread 14×14″ fiberglass fire blanket straight down onto the pan so hot oil never boils over or spreads across the line.",
      comparisonLabel: "vs. water on grease",
      comparisonPoint: "Dry smothering with no boil-over.",
    },
    {
      id: "built-for-local-restaurants",
      tag: "",
      title: "Instant E-stop always ready",
      summary:
        "Acts immediately above 80% confidence without waiting for human permission, backed at all times by a hardwired kill switch and live app Emergency Stop.",
      comparisonLabel: "vs. unguarded automation",
      comparisonPoint: "Hardware kill switch plus live app E-stop.",
    },
  ],
  comparisons: [
    {
      id: "vs-unattended",
      against: "Unattended pan fires",
      pyroAdvantage:
        "Spots flare-ups locally and automatically swings its 180° blanket arm down above 80% confidence with no cloud subscription.",
    },
    {
      id: "vs-water",
      against: "Water on grease fires",
      pyroAdvantage:
        "Carries zero water and swings an attached, pre-spread 14×14″ dry fiberglass blanket straight onto pan flames.",
    },
    {
      id: "local-restaurants",
      against: "Unguarded automation",
      pyroAdvantage:
        "Streams live alerts to staff and backs every move with an instant hardwired and app Emergency Stop.",
    },
  ],
};

export const KITCHEN_ZONES: KitchenZone[] = [
  {
    id: "grill",
    label: "Grill, pan 2",
    displayLabel: "Grill, pan 2",
    shortLabel: "Grill",
    note: "High-heat sauté and grill station watched for small, contained pan flare-ups.",
    defaultStandoffCm: 42,
  },
  {
    id: "fryers",
    label: "Fryers, station 1",
    displayLabel: "Fryers, station 1",
    shortLabel: "Fryers",
    note: "Hot-oil fryer line watched for small grease flare-ups with zero water.",
    defaultStandoffCm: 48,
  },
  {
    id: "prep",
    label: "Prep line",
    displayLabel: "Prep line",
    shortLabel: "Prep line",
    note: "Active prep line patrolled for small burner flame hazards only.",
    defaultStandoffCm: 54,
  },
  {
    id: "pass",
    label: "Pass",
    displayLabel: "Pass",
    shortLabel: "Pass",
    note: "Plating pass watched from a clear standoff without blocking service.",
    defaultStandoffCm: 52,
  },
  {
    id: "dish",
    label: "Dish",
    displayLabel: "Dish",
    shortLabel: "Dish",
    note: "Back-of-house dish perimeter used for standby patrol only.",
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
    title: "On-device vision",
    detail:
      "Scores live burner frames locally on the Qualcomm Arduino UNO Q in ~18\u00A0ms — zero cloud latency.",
  },
  {
    step: 2,
    title: ">80% autonomous trigger",
    detail:
      "Crossing 80% pan-fire confidence triggers suppression immediately on-board, with no human gate in the loop.",
  },
  {
    step: 3,
    title: "Straight 180° arm swing",
    detail:
      "A single straight 180° pivoting arm swings its attached, pre-spread 14×14″ (35.5\u00A0cm) dry woven fiberglass fire blanket straight down onto the pan fire.",
  },
  {
    step: 4,
    title: "Live alert and instant E-stop",
    detail:
      "Streams the live frame and station alert to the line console while an instant app E-stop and hardwired kill switch stand ready at all times.",
  },
];

export const ROLE_VIEWS: RoleViews = {
  supervisor: {
    title: "Supervisor view",
    bullets: [
      "Set active kitchen zones and alert sensitivity around the >80% auto-deploy threshold",
      "Adjust standby patrol schedules across peak shifts",
      "Review timestamped incident logs, auto-deploy events, and saved alert frames",
      "Manage console Emergency Stop access and post-event reset privileges",
    ],
  },
  chef: {
    title: "Line chef view",
    bullets: [
      "Get live station fire alerts and >80% auto-deploy telemetry with a camera frame",
      "Trigger manual blanket deployment or pause on Hold right from the line",
      "Hit the instant app or hardware E-stop at any moment to halt motors and the 180° arm",
    ],
  },
};

export const SAFETY_SCOPE: SafetyScope = {
  title: "Prototype safety and scope",
  summary:
    "Hackathon prototype for small, contained kitchen fires only: zero water, no spill cleanup, automatic >80% blanket deployment, and an instant hardware and app E-stop always ready.",
  notice:
    "Not a substitute for UL-listed extinguishers, commercial hood suppression systems, or emergency evacuation.",
  points: [
    "Built as a prototype for small, contained kitchen pan fires only.",
    "Zero spill cleanup. Pyro does not detect, mop, or wipe liquids.",
    "Zero water (water spreads grease fires). Swings an attached, pre-spread dry 14×14″ woven fiberglass blanket straight down onto the pan.",
    "Automatically deploys above 80% local vision confidence with no human permission needed, backed by an instant hardwired NC kill switch and app Emergency Stop at all times.",
    "Not a substitute for certified fire extinguishers, hood suppression systems, or emergency procedures.",
  ],
};

export const TEAM_CREDITS: TeamCredits = {
  team: "Team LightningLogics",
  event: "Gaicom AI Hackathon",
  theme: "AI for Local Businesses",
  label: "Built by Team LightningLogics for the Gaicom AI Hackathon — AI for Local Businesses",
  attribution:
    "Built by Team LightningLogics for the Gaicom AI Hackathon — AI for Local Businesses.",
  hardwareNote: "Built on Qualcomm Arduino UNO Q and a modified Freenove 4WD chassis.",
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
    value: "Qualcomm Arduino UNO Q (Dragonwing QRB2210 + STM32U585)",
    detail:
      "Dual-architecture controller with onboard LED matrix, USB-C, and Qwiic header.",
  },
  {
    id: "base",
    label: "Base",
    value: "Modified Freenove 4WD Smart Car (Ø65\u00A0mm wheels)",
    detail:
      "Dual laser-cut acrylic decks, 4×\u00A01:48 TT geared motors, and HC-SR04 ultrasonic rangefinder.",
  },
  {
    id: "suppression",
    label: "Suppression",
    value: "14×14″ (35.5\u00A0cm) pre-spread dry woven fiberglass fire blanket",
    detail:
      "Already spread out and attached to one straight 180° pivoting arm that swings straight down onto small, contained pan fires — zero water and no spill cleanup.",
  },
  {
    id: "power",
    label: "Power",
    value: "2×\u00A018650 Li-Ion (7.4\u00A0V nominal, ~12\u00A0W peak)",
    detail:
      "Dual-cell lower battery bay powering 4WD drive motors, the straight 180° blanket-arm servo, and onboard compute.",
  },
  {
    id: "safety",
    label: "Safety",
    value: ">80% confidence auto-deploy + instant hardware & app E-stop",
    detail:
      "Automatically swings the 180° blanket arm down above 80% local confidence without waiting for human permission; a hardwired NC mushroom switch and app E-stop cut drive and servo power immediately.",
  },
  {
    id: "inference",
    label: "Inference",
    value: "Local on-device vision (~18\u00A0ms, >80% auto-deploy, no cloud)",
    detail:
      "Front camera flame detection runs locally on the board and swings the straight 180° blanket arm automatically once confidence passes 80%.",
  },
];
