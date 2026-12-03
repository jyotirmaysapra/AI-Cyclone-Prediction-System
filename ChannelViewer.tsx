import { useEffect, useRef, useState } from 'react';
import type { ChannelName, CycloneEvent } from '../types';
import { CHANNELS, SCHEMES, colorFor, type Scheme } from '../ml/colormaps';

export function ChannelViewer({ event }: { event: CycloneEvent }) {
  const [channel, setChannel] = useState<ChannelName>('ir');
  const [scheme, setScheme] = useState<Scheme>(CHANNELS.ir.scheme);
  const [pixel, setPixel] = useState<{ x: number; y: number } | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const meta = CHANNELS[channel];
  const data = event.matrices?.[channel];

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || !data) return;
    const img = ctx.createImageData(64, 64);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      img.data.set([...colorFor(data[y][x], meta.range, scheme), 255], (y * 64 + x) * 4);
    }
    ctx.putImageData(img, 0, 0);
  }, [data, scheme, meta]);

  const legend = Array.from({ length: 11 }, (_, i) => {
    const v = meta.range[0] + ((meta.range[1] - meta.range[0]) * i) / 10;
    return `rgb(${colorFor(v, meta.range, scheme).join(',')}) ${i * 10}%`;
  }).join(',');

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>Channels · 64 × 64</h2>
        <select aria-label="Colour scheme" value={scheme} onChange={(e) => setScheme(e.target.value as Scheme)}>
          {SCHEMES.map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>
      <div className="tabs">
        {(Object.keys(CHANNELS) as ChannelName[]).map((k) => (
          <button key={k} className={k === channel ? 'active' : ''}
            onClick={() => { setChannel(k); setScheme(CHANNELS[k].scheme); }}>{CHANNELS[k].label}</button>
        ))}
      </div>
      <div className="viewer">
        <canvas ref={canvas} width={64} height={64} aria-label={`${meta.label} field`}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            const clamp = (v: number) => Math.max(0, Math.min(63, Math.floor(v * 64)));
            setPixel({ x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) });
          }}
          onPointerLeave={() => setPixel(null)} />
        <div>
          <div className="legend" style={{ background: `linear-gradient(90deg, ${legend})` }} />
          <div className="legend-labels"><span>{meta.range[0]} {meta.unit}</span><span>{meta.range[1]} {meta.unit}</span></div>
          <p className="readout">
            {pixel && data ? `x ${pixel.x}, y ${pixel.y}: ${data[pixel.y][pixel.x].toFixed(2)} ${meta.unit}` : 'Hover the image to inspect a pixel.'}
          </p>
          {event.features && (
            <table className="features">
              <caption>Extracted features</caption>
              <tbody>
                {Object.entries(event.features).map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}
