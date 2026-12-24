import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import url from '../assets/cast.glb?url';
import { lit } from '../world/light';
import { PARTS, type Dims, type Expr, type Look } from './look';

// "Characters_ Extras" by Elbolillo, CC BY 4.0. See README for changes.

/** One rigged mesh from the pack, shared by everyone wearing it. */
export interface Body {
  geo: THREE.BufferGeometry;
  map: THREE.Texture;
  dims: Dims;
  /** Middle of each part, and the joints they turn on, standing with every limb straight down. Left side is +X. */
  centres: THREE.Vector3[];
  neck: THREE.Vector3;
  arm: THREE.Vector3;
  leg: THREE.Vector3;
  inverses: THREE.Matrix4[];
  /** Left eye and the height of the mouth, on the mesh as it was modelled. */
  eye: THREE.Vector3;
  mouth: number;
  tone: THREE.Color;
  /** A mask, a skull or a lot of fur: no eyelids, no lips. */
  still: boolean;
}
const bodies = new Map<string, Body>();

export async function loadCast() {
  const { scene } = await new GLTFLoader().loadAsync(url);
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const u = m.userData as Dims & { neck: number[]; arm: number[]; leg: number[]; centres: number[]; inv: number[]; eye: number[]; mouth: number; tone: number[]; still: boolean };
    const v = (a: number[], i = 0) => new THREE.Vector3().fromArray(a, i);
    bodies.set(m.name, {
      geo: m.geometry,
      map: (m.material as THREE.MeshStandardMaterial).map!,
      dims: u,
      centres: Array.from({ length: PARTS }, (_, i) => v(u.centres, i * 3)),
      neck: v(u.neck),
      arm: v(u.arm),
      leg: v(u.leg),
      inverses: Array.from({ length: PARTS }, (_, i) => new THREE.Matrix4().fromArray(u.inv, i * 16)),
      eye: v(u.eye),
      mouth: u.mouth,
      still: u.still,
      tone: new THREE.Color().setRGB(u.tone[0] / 255, u.tone[1] / 255, u.tone[2] / 255, THREE.SRGBColorSpace),
    });
  });
}
export const models = () => [...bodies.keys()];
export function bodyOf(look: Look): Body {
  const b = bodies.get(look.model);
  if (!b) throw new Error(`no model called ${look.model}`);
  return b;
}

/** Everything the faces do is drawn over the texture by the shader, so nothing is uploaded and textures are shared. */
export class Skin {
  readonly mat: THREE.MeshLambertMaterial;
  private u: Record<string, THREE.IUniform>;

