import { useEffect, useState } from 'react';
import { emptyMatrix, evaluateCase, metricsFrom, type Evaluation } from '../ml/evaluate';
import { Modal } from './Modal';

const PER_STAGE = 100;

export function EvaluationModal({ onClose }: { onClose: () => void }) {
  const [done, setDone] = useState(0);
  const [result, setResult] = useState<{ ev: Evaluation; ms: number } | null>(null);

  useEffect(() => {
    const matrix = emptyMatrix();
    let n = 0, spent = 0, timer = 0;
    const step = () => {
      const start = performance.now();
      for (let k = 0; k < 20 && n < 6 * PER_STAGE; k++, n++) evaluateCase(matrix, Math.floor(n / PER_STAGE), n % PER_STAGE);
      spent += performance.now() - start;
      setDone(n);
      if (n < 6 * PER_STAGE) timer = window.setTimeout(step);
      else setResult({ ev: metricsFrom(matrix), ms: spent / n });
    };
    timer = window.setTimeout(step);
    return () => clearTimeout(timer);
  }, []);

  const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
  return (
    <Modal title="Evaluation (computed live)" onClose={onClose}>
      {!result ? <p>Running {done} / {6 * PER_STAGE} synthetic cases…</p> : (
        <>
          <div className="cards">
            <div><b>{pct(result.ev.accuracy)}</b>Accuracy ({result.ev.correct}/{result.ev.total})</div>
            <div><b>{result.ev.macroF1.toFixed(3)}</b>Macro F1</div>
            <div><b>{pct(result.ev.withinOne)}</b>Within one stage</div>
            <div><b>{result.ms.toFixed(1)} ms</b>Generate + classify, this device</div>
          </div>
          <h3>Confusion matrix (rows: generated, columns: predicted)</h3>
          <table className="confusion">
            <thead><tr><th />{[0, 1, 2, 3, 4, 5].map((i) => <th key={i}>{i}</th>)}</tr></thead>
            <tbody>
              {result.ev.matrix.map((row, i) => (
                <tr key={i}><th>{i}</th>{row.map((v, j) => (
                  <td key={j} style={{ background: `rgba(56,150,230,${v / PER_STAGE})` }}>{v}</td>
                ))}</tr>
              ))}
            </tbody>
          </table>
          <table>
            <thead><tr><th>Stage</th><th>Precision</th><th>Recall</th><th>F1</th><th>Support</th></tr></thead>
            <tbody>
              {result.ev.perClass.map((c) => (
                <tr key={c.stage}><td>{c.stage}</td><td>{c.precision.toFixed(3)}</td><td>{c.recall.toFixed(3)}</td><td>{c.f1.toFixed(3)}</td><td>{c.support}</td></tr>
              ))}
              <tr><th>Macro</th><th>{result.ev.macroPrecision.toFixed(3)}</th><th>{result.ev.macroRecall.toFixed(3)}</th><th>{result.ev.macroF1.toFixed(3)}</th><th>{result.ev.total}</th></tr>
            </tbody>
          </table>
          <p className="muted">
            Agreement with the generator's own labels only, not real-world accuracy. The hand-set scoring rules tend to
            over-estimate the stage because noise and asymmetry inflate the peak wind.
          </p>
        </>
      )}
    </Modal>
  );
}
