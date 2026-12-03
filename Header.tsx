import { useEffect, useState } from 'react';

export type ModalName = 'simulator' | 'evaluation' | 'advisory' | 'alerts' | 'download';

const NAV: [ModalName, string][] = [
  ['simulator', 'Simulator'], ['evaluation', 'Evaluation'], ['advisory', 'Advisory'],
  ['alerts', 'Alerts'], ['download', 'Download'],
];

export function Header({ onOpen }: { onOpen: (m: ModalName) => void }) {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return (
    <header className="header">
      <div>
        <h1>CycloSense</h1>
        <span>Cyclone pattern analysis · simulation</span>
      </div>
      <time>{now.toISOString().slice(0, 19).replace('T', ' ')} UTC</time>
      <nav>{NAV.map(([id, label]) => <button key={id} onClick={() => onOpen(id)}>{label}</button>)}</nav>
    </header>
  );
}

export const STAGE_COLORS = ['#7b8a9a', '#3b9ede', '#26b8a6', '#d9b822', '#ee7d2b', '#e0434b'];
