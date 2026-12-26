import type { Engine } from '../game/engine';
import { audio } from '../game/audio';
import { ui } from '../game/ui-store';

let engine: Engine | null = null;
let booting = false;
export const eng = () => engine;

/** three.js is code-split so the hub UI paints immediately. */
export async function boot(host: HTMLElement) {
  if (engine || booting) return;
  booting = true;
  audio.muted = ui.state.save.muted;
  try {
    const { Engine: E } = await import('../game/engine');
    const e = new E(host);
    await e.load();
    engine = e;
    if (new URLSearchParams(location.search).has('debug')) Object.assign(window, { __gs3d: e, __gs3dUi: ui });
  } catch (err) {
    ui.set({ error: err instanceof Error ? err.message : 'The 3D view could not start.' });
  } finally {
    booting = false;
  }
}
