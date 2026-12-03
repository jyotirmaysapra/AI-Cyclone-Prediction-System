/** Display colour maps. Colour never feeds back into the classifier. */
import type { ChannelName, Matrix, SatelliteMatrices } from '../types';

export type Scheme = 'bd_curve' | 'thermal_rainbow' | 'grayscale' | 'microwave_rain' | 'wind_speed';
export type RGB = [number, number, number];

export const SCHEMES: Scheme[] = ['bd_curve', 'thermal_rainbow', 'grayscale', 'microwave_rain', 'wind_speed'];

/** Fixed physical ranges, so different cases are directly comparable. */
export const CHANNELS: Record<ChannelName, { label: string; unit: string; range: [number, number]; scheme: Scheme }> = {
  ir: { label: 'Infrared', unit: 'K', range: [190, 295], scheme: 'thermal_rainbow' },
  microwave: { label: 'Microwave', unit: 'K (proxy)', range: [180, 285], scheme: 'microwave_rain' },
  wind: { label: 'Surface wind', unit: 'kt', range: [0, 135], scheme: 'wind_speed' },
  water_vapor: { label: 'Water vapor', unit: 'proxy', range: [190, 290], scheme: 'grayscale' },
};

const STOPS: Record<Scheme, [number, RGB][]> = {
  bd_curve: [[0, [255, 255, 255]], [0.2, [40, 40, 40]], [0.35, [235, 235, 235]], [0.5, [60, 60, 60]], [0.7, [190, 190, 190]], [1, [20, 20, 20]]],
  thermal_rainbow: [[0, [255, 255, 255]], [0.15, [190, 40, 190]], [0.35, [220, 40, 40]], [0.5, [250, 170, 30]], [0.65, [230, 230, 60]], [0.8, [40, 170, 150]], [1, [20, 35, 80]]],
  grayscale: [[0, [255, 255, 255]], [1, [10, 10, 10]]],
  microwave_rain: [[0, [150, 20, 40]], [0.3, [240, 110, 30]], [0.5, [240, 220, 70]], [0.7, [60, 180, 110]], [1, [15, 40, 90]]],
  wind_speed: [[0, [12, 25, 60]], [0.2, [30, 110, 170]], [0.4, [40, 190, 140]], [0.55, [230, 220, 70]], [0.7, [240, 120, 40]], [0.85, [210, 40, 50]], [1, [250, 200, 240]]],
};

export function colorFor(value: number, [lo, hi]: [number, number], scheme: Scheme): RGB {
  const t = Math.min(1, Math.max(0, (value - lo) / (hi - lo)));
  const s = STOPS[scheme];
  let i = 1;
  while (i < s.length - 1 && t > s[i][0]) i++;
  const [t0, a] = s[i - 1], [t1, b] = s[i];
  const f = (t - t0) / (t1 - t0);
  return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f)) as RGB;
}

const hex = (c: RGB) => '#' + c.map((v) => (v >> 2 << 2).toString(16).padStart(2, '0')).join('');

/** Browser: PNG data URI via canvas. Server: SVG data URI. */
export function matrixToDataUri(m: Matrix, range: [number, number], scheme: Scheme): string {
  const h = m.length, w = m[0].length;
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        img.data.set([...colorFor(m[y][x], range, scheme), 255], (y * w + x) * 4);
      }
      ctx.putImageData(img, 0, 0);
      return canvas.toDataURL('image/png');
    }
  }
  let rects = '';
  for (let y = 0; y < h; y++) {
    let start = 0, current = hex(colorFor(m[y][0], range, scheme));
    for (let x = 1; x <= w; x++) {
      const c = x < w ? hex(colorFor(m[y][x], range, scheme)) : '';
      if (c !== current) {
        rects += `<rect x="${start}" y="${y}" width="${x - start}" height="1" fill="${current}"/>`;
        start = x; current = c;
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${rects}</svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

export function channelThumbnails(m: SatelliteMatrices): Partial<Record<ChannelName, string>> {
  const out: Partial<Record<ChannelName, string>> = {};
  for (const key of Object.keys(CHANNELS) as ChannelName[]) {
    const data = m[key];
    if (data) out[key] = matrixToDataUri(data, CHANNELS[key].range, CHANNELS[key].scheme);
  }
  return out;
}
