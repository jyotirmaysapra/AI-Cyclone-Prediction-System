import { useEffect, useState } from 'react';
import type { CycloneEvent } from './types';
import { channelThumbnails } from './ml/colormaps';
import { getInitialDemoEvents } from './ml/engine';
import { Header, type ModalName } from './components/Header';
import { SystemList } from './components/SystemList';
import { OceanMap } from './components/OceanMap';
import { ChannelViewer } from './components/ChannelViewer';
import { ForecastPanel } from './components/ForecastPanel';
import { SimulatorModal } from './components/SimulatorModal';
import { EvaluationModal } from './components/EvaluationModal';
import { AdvisoryModal } from './components/AdvisoryModal';
import { AlertsCenterModal, type Broadcast } from './components/AlertsCenterModal';
import { DownloadModal } from './components/DownloadModal';

async function getJson<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} returned ${res.status}`);
  return res.json();
}

export default function App() {
  const [events, setEvents] = useState<CycloneEvent[]>(getInitialDemoEvents);
  const [selectedId, setSelectedId] = useState(() => events[0].id);
  const [modal, setModal] = useState<ModalName | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<Broadcast[]>([]);
  const selected = events.find((e) => e.id === selectedId) ?? events[0];

  useEffect(() => {
    (async () => {
      try {
        const list = await getJson<CycloneEvent[]>('/api/events');
        const full = await Promise.all(list.map((e) => getJson<CycloneEvent>(`/api/events/${e.id}`)));
        // Re-render thumbnails as PNG in the browser (the server sends SVG).
        const server = full.map((e) => (e.matrices ? { ...e, thumbnails: channelThumbnails(e.matrices) } : e));
        setEvents((prev) => [...server, ...prev.filter((p) => !server.some((s) => s.id === p.id))]);
      } catch (err) {
        setError(`Server not reachable (${(err as Error).message}). Showing locally generated demo events.`);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const insert = (e: CycloneEvent) => {
    setEvents((prev) => [e, ...prev.filter((p) => p.id !== e.id)]);
    setSelectedId(e.id);
    setModal(null);
  };
  const close = () => setModal(null);

  return (
    <div className="app">
      <Header onOpen={setModal} />
      <div className="banner" role="note">
        Educational simulation. All storms, fields and forecasts are synthetic. For real warnings use the India Meteorological Department.
      </div>
      {loading && <div className="status">Loading events from the server…</div>}
      {error && <div className="status error" role="alert">{error}</div>}
      <main className="layout">
        <SystemList events={events} selectedId={selected.id} onSelect={setSelectedId} />
        <div className="center">
          <OceanMap events={events} selected={selected} onSelect={setSelectedId} />
          <ChannelViewer event={selected} />
        </div>
        <ForecastPanel event={selected} />
      </main>
      {modal === 'simulator' && <SimulatorModal onClose={close} onInsert={insert} />}
      {modal === 'evaluation' && <EvaluationModal onClose={close} />}
      {modal === 'advisory' && <AdvisoryModal event={selected} onClose={close} />}
      {modal === 'alerts' && (
        <AlertsCenterModal event={selected} history={history} onSend={(b) => setHistory((h) => [b, ...h])} onClose={close} />
      )}
      {modal === 'download' && <DownloadModal onClose={close} />}
    </div>
  );
}
