# Grocery Shift 3D

A 3D supermarket game for phone, desktop and WebXR headsets. Vite, React, TypeScript and Three.js. Every texture, label, sign and sound is generated in code; the two fonts are bundled.

```bash
npm install
npm run dev        # local server
npm run build      # type-check, then build to dist/
npm run preview    # serve dist/
```

## Shifts

| Mode | Goal |
| --- | --- |
| In-Store Shopper Rush | Scan a pickup order, solve one out-of-stock, reach Pickup Staging |
| Parking Lot Cart Roundup | Chain stray carts, avoid traffic, bank the train at the Cart Bay |
| Go-Backs Dash | Return abandoned items before cold ones melt |
| Speed Bagging | Bag by weight, fragility, temperature and safety rules |

## Controls

- **Desktop:** WASD or arrows to move, drag to look, Shift to sprint, E / Space / click to act, 1–4 for bags and held items, Esc to pause
- **Phone:** thumbstick and action button, drag to look, tap items and bags
- **VR:** trigger to grab, grip to teleport (or send a bag), left stick to move, right stick to turn

WebXR needs HTTPS or localhost. Add `?quality=low|mid|high` to force a graphics tier.

## Layout

- `src/game/engine.ts` renderer, lighting, loop, mode switching
- `src/game/market.ts`, `lot.ts` the store and parking lot
- `src/game/modes/` one file per shift
- `src/game/xr.ts` controllers and the in-headset panel
- `src/ui/` React hub, HUD and dialogs
