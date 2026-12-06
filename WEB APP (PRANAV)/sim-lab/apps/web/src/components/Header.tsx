import { motion } from 'framer-motion';
import { useLab, type Tab } from '../lib/store';

const NAV: { id: Tab; label: string }[] = [
  { id: 'home', label: 'Overview' },
  { id: 'prove', label: 'Simulator' },
  { id: 'lab', label: 'Physics Lab' },
  { id: 'schematic', label: 'Hardware' },
];

export function Header({ compact = false }: { compact?: boolean }) {
  const tab = useLab((s) => s.tab);
  const setTab = useLab((s) => s.setTab);
  return (
    <header className="relative z-20 flex h-[56px] shrink-0 items-center gap-5 border-b border-line/90 bg-[#02070A]/85 px-4 backdrop-blur-xl">
      <button className="flex items-center gap-2.5 text-left" onClick={() => setTab('home')}>
        <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-gradient-to-br from-[#fc734d] via-[#b3242b] to-[#10151a] text-[15px] shadow-[0_0_16px_rgba(252,115,77,0.22)]">🔥</span>
        <span className="leading-tight">
          <span className="block text-[13.5px] font-semibold tracking-tight text-ink">Pyro Bot</span>
          <span className="block text-[10.5px] text-mute">physics & hardware analyzer</span>
        </span>
      </button>
      <nav className="flex min-w-0 items-center gap-1 overflow-x-auto">
        {NAV.map((n) => (
          <button key={n.id} onClick={() => setTab(n.id)} className={`relative shrink-0 rounded-lg px-3 py-1.5 text-[12.5px] transition ${tab === n.id ? 'bg-panel2 text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]' : 'text-mute hover:bg-panel hover:text-ink'}`}>
            {n.label}
            {tab === n.id && <motion.span layoutId="tab-underline" className="absolute inset-x-2 -bottom-[9px] h-[2px] rounded bg-accent shadow-[0_0_8px_#fc734d]" />}
          </button>
        ))}
      </nav>
      {!compact && (
        <div
          className="ml-auto hidden shrink-0 items-center gap-1.5 rounded-full border border-[#0297de]/35 bg-[#0297de]/10 px-2.5 py-1 text-[11px] font-medium text-[#6ec8f7] sm:inline-flex"
          title="Adaptive WebGL frame governor & capped worker pool active"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#0297de] shadow-[0_0_8px_#0297de]" />
          <span className="num">≤ 70% CPU</span>
        </div>
      )}
    </header>
  );
}
