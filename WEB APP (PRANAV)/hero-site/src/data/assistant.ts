import { KITCHEN_ZONES, formatKitchenZoneLabel, type KitchenZone } from "./story";
import type { ComplianceEventType } from "./telemetryStore";

export type RobotRole = "chef" | "supervisor";

export type SensitivityLevel = "low" | "medium" | "high";

export type RobotAlertState =
  | "patrolling"
  | "scanning"
  | "fire_detected"
  | "deploying"
  | "extinguished"
  | "estopped";

export type RobotCommand =
  | "scan"
  | "ignite_fire"
  | "deploy_blanket"
  | "manual_stop"
  | "reset_system"
  | "dismiss_alert";

export interface IncidentLogEntry {
  id: string;
  time: string;
  zone: string;
  event: string;
  tone: "ok" | "alert" | "deploy" | "stop";
}

export interface RobotSimState {
  status: RobotAlertState;
  fireActive: boolean;
  zoneId: string;
  fireZone: string;
  confidence: number;
  blanketLoaded: boolean;
  manualStop: boolean;
  batteryPct: number;
  standoffCm: number;
  inferenceMs: number;
  role: RobotRole;
  sensitivity: SensitivityLevel;
}

export interface DetectionEventJson {
  type: "fire" | "clear";
  confidence: number;
  zone: string;
  standoff_cm: number;
  sensitivity: SensitivityLevel;
  human_confirmed: boolean;
  blanket_status: "loaded" | "deploying" | "deployed";
  timestamp: string;
}

export interface AssistantReply {
  reply: string;
  nextState: RobotSimState;
  robotCommand?: RobotCommand;
  badgeText: string;
  badgeTone: "ok" | "alert" | "deploy" | "stop";
  logEvent?: string;
  complianceType?: ComplianceEventType;
}

const DEFAULT_ZONE: KitchenZone = KITCHEN_ZONES[0];

function resolveZoneById(zoneId: string): KitchenZone {
  return KITCHEN_ZONES.find((z) => z.id === zoneId) ?? DEFAULT_ZONE;
}

function matchZoneInQuery(queryLower: string): KitchenZone | undefined {
  return KITCHEN_ZONES.find(
    (z) =>
      queryLower.includes(z.id) ||
      queryLower.includes(z.shortLabel.toLowerCase()) ||
      queryLower.includes(z.displayLabel.toLowerCase()) ||
      queryLower.includes(z.label.toLowerCase()),
  );
}

export const BASE_FIRE_CONFIDENCE = 96.4;

export function computeEffectiveConfidence(
  baseConf: number,
  sensitivity: SensitivityLevel,
  fireActive: boolean,
): number {
  if (!fireActive) return 0;
  const delta = sensitivity === "low" ? -4.2 : sensitivity === "high" ? 2.4 : 0;
  const clamped = Math.max(0, Math.min(99.4, baseConf + delta));
  return Number(clamped.toFixed(1));
}

function simulatedConfidenceForSensitivity(sensitivity: SensitivityLevel): number {
  return computeEffectiveConfidence(BASE_FIRE_CONFIDENCE, sensitivity, true);
}

export const INITIAL_SIM_STATE: RobotSimState = {
  status: "fire_detected",
  fireActive: true,
  zoneId: DEFAULT_ZONE.id,
  fireZone: DEFAULT_ZONE.label,
  confidence: 96.4,
  blanketLoaded: true,
  manualStop: false,
  batteryPct: 86,
  standoffCm: DEFAULT_ZONE.defaultStandoffCm,
  inferenceMs: 18,
  role: "chef",
  sensitivity: "medium",
};

export const ASSISTANT_STATE_LABELS = {
  deployAction: "Deploy blanket",
  deploying: "Deploying…",
  deployed: "Blanket deployed",
  holdAction: "Hold",
  holding: "Holding. Pyro is still watching.",
} as const;

export function formatFireAlertReply(zoneLabel: string, confidence: number): string {
  const cleanZone = formatKitchenZoneLabel(zoneLabel);
  if (confidence > 80) {
    return `Small pan fire at ${cleanZone} (${confidence.toFixed(1)}% confidence, above 80% threshold). Automatically swinging the straight 180° fire-blanket arm straight down — instant E-stop and Hold stay ready.`;
  }
  return `Possible pan flare-up at ${cleanZone} (${confidence.toFixed(1)}% confidence, below 80% auto-deploy threshold). Watching closely; instant E-stop and manual deploy stay ready.`;
}

export const INITIAL_ALERT_REPLY = formatFireAlertReply(
  INITIAL_SIM_STATE.fireZone,
  INITIAL_SIM_STATE.confidence,
);

