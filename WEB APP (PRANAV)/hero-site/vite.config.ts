import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const __dirname = dirname(fileURLToPath(import.meta.url));

const DEFERRED_PRELOAD_CHUNKS = [
  "wiring-harness",
  "kitchen-rig",
  "kitchen-ibl",
  "fire-rig",
  "robot-eye",
  "build-overlays",
  "audio-foley",
  "three-export",
  "phone-console",
  "ai-vision",
  "phone-vision",
  "spec-drawer",
  "specDrawer",
  "luxuryCursor",
  "three-postfx",
  "signalFlowTelemetry",
  "siteModals",
  "site-modals",
  "actionFilmPlayer",
  "action-film",
  "guidedTour",
  "simKitchenCamera",
  "web-llm",
] as const;

const CONNECT_DEFERRED_PRELOAD_CHUNKS = [
  "three-core",
  "three-addons",
  "three-postfx",
  "three-export",
  "gsap",
  "lenis",
  "simKitchenCamera",
  "textures",
  "prebakedIbl",
  "kitchen-rig",
  "fire-rig",
] as const;

function prebakedIblAssetsPlugin(): Plugin {
  const attachRgbeResponseHeaders = (
    req: unknown,
    res: {
      setHeader: (name: string, value: string) => void;
      writeHead: (...args: unknown[]) => unknown;
    },
    immutableCache: boolean,
  ) => {
    const rawUrl =
      typeof req === "object" && req !== null && "url" in req
        ? (req as { url?: unknown }).url
        : undefined;
    const pathname = typeof rawUrl === "string" ? rawUrl.split(/[?#]/, 1)[0] : "";
    if (!pathname.toLowerCase().endsWith(".rgbe")) return;

    const origWriteHead = res.writeHead.bind(res);
    res.writeHead = (statusCode: unknown, ...rest: unknown[]) => {
      if (typeof statusCode === "number" && statusCode >= 200 && statusCode < 300) {
        res.setHeader("Content-Type", "application/octet-stream");
        res.setHeader("X-Content-Type-Options", "nosniff");
        if (immutableCache) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        }
        const headerArgIndex =
          typeof rest[0] === "object" && rest[0] !== null && !Array.isArray(rest[0])
            ? 0
            : typeof rest[1] === "object" && rest[1] !== null && !Array.isArray(rest[1])
              ? 1
              : -1;
        if (headerArgIndex !== -1) {
          const headers = { ...(rest[headerArgIndex] as Record<string, unknown>) };
          for (const key of Object.keys(headers)) {
            const lower = key.toLowerCase();
            if (
              lower === "content-type" ||
              lower === "x-content-type-options" ||
              (immutableCache && lower === "cache-control")
            ) {
              delete headers[key];
            }
          }
          headers["Content-Type"] = "application/octet-stream";
          headers["X-Content-Type-Options"] = "nosniff";
          if (immutableCache) {
            headers["Cache-Control"] = "public, max-age=31536000, immutable";
          }
          rest[headerArgIndex] = headers;
        }
      }
      return origWriteHead(statusCode, ...rest);
    };
  };

  return {
    name: "pyro-prebaked-ibl-assets",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        attachRgbeResponseHeaders(
          req,
          res as unknown as Parameters<typeof attachRgbeResponseHeaders>[1],
          false,
        );
        next();
      });
    },
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        attachRgbeResponseHeaders(
          req,
          res as unknown as Parameters<typeof attachRgbeResponseHeaders>[1],
          true,
        );
        next();
      });
    },
  };
}

