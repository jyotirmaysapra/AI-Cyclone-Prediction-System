// server.ts
import { createServer } from "node:http";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

// src/ml/colormaps.ts
var CHANNELS = {
  ir: { label: "Infrared", unit: "K", range: [190, 295], scheme: "thermal_rainbow" },
  microwave: { label: "Microwave", unit: "K (proxy)", range: [180, 285], scheme: "microwave_rain" },
  wind: { label: "Surface wind", unit: "kt", range: [0, 135], scheme: "wind_speed" },
  water_vapor: { label: "Water vapor", unit: "proxy", range: [190, 290], scheme: "grayscale" }
};
var STOPS = {
  bd_curve: [[0, [255, 255, 255]], [0.2, [40, 40, 40]], [0.35, [235, 235, 235]], [0.5, [60, 60, 60]], [0.7, [190, 190, 190]], [1, [20, 20, 20]]],
  thermal_rainbow: [[0, [255, 255, 255]], [0.15, [190, 40, 190]], [0.35, [220, 40, 40]], [0.5, [250, 170, 30]], [0.65, [230, 230, 60]], [0.8, [40, 170, 150]], [1, [20, 35, 80]]],
  grayscale: [[0, [255, 255, 255]], [1, [10, 10, 10]]],
  microwave_rain: [[0, [150, 20, 40]], [0.3, [240, 110, 30]], [0.5, [240, 220, 70]], [0.7, [60, 180, 110]], [1, [15, 40, 90]]],
  wind_speed: [[0, [12, 25, 60]], [0.2, [30, 110, 170]], [0.4, [40, 190, 140]], [0.55, [230, 220, 70]], [0.7, [240, 120, 40]], [0.85, [210, 40, 50]], [1, [250, 200, 240]]]
};
function colorFor(value, [lo, hi], scheme) {
  const t = Math.min(1, Math.max(0, (value - lo) / (hi - lo)));
  const s = STOPS[scheme];
  let i = 1;
  while (i < s.length - 1 && t > s[i][0]) i++;
  const [t0, a] = s[i - 1], [t1, b] = s[i];
  const f = (t - t0) / (t1 - t0);
  return [0, 1, 2].map((k) => Math.round(a[k] + (b[k] - a[k]) * f));
}
var hex = (c) => "#" + c.map((v) => (v >> 2 << 2).toString(16).padStart(2, "0")).join("");
function matrixToDataUri(m, range, scheme) {
  const h = m.length, w = m[0].length;
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        img.data.set([...colorFor(m[y][x], range, scheme), 255], (y * w + x) * 4);
      }
      ctx.putImageData(img, 0, 0);
      return canvas.toDataURL("image/png");
    }
  }
  let rects = "";
  for (let y = 0; y < h; y++) {
    let start = 0, current = hex(colorFor(m[y][0], range, scheme));
    for (let x = 1; x <= w; x++) {
      const c = x < w ? hex(colorFor(m[y][x], range, scheme)) : "";
      if (c !== current) {
        rects += `<rect x="${start}" y="${y}" width="${x - start}" height="1" fill="${current}"/>`;
        start = x;
        current = c;
      }
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${rects}</svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
function channelThumbnails(m) {
  const out = {};
  for (const key of Object.keys(CHANNELS)) {
    const data = m[key];
    if (data) out[key] = matrixToDataUri(data, CHANNELS[key].range, CHANNELS[key].scheme);
  }
  return out;
}

// src/ml/engine.ts
var GRID = 64;
var HORIZONS = [24, 48, 72];
var STAGES = [
  { code: 0, name: "No System", nominal: "0-16", band: [8, 16] },
  { code: 1, name: "Depression", nominal: "17-27", band: [18, 27] },
  { code: 2, name: "Deep Depression", nominal: "28-33", band: [28, 33] },
  { code: 3, name: "Cyclonic Storm", nominal: "34-47", band: [35, 47] },
  { code: 4, name: "Severe Cyclonic Storm", nominal: "48-63", band: [49, 63] },
  { code: 5, name: "Very Severe Cyclonic Storm", nominal: "64-115", band: [65, 110] }
];
var clip = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
var round = (v, d = 0) => {
  const f = 10 ** d;
  return Math.round(v * f) / f;
};
var rad = (deg) => deg * Math.PI / 180;
function createRng(seed) {
  let state = seed >>> 0;
  const next = () => {
    state = state + 1831565813 >>> 0;
    let t = state;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
  const uniform = (lo, hi) => lo + (hi - lo) * next();
  const normal = (mean = 0, sd = 1) => {
    const u = Math.max(next(), 1e-12);
    const v = next();
    return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  const integers = (lo, hi) => lo + Math.floor(next() * (hi - lo));
  return { next, uniform, normal, integers };
}
function windSpeedForStage(stage, rng) {
  const [lo, hi] = STAGES[stage].band;
  return rng.uniform(lo, hi);
}
function stageForWind(w) {
  if (w >= 64) return 5;
  if (w >= 48) return 4;
  if (w >= 34) return 3;
  if (w >= 28) return 2;
  if (w >= 17) return 1;
  return 0;
}
var pressureForWind = (w) => Math.round(1012 - 0.5 * (w / 10) ** 2.05);
var knotsToKmh = (w) => Math.round(w * 1.852);
var grid = (f) => Array.from({ length: GRID }, (_, y) => Array.from({ length: GRID }, (_2, x) => f(y, x)));
function generateSatelliteChannels(stage, windKt, rng, forceEye = false) {
  const c = GRID / 2;
  const polar = (y, x) => ({
    r: Math.hypot(x - c, y - c),
    theta: Math.atan2(y - c, x - c)
  });
  const eye = forceEye || stage >= 5;
  const intensity = clip(windKt / 100, 0.12, 1.1);
  const blobs = Array.from({ length: 4 }, () => ({
    x: rng.uniform(14, 50),
    y: rng.uniform(14, 50),
    s: rng.uniform(4, 8),
    a: rng.uniform(18, 42)
  }));
  const ir = grid((y, x) => {
    const { r, theta } = polar(y, x);
    let v = 282 - 30 * rng.next();
    if (stage === 0) {
      for (const b of blobs) {
        v -= b.a * Math.exp(-((x - b.x) ** 2 + (y - b.y) ** 2) / (2 * b.s ** 2));
      }
    } else {
      const spiral = 0.5 + 0.5 * Math.cos(3 * theta - 0.35 * r);
      const shield = Math.exp(-r / 20);
      v -= spiral * shield * (12 + 34 * intensity);
      if (eye) v += 38 * Math.exp(-(r ** 2) / (2 * 2.6 ** 2));
    }
    return round(clip(v + rng.normal(0, 2), 190, 295), 2);
  });
  const microwave = grid((y, x) => {
    const { r, theta } = polar(y, x);
    const band = stage >= 2 ? 6 * Math.sin(2 * theta - 0.45 * r) : 0;
    return round(clip(260 - 0.85 * (282 - ir[y][x]) + band + rng.normal(0, 2), 180, 285), 2);
  });
  const rmax = 10.5 - 0.9 * stage;
  const wind = grid((y, x) => {
    const { r, theta } = polar(y, x);
    if (stage === 0) return round(Math.max(0, windKt * 0.9 + rng.uniform(-5, 5) + rng.normal(0, 1)), 2);
    const profile = r <= rmax ? windKt * (r / rmax) : windKt * (rmax / r) ** 0.62;
    const asymmetry = 1 + 0.18 * Math.cos(theta - Math.PI / 4);
    return round(Math.max(0, profile * asymmetry + rng.normal(0, 1.2)), 2);
  });
  const water_vapor = grid((y, x) => {
    const { r } = polar(y, x);
    return round(0.92 * ir[y][x] + 15 + 3 * Math.sin(r / 6) + rng.normal(0, 1.5), 2);
  });
  return { ir, microwave, wind, water_vapor };
}
function extractFeatures(m) {
  const { ir, microwave, wind } = m;
  const n = ir.length;
  const stats = (a) => {
    let sum = 0, min = Infinity, max = -Infinity, count = 0;
    for (const row of a) for (const v of row) {
      sum += v;
      count++;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    return { mean: sum / count, min, max };
  };
  const irS = stats(ir), mwS = stats(microwave), wS = stats(wind);
  let center = 0;
  for (let y = 24; y < 40; y++) for (let x = 24; x < 40; x++) center += wind[y][x];
  let diff = 0, grad = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    diff += Math.abs(ir[y][x] - ir[n - 1 - y][n - 1 - x]);
    if (y > 0 && y < n - 1 && x > 0 && x < n - 1) {
      grad += Math.hypot(ir[y][x + 1] - ir[y][x - 1], ir[y + 1][x] - ir[y - 1][x]);
    }
  }
  const c = n / 2, maxR = Math.hypot(c, c);
  const sums = Array(8).fill(0), counts = Array(8).fill(0);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const bin = Math.min(7, Math.floor(Math.hypot(x - c, y - c) / maxR * 8));
    sums[bin] += ir[y][x];
    counts[bin]++;
  }
  return {
    ir_mean: round(irS.mean, 1),
    ir_min: round(irS.min, 1),
    ir_max: round(irS.max, 1),
    mw_mean: round(mwS.mean, 1),
    wind_max: round(wS.max, 1),
    wind_mean: round(wS.mean, 1),
    wind_center_mean: round(center / 256, 1),
    symmetry_score: round(Math.max(0, 1 - diff / (n * n) / 45), 3),
    gradient_energy: round(grad / ((n - 2) * (n - 2)), 1),
    center_edge_contrast: round(sums[0] / counts[0] - sums[7] / counts[7], 1)
  };
}
function stageScores(f) {
  const W = f.wind_max, S = f.symmetry_score, G = f.gradient_energy, C = f.center_edge_contrast;
  return [
    1.8 * (20 - W) + 20 * (0.45 - S),
    15 - 1.5 * Math.abs(W - 22) + 10 * (S - 0.4),
    18 - 1.6 * Math.abs(W - 30.5) + 12 * (S - 0.55),
    20 - 1.2 * Math.abs(W - 41) + 15 * (S - 0.65) + 0.5 * G,
    22 - 1.1 * Math.abs(W - 55) + 18 * (S - 0.75) + 0.8 * G,
    1.5 * (W - 58) + 22 * (S - 0.78) + 1.2 * G + 1.5 * Math.max(0, C - 5)
  ].map((s) => Math.max(0, s));
}
function softmax(scores, temperature = 4.5) {
  const top = Math.max(...scores);
  const e = scores.map((s) => Math.exp((s - top) / temperature));
  const sum = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / sum);
}
function tNumberForWind(w) {
  let t;
  if (w < 25) t = 1 + Math.max(0, w - 15) / 20;
  else if (w < 35) t = 1.5 + (w - 25) / 10;
  else if (w < 65) t = 2.5 + (w - 35) / 20;
  else t = 4 + (w - 65) / 25;
  return round(clip(t, 1, 8), 1);
}
function classifySatelliteSystem(m) {
  const features = extractFeatures(m);
  const raw = stageScores(features);
  const probs = softmax(raw);
  let stage = 0;
  probs.forEach((p, i) => {
    if (p > probs[stage]) stage = i;
  });
  return {
    stage,
    stage_name: STAGES[stage].name,
    confidence: round(probs[stage], 3),
    probabilities: probs.map((p) => round(p, 3)),
    raw_scores: raw.map((s) => round(s, 2)),
    features,
    t_number: tNumberForWind(features.wind_max)
  };
}
function approachLabel(lat, lon) {
  if (lat >= 21 && lon >= 86.5 && lon <= 93) return "Approaching West Bengal / Bangladesh coast";
  if (lat >= 18 && lon >= 82 && lon < 86.5) return "Approaching Odisha / north Andhra coast";
  if (lat >= 10 && lat < 18 && lon >= 78 && lon <= 82) return "Approaching Tamil Nadu / Andhra coast";
  if (lat >= 17 && lon >= 68 && lon <= 73.5) return "Approaching Gujarat / Maharashtra coast";
  if (lat >= 16 && lon >= 93 && lon <= 95) return "Approaching Myanmar coast";
  return null;
}
function forecastTrajectory(lat, lon, windKt, stage, heading, speedKmh) {
  const trend = stage < 4 ? 0.35 : -0.28;
  return HORIZONS.map((hours) => {
    const distance = speedKmh * hours;
    const h = rad(heading + 8 * hours / 72);
    const pLat = lat + distance * Math.cos(h) / 111;
    const pLon = lon + distance * Math.sin(h) / (111 * Math.cos(rad(lat)));
    const wind = clip(Math.round(windKt + trend * hours), 12, 135);
    const s = stageForWind(wind);
    return {
      hours,
      lat: round(pLat, 3),
      lon: round(pLon, 3),
      wind_kt: wind,
      wind_kmh: knotsToKmh(wind),
      pressure_hpa: pressureForWind(wind),
      stage: s,
      stage_name: STAGES[s].name,
      uncertainty_km: Math.round(55 + 135 * hours / 72),
      approach: approachLabel(pLat, pLon)
    };
  });
}
var COASTAL_POINTS = [
  { name: "Puri", lat: 19.81, lon: 85.83 },
  { name: "Paradip", lat: 20.32, lon: 86.61 },
  { name: "Visakhapatnam", lat: 17.69, lon: 83.22 },
  { name: "Chennai", lat: 13.08, lon: 80.27 },
  { name: "Digha / Sagar Island", lat: 21.63, lon: 87.8 },
  { name: "Khepupara", lat: 21.98, lon: 90.22 },
  { name: "Cox's Bazar", lat: 21.44, lon: 91.97 },
  { name: "Veraval", lat: 20.91, lon: 70.36 },
  { name: "Mumbai", lat: 18.96, lon: 72.82 },
  { name: "Sittwe", lat: 20.15, lon: 92.9 }
];
function nearestCoast(lat, lon) {
  let best = { name: "", d: Infinity };
  for (const p of COASTAL_POINTS) {
    const dy = (p.lat - lat) * 111;
    const dx = (p.lon - lon) * 111 * Math.cos(rad((p.lat + lat) / 2));
    const d = Math.hypot(dx, dy);
    if (d < best.d) best = { name: p.name, d };
  }
  const distance_km = Math.round(best.d);
  return { name: best.name, distance_km, eta_hours: distance_km === 0 ? null : round(distance_km / 16, 1) };
}
function generateCycloneEvent(p, timestamp = (/* @__PURE__ */ new Date()).toISOString()) {
  const rng = createRng(p.seed);
  const wind = Math.round(windSpeedForStage(p.stage, rng));
  const matrices = generateSatelliteChannels(p.stage, wind, rng, p.forceEye);
  const c = classifySatelliteSystem(matrices);
  const lat = p.lat ?? round(rng.uniform(9, 18), 2);
  const lon = p.lon ?? round(rng.uniform(83, 91), 2);
  const heading = p.heading ?? Math.round(rng.uniform(290, 350));
  const speed = p.speed_kmh ?? Math.round(rng.uniform(10, 20));
  return {
    id: `SIM-${p.seed}-${p.stage}${p.forceEye ? "-E" : ""}`,
    name: p.name?.trim() || `SIM-${p.seed}`,
    basin: lon < 77 ? "Arabian Sea" : "Bay of Bengal",
    seed: p.seed,
    timestamp,
    simulated: true,
    lat,
    lon,
    wind_kt: wind,
    wind_kmh: knotsToKmh(wind),
    pressure_hpa: pressureForWind(wind),
    heading,
    speed_kmh: speed,
    rmw_km: Math.round(Math.max(15, 55 - 35 * wind / 110)),
    true_stage: p.stage,
    stage: c.stage,
    stage_name: c.stage_name,
    confidence: c.confidence,
    probabilities: c.probabilities,
    t_number: c.t_number,
    ci_number: c.t_number,
    has_eye: Boolean(p.forceEye) || p.stage >= 5,
    nearest_coast: nearestCoast(lat, lon),
    // Trend follows the wind-threshold stage, so it always agrees with the displayed wind.
    forecast: forecastTrajectory(lat, lon, wind, stageForWind(wind), heading, speed),
    thumbnails: channelThumbnails(matrices),
    matrices,
    features: c.features
  };
}
function getInitialDemoEvents() {
  const demos = [
    { seed: 20500, stage: 5, name: "Demo Alpha", lat: 14.2, lon: 87.6, heading: 325, speed_kmh: 14 },
    { seed: 20300, stage: 3, name: "Demo Bravo", lat: 15, lon: 88, heading: 330, speed_kmh: 16 },
    { seed: 20400, stage: 4, name: "Demo Charlie", lat: 15.8, lon: 68.4, heading: 20, speed_kmh: 12 },
    { seed: 20100, stage: 1, name: "Demo Delta", lat: 10.4, lon: 84.1, heading: 295, speed_kmh: 11 },
    { seed: 2e4, stage: 0, name: "Demo Echo", lat: 8.6, lon: 66.2, heading: 300, speed_kmh: 10 }
  ];
  return demos.map((d) => generateCycloneEvent(d));
}

// src/server/advisory.ts
var DISCLAIMER = "EDUCATIONAL SIMULATION - synthetic data. Not an official warning and not endorsed by any government or meteorological agency.";
var TEXT_FIELDS = ["headline", "intensity", "track", "landfall", "storm_surge", "fishermen_warning"];
function fallbackAdvisory(e) {
  const last = e.forecast[e.forecast.length - 1];
  const strong = e.stage >= 4, storm = e.stage >= 3;
  const coast = e.nearest_coast;
  return {
    source: "fallback",
    simulated: true,
    disclaimer: DISCLAIMER,
    headline: `[SIMULATION] ${e.name}: ${e.stage_name} in the ${e.basin}`,
    intensity: `Simulated wind ${e.wind_kt} kt (${e.wind_kmh} km/h), estimated central pressure ${e.pressure_hpa} hPa. Rule-based stage ${e.stage}, score ${(e.confidence * 100).toFixed(1)}% (not a calibrated probability).`,
    track: `Centre near ${e.lat}N ${e.lon}E, heading ${e.heading} deg at ${e.speed_kmh} km/h. 72 h estimate: ${last.lat}N ${last.lon}E with a ${last.uncertainty_km} km display radius.`,
    landfall: `Nearest reference point: ${coast.name}, ${coast.distance_km} km. This is a proximity indicator, not a landfall prediction.`,
    storm_surge: strong ? "Scenario: elevated surge risk for low-lying coasts. No surge model was run." : storm ? "Scenario: minor surge possible. No surge model was run." : "Scenario: no significant surge assumed.",
    fishermen_warning: storm ? "Scenario message: fishermen would be advised not to venture into the affected sea area." : "Scenario message: fishermen would be advised to monitor official bulletins.",
    suggested_actions: [
      "Check official bulletins from the India Meteorological Department (mausam.imd.gov.in) for real conditions.",
      ...storm ? ["Exercise: review evacuation routes and shelter lists.", "Exercise: secure boats and loose objects."] : ["Exercise: continue routine monitoring."]
    ],
    district_threats: threatLevels(e)
  };
}
function threatLevels(e) {
  const near = e.nearest_coast.distance_km;
  const level = e.stage >= 4 && near < 600 ? "High" : e.stage >= 3 && near < 900 ? "Moderate" : "Low";
  return [{ district: `${e.nearest_coast.name} area`, level }];
}
async function buildAdvisory(e, apiKey, model = "gemini-flash-latest") {
  const base = fallbackAdvisory(e);
  if (!apiKey) return { ...base, note: "No GEMINI_API_KEY set: showing the built-in bulletin." };
  try {
    const facts = Object.fromEntries(TEXT_FIELDS.map((k) => [k, base[k]]));
    const prompt = "You write text for an EDUCATIONAL cyclone SIMULATION. Do not claim to be an official agency. Rewrite each JSON string value in clear plain English without adding any number or place that is not already there. Keep the same keys and keep [SIMULATION] in the headline. Return JSON only.\n" + JSON.stringify(facts);
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" }
        }),
        signal: AbortSignal.timeout(2e4)
      }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    const out = JSON.parse(data.candidates[0].content.parts[0].text);
    const text = {};
    for (const k of TEXT_FIELDS) if (typeof out[k] === "string" && out[k].trim()) text[k] = out[k];
    if (!Object.keys(text).length) throw new Error("empty response");
    if (text.headline && !text.headline.includes("[SIMULATION]")) text.headline = `[SIMULATION] ${text.headline}`;
    return { ...base, ...text, source: "gemini", note: "AI-rewritten text; not independently verified." };
  } catch (err) {
    return { ...base, note: `Gemini unavailable (${err.message}): showing the built-in bulletin.` };
  }
}

