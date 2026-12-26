import { Headset } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useUi, type UiState } from '../game/ui-store';
import { boot, eng } from './engine-ref';
import { Hub } from './Hub';
import { Hud } from './Hud';
import { PauseCard, ResultsCard, SubCard } from './Overlays';

export function App() {
  const host = useRef<HTMLDivElement>(null);
  const s = useUi();
  useEffect(() => {
    if (host.current) void boot(host.current);
  }, []);
  return (
    <div className="app" data-screen={s.screen} data-ready={s.ready}>
      <div ref={host} className="stage" />
      <div className={`veil ${s.ready ? 'veil-off' : ''}`} aria-hidden={s.ready}>
        {s.error ? (
          <div className="veil-card" role="alert">
            <h2>The store can’t open here</h2>
            <p>{s.error} Try a current version of Chrome, Edge, Safari or Firefox with hardware acceleration turned on.</p>
          </div>
        ) : (
          <p className="veil-load">Stocking shelves…</p>
        )}
      </div>
      {s.screen === 'hub' && <Hub s={s} />}
      {s.screen !== 'hub' && <Hud s={s} />}
      {s.sub && <SubCard sub={s.sub} />}
      {s.screen === 'playing' && s.paused && <PauseCard s={s} />}
      {s.screen === 'results' && s.result && <ResultsCard r={s.result} />}
      <div className={`flash ${s.flash ? `flash-${s.flash}` : ''}`} />
    </div>
  );
}

export function XrPill({ xr }: { xr: UiState['xr'] }) {
  const [tip, setTip] = useState(false);
  const live = xr === 'supported' || xr === 'presenting';
  const label = xr === 'presenting' ? 'Exit VR' : xr === 'supported' ? 'Enter VR' : 'VR Ready';
  return (
    <span className="xr-wrap">
      <button
        type="button"
        className={`pill xr ${live ? 'xr-live' : 'xr-idle'}`}
        aria-describedby={live ? undefined : 'xr-tip'}
        onClick={() => (live ? void eng()?.xr.toggle() : setTip(!tip))}
        onBlur={() => setTip(false)}
      >
        <Headset size={17} aria-hidden />
        <span>
          {label}
          {!live && <span className="xr-more"> · Connect WebXR Headset</span>}
        </span>
      </button>
      {!live && (
        <span className={`xr-tip ${tip ? 'xr-tip-on' : ''}`} id="xr-tip" role="tooltip">
          Open this page in a WebXR headset browser, or connect a PC headset, and this becomes Enter VR.
        </span>
      )}
    </span>
  );
}
