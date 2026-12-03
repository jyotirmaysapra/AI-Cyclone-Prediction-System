import { useEffect, useState } from 'react';
import type { CycloneEvent } from '../types';
import type { Advisory } from '../server/advisory';
import { Modal } from './Modal';

export function AdvisoryModal({ event, onClose }: { event: CycloneEvent; onClose: () => void }) {
  const [advisory, setAdvisory] = useState<Advisory | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/gemini/advisory', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      // Simulator events are not stored on the server, so send what is needed to rebuild them.
      body: JSON.stringify({
        id: event.id,
        params: {
          seed: event.seed, stage: event.true_stage, name: event.name, lat: event.lat, lon: event.lon,
          heading: event.heading, speed_kmh: event.speed_kmh, forceEye: event.id.endsWith('-E'),
        },
      }),
    })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(body.error);
        setAdvisory(body);
      })
      .catch((e) => { if (e.name !== 'AbortError') setError(`Advisory request failed: ${e.message}`); });
    return () => controller.abort();
  }, [event]);

  return (
    <Modal title="Demonstration advisory" onClose={onClose}>
      {error && <p className="warn">{error}</p>}
      {!advisory && !error && <p>Preparing bulletin…</p>}
      {advisory && (
        <article>
          <p className="warn">{advisory.disclaimer}</p>
          <h3>{advisory.headline}</h3>
          {([['Intensity', advisory.intensity], ['Track', advisory.track], ['Landfall', advisory.landfall],
            ['Storm surge', advisory.storm_surge], ['Fishermen', advisory.fishermen_warning]] as const).map(([k, v]) => (
            <p key={k}><b>{k}: </b>{v}</p>
          ))}
          <b>Suggested actions</b>
          <ul>{advisory.suggested_actions.map((a) => <li key={a}>{a}</li>)}</ul>
          <b>Threat level (simulated)</b>
          <ul>{advisory.district_threats.map((d) => <li key={d.district}>{d.district}: {d.level}</li>)}</ul>
          <p className="muted">Source: {advisory.source}. {advisory.note}</p>
        </article>
      )}
    </Modal>
  );
}
