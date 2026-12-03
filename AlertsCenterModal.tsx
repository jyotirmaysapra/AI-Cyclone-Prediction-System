import { useState } from 'react';
import type { CycloneEvent } from '../types';
import { Modal } from './Modal';

export interface Broadcast { id: number; time: string; event: string; audiences: string[]; }
const AUDIENCES = ['Emergency agencies', 'Fishermen', 'Ports', 'Coastal residents'];

export function AlertsCenterModal({ event, history, onSend, onClose }: {
  event: CycloneEvent; history: Broadcast[]; onSend: (b: Broadcast) => void; onClose: () => void;
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  const [feedback, setFeedback] = useState('');
  return (
    <Modal title="Alert centre (simulation only)" onClose={onClose}>
      <p className="warn">Nothing is sent to anyone. This demonstrates the design of an alert screen.</p>
      <p>Event: <b>{event.name}</b>, {event.stage_name}</p>
      <div className="form">
        {AUDIENCES.map((a) => (
          <label className="check" key={a}>
            <input type="checkbox" checked={chosen.includes(a)}
              onChange={() => { setFeedback(''); setChosen(chosen.includes(a) ? chosen.filter((x) => x !== a) : [...chosen, a]); }} /> {a}
          </label>
        ))}
      </div>
      <button className="primary" disabled={!chosen.length} onClick={() => {
        onSend({ id: Date.now(), time: new Date().toLocaleTimeString(), event: `${event.name} (${event.stage_name})`, audiences: chosen });
        setFeedback(`SIMULATED broadcast recorded for ${chosen.length} audience(s). No message left this computer.`);
        setChosen([]);
      }}>Simulate broadcast</button>
      <p aria-live="polite">{feedback}</p>
      <h3>History (this session)</h3>
      {history.length
        ? <ul>{history.map((h) => <li key={h.id}>[SIMULATED] {h.time} · {h.event} → {h.audiences.join(', ')}</li>)}</ul>
        : <p className="muted">No simulated broadcasts yet.</p>}
    </Modal>
  );
}
