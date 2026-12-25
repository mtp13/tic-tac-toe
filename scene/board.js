import * as THREE from "../vendor/three.module.min.js";
import { makeProfile, merge, sweepSquare } from "./geometry.js";
import { APPLY_SHADE, SHADE_HEAD, patchMaterial } from "./materials.js";
import { BOARD_SPAN, MARBLE_SPAN, NOISE } from "./textures.js";

const TABLE_Y = -0.5;

function arc(cx, cy, radius, from, to, steps) {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / steps;
    return [cx + Math.cos(angle) * radius, cy + Math.sin(angle) * radius];
  });
}

function woodGeometry() {
  const tileProfile = makeProfile([
    [-0.03, 0],
    [-0.012, 0],
    [-0.006, -0.002],
    [0, -0.01],
    [0.002, -0.06],
  ]);
  const tiles = [];
  for (const x of [-1, 0, 1]) {
    for (const z of [-1, 0, 1]) {
      tiles.push(
        sweepSquare({
          half: 0.492,
          radius: 0.02,
          profile: tileProfile,
          span: BOARD_SPAN,
          x,
          z,
          filled: true,
        }),
      );
    }
  }
  const frame = makeProfile([
    [0.03, -0.06],
    [0.03, 0.05],
    ...arc(0.05, 0.05, 0.02, Math.PI, Math.PI / 2, 5),
    [0.06, 0.07],
    [0.25, 0.07],
    [0.262, 0.07],
    [0.268, 0.066],
    [0.272, 0.056],
    ...arc(0.272, -0.054, 0.11, Math.PI / 2 - 0.05, 0.12, 12),
    ...arc(0.43, -0.03, 0.06, Math.PI, Math.PI * 1.45, 8),
    ...arc(0.42, -0.12, 0.035, Math.PI / 2, -Math.PI / 2, 10),
    [0.4, -0.165],
    [0.4, -0.33],
    ...arc(0.37, -0.36, 0.035, 0.3, -Math.PI / 2, 5),
  ]);
  return merge([
    ...tiles,
    sweepSquare({
      half: 1.5,
      radius: 0.03,
      profile: frame,
      span: BOARD_SPAN,
      unroll: 0.09,
    }),
  ]);
}

function cornerPlate() {
  const shape = new THREE.Shape();
  shape.moveTo(0.02, 0.02);
  shape.lineTo(-0.44, 0.02);
  shape.quadraticCurveTo(-0.5, 0.02, -0.5, -0.02);
  shape.quadraticCurveTo(-0.53, -0.055, -0.5, -0.09);
  shape.quadraticCurveTo(-0.5, -0.13, -0.44, -0.13);
  shape.lineTo(-0.27, -0.13);
  shape.quadraticCurveTo(-0.13, -0.13, -0.13, -0.27);
  shape.lineTo(-0.13, -0.44);
  shape.quadraticCurveTo(-0.13, -0.5, -0.09, -0.5);
  shape.quadraticCurveTo(-0.055, -0.53, -0.02, -0.5);
  shape.quadraticCurveTo(0.02, -0.5, 0.02, -0.44);
  shape.closePath();
  const plate = new THREE.ExtrudeGeometry(shape, {
    depth: 0.008,
    bevelEnabled: true,
    bevelSize: 0.007,
    bevelThickness: 0.007,
    bevelSegments: 3,
    curveSegments: 10,
  });
  plate.rotateX(-Math.PI / 2);
  return plate;
}

function lathe(points, segments = 40) {
  return new THREE.LatheGeometry(
    points.map(([x, y]) => new THREE.Vector2(x, y)),
    segments,
  );
}

