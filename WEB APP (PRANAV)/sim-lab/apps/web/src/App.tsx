import { lazy, Suspense, useEffect, useState } from 'react';
import { Header } from './components/Header';
import { IterationTimeline } from './components/IterationTimeline';
import { useLab, type Tab } from './lib/store';
import { Spinner } from './components/ui';
import { ProveView } from './views/ProveView';

const HomeView = lazy(() => import('./views/HomeView').then((m) => ({ default: m.HomeView })));
const FireSweepView = lazy(() => import('./views/FireSweepView').then((m) => ({ default: m.FireSweepView })));
const PhysicsLabView = lazy(() => import('./views/PhysicsLabView').then((m) => ({ default: m.PhysicsLabView })));
const SchematicView = lazy(() => import('./views/SchematicView').then((m) => ({ default: m.SchematicView })));

const TITLES: Record<string, [string, string]> = {
  prove: ['Simulator', 'Pyro Bot sweeping a blanket over a candle, and rigid-body runs of the earlier launcher iterations.'],
  lab: ['Physics Lab', 'Aerodynamics, validation against analytic physics, and your own CAD.'],
  schematic: ['Hardware', 'The car’s Arduino, power and wiring, checked against the simulated loads.'],
};

const VALID_TABS = new Set<Tab>(['home', 'prove', 'lab', 'schematic']);
type SimMode = 'sweep' | 'iter';

interface UrlConfig {
  tab: Tab | null;
  simMode: SimMode;
  embed: boolean;
  compact: boolean;
  ios: boolean;
}

function readUrlConfig(): UrlConfig {
  if (typeof window === 'undefined') {
    return { tab: null, simMode: 'sweep', embed: false, compact: false, ios: false };
  }
  const params = new URLSearchParams(window.location.search);
  const embed = params.get('embed') === '1';
  const compact = params.get('compact') === '1';
  const ios = params.get('ios') === '1';
  const rawTab = params.get('tab') as Tab | null;
  const tab: Tab | null = rawTab && VALID_TABS.has(rawTab) ? rawTab : embed ? 'prove' : null;
  const simMode: SimMode = params.get('sim') === 'iter' ? 'iter' : 'sweep';
  return { tab, simMode, embed, compact, ios };
}

// Apply initial URL tab before first paint so embeds mount directly on FireSweepView without flashing HomeView
const INITIAL_URL = readUrlConfig();
if (INITIAL_URL.tab) {
  useLab.setState({ tab: INITIAL_URL.tab });
}

interface PyroWindow extends Window {
  __pyroSimPaused?: boolean;
  webkit?: {
    messageHandlers?: {
      pyroSim?: { postMessage: (msg: unknown) => void };
    };
  };
}

export function App() {
  const tab = useLab((s) => s.tab);
  const title = TITLES[tab];
  const [urlConfig] = useState<UrlConfig>(() => readUrlConfig());
  const [simMode, setSimMode] = useState<SimMode>(() => urlConfig.simMode);
  const hideHeader = urlConfig.compact || urlConfig.ios;

  useEffect(() => {
    const cfg = readUrlConfig();
    if (cfg.tab && useLab.getState().tab !== cfg.tab) {
      useLab.getState().setTab(cfg.tab);
    }
    if (cfg.embed || cfg.ios) {
      const readyMsg = { type: 'pyro-sim:ready' };
      try {
        window.parent?.postMessage(readyMsg, '*');
      } catch {
        // ignore cross-origin postMessage restrictions
      }
      try {
        (window as PyroWindow).webkit?.messageHandlers?.pyroSim?.postMessage(readyMsg);
      } catch {
        // ignore when iOS WKWebView message handler is unavailable
      }
    }
  }, []);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const msg = ev.data as { type?: string; paused?: unknown; tab?: unknown; simMode?: unknown } | null;
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'pyro-sim:pause') {
        const paused = Boolean(msg.paused);
        (window as PyroWindow).__pyroSimPaused = paused;
        window.dispatchEvent(new CustomEvent('pyro-sim:pause-change', { detail: { paused } }));
      } else if (msg.type === 'pyro-sim:tab') {
        if (typeof msg.tab === 'string' && VALID_TABS.has(msg.tab as Tab)) {
          useLab.getState().setTab(msg.tab as Tab);
        }
        if (msg.simMode === 'sweep' || msg.simMode === 'iter') {
          setSimMode(msg.simMode);
        } else {
          setSimMode('sweep');
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  // Lazily run rigid-body simulation only when a view that needs it is actually opened
  useEffect(() => {
    const needsDesignSim = (tab === 'prove' && simMode === 'iter') || tab === 'lab' || tab === 'schematic';
    if (!needsDesignSim) return;
    const st = useLab.getState();
    if (st.selectedId && !st.results[st.selectedId]) {
      void st.ensureResult(st.selectedId).catch(() => null);
    }
  }, [tab, simMode]);

  return (
    <div className={`flex h-full flex-col ${urlConfig.embed ? 'bg-obsidian' : ''}`}>
      {!hideHeader && <Header />}
      <div className={`flex min-h-0 flex-1 flex-col ${urlConfig.embed || hideHeader ? 'gap-2 p-2' : 'gap-3 p-3'}`}>
        {title && !hideHeader && (
          <h1 className="min-w-0 truncate text-[15px] font-semibold tracking-tight">
            {title[0]}
            <span className="ml-2 font-normal text-mute">{title[1]}</span>
          </h1>
        )}
        {tab === 'prove' && (
          <div className="flex w-fit rounded-lg border border-line bg-panel/70 p-0.5 backdrop-blur">
            {([['sweep', 'Pyro Bot fire sweep'], ['iter', 'Earlier launcher iterations']] as const).map(([k, l]) => (
              <button key={k} onClick={() => setSimMode(k)} className={`rounded-md px-3 py-1 text-[12px] transition ${simMode === k ? 'bg-panel2 text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]' : 'text-mute hover:text-ink'}`}>{l}</button>
            ))}
          </div>
        )}
        {tab === 'prove' && simMode === 'iter' && <IterationTimeline compact />}
        <main key={tab} className="flex min-h-0 flex-1 animate-[fadein_.18s_ease-out] flex-col">
            <Suspense fallback={<div className="flex flex-1 items-center justify-center"><Spinner /></div>}>
              {tab === 'prove' && (simMode === 'sweep' ? <FireSweepView /> : <ProveView />)}
              {tab === 'lab' && <PhysicsLabView />}
              {tab === 'schematic' && <SchematicView />}
              {!title && <HomeView />}
            </Suspense>
        </main>
      </div>
    </div>
  );
}
