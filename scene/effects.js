import * as THREE from "../vendor/three.module.min.js";

const MAX_PARTICLES = 700;
const FOILS = 170;
const FOIL_COLORS = [
  [1, 0.7, 0.24],
  [0.16, 0.42, 1],
  [0.92, 0.93, 0.98],
  [0.95, 0.2, 0.3],
  [0.12, 0.74, 0.42],
  [0.7, 0.3, 0.95],
];
const GROUND = -0.49;

const range = (from, to) => from + Math.random() * (to - from);

const PARTICLE_VERTEX = `
  attribute vec3 iPosition;
  attribute vec3 iVelocity;
  attribute vec3 iShape;
  attribute vec4 iColor;
  varying vec2 vCorner;
  varying vec4 vColor;
  varying float vSoft;
  void main() {
    vCorner = position.xy;
    vColor = iColor;
    vSoft = iShape.z;
    vec4 view = viewMatrix * vec4(iPosition, 1.0);
    vec2 pull = (viewMatrix * vec4(iVelocity, 0.0)).xy;
    float speed = length(pull);
    vec2 along = speed > 0.0001 ? pull / speed : vec2(1.0, 0.0);
    vec2 across = vec2(-along.y, along.x);
    float reach = iShape.x + speed * iShape.y;
    view.xy += along * position.x * reach + across * position.y * iShape.x;
    gl_Position = projectionMatrix * view;
  }
`;

const PARTICLE_FRAGMENT = `
  varying vec2 vCorner;
  varying vec4 vColor;
  varying float vSoft;
  void main() {
    float d = clamp(1.0 - length(vCorner), 0.0, 1.0);
    float shape = mix(d * d * 1.6, d * d * (3.0 - 2.0 * d), vSoft);
    gl_FragColor = vec4(vColor.rgb * shape, vColor.a * shape);
  }
`;

const BEAM_VERTEX = `
  varying vec2 vAt;
  void main() {
    vAt = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const BEAM_FRAGMENT = `
  varying vec2 vAt;
  uniform vec3 uColor;
  uniform float uHead;
  uniform float uPower;
  uniform float uTime;
  uniform float uLength;
  float wobble(float x) {
    return sin(x * 9.0 + uTime * 7.0) * 0.5 + sin(x * 23.0 - uTime * 11.0) * 0.3 + sin(x * 47.0 + uTime * 17.0) * 0.2;
  }
  void main() {
    float x = vAt.x * uLength;
    float y = (vAt.y - 0.5) * 2.0;
    float ends = smoothstep(0.0, 0.3, x) * smoothstep(0.0, 0.3, uLength - x);
    float lit = 1.0 - smoothstep(uHead - 0.12, uHead, x);
    float edge = clamp(1.0 - abs(y), 0.0, 1.0);
    float halo = edge * edge * edge * 0.34;
    float strand = exp(-pow(abs(y - wobble(x) * 0.12) * 26.0, 1.3)) * 0.9;
    float other = exp(-pow(abs(y + wobble(x + 3.0) * 0.1) * 30.0, 1.3)) * 0.6;
    float ahead = (x - uHead) * 11.0;
    float tip = exp(-ahead * ahead) * edge * edge * edge * edge * edge * 1.6;
    float power = (halo + strand + other) * lit * ends + tip * step(uHead, uLength);
    gl_FragColor = vec4(uColor * power * uPower, 0.0);
  }