function brassGeometry() {
  const parts = [];
  const add = (geometry, x, y, z) => {
    geometry.translate(x, y, z);
    parts.push(geometry);
  };
  for (const offset of [-0.5, 0.5]) {
    for (const turned of [false, true]) {
      const bar = new THREE.CapsuleGeometry(0.031, 2.98, 6, 20);
      bar.rotateZ(Math.PI / 2);
      if (turned) bar.rotateY(Math.PI / 2);
      add(bar, turned ? offset : 0, 0, turned ? 0 : offset);
    }
    for (const other of [-0.5, 0.5]) {
      add(
        lathe([
          [0.082, -0.02],
          [0.082, 0.02],
          [0.078, 0.026],
          [0.066, 0.028],
          [0.063, 0.034],
          [0.058, 0.05],
          [0.046, 0.063],
          [0.028, 0.072],
          [0, 0.076],
        ]),
        offset,
        0,
        other,
      );
    }
  }
  parts.push(
    sweepSquare({
      half: 1.5,
      radius: 0.03,
      span: 1,
      profile: makeProfile([
        [-0.02, -0.04],
        [-0.02, 0.03],
        ...arc(0.01, 0.045, 0.03, Math.PI, 0, 12),
        [0.04, 0.03],
      ]),
    }),
  );
  for (const [x, z, turn] of [
    [1, -1, 0],
    [-1, -1, 1],
    [-1, 1, 2],
    [1, 1, 3],
  ]) {
    const place = (geometry, dx, dz) => {
      geometry.translate(dx, 0, dz);
      geometry.rotateY((turn * Math.PI) / 2);
      add(geometry, x * 1.72, 0.07, z * 1.72);
    };
    place(cornerPlate(), 0, 0);
    for (const [dx, dz] of [
      [-0.055, 0.055],
      [-0.42, 0.055],
      [-0.055, 0.42],
    ]) {
      place(
        lathe(
          [
            [0.032, 0.012],
            [0.032, 0.02],
            [0.026, 0.026],
            [0.012, 0.03],
            [0, 0.031],
          ],
          24,
        ),
        dx,
        dz,
      );
    }
  }
  return merge(parts);
}

function slotGeometry() {
  const parts = [];
  for (const [x, z, turn] of [
    [1, -1, 0],
    [-1, -1, 1],
    [-1, 1, 2],
    [1, 1, 3],
  ]) {
    [
      [-0.055, 0.055, 0.5],
      [-0.42, 0.055, 1.9],
      [-0.055, 0.42, 1.1],
    ].forEach(([dx, dz, angle]) => {
      const slot = new THREE.BoxGeometry(0.05, 0.006, 0.009);
      slot.rotateY(angle);
      slot.translate(dx, 0.029, dz);
      slot.rotateY((turn * Math.PI) / 2);
      slot.translate(x * 1.72, 0.07, z * 1.72);
      parts.push(slot);
    });
  }
  return merge(parts);
}

export function createBrass(name, uniforms) {
  return patchMaterial(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(0.8, 0.53, 0.25),
      metalness: 1,
      roughness: 0.24,
    }),
    name,
    uniforms,
    `${SHADE_HEAD}${NOISE}`,
    {
      roughnessmap_fragment: `
        float smudge = fbm(vWorld.xz * 4.0 + vWorld.y * 3.0);
        float scratch = noise(vec2(dot(vWorld.xz, vec2(0.8, 0.6)) * 260.0, dot(vWorld.xz, vec2(-0.6, 0.8)) * 7.0));
        roughnessFactor = clamp(roughnessFactor + (smudge - 0.45) * 0.24 + scratch * 0.07, 0.07, 1.0);
        diffuseColor.rgb *= 0.86 + 0.2 * smudge;
      `,
      aomap_fragment: APPLY_SHADE,
    },
  );
}

