import * as THREE from "../vendor/three.module.min.js";
import { createBake } from "./passes.js";

export const BOARD_SPAN = 5;
export const MARBLE_SPAN = 11;

export const NOISE = `
  float hash21(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }

  vec2 hash22(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
    q += dot(q, q.yzx + 33.33);
    return fract((q.xx + q.yz) * q.zy);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + 1.0), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float sum = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 5; i++) {
      sum += noise(p) * amp;
      p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.31;
      amp *= 0.5;
    }
    return sum;
  }
`;

const BOARD_FRAGMENT = `
  varying vec2 vUv;
  ${NOISE}

  vec4 wood(vec2 p, float seed, vec3 dark, vec3 mid, vec3 light, float curl) {
    p += vec2(seed * 7.13, seed * 3.71);
    float bend = fbm(vec2(p.x * 0.7, p.y * 1.6) + seed) - 0.5;
    float wander = noise(vec2(p.x * 2.6, p.y * 5.0) + seed * 2.0) - 0.5;
    float across = p.y + bend * 0.26 + wander * 0.012;
    float radius = length(vec2(across - floor(seed) * 3.71 + 0.55, 0.34 + bend * 0.2));
    float ring = fract(radius * 15.0 + noise(vec2(p.x * 0.5, p.y * 2.0)) * 0.7);
    float late = smoothstep(0.25, 0.93, ring) * (1.0 - smoothstep(0.93, 1.0, ring));
    float fibre = fbm(vec2(p.x * 5.0, across * 150.0));
    float broad = fbm(vec2(p.x * 1.2, across * 11.0) + 4.0);
    float streak = noise(vec2(p.x * 9.0, across * 210.0));
    float pore = smoothstep(0.74, 0.9, streak) * (0.35 + 0.65 * (1.0 - late));
    float wave = sin(p.x * 21.0 + fbm(p * vec2(2.4, 1.3)) * 13.0 + across * 5.0);
    float figure = wave * 0.5 * smoothstep(0.35, 0.65, noise(p * vec2(1.3, 1.9) + 9.0));
    float tone = 0.6 - late * 0.3 + (fibre - 0.5) * 0.72 + (broad - 0.5) * 0.7;
    tone += figure * curl;
    vec3 color = mix(dark, mid, smoothstep(0.0, 0.52, tone));
    color = mix(color, light, smoothstep(0.42, 1.05, tone));
    color *= 1.0 - pore * 0.42;
    return vec4(max(color, 0.0), tone);
  }

  float band(float x, float from, float to) {
    float e = 0.0022;
    return smoothstep(from - e, from + e, x) * (1.0 - smoothstep(to - e, to + e, x));
  }

  void main() {
    vec2 p = (vUv - 0.5) * ${BOARD_SPAN.toFixed(1)};
    vec2 a = abs(p);
    float reach = max(a.x, a.y);
    vec3 color;
    float rough;
    vec3 ebony = vec3(0.006, 0.004, 0.003);
    vec3 maple = vec3(0.62, 0.38, 0.17);
    if (reach < 1.53) {
      vec2 cell = clamp(floor(p + 1.5), 0.0, 2.0);
      vec2 f = p - (cell - 1.0);
      float odd = mod(cell.x + cell.y, 2.0);
      vec2 along = odd > 0.5 ? f.yx : f;
      vec4 w = wood(
        along,
        1.0 + cell.x * 3.0 + cell.y * 11.0,
        vec3(0.115, 0.034, 0.012),
        vec3(0.30, 0.112, 0.038),
        vec3(0.52, 0.245, 0.092),
        0.17
      );
      color = w.rgb * mix(1.05, 0.88, odd);
      float edge = 0.5 - max(abs(f.x), abs(f.y));
      float grain = 0.8 + 0.4 * noise(f * 90.0);
      color = mix(color, ebony, band(edge, 0.03, 0.066));
      color = mix(color, maple * grain, band(edge, 0.066, 0.078));
      color = mix(color, ebony, band(edge, 0.078, 0.084));
      color *= 0.5 + 0.5 * smoothstep(0.0, 0.17, edge);
      rough = 0.42;
    } else {
      bool side = a.x > a.y;
      vec2 along = side ? p.yx : p;
      float seed = side ? (p.x > 0.0 ? 61.0 : 74.0) : (p.y > 0.0 ? 87.0 : 95.0);
      vec4 w = wood(
        along,
        seed,
        vec3(0.016, 0.0065, 0.0035),
        vec3(0.075, 0.029, 0.013),
        vec3(0.185, 0.08, 0.036),
        0.12
      );
      color = w.rgb;
      float mitre = abs(a.x - a.y);
      color *= 0.45 + 0.55 * smoothstep(0.0, 0.007, mitre);
      color = mix(color, ebony, band(reach, 1.655, 1.688));
      color = mix(color, maple * 0.85, band(reach, 1.664, 1.679));
      rough = 0.38;
    }
    gl_FragColor = vec4(sqrt(color), rough);
  }
`;

