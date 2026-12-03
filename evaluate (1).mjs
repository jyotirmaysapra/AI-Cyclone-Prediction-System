// src/ml/engine.ts
var GRID = 64;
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

// src/ml/evaluate.ts
function emptyMatrix() {
  return Array.from({ length: 6 }, () => Array(6).fill(0));
}
function evaluateCase(matrix, stage, i) {
  const rng = createRng(1e4 + 100 * stage + i);
  const wind = Math.round(windSpeedForStage(stage, rng));
  matrix[stage][classifySatelliteSystem(generateSatelliteChannels(stage, wind, rng)).stage]++;
}
function metricsFrom(matrix) {
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const total = sum(matrix.map(sum));
  const correct = sum(matrix.map((row, i) => row[i]));
  const perClass = matrix.map((row, k) => {
    const predicted = sum(matrix.map((r) => r[k]));
    const support = sum(row);
    const precision = predicted ? row[k] / predicted : 0;
    const recall = support ? row[k] / support : 0;
    const f1 = precision + recall ? 2 * precision * recall / (precision + recall) : 0;
    return { stage: k, precision, recall, f1, support };
  });
  let near = 0;
  matrix.forEach((row, i) => row.forEach((v, j) => {
    if (Math.abs(i - j) <= 1) near += v;
  }));
  const mean = (f) => sum(perClass.map(f)) / 6;
  return {
    matrix,
    perClass,
    total,
    correct,
    accuracy: total ? correct / total : 0,
    withinOne: total ? near / total : 0,
    macroPrecision: mean((c) => c.precision),
    macroRecall: mean((c) => c.recall),
    macroF1: mean((c) => c.f1)
  };
}
function runEvaluation(perStage = 100) {
  const matrix = emptyMatrix();
  for (let s = 0; s < 6; s++) for (let i = 0; i < perStage; i++) evaluateCase(matrix, s, i);
  return metricsFrom(matrix);
}
export {
  emptyMatrix,
  evaluateCase,
  metricsFrom,
  runEvaluation
};
