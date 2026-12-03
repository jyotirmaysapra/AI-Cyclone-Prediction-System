import { useState } from 'react';
import type { CycloneEvent } from '../types';
import { STAGES, generateCycloneEvent } from '../ml/engine';
import { Modal } from './Modal';

export function SimulatorModal({ onClose, onInsert }: { onClose: () => void; onInsert: (e: CycloneEvent) => void }) {
  const [seed, setSeed] = useState('42');
  const [stage, setStage] = useState(3);
  const [sst, setSst] = useState(29);
  const [shear, setShear] = useState(10);
  const [forceEye, setForceEye] = useState(false);
  const [name, setName] = useState('');
  const [result, setResult] = useState<CycloneEvent | null>(null);
  const seedOk = /^\d+$/.test(seed) && Number(seed) <= 4294967295;

  const generate = () => setResult(generateCycloneEvent({
    seed: Number(seed), stage, forceEye, name, sst_c: sst, shear_kt: shear,
  }));
  // Any change invalidates the preview, so what is inserted always matches the controls.
  const change = <T,>(set: (v: T) => void) => (v: T) => { set(v); setResult(null); };

  return (
    <Modal title="Simulator" onClose={onClose}>
      <div className="form">
        <label>System name<input value={name} maxLength={40} onChange={(e) => change(setName)(e.target.value)} placeholder={`SIM-${seed}`} /></label>
        <label>Seed<input inputMode="numeric" value={seed} onChange={(e) => change(setSeed)(e.target.value)} /></label>
        <label>Stage
          <select value={stage} onChange={(e) => change(setStage)(Number(e.target.value))}>
            {STAGES.map((s) => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}
          </select>
        </label>
        <label className="check"><input type="checkbox" checked={forceEye} onChange={(e) => change(setForceEye)(e.target.checked)} /> Force eye</label>
        <label>Sea surface temperature: {sst} °C <small>recorded only, no effect</small>
          <input type="range" min={24} max={32} step={0.5} value={sst} onChange={(e) => change(setSst)(Number(e.target.value))} />
        </label>
        <label>Vertical wind shear: {shear} kt <small>recorded only, no effect</small>
          <input type="range" min={0} max={40} value={shear} onChange={(e) => change(setShear)(Number(e.target.value))} />
        </label>
      </div>
      {!seedOk && <p className="warn">Seed must be a whole number from 0 to 4294967295.</p>}
      <button className="primary" disabled={!seedOk} onClick={generate}>Generate</button>
      {result && (
        <div className="preview">
          <img src={result.thumbnails?.ir} alt="Infrared preview" />
          <img src={result.thumbnails?.wind} alt="Wind preview" />
          <div>
            <p>Requested: <b>{STAGES[result.true_stage].name}</b></p>
            <p>Predicted: <b>{result.stage_name}</b> ({(result.confidence * 100).toFixed(1)}%)</p>
            <p>Nominal wind {result.wind_kt} kt, peak pixel {result.features?.wind_max} kt</p>
            <button className="primary" onClick={() => onInsert(result)}>Add to dashboard</button>
          </div>
        </div>
      )}
    </Modal>
  );
}
