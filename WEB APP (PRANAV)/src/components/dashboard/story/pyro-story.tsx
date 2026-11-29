"use client";

// The Story tab: a long scroll through what PyroBot does, told with real
// frames from the demo video and animated with anime.js as you scroll. It ends
// with a live demo you ask Pyro for: the robot drives to a grill fire on the
// floor plan, asks for confirmation, and lays the blanket.

import { useEffect, useRef } from "react";
import { animate, createDrawable, createScope, onScroll, stagger, utils } from "animejs";
import { DropletOff } from "lucide-react";
import { PageHeader } from "@/components/dashboard/shell";
import { LangToggle, useLang, type Lang } from "@/lib/pyro-lang";
import { LiveDemo } from "@/components/dashboard/story/live-demo";

type Chapter = {
  img: string;
  alt: string;
  tag: string;
  title: string;
  body: string;
  extra?: "chips" | "scan" | "confirm" | "blanket" | "handoff" | "voice";
};

const chapters: Record<Lang, Chapter[]> = {
  en: [
    { img: "/images/pan-fire.jpg", alt: "A pan on a stove with tall flames", tag: "The problem", title: "Small pan fires escalate fast.", body: "A busy line, one flare-up, seconds to react. Small restaurants can't keep a safety person on every shift." },
    { img: "/images/pyro-demo-poster.jpg", alt: "PyroBot, a small four-wheel rover with an arm holding a folded fire blanket", tag: "Meet PyroBot", title: "A small rover that watches the line.", body: "Built from a 4WD car kit, with its own camera, AI and a fire-blanket arm.", extra: "chips" },
    { img: "/images/demo-detect.jpg", alt: "The on-board AI draws a red box around flames in a pan", tag: "01 · Spot", title: "It spots flames on-board.", body: "An AI model on the Arduino UNO Q reads the camera feed. No cloud, no delay, no internet needed.", extra: "scan" },
    { img: "/images/demo-confirm.jpg", alt: "PyroBot waits at a safe distance while the app asks to confirm", tag: "02 · Ask", title: "Then it stops and asks a person.", body: "Pyro halts at a safe distance and alerts the station in the app. Nothing moves until someone taps Confirm.", extra: "confirm" },
    { img: "/images/demo-smother.jpg", alt: "The arm has laid a white fire blanket over the pan", tag: "03 · Smother", title: "No water. It cuts the oxygen.", body: "Water makes grease fires explode. The servo arm lays a 14×14 in fire blanket over the pan instead. The red button is a manual stop.", extra: "blanket" },
    { img: "/images/demo-app.jpg", alt: "The companion app showing the fire log and the assistant", tag: "04 · Log", title: "Everything is logged. The next shift knows.", body: "Each fire goes in the log, and Pyro writes the shift handoff for the next crew.", extra: "handoff" },
    { img: "/images/demo-app.jpg", alt: "The assistant answering 'Is the kitchen clear?'", tag: "05 · Talk", title: "Ask out loud, in English or Spanish.", body: "Busy hands? Talk to Pyro. It answers from the kitchen's live data, and never guesses on safety.", extra: "voice" },
  ],
  es: [
    { img: "/images/pan-fire.jpg", alt: "Una sartén en la estufa con llamas altas", tag: "El problema", title: "Los fuegos de sartén crecen rápido.", body: "Una línea llena, una llamarada, segundos para reaccionar. Los restaurantes pequeños no pueden tener a alguien de seguridad en cada turno." },
    { img: "/images/pyro-demo-poster.jpg", alt: "PyroBot, un pequeño robot de cuatro ruedas con un brazo y una manta contra incendios", tag: "Conoce a PyroBot", title: "Un pequeño robot que vigila la cocina.", body: "Hecho con un kit de carro 4WD, con su propia cámara, IA y un brazo con manta contra incendios.", extra: "chips" },
    { img: "/images/demo-detect.jpg", alt: "La IA a bordo marca con un cuadro rojo las llamas en una sartén", tag: "01 · Detecta", title: "Detecta las llamas por sí mismo.", body: "Un modelo de IA en el Arduino UNO Q lee la cámara. Sin nube, sin retraso, sin internet.", extra: "scan" },
    { img: "/images/demo-confirm.jpg", alt: "PyroBot espera a distancia segura mientras la app pide confirmar", tag: "02 · Pregunta", title: "Se detiene y le pregunta a una persona.", body: "Pyro se detiene a distancia segura y avisa a la estación en la app. Nada se mueve hasta que alguien toca Confirmar.", extra: "confirm" },
    { img: "/images/demo-smother.jpg", alt: "El brazo colocó una manta blanca sobre la sartén", tag: "03 · Sofoca", title: "Sin agua. Le quita el oxígeno.", body: "El agua hace explotar los fuegos de grasa. El brazo coloca una manta de 14×14 in sobre la sartén. El botón rojo es un paro manual.", extra: "blanket" },
    { img: "/images/demo-app.jpg", alt: "La app con el registro de fuegos y el asistente", tag: "04 · Registra", title: "Todo queda registrado. El siguiente turno lo sabe.", body: "Cada fuego queda en el registro, y Pyro escribe la entrega de turno para el siguiente equipo.", extra: "handoff" },
    { img: "/images/demo-app.jpg", alt: "El asistente respondiendo '¿La cocina está despejada?'", tag: "05 · Habla", title: "Pregunta en voz alta, en inglés o español.", body: "¿Manos ocupadas? Háblale a Pyro. Responde con los datos de la cocina y nunca adivina en temas de seguridad.", extra: "voice" },
  ],
};

