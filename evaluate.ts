/** Report sections 27-29: balanced synthetic evaluation, computed live (never hardcoded). */
import { classifySatelliteSystem, createRng, generateSatelliteChannels, windSpeedForStage } from './engine';

export interface ClassMetrics { stage: number; precision: number; recall: number; f1: number; support: number; }
export interface Evaluation {
  matrix: number[][];
  perClass: ClassMetrics[];
  total: number; correct: number;
  accuracy: number; withinOne: number;
  macroPrecision: number; macroRecall: number; macroF1: number;
}

export function emptyMatrix(): number[][] {
  return Array.from({ length: 6 }, () => Array(6).fill(0));
}

/** Seed protocol: 10000 + 100*stage + i. */
export function evaluateCase(matrix: number[][], stage: number, i: number): void {
  const rng = createRng(10000 + 100 * stage + i);
  const wind = Math.round(windSpeedForStage(stage, rng));
  matrix[stage][classifySatelliteSystem(generateSatelliteChannels(stage, wind, rng)).stage]++;
}

export function metricsFrom(matrix: number[][]): Evaluation {
  const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
  const total = sum(matrix.map(sum));
  const correct = sum(matrix.map((row, i) => row[i]));
  const perClass = matrix.map((row, k) => {
    const predicted = sum(matrix.map((r) => r[k]));
    const support = sum(row);
    const precision = predicted ? row[k] / predicted : 0;
    const recall = support ? row[k] / support : 0;
    const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
    return { stage: k, precision, recall, f1, support };
  });
  let near = 0;
  matrix.forEach((row, i) => row.forEach((v, j) => { if (Math.abs(i - j) <= 1) near += v; }));
  const mean = (f: (c: ClassMetrics) => number) => sum(perClass.map(f)) / 6;
  return {
    matrix, perClass, total, correct,
    accuracy: total ? correct / total : 0,
    withinOne: total ? near / total : 0,
    macroPrecision: mean((c) => c.precision),
    macroRecall: mean((c) => c.recall),
    macroF1: mean((c) => c.f1),
  };
}

export function runEvaluation(perStage = 100): Evaluation {
  const matrix = emptyMatrix();
  for (let s = 0; s < 6; s++) for (let i = 0; i < perStage; i++) evaluateCase(matrix, s, i);
  return metricsFrom(matrix);
}
