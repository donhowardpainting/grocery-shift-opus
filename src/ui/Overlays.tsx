import { House, Play, RotateCcw } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { PRODUCT } from '../game/catalog';
import { audio } from '../game/audio';
import type { Shopper } from '../game/modes/shopper';
import type { Result, UiState } from '../game/ui-store';
import { eng } from './engine-ref';
import { MODES } from './Hub';
import { Stars } from './Stars';

export function SubCard({ sub }: { sub: NonNullable<UiState['sub']> }) {
  const choose = (i: number) => (eng()?.mode as Shopper | null)?.chooseSub(i);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (n >= 1 && n <= 3) choose(n - 1);
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, []);
  return (
    <div className="scrim">
      <div className="card sub" role="dialog" aria-modal="true" aria-label="Choose a substitute">
        <p className="sub-oos mono">Out of stock</p>
        <h2>{sub.item}</h2>
        <blockquote>
          “{sub.ask}” <cite>{sub.customer}</cite>
        </blockquote>
        <div className="sub-opts">
          {sub.options.map((o, i) => {
            const p = PRODUCT[o.product];
            return (
              <button type="button" key={o.product} className="sub-opt" onClick={() => choose(i)}>
                <span className="swatch" style={{ background: `linear-gradient(135deg, ${p.c1} 55%, ${p.c2} 55%)` }} aria-hidden />
                <span className="sub-txt">
                  <b>
                    {p.brand} {p.name}
                  </b>
                  <span>{o.note}</span>
                </span>
                <span className="mono">${p.price.toFixed(2)}</span>
              </button>
            );
          })}
        </div>
        <p className="sub-hint">The clock is stopped. Match what the customer actually needs.</p>
      </div>
    </div>
  );
}

export function PauseCard({ s }: { s: UiState }) {
  const m = MODES.find((x) => x.id === s.mode);
  return (
    <div className="scrim">
      <div className="card pause" role="dialog" aria-modal="true" aria-label="Paused">
        <h2>On break</h2>
        {m && (
          <ol>
            {m.how.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ol>
        )}
        <div className="row-btns">
          <button type="button" className="btn btn-main" onClick={() => eng()?.setPaused(false)} autoFocus>
            <Play size={18} fill="currentColor" aria-hidden /> Back to work
          </button>
          <button type="button" className="btn" onClick={() => s.mode && eng()?.start(s.mode)}>
            <RotateCcw size={18} aria-hidden /> Restart
          </button>
          <button type="button" className="btn" onClick={() => eng()?.quit()}>
            <House size={18} aria-hidden /> Shift Hub
          </button>
        </div>
      </div>
    </div>
  );
}

export function ResultsCard({ r }: { r: Result }) {
  const btn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    btn.current?.focus({ preventScroll: true });
    const ts = Array.from({ length: r.stars }, (_, i) => setTimeout(() => audio.chime(i * 2 + 3), 900 + i * 220));
    return () => ts.forEach(clearTimeout);
  }, [r]);
  return (
    <div className="scrim">
      <div className="card receipt" role="dialog" aria-modal="true" aria-label="Shift results">
        <p className="mono receipt-shop">Fresh Fields Market</p>
        <h2>{r.title}</h2>
        <Stars n={r.stars} size={46} pop />
        <p className="receipt-score">
          {r.score.toLocaleString()}
          <span>{r.best ? 'New best score' : 'points'}</span>
        </p>
        <dl className="mono">
          {r.rows.map((x) => (
            <div key={x.label} className={x.good ? 'good' : ''}>
              <dt>{x.label}</dt>
              <dd>{x.value}</dd>
            </div>
          ))}
          <div className="receipt-tip">
            <dt>Tips earned</dt>
            <dd>${r.tips.toFixed(2)}</dd>
          </div>
        </dl>
        <div className="row-btns">
          <button ref={btn} type="button" className="btn btn-main" onClick={() => eng()?.start(r.mode)}>
            <RotateCcw size={18} aria-hidden /> Play again
          </button>
          <button type="button" className="btn" onClick={() => eng()?.quit()}>
            <House size={18} aria-hidden /> Shift Hub
          </button>
        </div>
      </div>
    </div>
  );
}