const chips: Record<Lang, string[]> = {
  en: ["4WD rover", "Arduino UNO Q", "On-board camera", "Servo arm", "14×14 in fire blanket", "Red manual stop"],
  es: ["Robot 4WD", "Arduino UNO Q", "Cámara a bordo", "Brazo con servo", "Manta de 14×14 in", "Paro manual rojo"],
};

export function PyroStory() {
  const { lang, setLang } = useLang();
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = scroller.current;
    if (!root) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const scope = createScope({ root }).add(() => {
      if (reduce) {
        utils.set("[data-anim]", { opacity: 1 });
        return;
      }
      root.querySelectorAll<HTMLElement>("[data-chapter]").forEach((chapter) => {
        const enter = () =>
          onScroll({ container: root, target: chapter, enter: { target: "top", container: "bottom" }, repeat: false });
        const synced = () =>
          onScroll({ container: root, target: chapter, enter: { target: "top", container: "bottom" }, leave: { target: "bottom", container: "top" }, sync: true });

        // Photo wipes open, then slowly drifts while you scroll past
        const photo = chapter.querySelector("[data-photo]");
        if (photo) {
          animate(photo, {
            opacity: [0, 1],
            clipPath: ["inset(18% 8% 18% 8% round 28px)", "inset(0% 0% 0% 0% round 20px)"],
            duration: 1200,
            ease: "outExpo",
            autoplay: enter(),
          });
          const img = photo.querySelector("img");
          if (img) animate(img, { scale: [1.12, 1], translateY: ["-3%", "3%"], ease: "linear", autoplay: synced() });
        }
        animate(chapter.querySelectorAll("[data-text]"), {
          opacity: [0, 1],
          translateY: [24, 0],
          duration: 900,
          delay: stagger(110, { start: 200 }),
          ease: "outQuint",
          autoplay: enter(),
        });
        animate(chapter.querySelectorAll("[data-chip]"), {
          opacity: [0, 1],
          scale: [0.85, 1],
          duration: 600,
          delay: stagger(70, { start: 500 }),
          ease: "outBack(1.6)",
          autoplay: enter(),
        });

        // Detection box draws itself around the flame
        const box = chapter.querySelector<SVGRectElement>("[data-scan]");
        if (box) {
          const [drawable] = createDrawable(box);
          utils.set(drawable, { draw: "0 0" });
          animate(drawable, { draw: ["0 0", "0 1"], duration: 1400, delay: 500, ease: "inOutQuad", autoplay: enter() });
          animate(chapter.querySelector("[data-scan-label]")!, { opacity: [0, 1], translateY: [8, 0], delay: 1700, duration: 500, autoplay: enter() });
        }
        // A finger taps Confirm on the alert
        const card = chapter.querySelector("[data-confirm-card]");
        if (card) {
          animate(card, { opacity: [0, 1], translateY: [40, 0], duration: 800, delay: 400, ease: "outExpo", autoplay: enter() });
          animate(chapter.querySelector("[data-confirm-btn]")!, {
            scale: [1, 0.92, 1],
            backgroundColor: ["#c2410c", "#24724a"],
            delay: 1900,
            duration: 500,
            autoplay: enter(),
          });
        }
        // Handoff lines type in
        animate(chapter.querySelectorAll("[data-line]"), {
          opacity: [0, 1],
          translateX: [-12, 0],
          delay: stagger(250, { start: 600 }),
          duration: 600,
          autoplay: enter(),
        });
        // Voice bubbles pop in, English then Spanish
        animate(chapter.querySelectorAll("[data-bubble]"), {
          opacity: [0, 1],
          scale: [0.9, 1],
          delay: stagger(450, { start: 500 }),
          duration: 600,
          ease: "outBack(1.4)",
          autoplay: enter(),
        });
      });

      // Progress rail fills as you read
      const fill = root.querySelector("[data-progress]");
      if (fill) animate(fill, { scaleY: [0, 1], ease: "linear", autoplay: onScroll({ container: root, target: root.firstElementChild!, enter: { target: "top", container: "top" }, leave: { target: "bottom", container: "bottom" }, sync: true }) });
    });
    return () => scope.revert();
  }, [lang]);

  const es = lang === "es";

  return (
    <div className="flex h-full flex-col">
      <PageHeader title={es ? "Historia" : "Story"}>
        <LangToggle lang={lang} onChange={setLang} />
      </PageHeader>
      <div ref={scroller} className="relative min-h-0 flex-1 overflow-y-auto">
        <div className="relative">
          <div aria-hidden className="pointer-events-none fixed bottom-6 right-4 top-[140px] hidden w-[3px] overflow-hidden rounded-full bg-line lg:block">
            <div data-progress className="h-full w-full origin-top bg-ember" />
          </div>

          {chapters[lang].map((c, i) => (
            <section key={`${lang}-${i}`} data-chapter className="mx-auto grid max-w-[1100px] items-center gap-8 px-6 py-16 md:grid-cols-2 md:py-24">
              <div className={i % 2 ? "md:order-2" : undefined}>
                <div data-photo data-anim className="relative aspect-[4/3] overflow-hidden rounded-[20px] bg-[#101012]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={c.img} alt={c.alt} loading={i < 2 ? "eager" : "lazy"} className="absolute inset-0 size-full object-cover" />
                  {c.extra === "scan" && (
                    <>
                      <svg aria-hidden viewBox="0 0 100 75" className="absolute inset-0 size-full">
                        <rect data-scan x="30" y="14" width="40" height="44" rx="1.5" fill="none" stroke="#ff4d2e" strokeWidth="0.8" />
                      </svg>
                      <span data-scan-label data-anim className="absolute left-[30%] top-[10%] rounded bg-[#ff4d2e] px-1.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-white">
                        {es ? "Fuego · IA a bordo" : "Fire · on-board AI"}
                      </span>
                    </>
                  )}
                  {c.extra === "blanket" && (
                    <span data-chip data-anim className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[13px] font-semibold text-ink shadow-lg">
                      <DropletOff aria-hidden className="size-4 text-ember" /> {es ? "Sin agua" : "No water"}
                    </span>
                  )}
                  {c.extra === "confirm" && (
                    <div data-confirm-card data-anim className="absolute bottom-4 right-4 w-[min(260px,70%)] rounded-xl border border-white/10 bg-[#17171a]/95 p-3 text-white shadow-2xl">
                      <p className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-white/60">{es ? "App · Parrilla" : "App · Grill"}</p>
                      <p className="mt-1 text-[13px] font-semibold">{es ? "¿Colocar la manta de 14×14 in?" : "Deploy 14×14 in fire blanket?"}</p>
                      <div className="mt-2 flex gap-2 text-[12px]">
                        <span className="rounded-md bg-white/10 px-2 py-1">{es ? "Descartar" : "Dismiss"}</span>
                        <span data-confirm-btn className="rounded-md bg-ember px-2 py-1 font-semibold">{es ? "Confirmar" : "Confirm"}</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
              <div className={i % 2 ? "md:order-1" : undefined}>
                <p data-text data-anim className="font-mono text-[12.5px] uppercase tracking-[0.07em] text-ember">{c.tag}</p>
                <h2 data-text data-anim className="mt-3 text-balance font-display text-[clamp(1.9rem,3.6vw,2.9rem)] leading-[1.08] tracking-[-0.025em] text-ink">
                  {c.title}
                </h2>
                <p data-text data-anim className="mt-4 max-w-[46ch] text-[16.5px] leading-[1.65] text-ink-2">{c.body}</p>
                {c.extra === "chips" && (
                  <ul className="mt-6 flex flex-wrap gap-2">
                    {chips[lang].map((chip) => (
                      <li key={chip} data-chip data-anim className="rounded-full border border-line bg-surface px-3 py-1 text-[13.5px] text-ink">
                        {chip}
                      </li>
                    ))}
                  </ul>
                )}
                {c.extra === "handoff" && (
                  <ul className="mt-6 space-y-1.5 rounded-2xl border border-line p-4 text-[14px] text-ink">
                    {(es
                      ? ["6:05 pm, Parrilla: fuego pequeño, apagado con la manta después de que Dana confirmó.", "Para el siguiente turno: revisar y volver a cargar la manta.", "Pyro: batería 82%."]
                      : ["6:05 pm, Grill: small fire, smothered with the blanket after Dana confirmed.", "For the next shift: check and reload the fire blanket.", "Pyro: battery 82%."]
                    ).map((l) => (
                      <li key={l} data-line data-anim>
                        {l}
                      </li>
                    ))}
                  </ul>
                )}
                {c.extra === "voice" && (
                  <div className="mt-6 space-y-2 text-[14.5px]">
                    <p data-bubble data-anim className="ml-auto w-fit rounded-2xl rounded-br-md bg-[#eef2f7] px-4 py-2">“Hey Pyro, is the grill okay?”</p>
                    <p data-bubble data-anim className="w-fit rounded-2xl rounded-bl-md border border-line px-4 py-2">Grill is on watch: searing smoke, normal range.</p>
                    <p data-bubble data-anim className="ml-auto w-fit rounded-2xl rounded-br-md bg-[#eef2f7] px-4 py-2">“¿Le echo agua a la grasa?”</p>
                    <p data-bubble data-anim className="w-fit rounded-2xl rounded-bl-md border border-line px-4 py-2">No. Nunca eches agua a un fuego de grasa.</p>
                  </div>
                )}
              </div>
            </section>
          ))}

          <section className="mx-auto max-w-[1100px] px-6 pb-24 pt-8">
            <LiveDemo lang={lang} />
          </section>
        </div>
      </div>
    </div>
  );
}