export const QUICK_PROMPTS: { label: string; prompt: string; accent?: boolean }[] = [
  { label: "Is there a fire?", prompt: "Is there a fire?" },
  {
    label: "Deploy blanket",
    prompt: "Deploy the 180° fire blanket arm now",
    accent: true,
  },
  { label: "Hold", prompt: "Hold" },
  { label: "Simulate a pan fire", prompt: "Simulate a pan fire" },
  { label: "Manual E-stop", prompt: "Manual emergency stop" },
  { label: "Reset and reload blanket", prompt: "Reset and reload blanket" },
  { label: "Do you clean spills?", prompt: "Do you clean spills?" },
];

export function buildDetectionEventJson(state: RobotSimState): DetectionEventJson {
  const confidence = state.fireActive
    ? Number((state.confidence > 1 ? state.confidence / 100 : state.confidence).toFixed(3))
    : 0;

  let blanket_status: DetectionEventJson["blanket_status"] = "loaded";
  if (state.status === "deploying") {
    blanket_status = "deploying";
  } else if (!state.blanketLoaded) {
    blanket_status = "deployed";
  }

  return {
    type: state.fireActive ? "fire" : "clear",
    confidence,
    zone: state.fireZone,
    standoff_cm: state.standoffCm,
    sensitivity: state.sensitivity,
    human_confirmed: state.status === "deploying" || state.status === "extinguished",
    blanket_status,
    timestamp: new Date().toISOString(),
  };
}

export function completeDeploymentState(current: RobotSimState): RobotSimState {
  if (current.status !== "deploying" || current.manualStop) {
    return { ...current };
  }

  return {
    ...current,
    status: "extinguished",
    fireActive: false,
    confidence: 0,
    blanketLoaded: false,
  };
}

