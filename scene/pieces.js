import * as THREE from "../vendor/three.module.min.js";
import { makeProfile, skin } from "./geometry.js";
import { patchMaterial } from "./materials.js";
import { NOISE } from "./textures.js";

const ARM = 0.415;
const HALF_WIDTH = 0.102;
const HALF_HEIGHT = 0.098;
const BEVEL = 0.05;
const ROUND = 0.03;
const FILLET = 0.09;
const RING_HEIGHT = 0.17;
const POOL = 10;
const GRAVITY = 38;
const BOUNCE = 0.3;
const REACH = 0.36;

export const RING_INNER = 0.195;
export const RING_OUTER = 0.375;
export const PIECE_HEIGHT = { X: HALF_HEIGHT * 2, O: RING_HEIGHT };

export const CROSS_SDF = `
  float bar(vec2 q, vec2 size) {
    vec2 d = abs(q) - size + ${ROUND};
    return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0) - ${ROUND};
  }
  float cross2(vec2 p) {
    vec2 q = vec2(p.x + p.y, p.y - p.x) * 0.70710678;
    float a = bar(q, vec2(${ARM}, ${HALF_WIDTH}));
    float b = bar(q, vec2(${HALF_WIDTH}, ${ARM}));
    float h = max(${FILLET} - abs(a - b), 0.0) / ${FILLET};
    return min(a, b) - h * h * ${FILLET} * 0.25;
  }
`;

function cross2(x, y) {
  const bar = (qx, qy, sx, sy) => {
    const dx = Math.abs(qx) - sx + ROUND;
    const dy = Math.abs(qy) - sy + ROUND;
    return (
      Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) +
      Math.min(Math.max(dx, dy), 0) -
      ROUND
    );
  };
  const qx = (x + y) * Math.SQRT1_2;
  const qy = (y - x) * Math.SQRT1_2;
  const a = bar(qx, qy, ARM, HALF_WIDTH);
  const b = bar(qx, qy, HALF_WIDTH, ARM);
  const h = Math.max(FILLET - Math.abs(a - b), 0) / FILLET;
  return Math.min(a, b) - h * h * FILLET * 0.25;
}

function crossGeometry() {
  const soft = 0.006;
  const profile = makeProfile([
    [-BEVEL - soft, 0],
    [-BEVEL, soft * 0.4],
    [-soft * 0.4, BEVEL],
    [0, BEVEL + soft],
    [0, HALF_HEIGHT * 2 - BEVEL - soft],
    [-soft * 0.4, HALF_HEIGHT * 2 - BEVEL],
    [-BEVEL, HALF_HEIGHT * 2 - soft * 0.4],
    [-BEVEL - soft, HALF_HEIGHT * 2],
  ]).map((row) => ({ ...row, nx: -row.nx, ny: -row.ny }));
  const segments = 400;
  const e = 0.0005;
  const rows = profile.map((row) =>
    Array.from({ length: segments }, (_, i) => {
      const angle = (i / segments) * Math.PI * 2;
      const dx = Math.cos(angle);
      const dz = Math.sin(angle);
      let near = 0;
      let far = 0.6;
      for (let step = 0; step < 26; step++) {
        const middle = (near + far) / 2;
        if (cross2(dx * middle, dz * middle) < row.o) near = middle;
        else far = middle;
      }
      const x = dx * near;
      const z = dz * near;
      const gx = cross2(x + e, z) - cross2(x - e, z);
      const gz = cross2(x, z + e) - cross2(x, z - e);
      const size = Math.hypot(gx, gz);
      return {
        x,
        y: row.y,
        z,
        nx: (gx / size) * row.nx,
        ny: row.ny,
        nz: (gz / size) * row.nx,
        u: x,
        v: z,
      };
    }),
  );
  return skin(rows, [
    [0, -1],
    [rows.length - 1, 1],
  ]);
}

