import type { CycloneEvent } from '../types';
import { STAGES } from '../ml/engine';
import { STAGE_COLORS } from './Header';

export function ForecastPanel({ event: e }: { event: CycloneEvent }) {
  const c = e.nearest_coast;
  return (
    <section className="panel forecast">
      <h2>{e.name} <small>simulated</small></h2>
      <p className="stage" style={{ borderColor: STAGE_COLORS[e.stage] }}>
        {e.stage_name}
        <span>Predicted stage {e.stage} · generator label {e.true_stage} {e.stage === e.true_stage ? '✓ match' : '✗ mismatch'}</span>
      </p>
      <dl>
        <div><dt>Wind</dt><dd>{e.wind_kt} kt / {e.wind_kmh} km/h</dd></div>
        <div><dt>Pressure</dt><dd>{e.pressure_hpa} hPa</dd></div>
        <div><dt>Position</dt><dd>{e.lat}°N {e.lon}°E</dd></div>
        <div><dt>Motion</dt><dd>{e.heading}° at {e.speed_kmh} km/h</dd></div>
        <div><dt>T / CI number</dt><dd>{e.t_number} / {e.ci_number}</dd></div>
        <div><dt>Radius of max wind</dt><dd>{e.rmw_km} km</dd></div>
        <div><dt>Eye</dt><dd>{e.has_eye ? 'Yes (generator)' : 'No'}</dd></div>
        <div><dt>Nearest point</dt><dd>{c.name}, {c.distance_km} km{c.eta_hours !== null && ` (~${c.eta_hours} h at 16 km/h)`}</dd></div>
      </dl>
      <h3>Softmax scores <small>not calibrated</small></h3>
      {e.probabilities.map((p, i) => (
        <div className="bar" key={i}>
          <span>{STAGES[i].name}</span>
          <meter min={0} max={1} value={p} aria-label={STAGES[i].name} />
          <b>{(p * 100).toFixed(1)}%</b>
        </div>
      ))}
      <h3>Forecast track</h3>
      <table>
        <thead><tr><th>+h</th><th>Lat</th><th>Lon</th><th>kt</th><th>hPa</th><th>± km</th></tr></thead>
        <tbody>
          {e.forecast.map((f) => (
            <tr key={f.hours} title={f.stage_name}>
              <td>{f.hours}</td><td>{f.lat.toFixed(2)}</td><td>{f.lon.toFixed(2)}</td>
              <td>{f.wind_kt}</td><td>{f.pressure_hpa}</td><td>{f.uncertainty_km}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {e.forecast.filter((f) => f.approach).slice(0, 1).map((f) => (
        <p className="warn" key={f.hours}>+{f.hours} h: {f.approach} (simulation flag)</p>
      ))}
    </section>
  );
}
