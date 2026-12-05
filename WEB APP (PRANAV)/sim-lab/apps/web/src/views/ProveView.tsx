import { useState } from 'react';
import { useDemo } from '../lib/demo';
import { CONCEPTS, type DesignFile } from '@lab/schema';
import { selectedDesign, useLab } from '../lib/store';
import { useResult, useTarget } from '../lib/hooks';
import { ReplayStage } from '../components/ReplayStage';
import { ChecksList, EnergyChart, MetricsGrid, MonteCarloPanel, ParamEditor, ScoreDial, StressTable, ChannelChart } from '../components/analysis';
import { Panel, ErrorBox, Empty } from '../components/ui';
import { CompareView } from './CompareView';

export function ProveView() {
  const [mode, setMode] = useState<'single' | 'compare'>('single');
  useDemo({ 'prove:compare': () => setMode('compare'), 'prove:single': () => setMode('single') });
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="flex rounded-lg border border-line p-0.5">
          {(['single', 'compare'] as const).map((m) => (
            <button key={m} onClick={() => setMode(m)} className={`rounded-md px-3 py-1 text-[12px] ${mode === m ? 'bg-panel2 text-ink' : 'text-mute'}`}>
              {m === 'single' ? 'Inspect one iteration' : 'Compare iterations'}
            </button>
          ))}
        </div>
        <span className="text-[11.5px] text-dim">Every number here comes from a 1 kHz rigid-body + cloth simulation, never from an assertion.</span>
      </div>
      {mode === 'single' ? <SingleView /> : <CompareView />}
    </div>
  );
}

function SingleView() {
  useLab((s) => s.selectedId);
  const design = selectedDesign();
  const { result, loading, error } = useResult(design.id);
  const target = useTarget();
  const addDesign = useLab((s) => s.addDesign);
  const select = useLab((s) => s.select);
  const [tab, setTab] = useState<'metrics' | 'structure' | 'energy' | 'edit'>('metrics');

  const fork = (params: Record<string, number>) => {
    const parent = design;
    const changed = Object.keys(params).filter((k) => Math.abs((params[k] ?? 0) - (parent.params[k] ?? 0)) > 1e-12);
    const d: DesignFile = {
      ...parent,
      id: `d${Date.now().toString(36)}`,
      label: 'V?',
      parentId: parent.id,
      name: `${parent.name} (tuned)`,
      params,
      tested: false,
      author: 'human',
      changeSummary: `Edited ${changed.join(', ')}`,
      notes: '',
      paramSource: Object.fromEntries(Object.entries(parent.paramSource).filter(([k]) => !changed.includes(k))),
    };
    const id = addDesign(d);
    select(id);
  };

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_400px] gap-3">
      <div className="flex min-h-0 flex-col gap-3">
        <ReplayStage lanes={result ? [{ id: design.id, label: design.label, result }] : []} loading={loading} target={target} />
        {result && (
          <div className="grid h-[190px] shrink-0 grid-cols-2 gap-3">
            <Panel title="Energy ledger · J" className="overflow-hidden">
              <EnergyChart result={result} height={128} />
            </Panel>
            <Panel title="Arm angle · chassis tilt · °" className="overflow-hidden">
              <ChannelChart result={result} channels={['armAngle', 'tilt']} names={['arm angle', 'chassis tilt']} scale={180 / Math.PI} height={128} />
            </Panel>
          </div>
        )}
      </div>
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto pr-0.5 [&>*]:shrink-0">
        <Panel title={`${design.label} · ${design.name}`} right={<span className="text-[10.5px] text-dim">{CONCEPTS[design.concept].label}</span>}>
          {error ? <ErrorBox error={error} onRetry={() => useLab.getState().ensureResult(design.id, true)} /> : result ? <ScoreDial result={result} designId={design.id} /> : <Empty>Simulating…</Empty>}
          {design.notes && <p className="mt-2 text-[11.5px] leading-relaxed text-mute">{design.notes}</p>}
        </Panel>
        <div className="flex gap-1">
          {(['metrics', 'structure', 'energy', 'edit'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`flex-1 rounded-md py-1 text-[11.5px] capitalize ${tab === t ? 'bg-panel2 text-ink' : 'text-mute hover:text-ink'}`}>
              {t === 'edit' ? 'parameters' : t}
            </button>
          ))}
        </div>
        {result && tab === 'metrics' && (
          <>
            <Panel title="Results" right={<span className="text-[10px] text-dim">all simulated</span>}>
              <MetricsGrid result={result} />
            </Panel>
            <Panel title="Checks">
              <ChecksList result={result} />
            </Panel>
          </>
        )}
        {result && tab === 'structure' && (
          <>
            <Panel title="Structural margins (peak load during the run)">
              <StressTable result={result} />
              <p className="mt-2 text-[10.5px] text-dim">Peaks come from the measured joint/contact impulses in the simulation, applied to beam, shear and bearing models of each printed part. Parts with SF &lt; 1.5 glow in the viewer.</p>
            </Panel>
            <Panel title="Loads over time · N">
              <ChannelChart result={result} channels={['pinForce', 'stopForce', 'latchLoad']} names={['pivot pin', 'stop', 'latch']} height={140} />
            </Panel>
          </>
        )}
        {result && tab === 'energy' && (
          <>
            <Panel title="Energy budget">
              <MetricsGrid result={result} keys={['storedEnergy', 'payloadEnergy', 'efficiency', 'dragLoss', 'energyDrift', 'launchSpeed']} />
            </Panel>
            <Panel title="Assumptions">
              <ul className="list-disc space-y-1 pl-4 text-[11px] text-mute">{result.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
            </Panel>
          </>
        )}
        {tab === 'edit' && (
          <Panel title="Edit parameters">
            <ParamEditor key={design.id} design={design} onChange={fork} />
          </Panel>
        )}
        <MonteCarloPanel design={design} target={target} />
      </div>
    </div>
  );
}