function isExplanatoryQuestion(q: string): boolean {
  if (q.endsWith("?")) {
    return true;
  }
  return /^(?:how\s+(?:does|do|did|much|many|fast|far|close|hot|big|heavy|long|is|are|to|would|could|can)\b|why\s+(?:does|do|did|is|are|would|won['’]t|doesn['’]t|don['’]t|can['’]t|no|not|use|carry|dry)\b|what(?:['’]s|\s+(?:is|are|does|do|did|about|kind|happens|if|temp|temperature|camera|sensor|sensors|board|battery|parts))\b|when\s+(?:does|do|will|is|can)\b|where\s+(?:does|do|is|can)\b|who\s+(?:built|made|created|is|are|can|designed)\b|which\b|(?:is|are)\s+(?:it|pyro|this|you|there|deployment|the\s+(?:robot|rover|arm|blanket|e-?stop|pan|camera|thermal|prototype))\b|(?:will|would|could|should)\s+(?:it|pyro|you|a\s+(?:person|human|chef|supervisor)|the\s+(?:robot|rover|arm|blanket|e-?stop))\b|(?:does|do)\s+(?:it|pyro|you|a\s+(?:person|human|chef|supervisor)|the\s+(?:robot|rover|e-?stop|blanket|camera))\b|can\s+(?:it|pyro|you|i)\b|(?:explain|describe)\b|tell\s+me\s+(?:about|how|why|what|if|whether)\b)/.test(
    q,
  );
}

export function processRobotQuery(input: string, current: RobotSimState): AssistantReply {
  const q = input.trim().toLowerCase();
  const activeZone = resolveZoneById(current.zoneId);
  const activeZoneDisplay = formatKitchenZoneLabel(activeZone);
  const currentZoneDisplay = formatKitchenZoneLabel(current.fireZone);
  const isQuestion = isExplanatoryQuestion(q);

  if (!q) {
    return {
      reply:
        "Ready on the local link. Above 80% local vision confidence, Pyro automatically swings its straight 180° fire-blanket arm straight down onto the pan fire — ask “Is there a fire?”, trigger “Deploy blanket” or “Hold”, simulate a pan fire, or hit the instant E-stop.",
      nextState: { ...current },
      badgeText: "Awaiting command",
      badgeTone: "ok",
    };
  }

  // 1. Reset / reload / retract / clear emergency stop (imperative commands only; never clears on standby questions)
  if (
    !isQuestion &&
    /\b(reset|reload|retract|resume|restart|stow|(?:return|go|back)\s+to\s+standby|^standby$|clear\s*(the\s*)?(e-?stop|stop|emergency|fault)|release\s*(the\s*)?(e-?stop|stop))\b/.test(
      q,
    )
  ) {
    const wasStopped = current.manualStop;
    const standbyStandoff = Math.max(activeZone.defaultStandoffCm + 12, 54);
    return {
      reply: wasStopped
        ? `Manual emergency stop cleared. Straight 180° arm stowed upright with a fresh pre-spread 14×14″ (35.5\u00A0cm) dry fiberglass blanket attached, and drive motors re-enabled. ${activeZoneDisplay} is clear and Pyro is back on standby.`
        : `System reset. Straight 180° arm stowed upright with a fresh pre-spread 14×14″ (35.5\u00A0cm) dry fiberglass blanket attached, and the pan is clear. Pyro is watching ${activeZoneDisplay} on standby.`,
      nextState: {
        ...current,
        status: "patrolling",
        fireActive: false,
        zoneId: activeZone.id,
        fireZone: activeZone.label,
        confidence: 0,
        blanketLoaded: true,
        manualStop: false,
        standoffCm: standbyStandoff,
      },
      robotCommand: "reset_system",
      badgeText: "System reset",
      badgeTone: "ok",
      logEvent: wasStopped
        ? "Manual E-stop cleared, pre-spread 14×14″ blanket reloaded"
        : "System reset, pre-spread 14×14″ blanket reloaded",
      complianceType: "system_reset",
    };
  }

  // 2. Manual emergency stop / halt / kill switch (imperative commands; questions about E-stop do not mutate state)
  if (
    !isQuestion &&
    /\b(e-?stop|emergency\s*stop|manual\s*stop|kill\s*switch|halt|freeze|cut\s*power|shut\s*down|stop\s*(everything|now|all|robot|immediately))\b/.test(
      q,
    )
  ) {
    const midDeployNote =
      current.status === "deploying"
        ? ` Deployment halted mid-swing; the attached pre-spread dry blanket stays held clear and the flare-up at ${currentZoneDisplay} is still active.`
        : "";
    return {
      reply: `Manual emergency stop engaged. All four drive motors, the ultrasonic pan head, and the straight 180° blanket arm are halted and locked out.${midDeployNote} Say “Reset and reload blanket” once the area is safe.`,
      nextState: {
        ...current,
        status: "estopped",
        manualStop: true,
      },
      robotCommand: "manual_stop",
      badgeText: "Manual E-stop engaged",
      badgeTone: "stop",
      logEvent: "Manual E-stop engaged, actuators locked out",
      complianceType: "manual_estop",
    };
  }

  // 3. Spills / water / mop questions (allow "Why dry blanket instead of water?" to route to 7c)
  const isWhyDryBlanketQuery =
    /\bwhy\b.*\b(dry|blanket|fiberglass)\b|\b(dry\s*blanket|fiberglass\s*blanket)\b.*\bwhy\b/.test(
      q,
    ) &&
    !/\b(spill|spills|mop|mopper|mopping|spray|wet|puddle|clean\s*up|floor\s*clean|wipe|liquid)\b/.test(
      q,
    );
  if (
    !isWhyDryBlanketQuery &&
    /\b(spill|spills|mop|mopper|mopping|water|spray|wet|puddle|clean\s*up|floor\s*clean|wipe|liquid|grease\s*water)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "No. Pyro is for small kitchen fires only. It does no spill cleanup, does not mop floors, and carries zero water because water spreads grease fires. Above 80% local vision confidence, its single straight 180° pivoting arm automatically swings an attached, pre-spread 14×14″ (35.5\u00A0cm) dry woven fiberglass blanket straight down onto small pan flare-ups — with an instant hardware and app E-stop always ready. This is a hackathon prototype and not a substitute for certified fire extinguishers or hood suppression systems.",
      nextState: { ...current },
      badgeText: "Fire only, zero water",
      badgeTone: "ok",
    };
  }

  // 4. Simulate / ignite / test small pan fire
  if (
    !isQuestion &&
    /\b(simulate|ignite|demo\s*fire|spark\s*(a\s*)?fire|(start|light|trigger|create|test)\s*(a\s*)?(small\s*)?(demo\s*)?(pan\s*)?fire|test\s*flare)\b/.test(
      q,
    )
  ) {
    const targetZone = matchZoneInQuery(q) ?? activeZone;
    const conf = simulatedConfidenceForSensitivity(current.sensitivity);
    return {
      reply: formatFireAlertReply(targetZone.displayLabel, conf),
      nextState: {
        ...current,
        status: "fire_detected",
        fireActive: true,
        zoneId: targetZone.id,
        fireZone: targetZone.label,
        confidence: conf,
        blanketLoaded: true,
        manualStop: false,
        standoffCm: targetZone.defaultStandoffCm,
      },
      robotCommand: "ignite_fire",
      badgeText: `Pan fire (${conf.toFixed(1)}%)`,
      badgeTone: "alert",
      logEvent:
        conf > 80
          ? `Small flame detected (${conf.toFixed(1)}%), above 80% auto-deploy threshold`
          : `Small flame detected (${conf.toFixed(1)}%), monitoring below 80% threshold`,
      complianceType: "detection",
    };
  }

  // 5. Hold / dismiss / pause auto-deploy (imperative only; questions explain without mutating)
  if (
    !isQuestion &&
    /\b(hold\s*\/?\s*dismiss|dismiss(\s*alert)?|do\s*not\s*deploy|don['’]t\s*deploy|dont\s*deploy|deny|cancel|abort|hold(\s*off|\s*deployment)?|stand\s*down|false\s*alarm|not\s*now|no\s*,?\s*(don['’]t|do\s*not|wait|stop|thanks?))\b/.test(
      q,
    )
  ) {
    if (current.manualStop) {
      return {
        reply:
          "Manual emergency stop is active. Drive motors and the straight 180° arm servo stay locked out with the pre-spread blanket stowed upright.",
        nextState: { ...current },
        badgeText: "Manual E-stop active",
        badgeTone: "stop",
      };
    }

    if (current.status === "deploying") {
      return {
        reply:
          "Deploying… The straight 180° blanket arm is already swinging down. Press the manual E-stop to halt the arm immediately.",
        nextState: { ...current },
        badgeText: "Deploying…",
        badgeTone: "deploy",
      };
    }

    return {
      reply: `Holding. Pyro is still watching. Auto-deploy is paused and the attached 14×14″ dry blanket stays stowed upright at ${current.standoffCm}\u00A0cm standoff until you resume or trigger deployment.`,
      nextState: { ...current },
      robotCommand: "dismiss_alert",
      badgeText: "Holding",
      badgeTone: "ok",
      logEvent: "Holding, auto-deploy paused and blanket stays stowed",
      complianceType: "false_alarm_rejected",
    };
  }

  // 6. Deploy / smother / extinguish command (imperative trigger; auto-deploy also fires above 80% confidence)
  if (
    !isQuestion &&
    /\b(permission|deploy(\s*(the\s*)?(fire\s*)?blanket)?|smother|confirm|go\s*ahead|put\s*it\s*out|extinguish|authorize|approve|approved|yes|yeah|yep|(drop|use|release|drape|throw)\s*(the\s*)?(fire\s*)?blanket|cover\s*(the\s*)?(fire|pan|flame))\b/.test(
      q,
    )
  ) {
    if (current.manualStop) {
      return {
        reply:
          "Deployment blocked while manual emergency stop is active. Say “Reset and reload blanket” once the area is safe to clear the E-stop.",
        nextState: { ...current },
        badgeText: "Blocked by E-stop",
        badgeTone: "stop",
        logEvent: "Deployment blocked, manual E-stop active",
      };
    }

    if (current.status === "deploying") {
      return {
        reply: `Deploying… Swinging the straight 180° arm and its attached, pre-spread 14×14″ dry fiberglass blanket straight down over ${currentZoneDisplay}.`,
        nextState: { ...current },
        badgeText: "Deploying…",
        badgeTone: "deploy",
      };
    }

    if (!current.blanketLoaded) {
      return {
        reply:
          "Blanket deployed over the test pan. Say “Reset and reload blanket” to swing the straight 180° arm upright and load a fresh pre-spread blanket.",
        nextState: { ...current },
        badgeText: "Blanket deployed",
        badgeTone: "ok",
      };
    }

    if (!current.fireActive) {
      return {
        reply:
          "No active flame on the camera feed, so the straight 180° arm stays stowed upright. Say “Simulate a pan fire” to run a test.",
        nextState: { ...current },
        badgeText: "No active flame",
        badgeTone: "ok",
      };
    }

    return {
      reply: `Deploying… Above 80% fire confidence at ${current.standoffCm}\u00A0cm standoff. Swinging the straight 180° arm and its attached, pre-spread 14×14″ fiberglass fire blanket straight down onto ${currentZoneDisplay} with zero water — instant E-stop stays ready.`,
      nextState: {
        ...current,
        status: "deploying",
        fireActive: true,
        blanketLoaded: true,
      },
      robotCommand: "deploy_blanket",
      badgeText: "Deploying…",
      badgeTone: "deploy",
      logEvent: "Deploying straight 180° arm with pre-spread 14×14″ fiberglass blanket",
      complianceType: "human_confirm",
    };
  }

  // 7a. Team and hackathon credits (checked before hardware/fire queries so "Who built the hardware?" or "Who built the AI vision?" resolves accurately)
  if (
    /\b(team|who\s*built|who\s*made|creators?|hackathon|gaicom|lightning\s*logics|vivan|shreyansh|atharv|pranav|abhi|credits?)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "Built by Team LightningLogics for the Gaicom AI Hackathon — AI for Local Businesses. Vivan and Shreyansh built the hardware, Atharv built the AI vision, Pranav built the web app, and Abhi built the presentation and this in-app assistant.",
      nextState: { ...current },
      badgeText: "Team credits",
      badgeTone: "ok",
    };
  }

  // 7b. Honest prototype scope (price, purchase, certification, warranty, shipping, extinguishers, hood systems, large fires)
  if (
    /\b(price|pricing|cost|buy|purchase|order|pre-?order|warranty|warranties|ship(?:ping)?|release\s*date|launch\s*date|certif(?:ied|ication)|ul[\s-]?listed|nfpa|nsf|osha|approv(?:ed|al)|for\s*sale|commercial|real\s*product|customers?|testimonials?|reviews?|how\s*many\s*(restaurants?|kitchens?|units?)|extinguishers?|hood\s*(?:suppression|systems?)|(?:large|big|major|structural)\s*(?:fires?|flames?)|replace|substitutes?|evacuat\w*)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "Pyro is a hackathon prototype, not a commercial product. There is no price, customer count, warranty, shipping date, or UL certification. It is built for small, contained kitchen pan fires only and is not a substitute for UL-listed extinguishers, commercial hood suppression systems, or emergency evacuation.",
      nextState: { ...current },
      badgeText: "Prototype scope",
      badgeTone: "ok",
    };
  }

  // 7c. Why dry fiberglass blanket and grease fires (quick reply: "Why dry blanket?")
  if (
    /\bwhy\b.*\b(dry|blanket|fiberglass)\b|\b(dry\s*blanket|fiberglass\s*blanket)\b.*\bwhy\b|\bgrease\s*fires?\b|\b(how|what)\b.*\b(smother|extinguish|put\s*out)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "Water boils on hot cooking oil and spreads grease fires. Pyro carries zero water: when local vision confidence exceeds 80%, its single straight 180° pivoting arm automatically swings an attached, pre-spread 14×14″ (35.5\u00A0cm) woven fiberglass fire blanket straight down onto the pan to cut off oxygen — no human permission needed, with an instant hardware and app E-stop always ready.",
      nextState: { ...current },
      badgeText: "Dry smother, zero water",
      badgeTone: "ok",
    };
  }

  // 7d. Live Qualcomm Arduino UNO Q telemetry (quick reply: "UNO Q telemetry")
  if (/\b(telemetry|json|uno\s*q\s*(status|metrics|stats|info)|diagnostics?)\b/.test(q)) {
    const blanketState =
      current.status === "deploying"
        ? "deploying"
        : current.blanketLoaded
          ? "loaded"
          : "deployed";
    const flameSummary = current.fireActive
      ? `active flame at ${currentZoneDisplay} (${current.confidence.toFixed(1)}% confidence)`
      : `${currentZoneDisplay} clear`;
    const thresholdNote = current.fireActive
      ? current.confidence > 80
        ? "above 80% auto-deploy threshold"
        : "below 80% auto-deploy threshold"
      : "standby (>80% auto-deploy armed)";
    const estopSummary = current.manualStop ? "manual E-stop engaged" : "E-stop clear";
    return {
      reply: `Qualcomm Arduino UNO Q local telemetry: ${flameSummary} (${thresholdNote}), ~${current.inferenceMs}\u00A0ms inference (no cloud), ${current.standoffCm}\u00A0cm standoff, ${current.sensitivity} sensitivity, pre-spread blanket ${blanketState}, ${estopSummary}, battery ${current.batteryPct}%.`,
      nextState: { ...current },
      badgeText: `UNO Q (${current.inferenceMs}\u00A0ms local)`,
      badgeTone: current.manualStop ? "stop" : current.fireActive ? "alert" : "ok",
    };
  }

  // 7e. Standoff / ultrasonic rangefinder check (quick reply: "Check standoff")
  if (/\b(standoff|stand-off|rangefinder|distance|how\s*(close|far))\b/.test(q)) {
    if (current.manualStop) {
      return {
        reply: `Manual E-stop is active, so Pyro is halted at ${current.standoffCm}\u00A0cm from ${currentZoneDisplay}. Drive motors and the HC-SR04 ultrasonic pan head stay locked out until you reset.`,
        nextState: { ...current },
        badgeText: "Manual E-stop active",
        badgeTone: "stop",
      };
    }

    if (current.status === "deploying") {
      return {
        reply: `Deploying… Holding ${current.standoffCm}\u00A0cm standoff at ${currentZoneDisplay} while the straight 180° arm swings its attached, pre-spread 14×14″ dry fiberglass blanket straight down onto the pan.`,
        nextState: { ...current },
        badgeText: "Deploying…",
        badgeTone: "deploy",
      };
    }

    if (current.fireActive) {
      return {
        reply: `HC-SR04 standoff is ${current.standoffCm}\u00A0cm from ${currentZoneDisplay} (35–60\u00A0cm operating range). Above 80% confidence Pyro automatically swings its straight 180° blanket arm down onto the pan — instant E-stop and Hold stay ready at any time.`,
        nextState: { ...current },
        badgeText: `Standoff ${current.standoffCm}\u00A0cm`,
        badgeTone: "alert",
      };
    }

    const blanketNote = current.blanketLoaded
      ? "Pre-spread 14×14″ blanket attached to the upright 180° arm and ready on standby."
      : "Blanket deployed; say “Reset and reload blanket” to stow the 180° arm and reload.";
    return {
      reply: `HC-SR04 standoff is ${current.standoffCm}\u00A0cm at ${currentZoneDisplay} (35–60\u00A0cm operating range). ${blanketNote}`,
      nextState: { ...current },
      badgeText: `Standoff ${current.standoffCm}\u00A0cm`,
      badgeTone: "ok",
    };
  }

  // 7f. Simulated thermal / temperature / FLIR / IR camera honesty
  if (
    /\b(temp|temperature|thermal|degrees|482|68°?c|how\s*hot|residual\s*heat|flir|infrared\s*camera|ir\s*camera|heat\s*camera)\b/.test(
      q,
    )
  ) {
    if (current.fireActive) {
      return {
        reply: `The simulated AI Vision thermal overlay reads 482°C peak on the active flare-up at ${currentZoneDisplay}. The physical prototype detects flames optically on its front camera and automatically swings its straight 180° fire-blanket arm straight down above 80% confidence, with an instant E-stop always ready.`,
        nextState: { ...current },
        badgeText: "Simulated 482°C peak",
        badgeTone: "alert",
      };
    }
    if (current.status === "extinguished" || !current.blanketLoaded) {
      return {
        reply: `No active flame at ${currentZoneDisplay}. After smothering, the simulated AI Vision thermal overlay cools toward 68°C residual heat and ambient; the physical prototype detects flames optically on its front camera.`,
        nextState: { ...current },
        badgeText: "Simulated 68°C residual",
        badgeTone: "ok",
      };
    }
    return {
      reply: `No active flame at ${currentZoneDisplay}. The simulated AI Vision thermal overlay reads ambient (27°C); the physical prototype detects flames optically on its front camera.`,
      nextState: { ...current },
      badgeText: "Thermal clear",
      badgeTone: "ok",
    };
  }

  // 7g. Direct battery / power check
  if (/\bbattery\b/.test(q) && !/\b(fire|flame|scan)\b/.test(q)) {
    const statusNote = current.manualStop
      ? "Manual E-stop is engaged, locking out motor and servo power."
      : current.fireActive
        ? `Small pan fire active at ${currentZoneDisplay} (${current.confidence.toFixed(1)}% confidence).`
        : `${currentZoneDisplay} is clear on standby.`;
    return {
      reply: `Battery is at ${current.batteryPct}% on the dual 18650 Li-Ion tray (7.4\u00A0V nominal, ~12\u00A0W peak). ${statusNote}`,
      nextState: { ...current },
      badgeText: `Battery ${current.batteryPct}%`,
      badgeTone: current.manualStop ? "stop" : current.fireActive ? "alert" : "ok",
    };
  }

  // 7h. Chef vs supervisor console roles (checked before auto-deploy/E-stop regex so role comparison queries resolve here)
  if (
    /\b(roles?|supervisor|line\s*chef\s*(?:view|mode|vs\.?|and\s*supervisor)|chef\s*(?:view|mode|vs\.?\s*supervisor|and\s*supervisor)|who\s*can\s*confirm)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "Line chef view surfaces live station alerts and >80% auto-deploy status with a camera frame, plus instant E-stop, Hold, and manual Deploy controls. Supervisor view adds kitchen zone selection, alert sensitivity (low, medium, high), standby schedules, and timestamped incident logs.",
      nextState: { ...current },
      badgeText: "Console roles",
      badgeTone: "ok",
    };
  }

  // 7i. >80% auto-deploy, reset instructions, and hardwired E-stop safety model (read-only explanation)
  if (
    isQuestion &&
    /\b(reset|reload|retract|clear\s*(?:the\s*)?(?:e-?stop|stop))\b/.test(q) &&
    !/\b(by\s*itself|on\s*its\s*own|automatic(?:ally)?|confirm(?:ation)?|permission|deploy)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "To clear a manual E-stop or reload after a test, make sure the station is safe and say “Reset and reload blanket”. That swings the straight 180° arm upright, attaches a fresh pre-spread 14×14″ (35.5\u00A0cm) dry fiberglass blanket, and returns Pyro to standby.",
      nextState: { ...current },
      badgeText: "Reset and reload",
      badgeTone: current.manualStop ? "stop" : "ok",
    };
  }

  if (
    (isQuestion &&
      /\b(e-?stop|emergency\s*stop|manual\s*stop|kill\s*switch|confirm(?:ation)?|permission|deploy|hold|dismiss|human|person|chef|automatic(?:ally)?|by\s*itself|by\s*yourself|on\s*its\s*own|self-?driv\w*|self-?act\w*|unattended|independent(?:ly)?|reset)\b/.test(
        q,
      )) ||
    /\b(by\s*itself|by\s*yourself|on\s*its\s*own|automatic(?:ally)?|self-?driv\w*|self-?act\w*|unattended|human[\s-]in[\s-]the[\s-]loop|without\s*(?:a\s*)?(?:person|human|chef|permission|confirm))\b/.test(
      q,
    )
  ) {
    const estopStatus = current.manualStop ? "engaged right now" : "clear right now";
    return {
      reply: `When local on-device vision confidence exceeds 80%, Pyro automatically swings its single straight 180° pivoting arm — with the 14×14″ dry fiberglass fire blanket already spread out and attached — straight down on top of the pan fire, with no human permission required. An instant app Emergency Stop and a hardwired normally closed red mushroom E-stop stay ready at all times to cut drive and servo power directly in hardware (${estopStatus}).`,
      nextState: { ...current },
      badgeText: ">80% auto-deploy + E-stop",
      badgeTone: current.manualStop ? "stop" : "ok",
    };
  }

  // 7j. Local detection speed, cloud, Wi-Fi, and monthly fee questions
  if (
    /\b(how\s*fast|detection\s*(?:speed|time|rate)|response\s*time|local\s*detection|on-?device\s*detection)\b/.test(
      q,
    )
  ) {
    return {
      reply: `Local flame detection runs on the onboard Qualcomm Arduino UNO Q in about ${current.inferenceMs}\u00A0ms with no cloud round-trip. Once confidence exceeds 80%, Pyro automatically swings its straight 180° fire-blanket arm straight down onto the pan fire while streaming a live alert and keeping the instant E-stop ready.`,
      nextState: { ...current },
      badgeText: `~${current.inferenceMs}\u00A0ms local detection`,
      badgeTone: "ok",
    };
  }

  if (/\b(cloud|internet|offline|wi-?fi|subscription|monthly\s*fees?)\b/.test(q)) {
    return {
      reply:
        "Flame detection and >80% auto-deployment run locally on the rover’s onboard board with no cloud round-trips or monthly fees. Local Wi-Fi streams live station alerts, frames, and instant app Emergency Stop overrides to the line console.",
      nextState: { ...current },
      badgeText: "Local vision, no cloud",
      badgeTone: "ok",
    };
  }

  // 7k. Prototype mass, dimensions, and part count
  if (
    /\b(weigh|weight|mass|heavy|dimensions?|how\s*big|size|how\s*many\s*parts|bom|parts\s*list)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "The assembled prototype has 14 modular parts, weighs 1,134\u00A0g, and measures 296×242×305\u00A0mm on a modified Freenove 4WD chassis. Open the Full parts list in How it’s built to inspect every component.",
      nextState: { ...current },
      badgeText: "14 parts, 1,134\u00A0g",
      badgeTone: "ok",
    };
  }

  // 7l. Kitchen zones and monitored stations
  if (
    /\b(zones?|stations?|where\s*do\s*you\s*(?:watch|patrol|monitor)|which\s*(?:kitchen\s*)?(?:areas?|zones?|stations?))\b/.test(
      q,
    )
  ) {
    const zoneList = KITCHEN_ZONES.map((z) => z.displayLabel).join(", ");
    return {
      reply: `Pyro monitors five kitchen stations (${zoneList}) at 35–60\u00A0cm HC-SR04 standoff. Active station is ${currentZoneDisplay} at ${current.standoffCm}\u00A0cm.`,
      nextState: { ...current },
      badgeText: "5 kitchen zones",
      badgeTone: current.fireActive ? "alert" : "ok",
    };
  }

  // 8. Fire status check / scan / kitchen clear / standby status
  if (
    /\b(is\s*there\s*(a\s*)?fire|any\s*fire|fire\s*right\s*now|check|scan|status|kitchen\s*clear|report|what\s*do\s*you\s*see|flame|detect|alert|standby|patrol(?:ling)?)\b/.test(
      q,
    )
  ) {
    if (current.manualStop) {
      const fireNote = current.fireActive
        ? `An active flame was last detected at ${currentZoneDisplay} (${current.confidence.toFixed(1)}% confidence)`
        : "No open flame is active";
      return {
        reply: `Manual emergency stop is active, so drive motors and servos are locked out. ${fireNote}, and the battery is at ${current.batteryPct}%. Say “Reset and reload blanket” once safe.`,
        nextState: { ...current },
        badgeText: "Manual E-stop active",
        badgeTone: "stop",
      };
    }

    if (current.status === "deploying") {
      return {
        reply: `Deploying… The straight 180° pivoting arm is swinging its attached, pre-spread 14×14″ dry fiberglass blanket straight down over ${currentZoneDisplay}.`,
        nextState: { ...current },
        badgeText: "Deploying…",
        badgeTone: "deploy",
      };
    }

    if (current.fireActive) {
      return {
        reply: formatFireAlertReply(currentZoneDisplay, current.confidence),
        nextState: {
          ...current,
          status: "fire_detected",
        },
        robotCommand: "scan",
        badgeText: `Fire alert (${current.confidence.toFixed(1)}%)`,
        badgeTone: "alert",
        logEvent: `Local vision scan: flame active (${current.confidence.toFixed(1)}%)`,
      };
    }

    if (current.status === "extinguished" || !current.blanketLoaded) {
      return {
        reply: `Blanket deployed. ${currentZoneDisplay} is covered by the 14×14″ dry fiberglass blanket and the local camera sees no open flame (battery ${current.batteryPct}%). Say “Reset and reload blanket” to swing the straight 180° arm upright and return to standby.`,
        nextState: {
          ...current,
          status: "extinguished",
        },
        badgeText: "Blanket deployed",
        badgeTone: "ok",
      };
    }

    return {
      reply: `Scanning ${currentZoneDisplay}… Kitchen clear. No open flame on the local camera, pre-spread 14×14″ blanket attached on the upright 180° arm, battery ${current.batteryPct}%. Say “Simulate a pan fire” to run a test.`,
      nextState: {
        ...current,
        status: "patrolling",
        confidence: 0,
      },
      robotCommand: "scan",
      badgeText: "Kitchen clear",
      badgeTone: "ok",
      logEvent: "Local vision scan: zone clear",
    };
  }

  // 9. Hardware / architecture / safety specs
  if (
    /\b(hardware|spec|specs|board|car|arduino|uno\s*q|qualcomm|freenove|4wd|servo|arm|ultrasonic|hc-?sr04|camera|vision|fiberglass|blanket|prototype|safety|human|how\s*(do\s*you|does\s*it)\s*work|who\s*are\s*you|what\s*are\s*you|model|latency|inference|sensor|sensors|motor|motors|chassis|architecture)\b/.test(
      q,
    )
  ) {
    return {
      reply:
        "Pyro runs on a modified Freenove 4WD Smart Car (Ø65\u00A0mm wheels) with a Qualcomm Arduino UNO Q (Dragonwing QRB2210 + STM32U585) running local flame detection (~18\u00A0ms, no cloud), an HC-SR04 ultrasonic rangefinder, and one straight 180° pivoting arm with a pre-spread 14×14″ (35.5\u00A0cm) dry woven fiberglass fire blanket already attached. Above 80% local vision confidence, Pyro automatically swings the arm straight down onto the pan fire with no human permission required, backed at all times by an instant app E-stop and hardwired normally closed mushroom kill switch. This is a hackathon prototype for small kitchen fires only, with zero water and no spill cleanup, and is not a substitute for certified extinguishers or hood systems.",
      nextState: { ...current },
      badgeText: "Hardware and safety",
      badgeTone: "ok",
    };
  }

  // 10. Helpful fallback
  return {
    reply:
      "I answer small kitchen fire commands on the local link. Try “Is there a fire?”, “Check standoff”, “Why dry blanket?”, “UNO Q telemetry”, “Deploy blanket”, “Hold”, or “Manual E-stop”.",
    nextState: { ...current },
    badgeText: "Command help",
    badgeTone: "ok",
  };
}

