// Demo data for the shared dashboard. Nothing here is live yet:
// the robot, AI vision and assistant are not connected to the web app.

import { statusForConfidence, worseStatus } from "@/lib/ai-config";

export type ZoneId = "grill" | "fryers" | "prep" | "dish" | "walkin" | "pass";
export type ZoneStatus = "clear" | "watch" | "alert";

export type Zone = {
  id: ZoneId;
  name: string;
  status: ZoneStatus;
  note: string;
  // Floor-plan rectangle in a 100 x 60 grid
  x: number;
  y: number;
  w: number;
  h: number;
};

// `status` is filled in below from the open alerts (see zoneStatus + src/lib/ai-config.ts).
const baseZones: Omit<Zone, "status">[] = [
  { id: "grill", name: "Grill", note: "Light smoke, Priya checking", x: 4, y: 4, w: 30, h: 14 },
  { id: "fryers", name: "Fryers", note: "No events tonight", x: 36, y: 4, w: 22, h: 14 },
  { id: "prep", name: "Prep", note: "No events tonight", x: 60, y: 4, w: 36, h: 14 },
  { id: "pass", name: "Pass", note: "No events tonight", x: 4, y: 42, w: 40, h: 14 },
  { id: "dish", name: "Dish", note: "No events tonight", x: 46, y: 42, w: 24, h: 14 },
  { id: "walkin", name: "Walk-in", note: "Door closed", x: 72, y: 42, w: 24, h: 14 },
];

// ---- AI vision detections -------------------------------------------------
// Same shape the real vision model (AI VISION, Atharv) should send later.
// Box positions are fractions of the image (0–1): x/y = top-left corner.

export type Box = { x: number; y: number; width: number; height: number };
export type Detection = {
  label: "fire" | "smoke";
  confidence: number; // 0–1
  box: Box;
};
export type Snapshot = {
  image: string; // URL of the camera frame
  aspect: number; // width / height of the image, so boxes line up
  detections: Detection[];
};

// Sample camera frames (real stills from our demo video) with hand-placed boxes.
export const sampleSnapshots = {
  closeUp: {
    image: "/images/demo-detect.jpg",
    aspect: 16 / 9,
    detections: [{ label: "fire", confidence: 0.96, box: { x: 0.33, y: 0.09, width: 0.3, height: 0.83 } }],
  },
  panOnStone: {
    image: "/images/pan-fire.jpg",
    aspect: 16 / 9,
    detections: [{ label: "fire", confidence: 0.97, box: { x: 0.35, y: 0.01, width: 0.2, height: 0.53 } }],
  },
} satisfies Record<string, Snapshot>;

export const robot = {
  name: "Pyro",
  model: "PyroBot P1",
  state: "Patrolling",
  battery: 82,
  blanket: "Loaded", // fire blanket on the arm
  position: { x: 47, y: 30 },
  lastSeen: "just now",
};

export type IncidentKind = "Fire" | "Smoke";
export type Incident = {
  id: string;
  time: string;
  day: string;
  kind: IncidentKind;
  zone: string;
  action: string;
  confirmedBy: string;
  confidence: number;
  status: "Resolved" | "Watching" | "Dismissed";
  /** Seconds from Pyro's alert until a person confirmed / answered it. */
  responseSeconds?: number;
  /** Camera frame with the AI's boxes, when there is one. */
  snapshot?: Snapshot;
};

export const incidents: Incident[] = [
  { id: "INC-1041", time: "7:18 pm", day: "Today", kind: "Smoke", zone: "Grill", action: "Alert sent to grill station", confirmedBy: "Priya S.", confidence: 0.71, status: "Watching", responseSeconds: 12 },
  { id: "INC-1040", time: "6:05 pm", day: "Today", kind: "Fire", zone: "Grill", action: "Fire blanket laid over pan", confirmedBy: "Dana K.", confidence: 0.97, status: "Resolved", responseSeconds: 8, snapshot: sampleSnapshots.panOnStone },
  { id: "INC-1038", time: "8:27 pm", day: "Yesterday", kind: "Smoke", zone: "Pass", action: "Dismissed — steam from a plate warmer, not smoke", confirmedBy: "Dana K.", confidence: 0.58, status: "Dismissed", responseSeconds: 21 },
  { id: "INC-1037", time: "12:14 pm", day: "Tue", kind: "Smoke", zone: "Fryers", action: "Alert sent to fryer station", confirmedBy: "Dana K.", confidence: 0.66, status: "Resolved", responseSeconds: 15 },
];

/**
 * Map colour for a station from the alerts still open there ("Watching").
 * Uses the thresholds in src/lib/ai-config.ts: somewhat sure → watch, very sure → alert.
 */
export function zoneStatus(zoneName: string, list: Incident[]): ZoneStatus {
  return list
    .filter((i) => i.zone === zoneName && i.status === "Watching")
    .reduce<ZoneStatus>((worst, i) => worseStatus(worst, statusForConfidence(i.confidence)), "clear");
}

export const zones: Zone[] = baseZones.map((z) => ({ ...z, status: zoneStatus(z.name, incidents) }));

export type Role = "Supervisor" | "Chef";
export type DemoUser = {
  id: string;
  name: string;
  firstName: string;
  initials: string;
  role: Role;
  station: ZoneId | "all"; // chefs look after one station, supervisors see all
};

// The people you can "be" in the demo. Pick one from the avatar menu in the dashboard.
// No real sign-in: the choice is saved in the browser (see src/lib/demo-user.tsx).
export const demoUsers: DemoUser[] = [
  { id: "dana", name: "Dana Kowalski", firstName: "Dana", initials: "DK", role: "Supervisor", station: "all" },
  { id: "priya", name: "Priya Shah", firstName: "Priya", initials: "PS", role: "Chef", station: "grill" },
];

/** Station name for a user, e.g. "Grill" or "All stations". */
export function stationName(station: DemoUser["station"]) {
  return station === "all" ? "All stations" : zones.find((z) => z.id === station)?.name ?? station;
}