// src/server/zip.ts
import { deflateRawSync } from "node:zlib";
var TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 4294967295;
  for (const b of buf) c = TABLE[(c ^ b) & 255] ^ c >>> 8;
  return (c ^ 4294967295) >>> 0;
}
function createZip(files) {
  const locals = [], central = [];
  let offset = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, "utf8");
    const body = deflateRawSync(f.data);
    const meta = Buffer.alloc(26);
    meta.writeUInt16LE(20, 0);
    meta.writeUInt16LE(2048, 2);
    meta.writeUInt16LE(8, 4);
    meta.writeUInt32LE(2162688, 6);
    meta.writeUInt32LE(crc32(f.data), 10);
    meta.writeUInt32LE(body.length, 14);
    meta.writeUInt32LE(f.data.length, 18);
    meta.writeUInt16LE(name.length, 22);
    const local = Buffer.concat([Buffer.from([80, 75, 3, 4]), meta, name, body]);
    const head = Buffer.alloc(46);
    head.writeUInt32LE(33639248, 0);
    head.writeUInt16LE(788, 4);
    meta.copy(head, 6);
    const mode = f.name.endsWith(".sh") ? 33261 : 33188;
    head.writeUInt32LE(mode << 16 >>> 0, 38);
    head.writeUInt32LE(offset, 42);
    central.push(Buffer.concat([head, name]));
    locals.push(local);
    offset += local.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(101010256, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, dir, end]);
}