const LEATHER_FRAGMENT = `
  varying vec2 vUv;
  ${NOISE}

  float cells(vec2 p, float period) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    float first = 8.0;
    float second = 8.0;
    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(float(x), float(y));
        vec2 r = g + 0.15 + 0.7 * hash22(mod(i + g, period)) - f;
        float d = dot(r, r);
        if (d < first) {
          second = first;
          first = d;
        } else if (d < second) {
          second = d;
        }
      }
    }
    return sqrt(second) - sqrt(first);
  }

  float tiled(vec2 p, float period) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(mod(i, period)), hash21(mod(i + vec2(1.0, 0.0), period)), u.x),
      mix(hash21(mod(i + vec2(0.0, 1.0), period)), hash21(mod(i + 1.0, period)), u.x),
      u.y
    );
  }

  float height(vec2 uv) {
    vec2 warp = vec2(tiled(uv * 24.0, 24.0), tiled(uv * 24.0 + 0.5, 24.0)) - 0.5;
    vec2 q = uv + warp * 0.012;
    float pebble = smoothstep(0.02, 0.38, cells(q * 40.0, 40.0));
    float fine = smoothstep(0.0, 0.4, cells(q * 96.0, 96.0));
    return pebble * 0.8 + fine * 0.2 + tiled(uv * 9.0, 9.0) * 0.12;
  }

  void main() {
    float e = 1.0 / 1024.0;
    float h = height(vUv);
    float dx = height(vUv + vec2(e, 0.0)) - height(vUv - vec2(e, 0.0));
    float dy = height(vUv + vec2(0.0, e)) - height(vUv - vec2(0.0, e));
    gl_FragColor = vec4(
      clamp(0.5 - dx * 1.4, 0.0, 1.0),
      clamp(0.5 - dy * 1.4, 0.0, 1.0),
      clamp(h * 0.66, 0.0, 1.0),
      tiled(vUv * 5.0, 5.0)
    );
  }
`;

const MARBLE_FRAGMENT = `
  varying vec2 vUv;
  ${NOISE}

  float vein(vec2 p, float width) {
    float n = abs(fbm(p) - 0.485);
    return 1.0 - smoothstep(0.0, width, n);
  }

  void main() {
    vec2 p = (vUv - 0.5) * ${MARBLE_SPAN.toFixed(1)};
    vec2 q = vec2(fbm(p * 0.55 + 3.1), fbm(p * 0.55 + 17.7)) - 0.5;
    vec2 r = p + q * 3.2;
    float cloud = fbm(r * 0.62 + 5.0);
    float bold = vein(r * vec2(0.33, 0.5) + 2.0, 0.022) * smoothstep(0.35, 0.6, noise(p * 0.7));
    float soft = vein(r * vec2(0.4, 0.62) + 2.0, 0.1);
    float thin = vein(r * 1.15 + 11.0, 0.012) * smoothstep(0.4, 0.7, noise(p * 1.1 + 5.0));
    vec3 color = mix(vec3(0.5, 0.52, 0.55), vec3(0.74, 0.73, 0.71), smoothstep(0.3, 0.62, cloud));
    color = mix(color, vec3(0.33, 0.35, 0.39), soft * 0.5);
    color = mix(color, vec3(0.14, 0.15, 0.18), bold * 0.75);
    color = mix(color, vec3(0.45, 0.32, 0.16), thin * 0.55);
    color *= 0.985 + 0.03 * noise(p * 80.0);
    gl_FragColor = vec4(sqrt(color), 1.0);
  }
`;

export function createTextures() {
  const board = createBake(BOARD_FRAGMENT, 2048, 2048);
  const leather = createBake(LEATHER_FRAGMENT, 1024, 1024, {
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.RepeatWrapping,
  });
  const marble = createBake(MARBLE_FRAGMENT, 2048, 2048, {
    wrapS: THREE.MirroredRepeatWrapping,
    wrapT: THREE.MirroredRepeatWrapping,
  });
  return {
    board: board.texture,
    leather: leather.texture,
    marble: marble.texture,
    bake(renderer) {
      board.bake(renderer);
      leather.bake(renderer);
      marble.bake(renderer);
    },
  };
}
