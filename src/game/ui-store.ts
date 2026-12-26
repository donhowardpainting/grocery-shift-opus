import { useSyncExternalStore } from 'react';
import type { SubOption } from './catalog';

export type ModeId = 'shopper' | 'carts' | 'gobacks' | 'bagging';

export interface OrderRow {
  id: string;
  name: string;
  size: string;
  dept: string;
  aisle: number;
  qty: number;
  got: number;
  cold: boolean;
  fragile: boolean;
  active: boolean;
  sub?: string;
}
export interface HeldRow {
  uid: number;
  name: string;
  dept: string;
  aisle: number;
  color: string;
  melt: number | null;
  frozen: boolean;
}
export interface BagRow {
  weight: number;
  cap: number;
  count: number;
  max: number;
  cold: number;
  chem: boolean;
  fragile: boolean;
  crushed: boolean;
  items: { id: string; color: string }[];
}

export type Hud =
  | { kind: 'shopper'; customer: string; rows: OrderRow[]; done: number; total: number; staging: boolean }
  | { kind: 'carts'; chain: number; max: number; mult: number; banked: number; safety: number; speed: number; loose: number; inBay: boolean }
  | { kind: 'gobacks'; held: HeldRow[]; sel: number; bin: HeldRow[]; atBin: boolean; left: number; total: number }
  | {
      kind: 'bagging'; bags: BagRow[]; item: { name: string; tags: string[]; weight: number } | null;
      customer: number; customers: number; patience: number; toGo: number; tips: number; face: string;
    };

export interface HudCommon {
  time: number;
  timeMax: number;
  score: number;
  combo: number;
  prompt: string | null;
  action: string;
  /** screen-relative bearing to the current waypoint, radians */
  bearing: number | null;
  dist: number;
  target: string;
}

export interface ResultRow {
  label: string;
  value: string;
  good?: boolean;
}
export interface Result {
  mode: ModeId;
  title: string;
  stars: number;
  score: number;
  best: boolean;
  tips: number;
  rows: ResultRow[];
}
export interface Float {
  id: number;
  text: string;
  x: number;
  y: number;
  tone: 'good' | 'bad' | 'gold' | 'cold';
}
export interface Toast {
  id: number;
  text: string;
  tone: 'good' | 'bad' | 'info';
}

export interface Save {
  stars: Record<ModeId, number>;
  best: Record<ModeId, number>;
  plays: number;
  earnings: number;
  muted: boolean;
}

export interface UiState {
  ready: boolean;
  error: string | null;
  screen: 'hub' | 'playing' | 'results';
  mode: ModeId | null;
  paused: boolean;
  hud: Hud | null;
  common: HudCommon | null;
  sub: { item: string; ask: string; customer: string; options: SubOption[] } | null;
  result: Result | null;
  floats: Float[];
  toast: Toast | null;
  flash: 'bad' | 'good' | null;
  xr: 'checking' | 'supported' | 'unsupported' | 'presenting';
  save: Save;
}

const KEY = 'grocery-shift-3d/v1';
const emptySave = (): Save => ({
  stars: { shopper: 0, carts: 0, gobacks: 0, bagging: 0 },
  best: { shopper: 0, carts: 0, gobacks: 0, bagging: 0 },
  plays: 0,
  earnings: 0,
  muted: false,
});

function load(): Save {
  const base = emptySave();
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Save> | null;
    if (raw && typeof raw === 'object') {
      const num = (v: unknown, max = 1e9) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, v)) : 0);
      for (const k of Object.keys(base.stars) as ModeId[]) {
        base.stars[k] = num(raw.stars?.[k], 3);
        base.best[k] = num(raw.best?.[k]);
      }
      base.plays = num(raw.plays);
      base.earnings = num(raw.earnings);
      base.muted = raw.muted === true;
    }
  } catch {
    /* private mode or corrupted save: start fresh */
  }
  return base;
}

class UiStore {
  state: UiState = {
    ready: false, error: null, screen: 'hub', mode: null, paused: false, hud: null, common: null, sub: null, result: null,
    floats: [], toast: null, flash: null, xr: 'checking', save: load(),
  };
  private subs = new Set<() => void>();
  private uid = 1;

  subscribe = (fn: () => void) => {
    this.subs.add(fn);
    return () => void this.subs.delete(fn);
  };
  get = () => this.state;
  set(p: Partial<UiState>) {
    this.state = { ...this.state, ...p };
    for (const f of this.subs) f();
  }
  float(text: string, x: number, y: number, tone: Float['tone']) {
    const f = { id: this.uid++, text, x, y, tone };
    this.set({ floats: [...this.state.floats.slice(-5), f] });
    setTimeout(() => this.set({ floats: this.state.floats.filter((q) => q.id !== f.id) }), 1150);
  }
  toast(text: string, tone: Toast['tone'] = 'info') {
    const t = { id: this.uid++, text, tone };
    this.set({ toast: t });
    setTimeout(() => this.state.toast?.id === t.id && this.set({ toast: null }), 2600);
  }
  flash(kind: 'bad' | 'good') {
    this.set({ flash: null });
    requestAnimationFrame(() => this.set({ flash: kind }));
    setTimeout(() => this.set({ flash: null }), 420);
  }
  persist(save: Save) {
    this.set({ save });
    try {
      localStorage.setItem(KEY, JSON.stringify(save));
    } catch {
      /* storage unavailable: progress lasts for this visit */
    }
  }
}

export const ui = new UiStore();
export const useUi = () => useSyncExternalStore(ui.subscribe, ui.get);