function ringGeometry() {
  const top = RING_HEIGHT;
  const cut = 0.032;
  const lip = 0.004;
  const middle = (RING_INNER + RING_OUTER) / 2;
  const profile = makeProfile([
    [RING_INNER + 0.01, 0],
    [RING_INNER, 0.01],
    [RING_INNER, top - cut - lip],
    [RING_INNER + lip * 0.4, top - cut],
    [RING_INNER + cut, top - lip * 0.4],
    [RING_INNER + cut + lip, top],
    [middle - 0.022, top],
    [middle - 0.018, top - 0.006],
    [middle - 0.01, top - 0.013],
    [middle, top - 0.016],
    [middle + 0.01, top - 0.013],
    [middle + 0.018, top - 0.006],
    [middle + 0.022, top],
    [RING_OUTER - cut - lip, top],
    [RING_OUTER - cut, top - lip * 0.4],
    [RING_OUTER - lip * 0.4, top - cut],
    [RING_OUTER, top - cut - lip],
    [RING_OUTER, 0.01],
    [RING_OUTER - 0.01, 0],
    [RING_INNER + 0.01, 0],
  ]);
  const segments = 128;
  return skin(
    profile.map((row) =>
      Array.from({ length: segments }, (_, i) => {
        const angle = (i / segments) * Math.PI * 2;
        const dx = Math.cos(angle);
        const dz = Math.sin(angle);
        return {
          x: dx * row.o,
          y: row.y,
          z: dz * row.o,
          nx: dx * row.nx,
          ny: row.ny,
          nz: dz * row.nx,
          u: i / segments,
          v: row.along,
        };
      }),
    ),
    [],
  );
}

const GLASS_HEAD = `
  uniform sampler2D uBehind;
  uniform mat4 projectionMatrix;
  uniform mat4 modelMatrix;
  uniform vec3 uAbsorb;
  uniform vec3 uTint;
  uniform float uGlow;
  uniform float uScatter;
  ${CROSS_SDF}
  float glass(vec3 p) {
    float side = cross2(p.xz);
    float lid = abs(p.y - ${HALF_HEIGHT}) - ${HALF_HEIGHT};
    return max(max(side, lid), (side + lid + ${BEVEL}) * 0.70710678);
  }
  vec3 glassNormal(vec3 p) {
    vec2 e = vec2(0.0012, -0.0012);
    return normalize(
      e.xyy * glass(p + e.xyy) + e.yyx * glass(p + e.yyx) +
      e.yxy * glass(p + e.yxy) + e.xxx * glass(p + e.xxx)
    );
  }
  vec3 seen(vec3 from, vec3 dir) {
    if (dir.y > -0.03) {
      return textureLod(envMap, envMapRotation * dir, roughnessToMip(0.06)).rgb * envMapIntensity;
    }
    vec3 hit = from + dir * max(from.y / -dir.y, 0.0);
    vec4 clip = projectionMatrix * viewMatrix * vec4(hit, 1.0);
    vec2 at = clip.xy / clip.w * 0.5 + 0.5;
    vec2 fringe = dir.xz * 0.0011;
    return vec3(
      texture2D(uBehind, at + fringe).r,
      texture2D(uBehind, at).g,
      texture2D(uBehind, at - fringe).b
    );
  }
`;

const GLASS_BODY = `
  {
    vec3 ray = normalize(vWorld - cameraPosition);
    vec3 face = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
    float grazing = clamp(1.0 - dot(-ray, face), 0.0, 1.0);
    float bounceOff = 0.04 + 0.96 * grazing * grazing * grazing * grazing * grazing;
    mat3 turn = mat3(modelMatrix);
    vec3 at = vLocal;
    vec3 dir = normalize(refract(ray, face, 1.0 / 1.5) * turn);
    float travel = 0.0;
    for (int bounce = 0; bounce < 3; bounce++) {
      float t = 0.006;
      for (int i = 0; i < 26; i++) {
        float inside = -glass(at + dir * t);
        if (inside < 0.0006) break;
        t += max(inside, 0.0015);
      }
      travel += t;
      at += dir * t;
      vec3 wall = glassNormal(at);
      vec3 away = refract(dir, -wall, 1.5);
      if (dot(away, away) > 0.001) {
        dir = away;
        break;
      }
      dir = reflect(dir, wall);
      at -= wall * 0.003;
    }
    vec3 from = (modelMatrix * vec4(at, 1.0)).xyz;
    vec3 light = min(seen(from, normalize(turn * dir)), vec3(3.0));
    vec3 through = light * exp(-uAbsorb * travel);
    float depth = 1.0 - exp(-travel * 5.0);
    through += uTint * depth * (uScatter + uGlow);
    totalDiffuse = through * (1.0 - bounceOff);
  }
`;

function createGlass() {
  const uniforms = {
    uBehind: { value: null },
    uAbsorb: { value: new THREE.Vector3(9, 3, 0.15) },
    uTint: { value: new THREE.Color(0.02, 0.2, 1) },
    uGlow: { value: 0 },
    uScatter: { value: 0.1 },
  };
  const material = patchMaterial(
    new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.035 }),
    "piece-glass",
    uniforms,
    "",
    {
      transmission_pars_fragment: GLASS_HEAD,
      transmission_fragment: GLASS_BODY,
    },
  );
  material.userData.uniforms = uniforms;
  return material;
}

