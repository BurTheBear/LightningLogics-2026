// Fire-safety training for new kitchen staff: a short quiz in the chat,
// English or Spanish. No imports, so Node tests can load it.

export type QuizQuestion = {
  q: Record<"en" | "es", string>;
  options: Record<"en" | "es", string[]>;
  answer: number; // index into options
  why: Record<"en" | "es", string>;
};

export const QUIZ: QuizQuestion[] = [
  {
    q: { en: "A pan of oil catches fire. Should you put water on it?", es: "Se prende una sartén con aceite. ¿Le echas agua?" },
    options: { en: ["Yes, lots of water", "No, never", "Only a little water"], es: ["Sí, mucha agua", "No, nunca", "Solo un poco"] },
    answer: 1,
    why: { en: "Water flashes to steam and throws burning grease everywhere. Smother it instead.", es: "El agua se vuelve vapor y lanza grasa ardiendo. Hay que sofocarlo." },
  },
  {
    q: { en: "What's the first thing to do for a small pan fire?", es: "¿Qué haces primero con un fuego pequeño en una sartén?" },
    options: { en: ["Carry the pan outside", "Turn off the heat and cover it", "Fan the flames out"], es: ["Sacar la sartén", "Apagar la estufa y taparla", "Soplar las llamas"] },
    answer: 1,
    why: { en: "Cut the heat, then cover it with a metal lid or fire blanket to take away its oxygen. Never carry a burning pan.", es: "Apaga el fuego de la estufa y tapa con una tapa de metal o manta para quitarle el oxígeno. Nunca cargues una sartén ardiendo." },
  },
  {
    q: { en: "Which extinguisher is made for cooking oil and grease fires?", es: "¿Qué extintor es para fuegos de aceite y grasa de cocina?" },
    options: { en: ["Class A", "Class K", "Water extinguisher"], es: ["Clase A", "Clase K", "Extintor de agua"] },
    answer: 1,
    why: { en: "Class K extinguishers are made for commercial kitchen oils and fats.", es: "Los extintores Clase K son para aceites y grasas de cocina comercial." },
  },
  {
    q: { en: "What does PASS mean when using an extinguisher?", es: "¿Qué significa PASS al usar un extintor?" },
    options: {
      en: ["Pull, Aim, Squeeze, Sweep", "Push, Alert, Spray, Stop", "Pull, Alarm, Stand, Spray"],
      es: ["Jalar el seguro, Apuntar a la base, Apretar, Barrer", "Empujar, Avisar, Rociar, Parar", "Jalar, Alarma, Pararse, Rociar"],
    },
    answer: 0,
    why: { en: "Pull the pin, Aim at the base of the fire, Squeeze the handle, Sweep side to side.", es: "Jala el seguro, apunta a la base del fuego, aprieta la palanca y barre de lado a lado." },
  },
  {
    q: { en: "When should everyone get out and call 911?", es: "¿Cuándo hay que salir y llamar al 911?" },
    options: { en: ["Only if the alarm rings", "When the fire spreads beyond the pan", "Never, Pyro handles it"], es: ["Solo si suena la alarma", "Cuando el fuego pasa de la sartén", "Nunca, Pyro se encarga"] },
    answer: 1,
    why: { en: "If it's bigger than one pan, spreading, or in the hood, get out and call 911. Pyro is only for small pan fires.", es: "Si es más grande que una sartén, se extiende o llega a la campana, salgan y llamen al 911. Pyro es solo para fuegos pequeños." },
  },
  {
    q: { en: "What does PyroBot do when it's more than 20% sure it sees a fire?", es: "¿Qué hace PyroBot cuando está más de 20% seguro de ver fuego?" },
    options: {
      en: ["Sprays water", "Drives to 0.25 ft camera-to-fire stop so its front yellow fire blanket covers the fire directly", "Only beeps"],
      es: ["Rocía agua", "Se acerca a 0.25 ft cámara-a-fuego para cubrir directamente las llamas con su manta ignífuga amarilla frontal", "Solo pita"],
    },
    answer: 1,
    why: {
      en: "Above 20% confidence PyroBot drives to an exact 0.25 ft (7.62 cm) camera-to-fire stop so its front yellow 14×14 in passive AEGIS-DRAG fiberglass fire blanket covers the fire directly (zero arm motors) to cut off oxygen, and alerts the crew.",
      es: "Arriba de 20% se acerca exactamente a 0.25 ft (7.62 cm) de cámara a fuego para que su manta ignífuga amarilla frontal pasiva AEGIS-DRAG de 14×14 in (sin motores de brazo) cubra el fuego directamente, corte el oxígeno y avise al equipo.",
    },
  },
  {
    q: { en: "How do you stop PyroBot instantly?", es: "¿Cómo detienes a PyroBot al instante?" },
    options: { en: ["Unplug the wall", "Press the red E-stop on the robot or in the app", "Shout 'stop'"], es: ["Desconectar la pared", "Presionar el paro rojo en el robot o en la app", "Gritar 'alto'"] },
    answer: 1,
    why: { en: "The red E-stop cuts all 4WD drive motors right away. The app has one too.", es: "El paro rojo corta todos los motores 4WD al instante. La app también tiene uno." },
  },
  {
    q: { en: "Does PyroBot replace your extinguishers and hood system?", es: "¿PyroBot reemplaza los extintores y el sistema de la campana?" },
    options: { en: ["Yes", "No, it's an extra helper", "Only at night"], es: ["Sí", "No, es una ayuda extra", "Solo de noche"] },
    answer: 1,
    why: { en: "Keep every extinguisher and the hood suppression system. Pyro is an extra set of eyes for small pan fires.", es: "Mantengan todos los extintores y el sistema de la campana. Pyro es una ayuda extra para fuegos pequeños." },
  },
  {
    q: { en: "Something catches fire inside the oven. What do you do?", es: "Algo se prende dentro del horno. ¿Qué haces?" },
    options: { en: ["Open the door to look", "Keep the door closed and turn it off", "Throw water in"], es: ["Abrir para ver", "Dejar la puerta cerrada y apagarlo", "Echar agua"] },
    answer: 1,
    why: { en: "Keeping it closed starves the fire of oxygen. If it doesn't go out, call 911.", es: "Con la puerta cerrada el fuego se queda sin oxígeno. Si no se apaga, llama al 911." },
  },
];

export function scoreLine(lang: "en" | "es", right: number, total: number) {
  const pct = Math.round((right / total) * 100);
  if (lang === "es") return pct === 100 ? `¡Perfecto! ${right} de ${total}. Estás listo para la línea.` : pct >= 70 ? `Bien: ${right} de ${total}. Repasa las que fallaste.` : `${right} de ${total}. Vuelve a intentarlo: esto salva vidas.`;
  return pct === 100 ? `Perfect! ${right} of ${total}. You're ready for the line.` : pct >= 70 ? `Nice: ${right} of ${total}. Review the ones you missed.` : `${right} of ${total}. Try again: this stuff saves lives.`;
}
