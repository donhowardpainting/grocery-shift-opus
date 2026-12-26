export interface Quality {
  tier: 'low' | 'mid' | 'high';
  /** physically based shading + image based lighting */
  pbr: boolean;
  /** mirrored world under a glossy floor */
  mirror: boolean;
  /** shadow map resolution, 0 = off */
  shadow: number;
  maxDpr: number;
  minDpr: number;
}

const TIERS: Record<Quality['tier'], Quality> = {
  low: { tier: 'low', pbr: false, mirror: true, shadow: 1024, maxDpr: 1, minDpr: 0.6 },
  mid: { tier: 'mid', pbr: true, mirror: true, shadow: 1024, maxDpr: 1.75, minDpr: 0.8 },
  high: { tier: 'high', pbr: true, mirror: true, shadow: 2048, maxDpr: 2, minDpr: 0.8 },
};

export let quality: Quality = TIERS.high;

/** Pick a quality tier from the real GPU behind the context. */
export function detectQuality(gl: WebGLRenderingContext | WebGL2RenderingContext): Quality {
  let name = '';
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
  } catch {
    name = '';
  }
  const forced = new URLSearchParams(location.search).get('quality');
  const touch = matchMedia('(pointer: coarse)').matches;
  let tier: Quality['tier'] = touch ? 'mid' : 'high';
  if (/swiftshader|llvmpipe|software|basic render/i.test(name)) tier = 'low';
  if (forced === 'low' || forced === 'mid' || forced === 'high') tier = forced;
  quality = TIERS[tier];
  return quality;
}
