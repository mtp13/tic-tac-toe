import * as THREE from "../vendor/three.module.min.js";
import { createPass } from "./passes.js";
import { CROSS_SDF, PIECE_HEIGHT, RING_INNER, RING_OUTER } from "./pieces.js";

const SPAN = 5;
const SIZE = 1024;

const FRAGMENT = `
  varying vec2 vUv;
  uniform vec4 uPiece;
  uniform vec3 uPose;
  uniform vec2 uSlope;
  uniform float uKind;
  uniform float uHeight;
  ${CROSS_SDF}

  float ring2(vec2 p) {
    float r = length(p);
    return max(r - ${RING_OUTER}, ${RING_INNER} - r);
  }

  float shape(vec2 p) {
    float size = max(uPose.y, 0.001);
    p /= size;
    return (uKind > 0.5 ? ring2(p) : cross2(p)) * size;
  }

  void main() {
    vec2 world = (vUv - 0.5) * ${SPAN.toFixed(1)};
    vec2 p = world - uPiece.xy;
    float s = sin(uPose.x);
    float c = cos(uPose.x);
    mat2 turn = mat2(c, s, -s, c);
    float base = uPiece.z;
    float d = 1e3;
    for (int i = 0; i < 9; i++) {
      float h = base + uHeight * float(i) / 8.0;
      d = min(d, shape(turn * (p + uSlope * h)));
    }
    float blur = 0.022 + base * 0.16;
    float dark = 1.0 - smoothstep(-blur, blur * 1.4, d);
    float fade = 1.0 / (1.0 + base * 0.7);
    float under = shape(turn * p);
    float near = exp(-max(under, 0.0) * 13.0) * exp(-base * 5.0);
    float ambient = 1.0 - near * 0.72;
    vec3 sun;
    if (uKind > 0.5) {
      sun = vec3(1.0 - dark * 0.96 * fade);
      vec2 q = turn * p / ${RING_INNER};
      vec2 to = turn * normalize(-uSlope);
      vec2 a = vec2(dot(q, to), dot(q, vec2(-to.y, to.x)));
      float inside = 1.0 - smoothstep(0.9, 1.0, length(a));
      float line = 1e3;
      for (int i = 0; i < 24; i++) {
        float t = (float(i) / 23.0 - 0.5) * 3.0;
        vec2 cusp = vec2(3.0 * cos(t) - cos(3.0 * t), 3.0 * sin(t) - sin(3.0 * t)) * 0.25;
        line = min(line, length(a - cusp));
      }
      float glint = exp(-line * line * 160.0) * 2.4 + exp(-line * 5.0) * 0.55 * step(0.0, a.x);
      sun += vec3(1.0, 0.66, 0.24) * glint * inside * exp(-base * 9.0);
      ambient *= 1.0 - 0.3 * inside * exp(-base * 9.0);
    } else {
      vec3 stain = vec3(0.04, 0.12, 0.42);
      sun = mix(vec3(1.0), stain, dark * fade);
      float reach = shape(turn * (p + uSlope * (base + uHeight * 1.15)));
      float rim = reach + 0.04;
      float core = exp(-rim * rim * 1500.0);
      float ripple = 0.55 + 0.45 * sin(p.x * 37.0 + sin(p.y * 29.0) * 2.3) * sin(p.y * 33.0 + sin(p.x * 23.0) * 2.0);
      float spread = (1.0 - smoothstep(-0.09, 0.02, reach)) * ripple;
      vec3 focus = vec3(0.32, 1.05, 2.6) * (core * 1.1 * ripple + spread * 0.42);
      sun += focus * exp(-base * 4.0) * smoothstep(-0.02, 0.03, under);
      float covered = (1.0 - smoothstep(-0.05, 0.02, under)) * exp(-base * 6.0);
      sun = mix(sun, vec3(0.5, 0.8, 1.5), covered);
      ambient = mix(mix(1.0, ambient, 0.72), 1.0, covered);
    }
    gl_FragColor = vec4(max(sun, 0.0), ambient);
  }
`;

export function createShade(light) {
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
  });
  const uniforms = {
    uPiece: { value: new THREE.Vector4() },
    uPose: { value: new THREE.Vector3() },
    uSlope: { value: new THREE.Vector2(light.x / light.y, light.z / light.y) },
    uKind: { value: 0 },
    uHeight: { value: 0 },
  };
  const pass = createPass(FRAGMENT, uniforms, {
    transparent: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.ZeroFactor,
    blendSrcAlpha: THREE.DstAlphaFactor,
    blendDstAlpha: THREE.ZeroFactor,
  });
  const white = new THREE.Color(1, 1, 1);
  const before = new THREE.Color();
  return {
    uniforms: {
      uShade: { value: target.texture },
      uShadeSpan: { value: SPAN },
    },
    render(renderer, pieces) {
      renderer.getClearColor(before);
      const alpha = renderer.getClearAlpha();
      renderer.setRenderTarget(target);
      renderer.setClearColor(white, 1);
      renderer.clear();
      renderer.setClearColor(before, alpha);
      target.scissorTest = true;
      for (const p of pieces) {
        const { position } = p.mesh;
        const shift = Math.max(
          ...uniforms.uSlope.value.toArray().map(Math.abs),
        );
        const reach = 0.75 + position.y * (shift + 0.3);
        const scale = SIZE / SPAN;
        const left =
          (p.x - uniforms.uSlope.value.x * position.y - reach) * scale +
          SIZE / 2;
        const low =
          (p.z - uniforms.uSlope.value.y * position.y - reach) * scale +
          SIZE / 2;
        const wide = reach * 2 * scale;
        target.scissor.set(left, low, wide, wide);
        uniforms.uPiece.value.set(p.x, p.z, position.y, 0);
        uniforms.uPose.value.set(p.yaw, p.size, 0);
        uniforms.uKind.value = p.mark === "O" ? 1 : 0;
        uniforms.uHeight.value = PIECE_HEIGHT[p.mark];
        pass.render(renderer, target);
      }
      target.scissorTest = false;
    },
  };
}
