import * as THREE from "../vendor/three.module.min.js";
import { createBoard } from "./board.js";
import { createEffects } from "./effects.js";
import { PIECE_HEIGHT, cellPosition, createPieces } from "./pieces.js";
import { createPost } from "./post.js";
import { createShade } from "./shade.js";
import { createTextures } from "./textures.js";
import { THEMES } from "./themes.js";

const SUN = new THREE.Vector3(-0.62, 1, -0.5).normalize();
const MIN_QUALITY = 0.5;
const INTRO_SECONDS = 1.7;
const WIN_DELAY = 0.62;
const SWEEP_SECONDS = 0.55;
const BEAM_COLORS = { X: [0.5, 1.7, 5], O: [5, 2.3, 0.5] };
const LAMP_COLORS = { X: 0x4c8dff, O: 0xffa53a };

function bakeEnvironment(renderer, room) {
  const studio = new THREE.Scene();
  const add = (geometry, color, side = THREE.FrontSide) => {
    const mesh = new THREE.Mesh(
      geometry,
      new THREE.MeshBasicMaterial({ color: new THREE.Color(...color), side }),
    );
    studio.add(mesh);
    return mesh;
  };
  const aim = (mesh, azimuth, elevation, distance) => {
    const flat = Math.cos(elevation) * distance;
    mesh.position.set(
      Math.sin(azimuth) * flat,
      Math.sin(elevation) * distance,
      -Math.cos(azimuth) * flat,
    );
    mesh.lookAt(0, 0, 0);
  };
  add(new THREE.SphereGeometry(50, 32, 16), room.wall, THREE.BackSide);
  add(
    new THREE.SphereGeometry(48, 32, 16, 0, Math.PI * 2, Math.PI * 0.53),
    room.floor,
    THREE.BackSide,
  );
  for (const x of [-1, 0, 1]) {
    for (const y of [0, 1]) {
      aim(
        add(new THREE.PlaneGeometry(4.6, 5), room.window),
        -0.22 + x * 0.3,
        0.42 + y * 0.29,
        20,
      );
    }
  }
  const lamp = add(new THREE.SphereGeometry(2.4, 24, 16), room.lamp);
  lamp.position.copy(SUN).multiplyScalar(24);
  aim(add(new THREE.PlaneGeometry(3, 18), room.strip), 1.75, 0.5, 20);
  aim(add(new THREE.PlaneGeometry(9, 3), room.strip), 2.9, 0.75, 20);
  for (let i = 0; i < 16; i++) {
    aim(
      add(new THREE.SphereGeometry(0.26, 10, 8), room.bulb),
      (i / 16) * Math.PI * 2 + 0.2,
      0.3 + 0.16 * Math.sin(i * 2.4),
      20,
    );
  }
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(studio, 0, 0.1, 100, { size: 256 });
  generator.dispose();
  for (const { geometry, material } of studio.children) {
    geometry.dispose();
    material.dispose();
  }
  return target;
}

