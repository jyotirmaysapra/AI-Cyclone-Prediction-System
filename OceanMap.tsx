import { useState } from 'react';
import type { CycloneEvent } from '../types';
import { COASTAL_POINTS } from '../ml/engine';
import { STAGE_COLORS } from './Header';

const LON: [number, number] = [60, 100];
const LAT: [number, number] = [2, 30];
const W = 800, H = 560;
const px = (lon: number) => ((lon - LON[0]) / (LON[1] - LON[0])) * W;
const py = (lat: number) => ((LAT[1] - lat) / (LAT[1] - LAT[0])) * H;
const KM_Y = H / (LAT[1] - LAT[0]) / 111; // pixels per km, north-south

// Hand-simplified outlines as [lon, lat]. Schematic only, not survey geometry.
const LAND: [number, number][][] = [
  // South Asia mainland and Myanmar
  [[60, 30], [60, 25.4], [66.5, 25.4], [68.2, 23.7], [70.4, 20.9], [72.6, 21.2], [72.8, 19], [73.9, 15.4], [75, 12.5], [76.3, 9.9], [77.5, 8.1], [78.2, 9], [79.8, 10.3], [80.3, 13.1], [80.2, 15.3], [82.3, 16.7], [83.3, 17.7], [85.8, 19.8], [86.7, 20.4], [87.2, 21.6], [89, 21.7], [90.5, 22], [91.8, 22.3], [92, 21.4], [92.9, 20.1], [94.3, 18], [94.2, 16], [95.4, 15.7], [97, 17], [97.8, 15], [98.6, 12], [98.4, 8], [100, 6.5], [100, 30]],
  // Sri Lanka
  [[79.9, 9.8], [81.2, 8.6], [81.9, 7.2], [80.6, 5.9], [79.9, 6.8]],
];

export function OceanMap({ events, selected, onSelect }: {
  events: CycloneEvent[]; selected: CycloneEvent; onSelect: (id: string) => void;
}) {
  const [layers, setLayers] = useState({ Track: true, Cone: true, 'Coastal alerts': true, Grid: true });
  const [hover, setHover] = useState('');
  const path = [{ lat: selected.lat, lon: selected.lon, hours: 0 }, ...selected.forecast];
  const alerting = new Set(
    selected.stage >= 3 && selected.nearest_coast.distance_km < 900 ? [selected.nearest_coast.name] : []);

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Regional map (schematic)</h2>
        <div className="toggles">
          {(Object.keys(layers) as (keyof typeof layers)[]).map((k) => (
            <label key={k}>
              <input type="checkbox" checked={layers[k]} onChange={() => setLayers({ ...layers, [k]: !layers[k] })} /> {k}
            </label>
          ))}
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="map" role="img" aria-label="Schematic map of the north Indian Ocean">
        <rect width={W} height={H} className="sea" />
        {LAND.map((poly, i) => (
          <polygon key={i} className="land" points={poly.map(([lo, la]) => `${px(lo)},${py(la)}`).join(' ')} />
        ))}
        {layers.Grid && [65, 70, 75, 80, 85, 90, 95].map((v) => (
          <g key={v}><line className="grid" x1={px(v)} x2={px(v)} y1={0} y2={H} /><text x={px(v) + 3} y={H - 6}>{v}°E</text></g>
        ))}
        {layers.Grid && [5, 10, 15, 20, 25].map((v) => (
          <g key={v}><line className="grid" y1={py(v)} y2={py(v)} x1={0} x2={W} /><text x={4} y={py(v) - 3}>{v}°N</text></g>
        ))}
        <text className="basin" x={px(63)} y={py(12)}>ARABIAN SEA</text>
        <text className="basin" x={px(85)} y={py(11.5)}>BAY OF BENGAL</text>
        {layers['Coastal alerts'] && COASTAL_POINTS.map((p) => (
          <circle key={p.name} cx={px(p.lon)} cy={py(p.lat)} r={alerting.has(p.name) ? 8 : 3}
            className={alerting.has(p.name) ? 'coast alerting' : 'coast'}
            onMouseEnter={() => setHover(`${p.name}${alerting.has(p.name) ? ' · simulated alert' : ''}`)}
            onMouseLeave={() => setHover('')} />
        ))}
        {layers.Cone && selected.forecast.map((f) => (
          <ellipse key={f.hours} className="cone" cx={px(f.lon)} cy={py(f.lat)}
            rx={f.uncertainty_km * KM_Y} ry={f.uncertainty_km * KM_Y} />
        ))}
        {layers.Track && <polyline className="track" points={path.map((p) => `${px(p.lon)},${py(p.lat)}`).join(' ')} />}
        {layers.Track && selected.forecast.map((f) => (
          <g key={f.hours} onMouseEnter={() => setHover(`+${f.hours} h · ${f.lat}°N ${f.lon}°E · ${f.wind_kt} kt`)}
            onMouseLeave={() => setHover('')}>
            <circle cx={px(f.lon)} cy={py(f.lat)} r={6} fill={STAGE_COLORS[f.stage]} stroke="#fff" />
            <text x={px(f.lon) + 9} y={py(f.lat) + 4}>+{f.hours}h</text>
          </g>
        ))}
        {events.map((e) => (
          <g key={e.id} className="storm" onClick={() => onSelect(e.id)}
            onMouseEnter={() => setHover(`${e.name} · ${e.stage_name} · ${e.wind_kt} kt`)} onMouseLeave={() => setHover('')}>
            <circle cx={px(e.lon)} cy={py(e.lat)} r={e.id === selected.id ? 11 : 7} fill={STAGE_COLORS[e.stage]} stroke="#fff" strokeWidth={e.id === selected.id ? 3 : 1} />
            <text x={px(e.lon) + 13} y={py(e.lat) + 15}>{e.name}</text>
          </g>
        ))}
      </svg>
      <p className="muted" aria-live="polite">
        {hover || 'Hover a marker for details. Circles are prescribed display radii, not hazard areas. Forecast points can fall outside the map.'}
      </p>
    </section>
  );
}
