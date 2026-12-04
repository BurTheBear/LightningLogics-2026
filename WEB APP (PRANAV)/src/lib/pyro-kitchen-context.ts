// Turns the dashboard's kitchen data into a short briefing for Pyro's AI, so it
// can answer "Is the kitchen clear?" or "What happened at the grill?" from the
// same numbers the dashboard shows. Today that's the demo data; when the real
// robot is connected, feed live data through here instead.

import { demoUsers, incidents, robot, stationName, zones, type DemoUser, type Incident } from "@/lib/demo-data";

const percent = (n: number) => `${Math.round(n * 100)}%`;

export function kitchenContext(user: DemoUser, live: Incident[] = []): string {
  const supervisor = demoUsers.find((u) => u.role === "Supervisor");
  const myZone = user.station === "all" ? null : zones.find((z) => z.id === user.station);

  const who =
    user.role === "Supervisor"
      ? `You are talking with ${user.name}, the Supervisor. They look after all stations and can change ` +
        `robot settings, station zones and the confirm policy. Give a full picture when asked.`
      : user.role === "Guest"
        ? `You are talking with a Guest viewing the PyroBot dashboard. Give a clear, helpful overview of all stations; ` +
          `note that only ${supervisor?.firstName ?? "a supervisor"} can clear an E-stop or change robot settings.`
        : `You are talking with ${user.name}, a Chef at the ${stationName(user.station)} station. ` +
          `Answer about their station first and keep it very short (they are busy cooking). ` +
          `Chefs can't change robot settings; ${supervisor?.firstName ?? "the supervisor"} can.`;

  const stations = zones
    .map((z) => `- ${z.name}: ${z.status}. ${z.note}${myZone?.id === z.id ? " (their station)" : ""}`)
    .join("\n");

  const events = [...live, ...incidents]
    .map(
      (i) =>
        `- ${i.day} ${i.time}, ${i.zone}: ${i.kind} (${percent(i.confidence)} sure). ${i.action}. ` +
        `Checked by ${i.confirmedBy}. ${i.status}.`,
    )
    .join("\n");

  return `KITCHEN RIGHT NOW (from this dashboard; use these exact facts, don't invent others)
${who}
Robot: ${robot.name} (${robot.model}) is ${robot.state.toLowerCase()}, battery ${robot.battery}%, fire blanket ${robot.blanket.toLowerCase()}, last seen ${robot.lastSeen}.
Stations ("watch" means keeping an eye on it, "alert" means act now):
${stations}
Recent events, newest first (report them as listed):
${events}`;
}
