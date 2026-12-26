import {
  ArrowBigUp, Check, ChevronDown, Link2, Megaphone, Pause, ScanBarcode, Send, Snowflake, Undo2, Volume2, VolumeX, Wine, Hand, SkipForward, TriangleAlert, Warehouse,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { Bagging } from '../game/modes/bagging';
import type { GoBacks } from '../game/modes/gobacks';
import type { Shopper } from '../game/modes/shopper';
import type { Hud as HudData, HudCommon, UiState } from '../game/ui-store';
import { eng } from './engine-ref';

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;

function Stick() {
  const base = useRef<HTMLDivElement>(null);
  const [k, setK] = useState<{ x: number; y: number } | null>(null);
  const id = useRef<number | null>(null);
  const move = (e: React.PointerEvent) => {
    if (id.current !== e.pointerId || !base.current) return;
    const r = base.current.getBoundingClientRect();
    const R = r.width / 2;
    let x = (e.clientX - r.left - R) / (R * 0.78);
    let y = (e.clientY - r.top - R) / (R * 0.78);
    const n = Math.hypot(x, y);
    if (n > 1) {
      x /= n;
      y /= n;
    }
    setK({ x, y });
    const inp = eng()?.input;
    if (inp) {
      const dz = (v: number) => (Math.abs(v) < 0.12 ? 0 : v);
      inp.joyX = dz(x);
      inp.joyY = -dz(y);
    }
  };
  const end = (e: React.PointerEvent) => {
    if (id.current !== e.pointerId) return;
    id.current = null;
    setK(null);
    const inp = eng()?.input;
    if (inp) inp.joyX = inp.joyY = 0;
  };
  return (
    <div
      ref={base}
      className={`stick ${k ? 'stick-on' : ''}`}
      role="application"
      aria-label="Movement thumbstick"
      onPointerDown={(e) => {
        if (id.current !== null) return;
        id.current = e.pointerId;
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          /* synthetic pointer */
        }
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    >
      <i style={{ transform: `translate(${(k?.x ?? 0) * 34}px, ${(k?.y ?? 0) * 34}px)` }} />
    </div>
  );
}

const ACTION_ICON: Record<string, typeof Hand> = { Scan: ScanBarcode, Grab: Hand, Return: Undo2, Dock: Warehouse, Hitch: Link2, Honk: Megaphone, Next: SkipForward };

function Compass({ c }: { c: HudCommon }) {
  if (!c.target || c.bearing === null) return null;
  const here = c.dist < 1.7;
  return (
    <div className="compass">
      <span className="compass-arrow" style={here ? undefined : { transform: `rotate(${c.bearing}rad)` }}>
        {here ? <Check size={20} strokeWidth={3} aria-hidden /> : <ArrowBigUp size={22} fill="currentColor" aria-hidden />}
      </span>
      <b>{c.target}</b>
      <span className="mono">{here ? 'here' : `${Math.round(c.dist)}m`}</span>
    </div>
  );
}

function Scanner({ h }: { h: Extract<HudData, { kind: 'shopper' }> }) {
  const [open, setOpen] = useState(false);
  const cur = h.rows.find((r) => r.active);
  return (
    <aside className={`scanner ${open ? 'scanner-open' : ''}`} aria-label="Pickup order">
      <button type="button" className="scanner-top" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>
          <b>{h.customer}</b>
          <em className="scanner-now">{cur ? `Aisle ${cur.aisle} · ${cur.name}` : 'Go to Pickup Staging'}</em>
        </span>
        <span className="mono scanner-n">
          {h.done}/{h.total}
        </span>
        <ChevronDown size={18} className="scanner-chev" aria-hidden />
      </button>
      <div className="bar">
        <i style={{ width: `${(h.done / h.total) * 100}%` }} />
      </div>
      <ul>
        {h.rows.map((r) => {
          const done = r.got >= r.qty;
          return (
            <li key={r.id}>
              <button type="button" disabled={done} className={`${done ? 'done' : ''} ${r.active ? 'active' : ''}`} onClick={() => (eng()?.mode as Shopper | null)?.route(r.id)}>
                <span className="aisle mono">{r.aisle}</span>
                <span className="row-txt">
                  <b>{r.sub ?? r.name}</b>
                  <small>{r.sub ? `Swapped for ${r.name}` : `${r.dept} · ${r.size}`}</small>
                </span>
                {r.cold && <Snowflake size={15} className="ic-cold" aria-label="Cold" />}
                {r.fragile && <Wine size={15} className="ic-frag" aria-label="Fragile" />}
                <span className="qty mono">{done ? <Check size={17} aria-label="Done" /> : `${r.got}/${r.qty}`}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="scanner-foot mono" aria-hidden>
        SCAN READY
      </div>
    </aside>
  );
}

function Melt({ v, frozen }: { v: number; frozen: boolean }) {
  return (
    <span className={`melt ${v < 0.35 ? 'melt-low' : ''}`} role="meter" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100} aria-label={frozen ? 'Frozen' : 'Chilled'}>
      <i style={{ width: `${v * 100}%` }} />
    </span>
  );
}

function Held({ h }: { h: Extract<HudData, { kind: 'gobacks' }> }) {
  const m = () => eng()?.mode as GoBacks | null;
  return (
    <>
      {h.atBin && h.held.length < 4 && h.bin.length > 0 && (
        <div className="bin" aria-label="Go-backs bin">
          <p>
            Pick what to carry <span className="mono">{h.left} left</span>
          </p>
          <div className="bin-list">
            {h.bin.map((b) => (
              <button type="button" key={b.uid} onClick={() => m()?.grab(b.uid)} style={{ '--c': b.color } as React.CSSProperties}>
                <span className="aisle mono">{b.aisle}</span>
                <b>{b.name}</b>
                {b.melt !== null && <Melt v={b.melt} frozen={b.frozen} />}
              </button>
            ))}
          </div>
        </div>
      )}
      <div className="held" aria-label="Items in hand">
        {[0, 1, 2, 3].map((i) => {
          const r = h.held[i];
          if (!r) return <span key={`empty-${i}`} className="held-empty" />;
          return (
            <button type="button" key={r.uid} className={i === h.sel ? 'sel' : ''} onClick={() => m()?.selectHeld(r.uid)} style={{ '--c': r.color } as React.CSSProperties}>
              <span className="aisle mono">{r.aisle}</span>
              <b>{r.name}</b>
              {r.melt !== null ? <Melt v={r.melt} frozen={r.frozen} /> : <small>{r.dept}</small>}
            </button>
          );
        })}
      </div>
    </>
  );
}

function CartsHud({ h }: { h: Extract<HudData, { kind: 'carts' }> }) {
  return (
    <div className="train">
      <div className="train-big">
        <b>×{h.mult.toFixed(2)}</b>
        <span>
          {h.chain}/{h.max} carts
        </span>
      </div>
      <div className="train-pips" aria-hidden>
        {Array.from({ length: h.max }, (_, i) => (
          <i key={i} className={i < h.chain ? 'on' : ''} />
        ))}
      </div>
      <div className="train-row">
        <span>Banked</span>
        <b className="mono">{h.banked}</b>
      </div>
      <div className="train-row">
        <span>Safety</span>
        <b className={`mono ${h.safety < 50 ? 'low' : ''}`}>{h.safety}%</b>
      </div>
    </div>
  );
}

function Bags({ h }: { h: Extract<HudData, { kind: 'bagging' }> }) {
  const m = () => eng()?.mode as Bagging | null;
  return (
    <>
      <div className="cust">
        <div className="cust-top">
          <b>{h.face}</b>
          <span className="mono">
            {h.customer}/{h.customers}
          </span>
        </div>
        <div className={`bar ${h.patience < 40 ? 'bar-low' : ''}`} aria-label="Patience">
          <i style={{ width: `${h.patience}%` }} />
        </div>
        <div className="cust-row">
          <span>{h.toGo} items to bag</span>
          <span className="mono">${h.tips.toFixed(2)} tips</span>
        </div>
      </div>
      <div className="bag-dock">
        <div className="next-item">
          {h.item ? (
            <>
              <b>{h.item.name}</b>
              <span className="tags">
                {h.item.tags.map((t) => (
                  <i key={t} className={`tag tag-${t.toLowerCase()}`}>
                    {t}
                  </i>
                ))}
                <i className="tag mono">{h.item.weight} lb</i>
              </span>
            </>
          ) : (
            <b className="dim">Belt is clear</b>
          )}
        </div>
        <div className="bags">
          {h.bags.map((b, i) => (
            <div key={i} className={`bag ${b.chem ? 'bag-chem' : b.cold && b.cold === b.count ? 'bag-cold' : ''} ${b.crushed ? 'bag-bad' : ''}`} data-bag={i}>
              <button type="button" className="bag-put" onClick={() => m()?.place(i)} aria-label={`Put item in bag ${i + 1}`}>
                <span className="bag-n mono">{i + 1}</span>
                <span className="bag-ics">
                  {b.chem && <TriangleAlert size={15} aria-label="Chemicals" />}
                  {b.cold > 0 && <Snowflake size={15} aria-label="Cold" />}
                  {b.fragile && <Wine size={15} aria-label="Fragile" />}
                </span>
                <span className="bag-dots">
                  {Array.from({ length: b.max }, (_, k) => (
                    <i key={k} style={{ background: b.items[k]?.color }} />
                  ))}
                </span>
                <span className={`bar ${b.weight > b.cap * 0.8 ? 'bar-low' : ''}`}>
                  <i style={{ width: `${Math.min(100, (b.weight / b.cap) * 100)}%` }} />
                </span>
                <small className="mono">
                  {b.weight}/{b.cap} lb
                </small>
              </button>
              <button type="button" className="bag-send" disabled={!b.count} onClick={() => m()?.send(i)} aria-label={`Send bag ${i + 1}`}>
                <Send size={15} aria-hidden /> Send
              </button>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}

export function Hud({ s }: { s: UiState }) {
  const { hud: h, common: c } = s;
  if (!h || !c) return null;
  const Icon = ACTION_ICON[c.action] ?? Hand;
  const bagging = h.kind === 'bagging';
  return (
    <div className={`hud hud-${h.kind}`} data-testid="hud">
      <div className="hud-top">
        <div className="hud-score">
          <b className="mono" aria-label="Score">{c.score.toLocaleString()}</b>
          {c.combo > 1 && <span key={c.combo} className="combo">×{c.combo}</span>}
        </div>
        <div className={`hud-time mono ${c.time < 15 ? 'hud-time-low' : ''}`} role="timer">
          {clock(c.time)}
          <i style={{ transform: `scaleX(${c.time / c.timeMax})` }} />
        </div>
        <div className="hud-btns">
          <button type="button" className="icon-btn" onClick={() => eng()?.toggleMute()} aria-label={s.save.muted ? 'Unmute sound' : 'Mute sound'}>
            {s.save.muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>
          <button type="button" className="icon-btn" onClick={() => eng()?.setPaused(true)} aria-label="Pause">
            <Pause size={20} />
          </button>
        </div>
      </div>

      <Compass c={c} />
      {h.kind === 'shopper' && <Scanner h={h} />}
      {h.kind === 'gobacks' && <Held h={h} />}
      {h.kind === 'carts' && <CartsHud h={h} />}
      {bagging && <Bags h={h} />}

      {!bagging && <Stick />}
      {!bagging && (h.kind === 'shopper' || h.kind === 'gobacks') && <span className={`reticle ${c.prompt ? 'reticle-on' : ''}`} aria-hidden />}
      {!bagging && (
        <div className="act">
          {c.prompt && <span className="act-hint">{c.prompt}</span>}
          <button type="button" className={`act-btn ${c.prompt || c.action === 'Dock' ? 'act-hot' : ''}`} data-testid="action" onPointerDown={(e) => { e.preventDefault(); if (eng()?.playing) eng()?.mode?.action(); }} onKeyDown={(e) => { if (e.key === 'Enter' && eng()?.playing) eng()?.mode?.action(); }}>
            <Icon size={30} aria-hidden />
            {c.action}
            <kbd>E</kbd>
          </button>
        </div>
      )}

      {s.floats.map((f) => (
        <span key={f.id} className={`float float-${f.tone}`} style={{ left: `${f.x}%`, top: `${f.y}%` }}>
          {f.text}
        </span>
      ))}
      {s.toast && (
        <div key={s.toast.id} className={`toast toast-${s.toast.tone}`} role="status">
          {s.toast.text}
        </div>
      )}
    </div>
  );
}