`;

const ADDITIVE = {
  transparent: true,
  depthWrite: false,
  premultipliedAlpha: true,
  blending: THREE.CustomBlending,
  blendSrc: THREE.OneFactor,
  blendDst: THREE.OneMinusSrcAlphaFactor,
};

export function createEffects(scene) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(
      [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0],
      3,
    ),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const buffer = (name, size) => {
    const attribute = new THREE.InstancedBufferAttribute(
      new Float32Array(MAX_PARTICLES * size),
      size,
    );
    attribute.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attribute);
    return attribute;
  };
  const iPosition = buffer("iPosition", 3);
  const iVelocity = buffer("iVelocity", 3);
  const iShape = buffer("iShape", 3);
  const iColor = buffer("iColor", 4);
  const cloud = new THREE.Mesh(
    geometry,
    new THREE.ShaderMaterial({
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      ...ADDITIVE,
    }),
  );
  cloud.frustumCulled = false;
  cloud.renderOrder = 3;
  scene.add(cloud);

  let particles = [];
  function emit(particle) {
    if (particles.length >= MAX_PARTICLES) return;
    particles.push({
      vx: 0,
      vy: 0,
      vz: 0,
      gravity: 0,
      drag: 0,
      age: 0,
      life: 1,
      size: 0.05,
      grow: 0,
      stretch: 0,
      soft: 1,
      alpha: 0,
      color: [1, 1, 1],
      ...particle,
    });
  }

  const beamUniforms = {
    uColor: { value: new THREE.Color() },
    uHead: { value: 0 },
    uPower: { value: 0 },
    uTime: { value: 0 },
    uLength: { value: 3 },
  };
  const glow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1.1).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      vertexShader: BEAM_VERTEX,
      fragmentShader: BEAM_FRAGMENT,
      uniforms: beamUniforms,
      side: THREE.DoubleSide,
      ...ADDITIVE,
    }),
  );
  glow.renderOrder = 2;
  const core = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.014, 1, 12)
      .rotateZ(Math.PI / 2)
      .translate(0.5, 0, 0),
    new THREE.MeshBasicMaterial(),
  );
  const beam = new THREE.Group();
  beam.add(glow, core);
  beam.visible = false;
  scene.add(beam);

  const foils = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(0.055, 0.09),
    new THREE.MeshPhysicalMaterial({
      metalness: 0.65,
      roughness: 0.24,
      side: THREE.DoubleSide,
    }),
    FOILS,
  );
  foils.frustumCulled = false;
  foils.count = 0;
  const tint = new THREE.Color();
  for (let i = 0; i < FOILS; i++) {
    foils.setColorAt(i, tint.setRGB(...FOIL_COLORS[i % FOIL_COLORS.length]));
  }
  scene.add(foils);
  let flakes = [];
  let sweeping = false;
  const matrix = new THREE.Matrix4();
  const place = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const euler = new THREE.Euler();
  const size = new THREE.Vector3();

  function sparks(at, count, speed, color, life) {
    for (let i = 0; i < count; i++) {
      const angle = range(0, Math.PI * 2);
      const out = speed * range(0.2, 1);
      emit({
        ...at,
        vx: Math.cos(angle) * out,
        vy: speed * range(0.1, 1),
        vz: Math.sin(angle) * out,
        gravity: 7,
        drag: 1.4,
        life: life * range(0.5, 1),
        size: range(0.007, 0.016),
        stretch: 0.028,
        soft: 0,
        color: color.map((c) => c * range(0.6, 1.3)),
      });
    }
  }

  return {
    get busy() {
      return particles.some((p) => !p.mote) || flakes.some((f) => !f.still);
    },
    preview(shown) {
      beam.visible = shown;
      foils.count = Number(shown);
      geometry.instanceCount = Number(shown);
    },
    thump(piece, strength, color) {
      const at = { x: piece.x, y: 0.03, z: piece.z };
      if (piece.landed > 2) return;
      for (let i = 0; i < 14 * strength; i++) {
        const angle = range(0, Math.PI * 2);
        const speed = range(0.5, 1.3) * strength;
        emit({
          x: at.x + Math.cos(angle) * 0.3,
          y: at.y,
          z: at.z + Math.sin(angle) * 0.3,
          vx: Math.cos(angle) * speed,
          vy: range(0.05, 0.3),
          vz: Math.sin(angle) * speed,
          drag: 3.4,
          life: range(0.4, 0.8),
          size: range(0.04, 0.09),
          grow: 0.18,
          color: [0.05, 0.04, 0.03],
          alpha: 0.045,
        });
      }
      if (piece.landed === 1) sparks(at, 9, 1.7, color, 0.45);
    },
    burst(at, color) {
      sparks(at, 60, 3.4, color, 1.1);
    },
    motes(count) {
      for (let i = particles.filter((p) => p.mote).length; i < count; i++) {
        emit({
          mote: true,
          x: range(-3.2, 3.2),
          y: range(0.2, 2.6),
          z: range(-2.6, 2.2),
          vx: range(-0.03, 0.05),
          vy: range(-0.03, 0.03),
          vz: range(-0.03, 0.03),
          life: range(6, 14),
          age: range(0, 0.6),
          size: range(0.006, 0.014),
          color: [0.7, 0.56, 0.38],
        });
      }
    },
    startBeam(from, to, y, color, reduced) {
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const between = Math.hypot(dx, dz);
      const length = between + 1.1;
      beam.position.set(
        from.x - (dx / between) * 0.55,
        y,
        from.z - (dz / between) * 0.55,
      );
      beam.rotation.y = Math.atan2(-dz, dx);
      glow.scale.x = length;
      glow.position.x = length / 2;
      beamUniforms.uLength.value = length;
      beamUniforms.uColor.value.setRGB(...color);
      core.material.color.setRGB(...color.map((c) => c * 1.6 + 1.6));
      sweeping = !reduced;
      this.sweep(reduced ? 1.2 : 0, 0);
      beam.visible = true;
    },
    sweep(progress, dt) {
      const length = beamUniforms.uLength.value;
      const head = length * progress;
      beamUniforms.uHead.value = head;
      core.scale.x = Math.max(0.001, Math.min(length - 0.3, head) - 0.15);
      core.position.x = 0.15;
      if (!sweeping || dt === 0) return;
      const { x, y, z } = beam.localToWorld(place.set(head, 0, 0));
      const color = beamUniforms.uColor.value.toArray();
      sparks({ x, y, z }, Math.ceil(dt * 260), 2.4, color, 0.7);
      if (progress >= 1) sweeping = false;
    },
    beamPower(value) {
      beamUniforms.uPower.value = value;
      beam.visible = value > 0.01;
      core.visible = value > 0.3;
    },
    confetti() {
      flakes = Array.from({ length: FOILS }, (_, i) => {
        const side = i % 2 ? 1 : -1;
        return {
          x: side * 2.1,
          y: 0,
          z: range(-0.4, 1.4),
          vx: -side * range(0.6, 3.4),
          vy: range(3.6, 7.6),
          vz: range(-3, 0.8),
          ax: range(0, 6),
          ay: range(0, 6),
          sx: range(-11, 11),
          sy: range(-6, 6),
          phase: range(0, 6),
          size: 1,
          still: false,
        };
      });
    },
    clear(reduced) {
      for (const flake of flakes) flake.leaving = true;
      if (reduced) flakes = [];
    },
    update(dt, time) {
      beamUniforms.uTime.value = time;
      particles = particles.filter((p) => (p.age += dt / p.life) < 1);
      particles.forEach((p, i) => {
        const slow = Math.exp(-p.drag * dt);
        p.vx *= slow;
        p.vz *= slow;
        p.vy = p.vy * slow - p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.z += p.vz * dt;
        if (p.gravity && p.y < 0.01) {
          p.y = 0.01;
          p.vy *= -0.4;
        }
        p.size += p.grow * dt;
        const fade = p.mote
          ? Math.sin(p.age * Math.PI) * (0.6 + 0.4 * Math.sin(time * 1.7 + i))
          : (1 - p.age) ** 1.4;
        iPosition.setXYZ(i, p.x, p.y, p.z);
        iVelocity.setXYZ(i, p.vx, p.vy, p.vz);
        iShape.setXYZ(i, p.size, p.stretch, p.soft);
        iColor.setXYZW(
          i,
          p.color[0] * fade,
          p.color[1] * fade,
          p.color[2] * fade,
          p.alpha * fade,
        );
      });
      geometry.instanceCount = particles.length;
      for (const attribute of [iPosition, iVelocity, iShape, iColor]) {
        attribute.needsUpdate = true;
      }

      flakes = flakes.filter((f) => f.size > 0.01);
      flakes.forEach((f, i) => {
        if (f.leaving) f.size = Math.max(0, f.size - dt * 3.4);
        if (!f.still) {
          f.phase += dt * 5;
          f.vx = f.vx * Math.exp(-1.5 * dt) + Math.sin(f.phase) * dt * 1.6;
          f.vz =
            f.vz * Math.exp(-1.5 * dt) + Math.cos(f.phase * 0.8) * dt * 1.6;
          f.vy = Math.max(f.vy - 9 * dt, -1.5 + Math.sin(f.phase) * 0.3);
          f.x += f.vx * dt;
          f.y += f.vy * dt;
          f.z += f.vz * dt;
          f.ax += f.sx * dt;
          f.ay += f.sy * dt;
          const reach = Math.max(Math.abs(f.x), Math.abs(f.z));
          const floor =
            reach < 1.5
              ? 0.012
              : reach < 1.78
                ? 0.09
                : reach < 1.95
                  ? 0
                  : GROUND;
          if (f.vy < 0 && f.y < floor) {
            f.y = floor + (i % 7) * 0.0015;
            f.still = true;
            f.ax = -Math.PI / 2 + range(-0.06, 0.06);
          }
        }
        matrix.compose(
          place.set(f.x, f.y, f.z),
          turn.setFromEuler(euler.set(f.ax, 0, f.ay)),
          size.setScalar(f.size),
        );
        foils.setMatrixAt(i, matrix);
      });
      foils.count = flakes.length;
      foils.instanceMatrix.needsUpdate = true;
    },
  };
}
