// Reproduces report sections 27-29: `npm run evaluate`
import { runEvaluation } from '../dist/lib/evaluate.mjs';

const r = runEvaluation(100);
console.log('Confusion matrix (rows = generated, columns = predicted)');
r.matrix.forEach((row, i) => console.log(i, row.map((v) => String(v).padStart(4)).join('')));
console.log('\nstage  precision  recall  f1');
for (const c of r.perClass) console.log(`${c.stage}      ${c.precision.toFixed(3)}      ${c.recall.toFixed(3)}   ${c.f1.toFixed(3)}`);
console.log(`\nAccuracy ${(r.accuracy * 100).toFixed(2)}% (${r.correct}/${r.total}), macro F1 ${r.macroF1.toFixed(3)}`);
