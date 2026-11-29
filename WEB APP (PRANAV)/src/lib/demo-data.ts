// Demo data for the shared dashboard. Nothing here is live yet:
// the robot, AI vision and assistant are not connected to the web app.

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

export const zones: Zone[] = [
  { id: "grill", name: "Grill", status: "watch", note: "Flat-top at 260°C, smoke level normal", x: 4, y: 4, w: 30, h: 14 },
  { id: "fryers", name: "Fryers", status: "clear", note: "Oil spill cleared 7:42 pm", x: 36, y: 4, w: 22, h: 14 },
  { id: "prep", name: "Prep", status: "clear", note: "No events tonight", x: 60, y: 4, w: 36, h: 14 },
  { id: "pass", name: "Pass", status: "clear", note: "No events tonight", x: 4, y: 42, w: 40, h: 14 },
  { id: "dish", name: "Dish", status: "clear", note: "Floor damp, below mop threshold", x: 46, y: 42, w: 24, h: 14 },
  { id: "walkin", name: "Walk-in", status: "clear", note: "Door closed", x: 72, y: 42, w: 24, h: 14 },
];

export const robot = {
  name: "Pyro",
  model: "PyroBot P1",
  state: "Patrolling",
  battery: 82,
  blanket: "Loaded", // fire blanket on the arm
  mopPad: "Fresh",
  position: { x: 47, y: 30 },
  lastSeen: "just now",
};

export type IncidentKind = "Fire" | "Smoke" | "Spill";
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
};

export const incidents: Incident[] = [
  { id: "INC-1042", time: "7:42 pm", day: "Today", kind: "Spill", zone: "Fryers", action: "Mopped, 1 pass", confirmedBy: "Auto (mop)", confidence: 0.94, status: "Resolved" },
  { id: "INC-1041", time: "7:18 pm", day: "Today", kind: "Smoke", zone: "Grill", action: "Alert sent to grill station", confirmedBy: "Marco R.", confidence: 0.71, status: "Watching" },
  { id: "INC-1040", time: "6:05 pm", day: "Today", kind: "Fire", zone: "Grill", action: "Fire blanket laid over pan", confirmedBy: "Dana K.", confidence: 0.97, status: "Resolved" },
  { id: "INC-1039", time: "9:51 pm", day: "Yesterday", kind: "Spill", zone: "Dish", action: "Mopped, 2 passes", confirmedBy: "Auto (mop)", confidence: 0.9, status: "Resolved" },
  { id: "INC-1038", time: "8:27 pm", day: "Yesterday", kind: "Spill", zone: "Pass", action: "Dismissed — sauce on a plate, not the floor", confirmedBy: "Dana K.", confidence: 0.58, status: "Dismissed" },
  { id: "INC-1037", time: "12:14 pm", day: "Tue", kind: "Smoke", zone: "Fryers", action: "Alert sent to fryer station", confirmedBy: "Leo T.", confidence: 0.66, status: "Resolved" },
];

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
  { id: "marco", name: "Marco Ruiz", firstName: "Marco", initials: "MR", role: "Chef", station: "grill" },
  { id: "leo", name: "Leo Tran", firstName: "Leo", initials: "LT", role: "Chef", station: "fryers" },
  { id: "priya", name: "Priya Shah", firstName: "Priya", initials: "PS", role: "Chef", station: "prep" },
];

/** Station name for a user, e.g. "Grill" or "All stations". */
export function stationName(station: DemoUser["station"]) {
  return station === "all" ? "All stations" : zones.find((z) => z.id === station)?.name ?? station;
}

/** Team list (same people as demoUsers) with the station as readable text. */
export const team = demoUsers.map((u) => ({ name: u.name, role: u.role, station: stationName(u.station) }));