export function createBoard(scene, textures, uniforms) {
  const wood = patchMaterial(
    new THREE.MeshPhysicalMaterial({
      roughness: 0.45,
      clearcoat: 1,
      clearcoatRoughness: 0.07,
    }),
    "board-wood",
    { ...uniforms, uBoard: { value: textures.board } },
    `${SHADE_HEAD}
    uniform sampler2D uBoard;
    uniform sampler2D uMirror;
    uniform vec2 uMirrorSize;
    varying vec2 vBoardUv;`,
    {
      map_fragment: `
        vec4 grain = texture2D(uBoard, vBoardUv);
        diffuseColor.rgb = grain.rgb * grain.rgb;
      `,
      roughnessmap_fragment: `
        roughnessFactor = grain.a;
      `,
      lights_fragment_maps: `
        vec2 mirrorAt = gl_FragCoord.xy / uMirrorSize;
        vec2 blur = 1.6 / uMirrorSize;
        vec4 mirrored = (
          texture2D(uMirror, mirrorAt + blur) +
          texture2D(uMirror, mirrorAt - blur) +
          texture2D(uMirror, mirrorAt + vec2(blur.x, -blur.y)) +
          texture2D(uMirror, mirrorAt + vec2(-blur.x, blur.y))
        ) * 0.25;
        float flatness = smoothstep(0.9, 0.99, dot(geometryClearcoatNormal, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)));
        mirrored *= flatness;
        clearcoatRadiance = clearcoatRadiance * (1.0 - mirrored.a) + mirrored.rgb * 1.7;
      `,
      aomap_fragment: `
        ${APPLY_SHADE}
        clearcoatSpecularDirect *= shade.rgb * (1.0 - flatness);
        reflectedLight.directDiffuse += max(shade.b - shade.r, 0.0) * vec3(0.003, 0.03, 0.17);
      `,
    },
  );
  const compile = wood.onBeforeCompile;
  wood.onBeforeCompile = (shader) => {
    compile(shader);
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying vec2 vBoardUv;\nvoid main() {")
      .replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvBoardUv = uv;",
      );
  };

  const leather = patchMaterial(
    new THREE.MeshPhysicalMaterial({ roughness: 0.5, specularIntensity: 0.4 }),
    "table-leather",
    { ...uniforms, uLeather: { value: textures.leather } },
    `${SHADE_HEAD}
    uniform sampler2D uLeather;`,
    {
      map_fragment: `
        vec4 hide = texture2D(uLeather, vWorld.xz * 0.62);
        float worn = texture2D(uLeather, vWorld.xz * 0.05 + 0.3).a;
        vec3 deep = vec3(0.001, 0.007, 0.022);
        vec3 lit = vec3(0.003, 0.026, 0.075);
        diffuseColor.rgb = mix(deep, lit, smoothstep(0.05, 0.75, hide.b)) * (0.88 + 0.24 * worn);
      `,
      roughnessmap_fragment: `
        roughnessFactor = 0.68 - hide.b * 0.2 + (worn - 0.5) * 0.04;
      `,
      normal_fragment_maps: `
        vec3 bumped = vec3(hide.x - 0.5, 1.15, hide.y - 0.5);
        normal = normalize((viewMatrix * vec4(bumped, 0.0)).xyz);
      `,
      aomap_fragment: `
        ${APPLY_SHADE}
        float nook = contact(vWorld.xz);
        reflectedLight.directDiffuse *= 0.4 + 0.6 * nook;
        reflectedLight.indirectDiffuse *= nook;
        reflectedLight.indirectSpecular *= nook;
      `,
    },
  );
  const marble = patchMaterial(
    new THREE.MeshPhysicalMaterial({
      roughness: 0.32,
      clearcoat: 0.6,
      clearcoatRoughness: 0.12,
    }),
    "table-marble",
    { ...uniforms, uMarble: { value: textures.marble } },
    `${SHADE_HEAD}
    uniform sampler2D uMarble;`,
    {
      map_fragment: `
        vec3 stone = texture2D(uMarble, vWorld.xz / ${MARBLE_SPAN.toFixed(1)} + vec2(0.42, 0.61)).rgb;
        diffuseColor.rgb = stone * stone;
      `,
      aomap_fragment: `
        ${APPLY_SHADE}
        float nook = contact(vWorld.xz);
        reflectedLight.directDiffuse *= 0.4 + 0.6 * nook;
        reflectedLight.indirectDiffuse *= nook;
        reflectedLight.indirectSpecular *= nook;
        clearcoatSpecularIndirect *= nook;
      `,
    },
  );
  for (const material of [leather, marble]) {
    const patch = material.onBeforeCompile;
    material.onBeforeCompile = (shader) => {
      patch(shader);
      shader.fragmentShader = shader.fragmentShader.replace(
        "void main() {",
        `uniform vec3 uPool;
        uniform vec3 uFar;
        float contact(vec2 p) {
          vec2 q = abs(p) - 1.86;
          float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
          return 1.0 - 0.9 * exp(-max(d, 0.0) * 2.6);
        }
        void main() {`,
      );
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `float farAway = length(vWorld.xz);
        outgoingLight *= mix(vec3(1.0), uPool, smoothstep(1.6, 8.0, farAway));
        outgoingLight = mix(outgoingLight, uFar, smoothstep(9.0, 24.0, farAway));
        #include <opaque_fragment>`,
      );
    };
  }

  const woodMesh = new THREE.Mesh(woodGeometry(), wood);
  const brassMesh = new THREE.Mesh(
    brassGeometry(),
    createBrass("board-brass", uniforms),
  );
  const slots = new THREE.Mesh(
    slotGeometry(),
    new THREE.MeshStandardMaterial({ color: 0x120a04, roughness: 0.9 }),
  );
  const table = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), leather);
  table.rotation.x = -Math.PI / 2;
  table.position.y = TABLE_Y;
  for (const mesh of [woodMesh, brassMesh]) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
  }
  table.receiveShadow = true;
  scene.add(woodMesh, brassMesh, slots, table);

  return {
    setTable(kind) {
      table.material = kind === "marble" ? marble : leather;
    },
  };
}
