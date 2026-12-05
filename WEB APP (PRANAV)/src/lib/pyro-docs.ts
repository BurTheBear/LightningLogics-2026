// Pyro's project knowledge, taken from the GitHub repo: README.md, AGENTS.md
// and each folder's AGENTS.md, .notes/NOTES.md, the demo video, and
// Shreyansh's site (hero-site/) (README, parts list, story). Small topic
// cards: for each question Pyro picks the few that match (see pickDocs), so
// it can know far more than fits in the small model's memory at once.
//
// Team decision (Nov 29 / AEGIS-DRAG update): Pyro uses a 100% passive floor-dragging
// fire blanket (AEGIS-DRAG) with zero arm motors. Above 20% fire confidence, Pyro drives
// up to an exact 0.25 ft (7.62 cm) camera-to-fire stop where its front yellow fire blanket
// covers the fire directly; the hardware and app E-stops always halt all 4WD motors immediately.
// Update these cards when the project changes. No imports: Node tests load it.

export type PyroDoc = { id: string; title: string; keywords: string[]; text: string };

export const PYRO_DOCS: PyroDoc[] = [
  {
    id: "hackathon",
    title: "The hackathon and the problem",
    keywords: ["hackathon", "gaicom", "theme", "local", "business", "restaurant", "why", "problem", "judges", "pitch", "cost", "health", "concurso", "negocio", "problema", "porque", "por que"],
    text: "PyroBot is team LightningLogics' entry for the Gaicom AI Hackathon 2026, theme 'AI for Local Businesses'. It helps small local restaurants: busy, crowded kitchens where grease and pan fires cause injuries, ruined food, health-code problems and lost money, and where owners can't afford a full-time safety person.",
  },
  {
    id: "team",
    title: "The team",
    keywords: ["team", "who", "made", "built", "member", "vivan", "shreyansh", "atharv", "pranav", "abhi", "lightninglogics", "equipo", "quien", "hizo", "creo"],
    text: "Team LightningLogics: Vivan and Shreyansh build the hardware (Freenove 4WD rover, AEGIS-DRAG passive fire blanket sled, power bank bay, and wiring). Atharv builds the AI vision (Logitech C925e camera and fire detection). Pranav builds the web app and dashboard. Abhi does the presentation and the AI assistant, and connects all the parts together. Shreyansh also made the 30-second demo video.",
  },
  {
    id: "scope",
    title: "What PyroBot is for",
    keywords: ["what", "pyrobot", "pyro", "spill", "spills", "mop", "clean", "grease", "only", "scope", "prototype", "replace", "extinguisher", "sprinkler", "derrame", "limpiar", "trapear", "extintor", "que es"],
    text: "PyroBot ('Pyro') is a small four-wheel kitchen safety rover for small kitchen fires only, like a pan or grease flare-up. It does not detect or clean up spills. It is a hackathon prototype, not a replacement for fire extinguishers, sprinklers, hood suppression systems or emergency procedures.",
  },
  {
    id: "how",
    title: "How it handles a fire",
    keywords: ["how", "work", "works", "fire", "sees", "detect", "happens", "steps", "automatic", "auto", "confidence", "20", "standoff", "threshold", "drag", "aegis", "own", "asking", "confirm", "como", "funciona", "fuego", "detecta", "automatico", "solo", "confirmar"],
    text: "When Pyro's Logitech C925e camera sees flames, the AI on its Arduino UNO Q checks them locally in about 18 milliseconds, with no cloud. If it is more than 20% sure it's a fire, Pyro drives up to the fire (without waiting for a person) and stops at an exact 0.25 ft (7.62 cm) camera-to-fire distance so its front yellow fire blanket covers the fire directly (AEGIS-DRAG 100% passive fire blanket with zero arm motors). At the same time the crew gets a live alert in the app. The red E-stop button on the robot, or the E-stop in the app, halts all 4WD motors instantly at any time. Every fire is logged.",
  },
  {
    id: "blanket",
    title: "The AEGIS-DRAG passive fire blanket and why no water",
    keywords: ["blanket", "water", "why", "fiberglass", "smother", "oxygen", "size", "big", "14", "grease", "aegis", "drag", "passive", "sled", "manta", "agua", "tamano", "oxigeno", "grasa"],
    text: "Pyro carries a 100% passive floor-dragging 14 x 14 inch (35.5 cm) woven fiberglass fire blanket (AEGIS-DRAG) mounted behind the Freenove 4WD chassis, with zero arm motors and zero servo sweeps. It smothers a fire by cutting off its oxygen as PyroBot drags it smoothly across the flames. It never uses water: water on a grease fire flashes to steam and throws burning grease everywhere.",
  },
  {
    id: "aegis-drag",
    title: "AEGIS-DRAG passive sled (zero arm motors)",
    keywords: ["aegis", "drag", "passive", "sled", "hitch", "arm", "servo", "brazo", "servomotor"],
    text: "PyroBot has zero arm motors and zero servo sweeps. Instead of a motorized arm, it uses the AEGIS-DRAG 100% passive floor-dragging fiberglass fire blanket mounted on a brushed-aluminum rear tow bar behind the Freenove 4WD car, eliminating servo mechanical failure points.",
  },
  {
    id: "brain",
    title: "The brain: Arduino UNO Q",
    keywords: ["arduino", "uno", "board", "brain", "computer", "chip", "qualcomm", "dragonwing", "stm32", "processor", "cloud", "internet", "offline", "placa", "cerebro", "nube"],
    text: "Pyro's brain is a Qualcomm Arduino UNO Q, which pairs a Dragonwing QRB2210 processor with an STM32U585 microcontroller. It runs the fire-detection AI right on the robot, so it works without the internet or the cloud. It has an LED matrix, USB-C and Qwiic connectors.",
  },
  {
    id: "sensors",
    title: "Camera and sensors",
    keywords: ["camera", "webcam", "logitech", "c925e", "sensor", "sensors", "ultrasonic", "distance", "obstacle", "see", "eyes", "ir", "led", "lights", "camara", "sensores", "distancia", "luces"],
    text: "Pyro sees with an elevated Logitech C925e HD webcam camera mounted on a rigid front mast aimed ahead. A fixed HC-SR04 ultrasonic sensor measures distance to the fire and obstacles (with zero servo sweeps), and an 8-LED RGB light bar shows its status.",
  },
  {
    id: "body",
    title: "Body, wheels and power bank",
    keywords: ["body", "chassis", "wheels", "motor", "motors", "battery", "power", "bank", "freenove", "kit", "parts", "made", "drive", "acrylic", "14", "bateria", "ruedas", "motores", "piezas", "cuerpo"],
    text: "Pyro is built on a modified Freenove 4WD car kit: two 4.5 mm black acrylic decks held by brass standoffs, four yellow TT geared DC motors and four 65 mm rubber wheels, driven by a Freenove 4WD motor shield (zero arm motors). A top-mounted 2 x 3 inch USB-C power bank bay powers the Arduino UNO Q and Logitech C925e webcam alongside dual 18650 lithium-ion batteries (7.4 volts) for the 4WD drive motors.",
  },
  {
    id: "estop",
    title: "Emergency stop",
    keywords: ["stop", "e-stop", "estop", "emergency", "button", "red", "override", "turn", "off", "cancel", "parar", "detener", "paro", "emergencia", "boton", "rojo", "apagar"],
    text: "Pyro has a red 40 mm mushroom E-stop button on its deck, wired straight into power: one press instantly halts all four 4WD drive motors and locks movement until a supervisor clears it. There is also an E-stop button in the app and the Connect console.",
  },
  {
    id: "webapp",
    title: "The web app",
    keywords: ["app", "website", "web", "dashboard", "supervisor", "chef", "roles", "tabs", "pages", "settings", "incidents", "overview", "story", "aplicacion", "pagina", "sitio", "panel"],
    text: "The PyroBot web app has a landing page and a dashboard with tabs: Assistant (chat with Pyro), Robot control, UNO Q AI Studio, Overview (kitchen map and robot status), Incidents (the fire log) and Robot settings. Supervisors see every station and change settings; line chefs see their own station and its alerts. Demo users: Dana (Supervisor, whole kitchen) and Priya (Chef, Grill).",
  },
  {
    id: "assistant",
    title: "This assistant",
    keywords: ["assistant", "chatbot", "you", "ai", "model", "qwen", "voice", "spanish", "language", "free", "handoff", "asistente", "voz", "espanol", "idioma", "gratis", "eres"],
    text: "I'm Pyro's assistant. I run free in your own browser (the Qwen3 1.7B model on WebGPU), so your questions to me aren't sent to an AI server. You can talk to me with the mic, in English or Spanish. Dangerous questions get fixed, checked safety answers. I can also run a live fire demo and write the shift handoff for the next crew.",
  },
  {
    id: "connect",
    title: "Connect console and 3D showcase",
    keywords: ["connect", "console", "live", "camera", "feed", "telemetry", "pair", "pairing", "3d", "showcase", "simulator", "consola", "conectar", "simulador"],
    text: "Shreyansh's site has three pages: a 3D PyroBot studio showcase; 'Connect your Pyro', a console with the live camera feed, fire and all-clear alerts, telemetry and an instant E-stop, paired to a robot with a pairing code; and 'Talk to Pyro', a voice assistant.",
  },
  {
    id: "video",
    title: "The demo video",
    keywords: ["video", "demo", "film", "watch", "pelicula"],
    text: "The 30-second PyroBot demo video, made by Shreyansh, shows a pan flare-up, Pyro spotting the flames on-board, alerting the crew in the app, and smothering the flames with a fiberglass fire blanket. It plays on the website.",
  },
  {
    id: "safety",
    title: "Safety limits",
    keywords: ["safe", "safety", "danger", "big", "evacuate", "911", "class", "extinguisher", "hood", "seguro", "seguridad", "peligro", "evacuar", "extintor", "campana"],
    text: "PyroBot is only for small, contained kitchen fires. For any fire that is spreading or bigger than one pan, get everyone out and call 911. Never put water on a grease fire. A Class K extinguisher, a metal lid or a fire blanket are the right tools for a small grease fire.",
  },
];

const strip = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/** Picks the cards that best match the question (most matching keywords first). */
export function pickDocs(question: string, max = 3): PyroDoc[] {
  const q = ` ${strip(question).replace(/[^a-z0-9\- ]+/g, " ")} `;
  const scored = PYRO_DOCS.map((d) => {
    let score = 0;
    for (const k of d.keywords) if (q.includes(` ${strip(k)} `) || (k.length > 4 && q.includes(strip(k)))) score += 2;
    for (const w of strip(d.title).split(/\W+/)) if (w.length > 3 && q.includes(` ${w} `)) score += 1;
    return { d, score };
  })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score);
  const picked = scored.slice(0, max).map((s) => s.d);
  return picked.length ? picked : PYRO_DOCS.filter((d) => d.id === "scope" || d.id === "how");
}