export function createScene(canvas, boardEl, theme) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.5, 60);
  const post = createPost();
  const textures = createTextures();
  const shade = createShade(SUN);
  const buffer = () =>
    new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
  const behind = buffer();
  const mirror = buffer();
  let environment = null;
  const uniforms = {
    ...shade.uniforms,
    uMirror: { value: mirror.texture },
    uMirrorSize: { value: new THREE.Vector2(1, 1) },
    uPool: { value: new THREE.Vector3() },
    uFar: { value: new THREE.Color() },
  };
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

  const sun = new THREE.DirectionalLight(0xffffff, 1);
  sun.position.copy(SUN).multiplyScalar(8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -3,
    right: 3,
    top: 3,
    bottom: -3,
    near: 2,
    far: 14,
  });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.008;
  sun.shadow.radius = 3;
  const fill = new THREE.DirectionalLight(0xffffff, 1);
  fill.position.set(5, 5, 6);
  const lamps = [0, 1, 2].map(() => new THREE.PointLight(0xffffff, 0, 4, 1.6));
  for (const light of [sun, fill, ...lamps]) light.layers.enable(1);
  scene.add(sun, fill, ...lamps);

  const board = createBoard(scene, textures, uniforms);
  const effects = createEffects(scene);
  const pieces = createPieces(scene, (piece, strength) => {
    effects.thump(piece, strength, BEAM_COLORS[piece.mark]);
    shake = Math.max(shake, strength * 0.014);
  });
  pieces.setBehind(behind.texture);

  let look = THEMES[theme];
  let quality = MIN_QUALITY;
  let distance = 8;
  let tilt = 0.6;
  let time = 0;
  let intro = motion.matches ? INTRO_SECONDS : 0;
  let shake = 0;
  let awake = 0;
  let dirty = true;
  let win = null;
  let drama = 0;
  let orbit = 0;
  let last = performance.now();
  let steady = false;
  const speed = {
    skip: 3,
    frames: [],
    total: 0,
    before: 0,
    quality: 1,
    settled: false,
  };

  function wake(seconds) {
    awake = Math.max(awake, seconds);
    dirty = true;
  }

  function resize() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const css = new DOMMatrix(getComputedStyle(boardEl).transform);
    tilt = Math.atan2(css.m23, css.m22);
    const unit = boardEl.offsetWidth / 3;
    const eye = -Math.cos(tilt) / css.m34;
    distance = eye / unit;
    const stage = boardEl.parentElement.getBoundingClientRect();
    const middleX = stage.left + boardEl.offsetLeft + boardEl.offsetWidth / 2;
    const middleY = stage.top + boardEl.offsetTop + boardEl.offsetHeight / 2;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(height / 2 / eye));
    camera.aspect = width / height;
    camera.setViewOffset(
      width,
      height,
      width / 2 - middleX,
      height / 2 - middleY,
      width,
      height,
    );
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2) * quality);
    renderer.setSize(width, height, false);
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    post.resize(size.x, size.y, width, height, quality < 0.7 ? 0 : 4);
    behind.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
    mirror.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
    dirty = true;
  }

  function setQuality(value) {
    quality = value;
    speed.skip = 3;
    speed.frames = [];
    speed.total = 0;
    resize();
  }

  function watchSpeed(frameSeconds) {
    if (speed.settled) return;
    if (speed.skip > 0) {
      speed.skip -= 1;
      return;
    }
    speed.frames.push(frameSeconds);
    speed.total += Math.min(0.25, frameSeconds);
    if (speed.total < 1) return;
    speed.frames.sort((a, b) => a - b);
    const typical = speed.frames[speed.frames.length >> 1];
    speed.frames = [];
    speed.total = 0;
    if (speed.before && typical > speed.before * 0.92) {
      speed.settled = true;
      setQuality(speed.quality);
      return;
    }
    speed.before = 0;
    if (typical > 0.021 && quality > MIN_QUALITY) {
      speed.before = typical;
      speed.quality = quality;
      const step = THREE.MathUtils.clamp(Math.sqrt(0.016 / typical), 0.5, 0.85);
      setQuality(Math.max(MIN_QUALITY, quality * step));
    }
  }

  function placeCamera(reduced) {
    const open = 1 - Math.min(1, intro / INTRO_SECONDS);
    const swing = open ** 3;
    const sway = reduced ? 0 : drama;
    const angle = tilt + swing * 0.5 + sway * 0.05;
    const around = swing * 0.7 + sway * Math.sin(orbit * 0.5) * 0.13;
    const away = distance * (1 + swing * 0.35 - sway * 0.07);
    camera.position.set(
      Math.sin(around) * Math.sin(angle) * away,
      Math.cos(angle) * away,
      Math.cos(around) * Math.sin(angle) * away,
    );
    camera.up.set(-Math.sin(around), 0, -Math.cos(around));
    camera.lookAt(0, 0, 0);
    camera.position.x += (Math.random() - 0.5) * shake;
    camera.position.y += (Math.random() - 0.5) * shake;
  }

  function light() {
    sun.color.setHex(look.sun.color);
    sun.intensity = look.sun.intensity * (1 - drama * 0.74);
    fill.color.setHex(look.fill.color);
    fill.intensity = look.fill.intensity * (1 - drama * 0.5);
    scene.environmentIntensity = look.environment * (1 - drama * 0.62);
    for (const lamp of lamps) lamp.intensity = 0;
  }

  function updateWin(dt, reduced) {
    drama = THREE.MathUtils.clamp(
      reduced ? Number(Boolean(win)) : drama + (win ? dt * 1.7 : -dt * 3.2),
      0,
      1,
    );
    light();
    orbit = drama === 0 ? 0 : orbit + dt;
    if (!win) {
      effects.beamPower(0);
      return;
    }
    const before = win.age;
    win.age += dt;
    const since = win.age - WIN_DELAY;
    if (since < 0 && !reduced) return;
    const progress = reduced ? 1.2 : (since / SWEEP_SECONDS) * 1.05;
    if (before < WIN_DELAY || reduced) {
      effects.startBeam(
        win.from,
        win.to,
        win.y,
        BEAM_COLORS[win.mark],
        reduced,
      );
    }
    if (progress < 1.2) effects.sweep(progress, dt);
    const flash = reduced ? 0 : Math.max(0, 1 - (since - SWEEP_SECONDS) / 0.6);
    const lit = Math.min(1, since / SWEEP_SECONDS) || 0;
    effects.beamPower(
      reduced ? 0.6 : 0.8 + 0.12 * Math.sin(time * 5) + flash * 0.8,
    );
    win.cells.forEach((cell, i) => {
      const reached = reduced ? 1 : THREE.MathUtils.clamp(lit * 3 - i, 0, 1);
      lamps[i].color.setHex(LAMP_COLORS[win.mark]);
      lamps[i].position.set(cell.x, 1.15, cell.z + 0.1);
      lamps[i].intensity = reached * (3.2 + flash * 5);
    });
    if (!win.burst && since >= SWEEP_SECONDS && !reduced) {
      win.burst = true;
      for (const cell of win.cells) {
        effects.burst({ ...cell, y: win.y }, BEAM_COLORS[win.mark]);
      }
      const middle = new THREE.Vector3(
        win.cells[1].x,
        win.y,
        win.cells[1].z,
      ).project(camera);
      const unit = boardEl.offsetWidth / 3;
      post.shockwave(
        (middle.x * 0.5 + 0.5) * canvas.clientWidth,
        (0.5 - middle.y * 0.5) * canvas.clientHeight,
        unit * 5,
        unit * 0.16,
        0.9,
      );
      shake = 0.03;
      if (win.confetti) effects.confetti();
    }
  }

  function draw(dt) {
    shade.render(renderer, pieces.visible);
    renderer.setRenderTarget(mirror);
    renderer.clear();
    camera.layers.set(1);
    renderer.render(scene, camera);
    camera.layers.set(0);
    pieces.showGlass(false);
    uniforms.uMirrorSize.value.set(behind.width, behind.height);
    renderer.setRenderTarget(behind);
    renderer.clear();
    renderer.render(scene, camera);
    pieces.showGlass(true);
    uniforms.uMirrorSize.value.set(post.target.width, post.target.height);
    renderer.setRenderTarget(post.target);
    renderer.setClearColor(uniforms.uFar.value, 1);
    renderer.clear();
    renderer.setClearColor(0x000000, 0);
    renderer.render(scene, camera);
    post.render(renderer, time, dt);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const reduced = motion.matches;
    const busy =
      !reduced &&
      (awake > 0 || win || drama > 0 || intro < INTRO_SECONDS || effects.busy);
    if (!busy && !dirty && (reduced || now - last < 30)) return;
    const seconds = (now - last) / 1000;
    last = now;
    if (busy && steady) watchSpeed(seconds);
    steady = busy;
    const dt = THREE.MathUtils.clamp(seconds, 0, 0.05);
    dirty = false;
    awake -= dt;
    time += dt;
    intro = reduced ? INTRO_SECONDS : intro + dt;
    shake = reduced ? 0 : shake * Math.exp(-dt * 11);
    scene.environmentRotation.y = reduced ? 0 : Math.sin(time * 0.22) * 0.1;
    pieces.update(dt, reduced);
    if (!reduced) effects.motes(look === THEMES.dark ? 46 : 0);
    updateWin(dt, reduced);
    effects.update(dt, time);
    placeCamera(reduced);
    draw(dt);
  }

  function warmUp() {
    placeCamera(true);
    pieces.preview(true);
    effects.preview(true);
    draw(0);
    pieces.preview(false);
    effects.preview(false);
    const gl = renderer.getContext();
    const pixel = new Uint8Array(4);
    const finish = () =>
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    finish();
    const start = performance.now();
    draw(0);
    finish();
    if (performance.now() - start < 60) setQuality(1);
  }

  function applyTheme() {
    environment?.dispose();
    environment = bakeEnvironment(renderer, look.room);
    scene.environment = environment.texture;
    board.setTable(look.table);
    uniforms.uPool.value.set(...look.pool);
    uniforms.uFar.value.setRGB(...look.far);
    pieces.setScatter(look.scatter);
    post.setLook(look.look);
    dirty = true;
  }

  canvas.addEventListener("webglcontextrestored", () => {
    renderer.setClearColor(0x000000, 0);
    textures.bake(renderer);
    applyTheme();
    renderer.shadowMap.needsUpdate = true;
  });

  textures.bake(renderer);
  applyTheme();
  resize();
  light();
  warmUp();
  last = performance.now();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  observer.observe(boardEl.parentElement);
  observer.observe(boardEl);
  requestAnimationFrame(frame);

  return {
    setTheme(name) {
      look = THEMES[name];
      applyTheme();
    },
    place(index, mark) {
      pieces.place(index, mark, motion.matches);
      wake(1.6);
    },
    win(indices, mark, confetti) {
      const cells = indices.map(cellPosition);
      const step = SWEEP_SECONDS / 3;
      win = {
        cells,
        mark,
        confetti,
        from: cells[0],
        to: cells[2],
        y: 0.3 + PIECE_HEIGHT[mark] / 2,
        age: 0,
        burst: false,
      };
      pieces.win(
        indices,
        motion.matches
          ? [0, 0, 0]
          : cells.map((_, i) => WIN_DELAY + step * (i + 0.6)),
      );
      wake(1);
    },
    clear() {
      win = null;
      pieces.clear(motion.matches);
      effects.clear(motion.matches);
      wake(1);
    },
  };
}