function createGold() {
  const uniforms = { uGlow: { value: 0 } };
  const material = patchMaterial(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(1, 0.6, 0.24),
      metalness: 1,
      roughness: 0.1,
    }),
    "piece-gold",
    uniforms,
    `uniform float uGlow;\nvarying vec3 vFace;\n${NOISE}`,
    {
      roughnessmap_fragment: `
        float radius = length(vLocal.xz);
        float flatTop = smoothstep(0.96, 0.995, vFace.y);
        float groove = noise(vec2(radius * 420.0, 3.0));
        groove = mix(groove, 0.5, smoothstep(0.25, 0.9, fwidth(radius * 420.0)));
        float haze = fbm(vLocal.xz * 6.0);
        roughnessFactor = mix(0.07 + haze * 0.1, 0.24 + groove * 0.1, flatTop);
      `,
      normal_fragment_maps: `
        vec3 outward = vec3(vLocal.xz / max(radius, 0.001), 0.0).xzy;
        vec3 brushed = (viewMatrix * modelMatrix * vec4(outward, 0.0)).xyz;
        normal = normalize(normal + normalize(brushed) * (groove - 0.5) * 0.3 * flatTop);
      `,
      aomap_fragment: `
        float low = 0.4 + 0.6 * smoothstep(0.0, 0.11, vLocal.y);
        reflectedLight.indirectSpecular *= low;
        totalEmissiveRadiance += vec3(1.0, 0.42, 0.06) * uGlow * (0.06 + 0.24 * (1.0 - flatTop));
      `,
    },
  );
  const patch = material.onBeforeCompile;
  material.onBeforeCompile = (shader) => {
    patch(shader);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying vec3 vFace;\nvoid main() {")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvFace = normal;",
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      "void main() {",
      "uniform mat4 modelMatrix;\nvoid main() {",
    );
  };
  material.userData.uniforms = uniforms;
  return material;
}

export function cellPosition(index) {
  return { x: (index % 3) - 1, z: Math.floor(index / 3) - 1 };
}

const easeOut = (t) => 1 - (1 - t) ** 3;

