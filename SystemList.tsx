import { useState } from 'react';
import type { CycloneEvent } from '../types';
import { STAGES } from '../ml/engine';
import { STAGE_COLORS } from './Header';

export function SystemList({ events, selectedId, onSelect }: {
  events: CycloneEvent[]; selectedId: string; onSelect: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [stage, setStage] = useState('all');
  const shown = events.filter((e) =>
    (stage === 'all' || e.stage === Number(stage)) &&
    `${e.name} ${e.id} ${e.basin} ${e.stage_name}`.toLowerCase().includes(query.toLowerCase()));
  return (
    <section className="panel systems">
      <h2>Systems</h2>
      <input type="search" placeholder="Search name or basin" aria-label="Search systems"
        value={query} onChange={(e) => setQuery(e.target.value)} />
      <select aria-label="Filter by predicted stage" value={stage} onChange={(e) => setStage(e.target.value)}>
        <option value="all">All predicted stages</option>
        {STAGES.map((s) => <option key={s.code} value={s.code}>{s.code} · {s.name}</option>)}
      </select>
      <ul>
        {shown.map((e) => (
          <li key={e.id}>
            <button className={e.id === selectedId ? 'system active' : 'system'} onClick={() => onSelect(e.id)}>
              <i style={{ background: STAGE_COLORS[e.stage] }} />
              <strong>{e.name}</strong>
              <span>{e.stage_name}</span>
              <span>{e.wind_kt} kt · {e.basin}</span>
            </button>
          </li>
        ))}
      </ul>
      {!shown.length && <p className="muted">No systems match.</p>}
    </section>
  );
}