function minifyProductionHtml(): Plugin {
  return {
    name: "pyro-minify-prod-html",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, ctx) {
        const isConnectHtml = /(?:^|[\\/])connect\.html$/i.test(ctx.filename);
        const preserved: string[] = [];
        const masked = html.replace(
          /<(pre|script|style|textarea)\b[\s\S]*?<\/\1>/gi,
          (block) => {
            const idx = preserved.push(block) - 1;
            return `__PYRO_KEEP_${idx}__`;
          },
        );
        const stripDeferredPreloadTag = (tag: string, href: string) =>
          isDeferredPreloadDep(href) || (isConnectHtml && isConnectDeferredPreloadDep(href))
            ? ""
            : tag;
        const compact = masked
          .replace(/<!--[\s\S]*?-->/g, "")
          .replace(
            /<link\b[^>]*\brel=["'](?:modulepreload|preload)["'][^>]*\bhref=["']([^"']+)["'][^>]*\/?>/gi,
            stripDeferredPreloadTag,
          )
          .replace(
            /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["'](?:modulepreload|preload)["'][^>]*\/?>/gi,
            stripDeferredPreloadTag,
          )
          .replace(/>\s+</g, ">\n<")
          .replace(/^[ \t]+/gm, "")
          .replace(/\n{2,}/g, "\n")
          .trim();
        return compact.replace(/__PYRO_KEEP_(\d+)__/g, (_, i) => preserved[Number(i)]);
      },
    },
  };
}

function isDeferredPreloadDep(dep: string): boolean {
  const normalized = dep.replace(/\\/g, "/").split(/[?#]/, 1)[0];
  const fileName = normalized.slice(normalized.lastIndexOf("/") + 1);
  return DEFERRED_PRELOAD_CHUNKS.some(
    (chunk) => fileName.startsWith(`${chunk}-`) || fileName.startsWith(`${chunk}.`),
  );
}

function isConnectDeferredPreloadDep(dep: string): boolean {
  const normalized = dep.replace(/\\/g, "/").split(/[?#]/, 1)[0];
  const fileName = normalized.slice(normalized.lastIndexOf("/") + 1);
  return CONNECT_DEFERRED_PRELOAD_CHUNKS.some(
    (chunk) => fileName.startsWith(`${chunk}-`) || fileName.startsWith(`${chunk}.`),
  );
}

export default defineConfig({
  base: "./",
  publicDir: "public",
  assetsInclude: ["**/*.rgbe"],
  plugins: [prebakedIblAssetsPlugin(), minifyProductionHtml()],
  server: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
    proxy: {
      "/api": "http://127.0.0.1:8787",
      "/ws": {
        target: "ws://127.0.0.1:8787",
        ws: true,
      },
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
    proxy: {
      "/api": "http://127.0.0.1:8787",
      "/ws": {
        target: "ws://127.0.0.1:8787",
        ws: true,
      },
    },
  },
  esbuild: {
    drop: ["debugger"],
  },
  build: {
    target: "es2022",
    cssCodeSplit: true,
    copyPublicDir: true,
    sourcemap: false,
    chunkSizeWarningLimit: 600,
    modulePreload: {
      resolveDependencies(filename, deps) {
        const isConnectHtml = /(?:^|[\\/])connect\.html$/i.test(filename);
        return deps.filter(
          (dep) =>
            !isDeferredPreloadDep(dep) &&
            (!isConnectHtml || !isConnectDeferredPreloadDep(dep)),
        );
      },
    },
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        connect: resolve(__dirname, "connect.html"),
        talk: resolve(__dirname, "talk.html"),
      },
      output: {
        manualChunks(id: string) {
          const normalizedId = id.replace(/\\/g, "/");

          // On-demand browser WebGPU LLM runtime (Qwen3 1.7B): isolated in its own lazy
          // chunk and excluded from modulePreload so index.html, connect.html, and initial
          // talk.html never download or preload WebLLM until the user enables Qwen3 1.7B.
          if (
            normalizedId.includes("/node_modules/@mlc-ai/web-llm/") ||
            normalizedId.includes("/node_modules/@mlc-ai/web-")
          ) {
            return "web-llm";
          }

          // Motion stack: keep GSAP core + ScrollTrigger + SplitText + Flip in one chunk.
          if (normalizedId.includes("/node_modules/gsap/")) {
            return "gsap";
          }

          // Three.js split: isolate postfx, on-demand GLTFExporter, hero-shared JSM addons,
          // and core. Deferred-only JSM helpers (e.g. BufferGeometryUtils used only by fire-rig)
          // fall through to undefined so Rollup colocates them inside their lazy chunk instead
          // of leaking them into the Hero transfer.
          if (
            normalizedId.includes("/node_modules/three/examples/jsm/postprocessing/") ||
            normalizedId.includes("/node_modules/three/examples/jsm/shaders/") ||
            normalizedId.includes("/src/scene/postfx.")
          ) {
            return "three-postfx";
          }
          if (
            normalizedId.includes("/node_modules/three/examples/jsm/exporters/") ||
            (normalizedId.includes("/node_modules/three/examples/jsm/") &&
              normalizedId.includes("GLTFExporter"))
          ) {
            return "three-export";
          }
          if (
            normalizedId.includes("/node_modules/three/examples/jsm/objects/Reflector.") ||
            normalizedId.includes(
              "/node_modules/three/examples/jsm/geometries/RoundedBoxGeometry.",
            )
          ) {
            return "three-addons";
          }
          if (normalizedId.includes("/node_modules/three/examples/jsm/")) {
            return undefined;
          }
          if (normalizedId.includes("/node_modules/three/")) {
            return "three-core";
          }

          // Shared read-only domain data & entry-loaded UI chrome shared with lazy chapter chunks.
          // Keeping them separate prevents Rollup from hoisting entry-required modules into lazy chunks.
          if (
            normalizedId.includes("/src/data/components.") ||
            normalizedId.includes("/src/data/story.")
          ) {
            return "app-data";
          }
          if (normalizedId.includes("/src/chapters/uiChrome.")) {
            return "ui-chrome";
          }

          // Pre-baked Studio/Kitchen IBL decoder: return undefined so Rollup colocates it
          // cleanly with its importer(s) (or creates a small shared dynamic chunk when
          // imported lazily) without emitting extra Hero modulepreload tags or empty chunks.
          if (normalizedId.includes("/src/scene/prebakedIbl.")) {
            return undefined;
          }

          // Isolate wiring harness geometry/waveguides into its own deferred chunk
          // (stripped from Hero modulepreload via DEFERRED_PRELOAD_CHUNKS so dynamic
          // import() loads it lazily without inflating initial Hero wire transfer).
          if (normalizedId.includes("/src/scene/wiringHarness.")) {
            return "wiring-harness";
          }

          // Deferred 3D rig & Web Audio chunks split out of the initial hero payload.
          if (normalizedId.includes("/src/scene/kitchenCounter.")) {
            return "kitchen-rig";
          }
          if (
            normalizedId.includes("/src/scene/fireEffect.") ||
            normalizedId.includes("/src/scene/clothSim.")
          ) {
            return "fire-rig";
          }
          if (normalizedId.includes("/src/scene/robotEyeCam.")) {
            return "robot-eye";
          }
          if (
            normalizedId.includes("/src/scene/explodedGuides.") ||
            normalizedId.includes("/src/scene/sensorOverlay.")
          ) {
            return "build-overlays";
          }
          if (normalizedId.includes("/src/audio/foley.")) {
            return "audio-foley";
          }

          // Shared zero-dependency hardware bridge used by both connect.html and index.html's
          // lazy phone-console. Isolating it keeps connect.html completely free of phone-console
          // JS/CSS, app-data, three, gsap, and lenis on initial load.
          if (normalizedId.includes("/src/bridge/hardwareBridge.")) {
            return "hardware-bridge";
          }

          // Connect page's 3D kitchen camera simulator stays undefined here so Rollup emits a
          // clean dynamic simKitchenCamera-*.js chunk exclusively for connect.html without
          // hoisting shared textures/prebakedIbl into it.
          if (normalizedId.includes("/src/connect/simKitchenCamera.")) {
            return undefined;
          }

          // Lazy UI feature chunks loaded on demand via dynamic import() in src/main.ts.
          if (normalizedId.includes("/src/ui/aiVisionPreview.")) {
            return "ai-vision";
          }
          if (
            normalizedId.includes("/src/ui/phoneConsole.") ||
            normalizedId.includes("/src/data/assistant.") ||
            normalizedId.includes("/src/data/telemetryStore.")
          ) {
            return "phone-console";
          }
          if (normalizedId.includes("/src/ui/specDrawer.")) {
            return "spec-drawer";
          }
          if (normalizedId.includes("/src/ui/luxuryCursor.")) {
            return "luxuryCursor";
          }
          if (normalizedId.includes("/src/chapters/signalFlowTelemetry.")) {
            return "signalFlowTelemetry";
          }
          if (normalizedId.includes("/src/chapters/siteModals.")) {
            return "siteModals";
          }
          if (normalizedId.includes("/src/chapters/actionFilmPlayer.")) {
            return "actionFilmPlayer";
          }
          // guidedTour is DEV-only in src/main.ts (tree-shaken in production); returning undefined
          // avoids an empty Rollup chunk warning while keeping its dynamic chunk named guidedTour-*.js
          // and excluded from Hero modulepreload via DEFERRED_PRELOAD_CHUNKS.
          if (normalizedId.includes("/src/chapters/guidedTour.")) {
            return undefined;
          }

          return undefined;
        },
      },
    },
  },
});