export function createPieces(scene, onImpact) {
  const geometry = { X: crossGeometry(), O: ringGeometry() };
  const mirrorGlass = new THREE.MeshPhysicalMaterial({
    color: 0x0a3fd0,
    roughness: 0.15,
    emissive: 0x0a49ff,
    emissiveIntensity: 0.3,
  });
  const mirror = new THREE.Group();
  mirror.scale.y = -1;
  scene.add(mirror);
  const all = [];
  for (const mark of ["X", "O"]) {
    for (let i = 0; i < POOL; i++) {
      const material = mark === "X" ? createGlass() : createGold();
      const mesh = new THREE.Mesh(geometry[mark], material);
      const reflection = new THREE.Mesh(
        geometry[mark],
        mark === "X" ? mirrorGlass : material,
      );
      mesh.visible = false;
      reflection.visible = false;
      reflection.layers.set(1);
      scene.add(mesh);
      mirror.add(reflection);
      all.push({
        mark,
        mesh,
        reflection,
        uniforms: material.userData.uniforms,
        state: "idle",
        order: 0,
        wait: Infinity,
        x: 0,
        z: 0,
        yaw: 0,
        size: 1,
      });
    }
  }
  let order = 0;

  function land(piece) {
    piece.state = "rest";
    piece.y = 0;
    piece.tilt = 0;
  }

  function fall(piece, dt) {
    const steps = Math.max(1, Math.ceil(dt * 240));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      piece.speed -= GRAVITY * h;
      piece.y += piece.speed * h;
      if (piece.y > 0) continue;
      const hit = -piece.speed;
      piece.y = 0;
      piece.speed = hit * BOUNCE;
      piece.landed += 1;
      onImpact(piece, Math.min(1, hit / 16));
      if (piece.speed < 0.5) piece.speed = 0;
    }
    piece.age += dt;
    if (piece.landed === 0) {
      piece.tilt = 0.12 + 0.5 * Math.min(1, piece.y / 3);
    } else {
      piece.rattle += dt;
      piece.tilt = 0.12 * Math.exp(-piece.rattle * 7);
      piece.lean += dt * (9 + piece.rattle * 30);
      if (piece.rattle > 0.75) land(piece);
    }
    const settle = easeOut(Math.min(1, piece.age / 0.75));
    piece.yaw = piece.spin * (1 - settle);
  }

  function celebrate(piece, dt, reduced) {
    piece.age = reduced ? 9 : piece.age + dt;
    const rise = easeOut(Math.min(1, piece.age / 0.55));
    const turn = easeOut(Math.min(1, piece.age / 1.15));
    const idle = Math.min(1, piece.age / 1.6);
    const sway = reduced ? 0 : idle;
    piece.y = 0.3 * rise + Math.sin(piece.age * 1.9 + piece.x) * 0.025 * sway;
    piece.flip = turn * Math.PI * 2 + 0.3 * rise;
    piece.yaw = Math.sin(piece.age * 1.3 + piece.x * 0.8) * 0.28 * sway;
    const flare = reduced ? 0 : Math.max(0, 1 - piece.age / 0.7) ** 2;
    piece.glow =
      rise * (0.55 + 0.12 * Math.sin(piece.age * 2.6) * sway) + flare * 1.8;
  }

  const upright = new THREE.Vector3(0, 1, 0);
  const axis = new THREE.Vector3();
  const lean = new THREE.Quaternion();
  const flip = new THREE.Quaternion();

  function pose(piece) {
    const { mesh, reflection, uniforms } = piece;
    const lift = Math.sin(Math.abs(piece.tilt)) * REACH;
    mesh.position.set(piece.x, piece.y + lift + 0.001, piece.z);
    mesh.quaternion.setFromAxisAngle(upright, piece.yaw);
    axis.set(Math.cos(piece.lean), 0, Math.sin(piece.lean));
    mesh.quaternion.premultiply(lean.setFromAxisAngle(axis, piece.tilt));
    axis.set(1, 0, 0);
    mesh.quaternion.premultiply(flip.setFromAxisAngle(axis, piece.flip));
    mesh.scale.setScalar(piece.size);
    reflection.position.copy(mesh.position);
    reflection.quaternion.copy(mesh.quaternion);
    reflection.scale.copy(mesh.scale);
    uniforms.uGlow.value = piece.glow;
  }

  return {
    get visible() {
      return all.filter((p) => p.state !== "idle");
    },
    preview(shown) {
      for (const p of [all[0], all[POOL]]) {
        p.mesh.visible = shown;
        p.reflection.visible = shown;
        p.state = shown ? "rest" : "idle";
      }
    },
    setBehind(texture) {
      for (const p of all) {
        if (p.uniforms.uBehind) p.uniforms.uBehind.value = texture;
      }
    },
    setScatter(value) {
      for (const p of all) {
        if (p.uniforms.uScatter) p.uniforms.uScatter.value = value;
      }
    },
    showGlass(shown) {
      for (const p of all) {
        if (p.mark === "X") p.mesh.visible = shown && p.state !== "idle";
      }
    },
    place(index, mark, reduced) {
      const free = all
        .filter((p) => p.mark === mark && ["idle", "leave"].includes(p.state))
        .sort((a, b) => a.order - b.order)[0];
      const side = Math.random() < 0.5 ? -1 : 1;
      Object.assign(free, cellPosition(index), {
        index,
        order: ++order,
        state: "fall",
        y: 3.2,
        speed: -4,
        landed: 0,
        rattle: 0,
        age: 0,
        tilt: 0.6,
        lean: Math.random() * Math.PI * 2,
        spin: side * (0.9 + Math.random() * 0.5),
        yaw: 0,
        flip: 0,
        glow: 0,
        size: 1,
        wait: Infinity,
      });
      if (reduced) land(free);
      pose(free);
      free.mesh.visible = true;
      free.reflection.visible = true;
    },
    win(indices, delays) {
      indices.forEach((index, i) => {
        const piece = all.find(
          (p) => p.index === index && ["fall", "rest"].includes(p.state),
        );
        piece.wait = delays[i];
      });
    },
    clear(reduced) {
      for (const p of all) {
        if (p.state === "idle" || p.state === "leave") continue;
        p.state = reduced ? "idle" : "leave";
        p.wait = Infinity;
        p.age = -0.03 * p.index;
        p.from = p.y;
        p.mesh.visible = !reduced;
        p.reflection.visible = !reduced;
      }
    },
    update(dt, reduced) {
      for (const p of all) {
        p.wait -= dt;
        if (p.wait <= 0) {
          land(p);
          Object.assign(p, { state: "win", wait: Infinity, age: 0 });
        }
        if (p.state === "fall") fall(p, dt);
        else if (p.state === "win") celebrate(p, dt, reduced);
        else if (p.state === "leave") {
          p.age += dt;
          const t = Math.min(1, Math.max(0, p.age) / 0.34);
          p.y = p.from + t * t * 0.9;
          p.yaw += dt * 9 * t;
          p.size = Math.max(0.001, 1 - t * t);
          p.glow *= 1 - t;
          if (t === 1) {
            p.state = "idle";
            p.mesh.visible = false;
            p.reflection.visible = false;
          }
        }
        if (p.state !== "idle") pose(p);
      }
    },
  };
}
