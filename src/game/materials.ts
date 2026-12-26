import * as THREE from 'three';
import { PRODUCT, type Product } from './catalog';
import { productGeometry } from './geometry';
import { quality } from './quality';
import { productTexture } from './textures';

export type Surf = THREE.MeshStandardMaterial | THREE.MeshLambertMaterial;

export interface SurfOpts {
  color?: THREE.ColorRepresentation;
  map?: THREE.Texture | null;
  rough?: number;
  metal?: number;
  glow?: THREE.ColorRepresentation;
  glowI?: number;
  glowMap?: THREE.Texture;
  opacity?: number;
  alphaTest?: number;
  side?: THREE.Side;
  env?: number;
}

/** Standard material on real GPUs, Lambert on software rasterisers. */
export function surf(o: SurfOpts = {}): Surf {
  const common = {
    color: o.color ?? '#ffffff',
    map: o.map ?? null,
    emissive: new THREE.Color(o.glow ?? '#000000'),
    emissiveIntensity: o.glowI ?? 1,
    emissiveMap: o.glowMap ?? null,
    transparent: o.opacity !== undefined && o.opacity < 1,
    opacity: o.opacity ?? 1,
    alphaTest: o.alphaTest ?? 0,
    side: o.side ?? THREE.FrontSide,
  };
  if (!quality.pbr) return new THREE.MeshLambertMaterial(common);
  return new THREE.MeshStandardMaterial({ ...common, roughness: o.rough ?? 0.65, metalness: o.metal ?? 0, envMapIntensity: o.env ?? 1 });
}

const geoCache = new Map<string, THREE.BufferGeometry>();
const matCache = new Map<string, Surf>();

const GLOSSY = new Set(['can', 'jar', 'bottle', 'jug', 'bag', 'tub', 'spray', 'detergent']);

export function productGeo(p: Product) {
  let g = geoCache.get(p.id);
  if (!g) geoCache.set(p.id, (g = productGeometry(p)));
  return g;
}
export function productMat(p: Product) {
  let m = matCache.get(p.id);
  if (!m) matCache.set(p.id, (m = surf({ map: productTexture(p), rough: GLOSSY.has(p.shape) ? 0.28 : p.dept === 'produce' ? 0.45 : 0.55 })));
  return m;
}
export function productMesh(id: string): THREE.Mesh {
  const p = PRODUCT[id];
  const m = new THREE.Mesh(productGeo(p), productMat(p));
  m.castShadow = true;
  return m;
}