// server.ts
var here = dirname(fileURLToPath(import.meta.url));
var ROOT = existsSync(join(here, "package.json")) ? here : resolve(here, "..");
var PUBLIC = join(ROOT, "dist", "public");
var BODY_LIMIT = 10 * 1024 * 1024;
function loadEnv() {
  const file = join(ROOT, ".env");
  if (!existsSync(file)) return;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
}
var HttpError = class extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
  status;
};
function send(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff" });
  res.end(JSON.stringify(body));
}
async function readJson(req) {
  if (!String(req.headers["content-type"]).startsWith("application/json")) {
    throw new HttpError(415, "Content-Type must be application/json");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new HttpError(413, "Request body exceeds 10 MB");
    chunks.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
  } catch {
    throw new HttpError(400, "Invalid JSON");
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new HttpError(400, "Body must be a JSON object");
  return value;
}
function num(body, key, min, max, integer = false) {
  const v = body[key];
  if (v === void 0 || v === null || v === "") return void 0;
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max || integer && !Number.isInteger(v)) {
    throw new HttpError(400, `"${key}" must be ${integer ? "an integer" : "a number"} from ${min} to ${max}`);
  }
  return v;
}
function parseParams(body) {
  const stage = num(body, "stage", 0, 5, true);
  if (stage === void 0) throw new HttpError(400, '"stage" is required (0-5)');
  return {
    stage,
    seed: num(body, "seed", 0, 4294967295, true) ?? 42,
    name: typeof body.name === "string" ? body.name.slice(0, 40) : void 0,
    lat: num(body, "lat", 0, 30),
    lon: num(body, "lon", 60, 100),
    heading: num(body, "heading", 0, 360),
    speed_kmh: num(body, "speed_kmh", 0, 60),
    forceEye: body.forceEye === true,
    sst_c: num(body, "sst_c", 20, 35),
    shear_kt: num(body, "shear_kt", 0, 60)
  };
}
var summary = ({ matrices, features, thumbnails, ...rest }) => rest;
function sourceFiles(dir = "") {
  const TOP = [
    "src",
    "scripts",
    "tests",
    "dist",
    "server.ts",
    "index.html",
    "package.json",
    "tsconfig.json",
    "README.md",
    ".env.example",
    ".gitignore",
    "start.bat",
    "start.sh"
  ];
  const names = dir ? readdirSync(join(ROOT, dir)) : TOP.filter((n) => existsSync(join(ROOT, n)));
  return names.flatMap((n) => {
    const rel = dir ? `${dir}/${n}` : n;
    return statSync(join(ROOT, rel)).isDirectory() ? sourceFiles(rel) : [{ name: rel, data: readFileSync(join(ROOT, rel)) }];
  });
}
var MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml"
};
function serveStatic(path, res) {
  const file = resolve(PUBLIC, "." + (path === "/" ? "/index.html" : path));
  if (!file.startsWith(PUBLIC + sep) || !existsSync(file) || !statSync(file).isFile()) {
    return send(res, 404, { error: "Not found" });
  }
  res.writeHead(200, { "Content-Type": MIME[extname(file)] ?? "application/octet-stream", "Cache-Control": "no-cache" });
  res.end(readFileSync(file));
}
function createApp() {
  const events = getInitialDemoEvents();
  const find = (id) => {
    const e = events.find((x) => x.id === id);
    if (!e) throw new HttpError(404, `Unknown event id "${id}"`);
    return e;
  };
  return createServer(async (req, res) => {
    try {
      const path = new URL(req.url ?? "/", "http://localhost").pathname;
      const route = `${req.method} ${path}`;
      let m;
      if (route === "GET /api/health") {
        return send(res, 200, { status: "ok", service: "cyclosense", simulated: true, ai: Boolean(process.env.GEMINI_API_KEY) });
      }
      if (route === "GET /api/events") return send(res, 200, events.map(summary));
      if (req.method === "GET" && (m = /^\/api\/events\/([^/]+)(\/forecast)?$/.exec(path))) {
        const e = find(m[1]);
        return send(res, 200, m[2] ? { id: e.id, simulated: true, forecast: e.forecast } : e);
      }
      if (route === "POST /api/classify") {
        const e = generateCycloneEvent(parseParams(await readJson(req)));
        const { thumbnails, ...rest } = e;
        return send(res, 200, {
          true_stage: e.true_stage,
          classification: {
            stage: e.stage,
            stage_name: e.stage_name,
            confidence: e.confidence,
            probabilities: e.probabilities,
            features: e.features,
            t_number: e.t_number
          },
          event: rest
        });
      }
      if (route === "POST /api/gemini/advisory") {
        const body = await readJson(req);
        const e = typeof body.id === "string" && events.some((x) => x.id === body.id) ? find(body.id) : body.params && typeof body.params === "object" ? generateCycloneEvent(parseParams(body.params)) : find(String(body.id));
        return send(res, 200, await buildAdvisory(e, process.env.GEMINI_API_KEY, process.env.GEMINI_MODEL || void 0));
      }
      if (route === "GET /api/download-bundle") {
        const zip = createZip(sourceFiles().map((f) => ({ ...f, name: `cyclosense/${f.name}` })));
        res.writeHead(200, {
          "Content-Type": "application/zip",
          "Content-Disposition": 'attachment; filename="cyclosense.zip"',
          "Content-Length": zip.length
        });
        return res.end(zip);
      }
      if (path.startsWith("/api/")) return send(res, 404, { error: "Unknown API route" });
      if (req.method !== "GET" && req.method !== "HEAD") return send(res, 405, { error: "Method not allowed" });
      return serveStatic(path, res);
    } catch (err) {
      if (err instanceof HttpError) return send(res, err.status, { error: err.message });
      console.error(err);
      return send(res, 500, { error: "Internal server error" });
    }
  });
}
var isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  loadEnv();
  const port = Number(process.env.PORT) || 3e3;
  const host = process.env.HOST || "127.0.0.1";
  const server = createApp();
  server.on("error", (err) => {
    console.error(err.code === "EADDRINUSE" ? `Port ${port} is already in use. Set PORT to another number (for example PORT=3001) and try again.` : err.message);
    process.exit(1);
  });
  server.listen(port, host, () => console.log(`CycloSense (simulation) running at http://localhost:${port}`));
}
export {
  createApp,
  parseParams
};