  constructor(look: Look, private b: Body) {
    this.u = {
      cfEye: { value: new THREE.Vector4(b.eye.x, b.eye.y, b.eye.z, b.eye.x / 0.03) },
      cfMouth: { value: b.mouth },
      cfTone: { value: b.tone },
      cfOoze: { value: new THREE.Color(look.ooze ?? 0x5a2f6a) },
      /** Mouth open, eyes shut, damage 0 to 3, brows down. */
      cfFace: { value: new THREE.Vector4() },
      /** Wrong 0 to 1, no face at all, bleeds ooze. */
      cfOdd: { value: new THREE.Vector3(0, look.blank ? 1 : 0, look.ooze === undefined ? 0 : 1) },
    };
    const m = (this.mat = lit(new THREE.MeshLambertMaterial({ map: b.map })));
    // The textures run bright under these lamps.
    m.color.setScalar(0.86);
    if (look.ghost) {
      m.transparent = true;
      m.opacity = 0.85;
      m.color.set(0x9fe8ff);
      m.emissive.setHex(0x1d5f74);
    }
    const light = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => {
      light.call(m, s, r);
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 cfAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\ncfAt = position;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          varying vec3 cfAt;
          uniform vec4 cfEye;
          uniform float cfMouth;
          uniform vec3 cfTone;
          uniform vec3 cfOoze;
          uniform vec4 cfFace;
          uniform vec3 cfOdd;
          float cfDab(vec2 p, vec2 r, float soft) { return 1.0 - smoothstep(1.0 - soft, 1.0 + soft, length(p / r)); }`,
        )
        .replace(
          '#include <map_fragment>',
          /* glsl */ `#include <map_fragment>
          if (cfAt.y > cfMouth - 0.09 * cfEye.w && cfAt.z > cfEye.z - 0.1 * cfEye.w) {
            // Face space: centimetre-ish units, whatever the size of the head.
            vec2 q = vec2(cfAt.x, cfAt.y - cfEye.y) / cfEye.w;
            float m = (cfMouth - cfEye.y) / cfEye.w;
            vec2 e = vec2(abs(q.x) - 0.03, q.y);
            vec3 c = diffuseColor.rgb;
            vec3 lid = cfTone * diffuse;
            if (cfOdd.y > 0.5) {
              c = mix(c, lid * (0.93 + 0.07 * smoothstep(-0.09, 0.04, q.y)), cfDab(q - vec2(0.0, m * 0.5 + 0.004), vec2(0.066, 0.086), 0.22));
              c *= 1.0 - 0.35 * cfDab(e, vec2(0.016, 0.01), 0.9) - 0.25 * cfDab(q - vec2(0.0, m), vec2(0.024, 0.005), 0.9);
            } else {
              float hurt = cfFace.z;
              vec3 mark = vec3(0.42, 0.26, 0.5);
              float b = hurt > 0.5 ? cfDab(q - vec2(0.031, -0.008), vec2(0.024, 0.019), 0.6) : 0.0;
              if (hurt > 1.5) b = max(b, max(cfDab(q - vec2(-0.04, m * 0.62), vec2(0.021, 0.017), 0.6), cfDab(q - vec2(-0.012, 0.048), vec2(0.02, 0.009), 0.6)));
              if (hurt > 2.5) b = max(b, max(cfDab(q - vec2(-0.03, -0.002), vec2(0.023, 0.018), 0.6), cfDab(q - vec2(0.022, m - 0.004), vec2(0.016, 0.011), 0.6)));
              if (cfOdd.z > 0.5) {
                // Creatures crack, and it shows through.
                float web = abs(sin(q.x * 170.0 + 2.6 * sin(q.y * 120.0))) * abs(sin(q.y * 150.0 + 2.6 * sin(q.x * 95.0 + 1.0)));
                c = mix(c, c * 0.45, b * 0.8);
                c = mix(c, cfOoze, smoothstep(0.1, 0.5, b) * (1.0 - smoothstep(0.03, 0.16, web)));
              } else c = mix(c, c * mark * 1.5, b * (0.55 + 0.12 * hurt));
              // A black eye swells shut.
              float shut = max(cfFace.y, hurt > 1.5 && q.x > 0.0 && cfOdd.z < 0.5 ? 0.55 : 0.0);
              if (shut > 0.0) {
                float edge = 0.011 - 0.022 * shut;
                c = mix(c, mix(lid * 0.82, c * 0.5 + mark * 0.2, b * 0.5), cfDab(e, vec2(0.021, 0.0125), 0.15) * step(edge, e.y));
                c = mix(c, vec3(0.03, 0.02, 0.02), cfDab(e - vec2(0.0, max(edge, -0.007)), vec2(0.019, 0.0022), 0.4));
              }
              float brow = cfFace.w;
              if (brow > 0.0) c = mix(c, c * 0.3, brow * cfDab(vec2(e.x + 0.004, e.y - 0.0135 - e.x * 0.36), vec2(0.019, 0.0055), 0.8));
              if (cfOdd.x > 0.0) {
                // The mask slips: eyes like holes, and far too much mouth.
                c = mix(c, vec3(0.004), cfDab(e, vec2(0.021, 0.019) * (0.6 + 0.4 * cfOdd.x), 0.12));
                float smile = q.y - m - q.x * q.x * 9.0;
                float gap = cfDab(vec2(q.x, smile), vec2(0.05, 0.014), 0.1);
                c = mix(c, mix(vec3(0.02, 0.0, 0.01), vec3(0.62, 0.57, 0.42), step(0.28, abs(fract(q.x * 95.0) - 0.5) * 2.0) * step(0.0022, abs(smile))), gap);
              }
              float open = cfFace.x;
              if (open > 0.0) {
                vec2 k = q - vec2(0.0, m - 0.006 * open);
                float gap = cfDab(k, vec2(0.021 - 0.004 * open, 0.003 + 0.017 * open), 0.12);
                c = mix(c, mix(vec3(0.045, 0.008, 0.01), vec3(0.4, 0.36, 0.31), smoothstep(0.5, 0.62, k.y / (0.003 + 0.017 * open)) * step(abs(k.x), 0.0125) * 0.75), gap);
              }
            }
            diffuseColor.rgb = c;
          }`,
        )
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `// Tall people walk about with their faces in the lamps.
          float cfTop = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
          if (cfTop > 0.5) outgoingLight *= (0.5 + (cfTop - 0.5) * 0.3) / cfTop;
          #include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => 'lit-face';
  }

  /** `hurt` runs from 0, untouched, to 3, somebody should call somebody. */
  face(e: Expr, blink: boolean, hurt: number) {
    const open = { calm: 0, angry: 0, hurt: 0.45, ko: 0.25, happy: 0, talk: 0.55, wrong: 0, shock: 1 }[e];
    if (this.b.still) this.u.cfFace.value.set(0, 0, hurt, 0);
    else this.u.cfFace.value.set(open, blink || e === 'ko' ? 1 : e === 'hurt' ? 0.75 : 0, hurt, e === 'angry' ? 1 : e === 'hurt' ? 0.5 : 0);
    this.u.cfOdd.value.x = e === 'wrong' ? 1 : 0;
  }
  get shown() {
    return { face: this.u.cfFace.value as THREE.Vector4, odd: this.u.cfOdd.value as THREE.Vector3 };
  }
}
