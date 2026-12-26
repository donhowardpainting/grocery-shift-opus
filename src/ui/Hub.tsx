import { CircleHelp, Play, Volume2, VolumeX, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { ModeId, UiState } from '../game/ui-store';
import { XrPill } from './App';
import { eng } from './engine-ref';
import { Stars } from './Stars';

export interface ModeInfo {
  id: ModeId;
  name: string;
  short: string;
  blurb: string;
  time: string;
  color: string;
  how: string[];
  keys: string[];
}
export const MODES: ModeInfo[] = [
  {
    id: 'shopper', name: 'In-Store Shopper Rush', short: 'Shopper', time: '3:00', color: '#1fa35b',
    blurb: 'Pick a live pickup order, handle an out-of-stock, stage it on time.',
    how: [
      'Follow the green arrows to each item. The glowing box is the shelf you need.',
      'Scan every item on the list. Quick scans in a row build a combo.',
      'One item will be sold out. Read the customer’s note and choose the best swap.',
      'When the list is done, run the cart to Pickup Staging. Time left is bonus points.',
    ],
    keys: ['Tap a shelf item to scan it directly', 'Tap a list row to route to that item'],
  },
  {
    id: 'carts', name: 'Parking Lot Cart Roundup', short: 'Carts', time: '2:30', color: '#f0a51e',
    blurb: 'Chain stray carts into one long train and weave it through traffic.',
    how: [
      'Drive the cart mule into stray carts. They latch onto your train.',
      'Every extra cart raises the multiplier, and makes you heavier and wider in turns.',
      'Cars brake and honk, but a hit knocks carts loose and costs safety points.',
      'Tow the train into the glowing Cart Bay by the doors to bank it.',
    ],
    keys: ['W/S or stick up/down for throttle', 'A/D or stick left/right to steer'],
  },
  {
    id: 'gobacks', name: 'Go-Backs Dash', short: 'Go-Backs', time: '2:50', color: '#3d8bff',
    blurb: 'Return abandoned groceries before the ice cream melts.',
    how: [
      'Grab up to 4 items from the bin at the Service Desk.',
      'Cold items melt in your hands. Watch the blue bars and drop those off first.',
      'Return each item to its own aisle. The tag shows where it belongs.',
      'A wrong shelf breaks your combo and tells you the right aisle.',
    ],
    keys: ['1–4 or tap a card to choose the item in hand', 'Shift to sprint on desktop'],
  },
  {
    id: 'bagging', name: 'Speed Bagging', short: 'Bagging', time: '2:30', color: '#ff5b3a',
    blurb: 'Heavy low, fragile high, cold together. Never bleach with bread.',
    how: [
      'Tap an item, then tap a bag. Dragging works too.',
      'Heavy items on top of eggs, bread or chips crush them.',
      'Keep cold with cold for a Cold Chain bonus. Chemicals never go in with food.',
      'Send a bag when it’s well filled. Over 14 lb it rips.',
    ],
    keys: ['1–4 drops the marked item into that bag', 'Space marks the next item'],
  },
];

function HowTo({ mode, onClose }: { mode: ModeInfo; onClose: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="scrim" onClick={onClose}>
      <div className="card how" role="dialog" aria-modal="true" aria-label={`How to play ${mode.name}`} onClick={(e) => e.stopPropagation()} style={{ '--c': mode.color } as React.CSSProperties}>
        <button ref={ref} type="button" className="icon-btn how-x" onClick={onClose} aria-label="Close">
          <X size={20} />
        </button>
        <h2>{mode.name}</h2>
        <ol>
          {mode.how.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ol>
        <ul className="how-keys">
          <li>Move: WASD, arrows, or the thumbstick. Drag to look.</li>
          <li>Act: E, Space, click, or the big button</li>
          {mode.keys.map((k) => (
            <li key={k}>{k}</li>
          ))}
          <li>VR: trigger to grab, grip to teleport, sticks to move and turn</li>
        </ul>
        <button type="button" className="btn btn-main" onClick={() => eng()?.start(mode.id)}>
          <Play size={18} fill="currentColor" aria-hidden /> Start shift
        </button>
      </div>
    </div>
  );
}

export function Hub({ s }: { s: UiState }) {
  const [how, setHow] = useState<ModeInfo | null>(null);
  const total = Object.values(s.save.stars).reduce((a, b) => a + b, 0);
  return (
    <main className="hub">
      <header className="hub-top">
        <div className="brand">
          <h1>
            Grocery Shift <span>3D</span>
          </h1>
          <p>Four jobs, one busy supermarket. Pick a shift.</p>
        </div>
        <div className="hub-side">
          <dl className="ledger">
            <div>
              <dt>Earned</dt>
              <dd>${s.save.earnings.toFixed(2)}</dd>
            </div>
            <div>
              <dt>Stars</dt>
              <dd>{total}/12</dd>
            </div>
            <div>
              <dt>Shifts</dt>
              <dd>{s.save.plays}</dd>
            </div>
          </dl>
          <div className="hub-tools">
            <XrPill xr={s.xr} />
            <button type="button" className="icon-btn" onClick={() => eng()?.toggleMute()} aria-label={s.save.muted ? 'Unmute sound' : 'Mute sound'}>
              {s.save.muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
            </button>
          </div>
        </div>
      </header>
      <section className="shifts" aria-label="Shifts">
        {MODES.map((m) => (
          <article key={m.id} className="shift" style={{ '--c': m.color } as React.CSSProperties}>
            <div className="shift-head">
              <h2>{m.name}</h2>
              <button type="button" className="icon-btn shift-q" onClick={() => setHow(m)} aria-label={`How to play ${m.name}`}>
                <CircleHelp size={20} />
              </button>
            </div>
            <p>{m.blurb}</p>
            <div className="shift-stats">
              <Stars n={s.save.stars[m.id]} />
              <span className="mono">{s.save.best[m.id] ? `Best ${s.save.best[m.id].toLocaleString()}` : `${m.time} shift`}</span>
            </div>
            <button type="button" className="btn btn-main" data-mode={m.id} disabled={!s.ready} onClick={() => eng()?.start(m.id)}>
              <Play size={17} fill="currentColor" aria-hidden /> Clock in
            </button>
          </article>
        ))}
      </section>
      <footer className="badge">Built with Claude Opus 5.6 Medium</footer>
      {how && <HowTo mode={how} onClose={() => setHow(null)} />}
    </main>
  );
}
