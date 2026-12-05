// Pyro's project knowledge, taken from the GitHub repo: README.md, AGENTS.md
// and each folder's AGENTS.md, .notes/NOTES.md, the demo video, and
// Shreyansh's site (hero-site/) (README, parts list, story). Small topic
// cards: for each question Pyro picks the few that match (see pickDocs), so
// it can know far more than fits in the small model's memory at once.
//
// Team decision (Nov 29): Pyro deploys the blanket automatically above 50%
// fire confidence at 1.0 ft (30.5 cm); the hardware and app E-stops always override it.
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
    text: "Team LightningLogics: Vivan and Shreyansh build the hardware (robot, arm, wiring). Atharv builds the AI vision (camera and fire detection). Pranav builds the web app and dashboard. Abhi does the presentation and the AI assistant, and connects all the parts together. Shreyansh also made the 30-second demo video.",
  },
  {
    id: "scope",
    title: "What PyroBot is for",
    keywords: ["what", "pyrobot", "pyro", "spill", "spills", "mop", "clean", "grease", "only", "scope", "prototype", "replace", "extinguisher", "sprinkler", "derrame", "limpiar", "trapear", "extintor", "que es"],
    text: "PyroBot ('Pyro') is a small four-wheel kitchen safety rover for small kitchen fires only, like a pan or grease flare-up on the cooktop. It does not detect or clean up spills. It is a hackathon prototype, not a replacement for fire extinguishers, sprinklers, hood suppression systems or emergency procedures.",
  },
  {
    id: "how",
    title: "How it handles a fire",
    keywords: ["how", "work", "works", "fire", "sees", "detect", "happens", "steps", "automatic", "auto", "confidence", "50", "80", "deploy", "own", "asking", "confirm", "como", "funciona", "fuego", "detecta", "automatico", "solo", "confirmar"],
    text: "When Pyro's camera sees flames, the AI on its Arduino UNO Q checks them locally in about 18 milliseconds, with no cloud. If it is more than 50% sure it's a fire, Pyro approaches to 1.0 ft (30.5 cm) and deploys automatically: one servo swings its straight arm down 180 degrees and lays the pre-spread fire blanket over the pan. At the same time the crew gets a live alert in the app. The red E-stop button on the robot, or the E-stop in the app, stops it instantly at any time. Every fire is logged.",
  },
  {
    id: "blanket",
    title: "The fire blanket and why no water",
    keywords: ["blanket", "water", "why", "fiberglass", "smother", "oxygen", "size", "big", "14", "grease", "manta", "agua", "tamano", "oxigeno", "grasa"],
    text: "Pyro carries a pre-spread 14 x 14 inch (35.5 cm) woven fiberglass fire blanket on its arm, already open so there is no unfolding delay. It smothers a pan fire by cutting off its oxygen. It never uses water: water on a grease fire flashes to steam and throws burning grease everywhere.",
  },
  {
    id: "arm",
    title: "The blanket arm",
    keywords: ["arm", "servo", "swing", "180", "aluminum", "pivot", "brazo", "servomotor"],
    text: "The blanket arm is a single straight rigid arm on one high-torque 180-degree pivot servo (6 V, PWM). It holds the blanket flat on a spreader rail and swings it straight down onto the pan.",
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
    keywords: ["camera", "sensor", "sensors", "ultrasonic", "distance", "obstacle", "see", "eyes", "ir", "led", "lights", "camara", "sensores", "distancia", "luces"],
    text: "Pyro sees with a tilted wide-angle AI vision camera aimed at the cooktop. An HC-SR04 ultrasonic sensor on a small SG90 servo sweeps ahead to measure distance to the stove and avoid obstacles. Underneath, a 3-channel IR tracker helps it follow edges, and an 8-LED RGB light bar shows its status.",
  },
  {
    id: "body",
    title: "Body, wheels and battery",
    keywords: ["body", "chassis", "wheels", "motor", "motors", "battery", "power", "freenove", "kit", "parts", "made", "drive", "acrylic", "14", "bateria", "ruedas", "motores", "piezas", "cuerpo"],
    text: "Pyro is built on a modified Freenove 4WD car kit: two 4.5 mm black acrylic decks held by brass standoffs, four yellow TT geared DC motors and four 65 mm rubber wheels, driven by a Freenove 4WD shield (motor drivers, servo rail, buzzer). Two 18650 lithium-ion batteries give it 7.4 volts. The whole robot is 14 main parts.",
  },
  {
    id: "estop",
    title: "Emergency stop",
    keywords: ["stop", "e-stop", "estop", "emergency", "button", "red", "override", "turn", "off", "cancel", "parar", "detener", "paro", "emergencia", "boton", "rojo", "apagar"],
    text: "Pyro has a red 40 mm mushroom E-stop button on its deck, wired straight into the power: one press instantly cuts the motors and the arm servo, and blocks automatic deployment until it is cleared. There is also an E-stop button in the app and the Connect console.",
  },
  {
    id: "webapp",
    title: "The web app",
    keywords: ["app", "website", "web", "dashboard", "supervisor", "chef", "roles", "tabs", "pages", "settings", "incidents", "overview", "story", "aplicacion", "pagina", "sitio", "panel"],
    text: "The PyroBot web app has a landing page and a dashboard with tabs: Assistant (chat with Pyro), Robot control, Overview (kitchen map and robot status), Incidents (the fire log) and Robot settings. Supervisors see every station and change settings; line chefs see their own station and its alerts. Demo users: Dana (Supervisor, whole kitchen) and Priya (Chef, Grill).",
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
    text: "Shreyansh's site has three pages: a 3D PyroBot studio showcase that takes the robot apart into its 14 parts; 'Connect your Pyro', a console with the live camera feed, fire and all-clear alerts, telemetry and an instant E-stop, paired to a robot with a pairing code (with a built-in simulator); and 'Talk to Pyro', a voice assistant.",
  },
  {
    id: "video",
    title: "The demo video",
    keywords: ["video", "demo", "film", "watch", "pelicula"],
    text: "The 30-second PyroBot demo video, made by Shreyansh, shows a pan flare-up, Pyro spotting the flames on-board, alerting the crew in the app, and the arm laying the fire blanket over the pan. It plays on the website.",
  },
  {
    id: "safety",
    title: "Safety limits",
    keywords: ["safe", "safety", "danger", "big", "evacuate", "911", "class", "extinguisher", "hood", "seguro", "seguridad", "peligro", "evacuar", "extintor", "campana"],
    text: "PyroBot is only for small, contained pan fires. For any fire that is spreading or bigger than one pan, get everyone out and call 911. Never put water on a grease fire. A Class K extinguisher, a metal lid or a fire blanket are the right tools for a small grease fire.",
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
