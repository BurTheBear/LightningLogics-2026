#!/usr/bin/env node
/**
 * Quick pairing for the team: `npm run pair` (add `-- --sim` to also start the simulated rover).
 *
 * Starts the Pyro Connect server on your Wi-Fi (not just this laptop), then prints:
 *   1. a QR code — scan it with the iPhone Camera and the PyroBot app opens already paired
 *   2. the address + code to type in by hand
 *   3. the exact command to start the real rover client
 *
 * Set PYRO_PAIRING_CODE to keep the same code every time (handy at the hackathon table).
 * Spec: HARDWARE (VIVAN)/ROBOT-LINK.md
 */
import os from "node:os";
import qrcode from "qrcode-terminal";
import { createPyroBackend } from "./index.mjs";

const PORT = Number(process.env.PYRO_SERVER_PORT || 8787);
const withSim = process.argv.includes("--sim");

/** This laptop's Wi-Fi address, e.g. 192.168.1.20 (prefers en0 / wlan0). */
function lanAddress() {
  const all = Object.entries(os.networkInterfaces()).flatMap(([name, list]) =>
    (list || []).filter((a) => a.family === "IPv4" && !a.internal).map((a) => ({ name, address: a.address })),
  );
  const preferred = all.find((a) => /^(en0|wlan0|wi-?fi)/i.test(a.name));
  return (preferred || all[0])?.address;
}

const ip = lanAddress();
if (!ip) {
  console.error("No Wi-Fi address found. Connect this laptop to the same Wi-Fi as the phone and robot.");
  process.exit(1);
}

const backend = createPyroBackend({ host: "0.0.0.0", port: PORT, exposeLocalPairing: false, fireTypeWarm: !withSim });
const { port } = await backend.start();
const code = backend.getPairingCode();
const host = `${ip}:${port}`;
const link = `pyrobot://pair?host=${encodeURIComponent(host)}&code=${encodeURIComponent(code)}`;

console.log("\nPyroBot quick pair\n");
qrcode.generate(link, { small: true }, (qr) => console.log(qr));
console.log("Scan with the iPhone Camera, then tap the PyroBot link.\n");
console.log(`  Or type in the app   address  ${host}`);
console.log(`                       code     ${code}\n`);
console.log("Start the real rover (on the UNO Q or a laptop wired to it):");
console.log(`  python server/uno_q_client.py --ws "ws://${host}/ws?role=rover" --code ${code}\n`);

if (withSim) {
  const sim = await backend.startSimulator();
  console.log(sim.ok ? "Simulated rover is running. The app can drive it right away.\n" : `Simulator didn't start: ${sim.error}\n`);
}
console.log(
  withSim
    ? "Fire type guess: simulator mode (fake 'grease 4/5', model \"simulator\"). AI guess, never controls the blanket.\n"
    : "Fire type guess: loading the local model in the background (run `npm run warm-fire-type` once while online). AI guess, never controls the blanket.\n",
);
console.log("Press Ctrl+C to stop.");

const shutdown = async () => {
  await backend.stop();
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
