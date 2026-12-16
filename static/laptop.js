// The intro: a grey laptop in a neon city, seen from the front. Click it: the
// keyboard and the screen light up and the camera flies into the screen,
// which then becomes the page itself (the terminal, plain HTML).
//
// Three.js (vendor/three.js) is only loaded here, the first time a visitor
// arrives. Everything is drawn in code: no models or images to download.

const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const touch = matchMedia("(pointer: coarse)").matches;

// Laptop dimensions (scene units, ~10 cm each).
const W = 3.3;          // width
const D = 2.25;         // depth of the base
const BASE_T = 0.11;    // base thickness
const LID_H = 2.2;      // lid height
const LID_T = 0.055;    // lid thickness
const TILT = 0.27;      // the lid leans back this much past vertical (radians)
const DW = 3.04;        // display width
const DH = 1.9;         // display height (16:10)
const DISPLAY_Y = LID_H / 2 + 0.04; // display centre, up the lid (bigger chin)
const HINGE = [0, BASE_T + 0.005, -D / 2 + 0.07];

// Camera: where it waits (in front, a little above), and how it gets into the screen.
const LOOK = [0, 1.05, -0.35];
const AZIMUTH = 0;      // 0: straight in front; towards the right side is positive (radians)
const ELEVATION = 0.17;
const FLIGHT = reduced ? 1.2 : 2.9; // seconds

/// Show the laptop and wait for a click, then power it on and fly into the
/// screen. Resolves once the screen fills the page and the HTML page shows.
/// `fromScreen`: start inside the screen and fly out first (after poweroff).
/// `signal`: aborting it (the Skip button) removes the laptop at once.
/// Rejects without WebGL: the page then boots without the laptop.
export async function show({ text, fromScreen = false, signal }) {
  const skipped = new Promise((resolve) => signal?.addEventListener("abort", resolve, { once: true }));
  const ui = overlay(text);
  if (fromScreen) ui.root.classList.add("inside");
  document.body.append(ui.root);
  let stage;
  try {
    const THREE = await Promise.race([import("/vendor/three.js"), skipped]);
    if (signal?.aborted) return ui.close();
    stage = createStage(THREE, ui);
  } catch (error) {
    ui.close();
    throw error;
  }
  const play = async () => {
    if (fromScreen) {
      await stage.flyOut();
      ui.root.classList.remove("inside");
    }
    ui.ready();
    await ui.clicked();
    ui.root.classList.add("on");
    await stage.powerOn();
    // The screen fills the page: swap it for the page, which is just as black.
    ui.root.classList.add("done");
    await new Promise((r) => setTimeout(r, 350));
  };
  try {
    await Promise.race([play(), skipped]);
  } finally {
    stage.dispose();
    ui.close();
  }
}

// ---- The HTML around the 3D: label, HUD, scanlines ----

function overlay(text) {
  const root = document.createElement("div");
  root.id = "intro";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", text.title);
  const canvas = document.createElement("canvas");
  canvas.setAttribute("aria-hidden", "true");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "power";
  button.disabled = true;
  const label = touch ? text.tap : text.click;
  button.textContent = text.loading;
  const hud = (className, content) => {
    const el = document.createElement("div");
    el.className = `hud ${className}`;
    el.setAttribute("aria-hidden", "true");
    el.textContent = content;
    return el;
  };
  const status = hud("bottom-left", text.standby);
  const clock = hud("top-right", "");
  // Bottom right: the Skip button (commands.js), above all this.
  root.append(canvas, hud("top-left", "JOHANBASKOVEC.FR"), clock, status, button);
  const tick = () => (clock.textContent = new Date().toTimeString().slice(0, 8));
  tick();
  const timer = setInterval(tick, 1000);

  let resolveClick;
  const click = new Promise((r) => (resolveClick = r));
  const press = () => {
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = text.booting;
    resolveClick();
  };
  // Enter or Space work too, wherever the focus is, but on another button
  // (Skip). Keys stop here while the laptop is shown: the terminal behind
  // would take them as "skip the boot".
  const onKey = (e) => {
    if (e.key === "Tab" || (e.target instanceof HTMLButtonElement && !root.contains(e.target))) return;
    e.stopPropagation();
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      press();
    }
  };
  addEventListener("keydown", onKey, true);
  root.addEventListener("click", press);
  return {
    root,
    canvas,
    button,
    ready() {
      button.textContent = label;
      button.dataset.text = label;
      button.disabled = false;
      status.textContent = text.standby;
      root.classList.add("ready");
    },
    clicked: () => click,
    close() {
      clearInterval(timer);
      removeEventListener("keydown", onKey, true);
      root.remove();
    },
    /// Keep the label over the laptop's screen.
    place(x, y) {
      const half = button.offsetWidth / 2 + 6;
      button.style.left = `${Math.max(half, Math.min(innerWidth - half, x))}px`;
      button.style.top = `${y}px`;
    },
  };
}

// ---- The 3D scene ----

function createStage(THREE, ui) {
  const { Vector3 } = THREE;
  const renderer = new THREE.WebGLRenderer({ canvas: ui.canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.1;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0x12072a, 0.042);
  scene.environment = neonEnvironment(THREE, renderer);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.05, 300);

  const city = buildCity(THREE, scene);
  const laptop = buildLaptop(THREE);
  scene.add(laptop.group);
  scene.updateMatrixWorld(true);

  // ---- Lights: a cool white key light, a little neon on the edges ----
  scene.add(new THREE.HemisphereLight(0xb8b4ff, 0x08040e, 0.5));
  const key = new THREE.DirectionalLight(0xf2f5ff, 2.6);
  key.position.set(6, 8, 5);
  const fill = new THREE.DirectionalLight(0x9fdcff, 0.7);
  fill.position.set(-6, 3, 7);
  const rim = new THREE.DirectionalLight(0xff4fd8, 0.5);
  rim.position.set(-8, 3, 1);
  scene.add(key, fill, rim);

  // ---- Camera poses ----
  const look = new Vector3(...LOOK);
  const display = laptop.display; // centre, normal and up, in the scene
  const pointer = { x: 0, y: 0, sx: 0, sy: 0 };
  let start = 0; // time the page has been shown, for the idle sway

  function resize() {
    const w = innerWidth;
    const h = innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // Portrait screens: a wider vertical angle, so the laptop still fits across.
    const half = Math.atan(Math.tan((17.5 * Math.PI) / 180) / Math.min(1, camera.aspect));
    camera.fov = Math.min(75, (2 * half * 180) / Math.PI);
    camera.updateProjectionMatrix();
  }
  resize();
  addEventListener("resize", resize);
  const onPointer = (e) => {
    pointer.x = (e.clientX / innerWidth) * 2 - 1;
    pointer.y = (e.clientY / innerHeight) * 2 - 1;
  };
  addEventListener("pointermove", onPointer);

  /// Where the camera waits, gently swaying and following the mouse a little.
  function restPose(time, out) {
    const sway = reduced ? 0 : Math.sin(time * 0.23) * 0.07;
    const azimuth = AZIMUTH + sway - pointer.sx * 0.12;
    const elevation = ELEVATION + (reduced ? 0 : Math.sin(time * 0.17) * 0.025) + pointer.sy * 0.06;
    const distance = (2.35 / Math.sin((17.5 * Math.PI) / 180)) * (camera.aspect < 1 ? 1.12 : 1.05);
    return out.set(
      look.x + distance * Math.cos(elevation) * Math.sin(azimuth),
      look.y + distance * Math.sin(elevation),
      look.z + distance * Math.cos(elevation) * Math.cos(azimuth),
    );
  }

  /// Right in front of the screen, close enough for it to cover the page.
  function screenDistance() {
    const tan = Math.tan((camera.fov * Math.PI) / 360);
    return Math.min(DH / 2 / tan, DW / 2 / (tan * camera.aspect)) * 0.985;
  }

  // ---- Flying between the two ----
  const from = new Vector3();
  const control = new Vector3();
  const to = new Vector3();
  const target = new Vector3();
  const up = new Vector3();
  const worldUp = new Vector3(0, 1, 0);
  let flight = null; // { t0, direction: 1 in, -1 out, resolve }

  function flightPose(t) {
    // Quadratic Bezier: from where it waits, round to the front of the
    // screen, then straight in.
    restPose(start, from);
    to.copy(display.centre).addScaledVector(display.normal, screenDistance());
    control.copy(display.centre).addScaledVector(display.normal, from.distanceTo(display.centre) * 0.85);
    const e = ease(t);
    const a = (1 - e) * (1 - e);
    const b = 2 * (1 - e) * e;
    const c = e * e;
    camera.position.set(
      a * from.x + b * control.x + c * to.x,
      a * from.y + b * control.y + c * to.y,
      a * from.z + b * control.z + c * to.z,
    );
    // Turn towards the screen a little ahead of the move.
    const turn = ease(Math.min(1, t * 1.25));
    target.lerpVectors(look, display.centre, turn);
    up.lerpVectors(worldUp, display.up, turn).normalize();
    camera.up.copy(up);
    camera.lookAt(target);
  }

  // ---- Power: 0 off, 1 on ----
  let power = 0;
  let poweredAt = null;
  laptop.setPower(0, 0);

  // ---- The loop ----
  const label = new Vector3();
  let last = performance.now();
  let raf = 0;
  let disposed = false;
  function frame() {
    if (disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    pointer.sx += (pointer.x - pointer.sx) * Math.min(1, dt * 2.5);
    pointer.sy += (pointer.y - pointer.sy) * Math.min(1, dt * 2.5);
    if (!flight && !laptop.inside) start += dt;
    const time = now / 1000;

    // How far along the way into the screen: 0 waiting, 1 screen.
    let progress = laptop.inside ? 1 : 0;
    if (flight) {
      const t = Math.min(1, (now - flight.t0) / 1000 / FLIGHT);
      progress = flight.direction > 0 ? t : 1 - t;
      flightPose(progress);
      if (t >= 1) {
        const done = flight.resolve;
        flight = null;
        done();
      }
    } else if (laptop.inside) {
      flightPose(1);
    } else {
      camera.up.copy(worldUp);
      camera.position.copy(restPose(start, from));
      camera.lookAt(look);
    }

    if (poweredAt !== null) power = Math.min(1, (now - poweredAt) / 1000);
    // Close to the screen, its glass stops reflecting: it ends pure black.
    laptop.approach = Math.min(1, progress * 1.4);
    laptop.setPower(power, poweredAt === null ? 0 : (now - poweredAt) / 1000);
    laptop.blink(time);
    city.update(dt, time, power);

    // The label sits over the screen.
    label.copy(display.centre).project(camera);
    ui.place((label.x * 0.5 + 0.5) * innerWidth, (-label.y * 0.5 + 0.5) * innerHeight);

    renderer.render(scene, camera);
    raf = requestAnimationFrame(frame);
  }
  raf = requestAnimationFrame(frame);

  function fly(direction) {
    return new Promise((resolve) => (flight = { t0: performance.now(), direction, resolve }));
  }

  return {
    async flyOut() {
      // Poweroff: the page was the (black) screen; pull back to the laptop.
      laptop.inside = true;
      await new Promise((r) => setTimeout(r, 450));
      laptop.inside = false;
      await fly(-1);
    },
    async powerOn() {
      poweredAt = performance.now();
      await new Promise((r) => setTimeout(r, reduced ? 600 : 900));
      await fly(1);
      laptop.inside = true;
      await new Promise((r) => setTimeout(r, 120));
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      removeEventListener("resize", resize);
      removeEventListener("pointermove", onPointer);
      scene.traverse((o) => {
        o.geometry?.dispose();
        for (const m of [].concat(o.material ?? [])) {
          for (const value of Object.values(m)) if (value?.isTexture) value.dispose();
          m.dispose();
        }
      });
      scene.environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/// Small seeded random numbers, so the city is the same at every visit.
function random(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(THREE, width, height, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext("2d"), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/// What the metal reflects: a dark room with neon tubes.
function neonEnvironment(THREE, renderer) {
  const env = new THREE.Scene();
  env.add(new THREE.Mesh(new THREE.BoxGeometry(20, 20, 20), new THREE.MeshBasicMaterial({ color: 0x0b0714, side: THREE.BackSide })));
  const tube = (color, strength, w, h, x, y, z) => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.lookAt(0, 0, 0);
    env.add(mesh);
  };
  tube(0xffffff, 2.4, 10, 10, 0, 9.5, 0);
  tube(0xe6ecff, 1.4, 8, 5, 9, 4, 6);
  tube(0xe6ecff, 0.8, 8, 5, -9, 4, 6);
  tube(0xff2bd6, 1.6, 0.8, 10, -9, 2, -5);
  tube(0x00e5ff, 1.6, 0.8, 10, 9, 2, -4);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(env, 0.035).texture;
  pmrem.dispose();
  env.traverse((o) => (o.geometry?.dispose(), o.material?.dispose()));
  return texture;
}

// ---- The city: sky, skyline, neon grid floor, rain, floating dust ----

function buildCity(THREE, scene) {
  // Sky: a big sphere, dark violet with a pink glow at the horizon.
  const sky = canvasTexture(THREE, 16, 512, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    // Top to bottom; 0.5 is the horizon. The glow is above the buildings.
    g.addColorStop(0, "#020006");
    g.addColorStop(0.16, "#0a0320");
    g.addColorStop(0.3, "#2e0c55");
    g.addColorStop(0.4, "#7a1f78");
    g.addColorStop(0.49, "#c8418a");
    g.addColorStop(0.5, "#12072a");
    g.addColorStop(1, "#12072a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  scene.add(new THREE.Mesh(
    new THREE.SphereGeometry(150, 32, 16),
    new THREE.MeshBasicMaterial({ map: sky, side: THREE.BackSide, fog: false, toneMapped: false }),
  ));

  // Skyline: rings of buildings around the laptop, further and further away.
  // Nearer is darker, further is lost in the purple haze.
  const rings = [
    { radius: 75, height: 34, seed: 42, shade: "#3a1a5e", lit: 0.12, alpha: 0.4 },
    { radius: 50, height: 19, seed: 21, shade: "#1c0d38", lit: 0.18, alpha: 0.65 },
    { radius: 34, height: 10, seed: 7, shade: "#0a0517", lit: 0.22, alpha: 0.9 },
  ];
  for (const ring of rings) {
    const texture = canvasTexture(THREE, 2048, 512, (ctx, w, h) => drawSkyline(ctx, w, h, ring));
    texture.wrapS = THREE.RepeatWrapping;
    texture.repeat.x = 3;
    const mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(ring.radius, ring.radius, ring.height, 128, 1, true),
      new THREE.MeshBasicMaterial({ map: texture, side: THREE.BackSide, alphaTest: 0.4, toneMapped: false, fog: false }),
    );
    mesh.position.y = ring.height / 2 - 0.3;
    mesh.rotation.y = ring.seed;
    scene.add(mesh);
  }

  // Floor: dark and glossy, with a neon grid.
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ color: 0x07050c, roughness: 0.85, metalness: 0.2, envMapIntensity: 0.25 }),
  );
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);
  const gridTexture = canvasTexture(THREE, 128, 128, (ctx, w, h) => {
    ctx.strokeStyle = "rgba(255, 60, 220, 0.95)";
    ctx.lineWidth = 3;
    ctx.shadowColor = "#ff2bd6";
    ctx.shadowBlur = 6;
    ctx.strokeRect(0, 0, w, h);
  });
  gridTexture.wrapS = gridTexture.wrapT = THREE.RepeatWrapping;
  gridTexture.repeat.set(240, 240);
  const grid = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshBasicMaterial({ map: gridTexture, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  grid.rotation.x = -Math.PI / 2;
  grid.position.y = 0.002;
  scene.add(grid);

  // Under the laptop: a soft shadow, and a neon ring that pulses.
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(5, 4),
    new THREE.MeshBasicMaterial({ map: glowTexture(THREE, "0,0,0", 0.9), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(0, 0.006, -0.3);
  scene.add(shadow);
  const ringMaterial = new THREE.MeshBasicMaterial({ color: 0x00e5ff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(2.55, 2.6, 160), ringMaterial);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(0, 0.008, -0.2);
  const haloMaterial = new THREE.MeshBasicMaterial({ map: glowTexture(THREE, "0,229,255", 0.5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 7.5), haloMaterial);
  halo.rotation.x = -Math.PI / 2;
  halo.position.set(0, 0.004, -0.2);
  scene.add(ring, halo);

  // Rain, in the distance (not on the laptop).
  const DROPS = touch ? 700 : 1400;
  const rand = random(3);
  const drops = new Float32Array(DROPS * 6);
  for (let i = 0; i < DROPS; i++) {
    let x, z;
    do {
      x = (rand() - 0.5) * 70;
      z = (rand() - 0.5) * 70;
    } while (Math.hypot(x, z) < 6);
    const y = rand() * 24;
    drops.set([x, y, z, x + 0.06, y + 0.55, z + 0.02], i * 6);
  }
  const rainGeometry = new THREE.BufferGeometry();
  rainGeometry.setAttribute("position", new THREE.BufferAttribute(drops, 3));
  const rain = new THREE.LineSegments(rainGeometry, new THREE.LineBasicMaterial({ color: 0x8fb0ff, transparent: true, opacity: 0.35, toneMapped: false }));
  rain.frustumCulled = false;
  scene.add(rain);

  // Dust, glowing in the neon, floating up around the laptop.
  const MOTES = 140;
  const motes = new Float32Array(MOTES * 3);
  const colors = new Float32Array(MOTES * 3);
  for (let i = 0; i < MOTES; i++) {
    const angle = rand() * Math.PI * 2;
    const r = 1.8 + rand() * 4;
    motes.set([Math.cos(angle) * r, rand() * 4, Math.sin(angle) * r], i * 3);
    colors.set(rand() < 0.5 ? [1, 0.17, 0.84] : [0, 0.9, 1], i * 3);
  }
  const moteGeometry = new THREE.BufferGeometry();
  moteGeometry.setAttribute("position", new THREE.BufferAttribute(motes, 3));
  moteGeometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  const dust = new THREE.Points(moteGeometry, new THREE.PointsMaterial({
    size: 0.07, map: glowTexture(THREE, "255,255,255", 1), vertexColors: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false,
  }));
  dust.frustumCulled = false;
  scene.add(dust);

  return {
    update(dt, time, power) {
      if (!reduced) {
        for (let i = 0; i < DROPS; i++) {
          const o = i * 6;
          let y = drops[o + 1] - dt * 16;
          if (y < 0) y += 24;
          drops[o + 1] = y;
          drops[o + 4] = y + 0.55;
        }
        rainGeometry.attributes.position.needsUpdate = true;
        for (let i = 0; i < MOTES; i++) {
          const o = i * 3;
          motes[o + 1] += dt * (0.08 + (i % 7) * 0.02);
          motes[o] += Math.sin(time * 0.5 + i) * dt * 0.05;
          if (motes[o + 1] > 4) motes[o + 1] = 0;
        }
        moteGeometry.attributes.position.needsUpdate = true;
        gridTexture.offset.y = (time * 0.04) % 1;
      }
      const pulse = 0.55 + 0.25 * Math.sin(time * 1.6);
      ringMaterial.opacity = pulse + power * 0.4;
      haloMaterial.opacity = 0.35 + 0.15 * pulse + power * 0.35;
      ringMaterial.color.setHex(power > 0.2 ? 0xff2bd6 : 0x00e5ff);
    },
  };
}

function drawSkyline(ctx, w, h, { seed, shade, lit, alpha }) {
  const rand = random(seed);
  const windows = ["#ff2bd6", "#00e5ff", "#ffd166", "#b18cff", "#e8f1ff", "#e8f1ff", "#ffd166"];
  const neon = ["#ff2bd6", "#00e5ff", "#ff3b3b", "#b18cff", "#39ff88"];
  let x = 0;
  while (x < w) {
    const bw = 28 + rand() * 90;
    const bh = h * (0.22 + rand() * 0.72);
    const top = h - bh;
    ctx.fillStyle = shade;
    ctx.fillRect(x, top, bw, bh);
    // Stepped roofs on some.
    if (rand() < 0.4) ctx.fillRect(x + bw * 0.2, top - 14, bw * 0.6, 14);
    // Windows.
    for (let wy = top + 8; wy < h - 6; wy += 9) {
      const rowLit = rand() < 0.7;
      for (let wx = x + 5; wx < x + bw - 6; wx += 7) {
        if (rowLit && rand() < lit) {
          ctx.globalAlpha = (0.45 + rand() * 0.5) * alpha;
          ctx.fillStyle = windows[Math.floor(rand() * windows.length)];
          ctx.fillRect(wx, wy, 3, 4);
        }
      }
    }
    ctx.globalAlpha = 1;
    // A vertical neon sign.
    if (rand() < 0.3 && bh > h * 0.35) {
      const color = neon[Math.floor(rand() * neon.length)];
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      const sx = x + bw * (0.15 + rand() * 0.6);
      ctx.fillRect(sx, top + 20 + rand() * 30, 5, 40 + rand() * 90);
      ctx.shadowBlur = 0;
      ctx.globalAlpha = 1;
    }
    // A horizontal neon strip on the roof.
    if (rand() < 0.15) {
      const color = neon[Math.floor(rand() * neon.length)];
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
      ctx.fillStyle = color;
      ctx.fillRect(x + 4, top + 4, bw - 8, 3);
      ctx.shadowBlur = 0;
    }
    // A red light on the antenna.
    if (rand() < 0.25) {
      ctx.fillStyle = shade;
      ctx.fillRect(x + bw / 2, top - 40, 2, 40);
      ctx.fillStyle = "#ff3355";
      ctx.shadowColor = "#ff3355";
      ctx.shadowBlur = 8;
      ctx.fillRect(x + bw / 2 - 1, top - 43, 4, 4);
      ctx.shadowBlur = 0;
    }
    x += bw + rand() * 4;
  }
}

function glowTexture(THREE, rgb, alpha) {
  return canvasTexture(THREE, 128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, `rgba(${rgb},${alpha})`);
    g.addColorStop(0.45, `rgba(${rgb},${alpha * 0.45})`);
    g.addColorStop(1, `rgba(${rgb},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

// ---- The laptop ----

function roundedRect(THREE, w, h, r) {
  const s = new THREE.Shape();
  const x = -w / 2;
  const y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/// A rounded slab: w × h outline in XY, thickness t along Z, centred.
function slab(THREE, w, h, t, r, bevel) {
  const g = new THREE.ExtrudeGeometry(roundedRect(THREE, w - 2 * bevel, h - 2 * bevel, r), {
    depth: t - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 5, curveSegments: 12,
  });
  g.translate(0, 0, -(t - 2 * bevel) / 2);
  return g;
}

// Keyboard rows: [label, width in keys]. 15 keys wide.
const ROWS = [
  { height: 0.6, keys: [["esc", 1], ...Array.from({ length: 12 }, (_, i) => [`F${i + 1}`, 1]), ["prt", 1], ["del", 1]] },
  { keys: [..."`1234567890-=".split("").map((c) => [c, 1]), ["⌫", 2]] },
  { keys: [["tab", 1.5], ..."QWERTYUIOP[]".split("").map((c) => [c, 1]), ["\\", 1.5]] },
  { keys: [["caps", 1.75], ..."ASDFGHJKL;'".split("").map((c) => [c, 1]), ["enter", 2.25]] },
  { keys: [["shift", 2.25], ..."ZXCVBNM,./".split("").map((c) => [c, 1]), ["shift", 2.75]] },
  { keys: [["fn", 1], ["ctrl", 1], ["❖", 1], ["alt", 1.25], ["", 5.5], ["alt", 1.25], ["ctrl", 1], ["◀", 1], ["▲▼", 1], ["▶", 1]] },
];
const KW = 2.78;                 // keyboard width
const U = KW / 15;               // one key
const GAP = 0.024;
const KEY_H = 0.02;              // how far keys stand out
const KZ = -D / 2 + 0.2;         // back of the keyboard
const KD = U * (0.6 + 5);        // keyboard depth

function keyboardLayout() {
  const keys = [];
  let z = KZ;
  for (const row of ROWS) {
    const depth = U * (row.height ?? 1);
    let x = -KW / 2;
    for (const [label, width] of row.keys) {
      const w = U * width;
      if (label === "▲▼") {
        // Up and down share one key's space.
        keys.push({ label: "▲", x: x + w / 2, z: z + depth / 4, w, d: depth / 2 });
        keys.push({ label: "▼", x: x + w / 2, z: z + (depth * 3) / 4, w, d: depth / 2 });
      } else {
        keys.push({ label, x: x + w / 2, z: z + depth / 2, w, d: depth });
      }
      x += w;
    }
    z += depth;
  }
  return keys;
}

function buildLaptop(THREE) {
  const group = new THREE.Group();
  const aluminium = new THREE.MeshStandardMaterial({ color: 0xa9afb7, metalness: 0.62, roughness: 0.36 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x24272d, metalness: 0.6, roughness: 0.45 });

  // Base.
  const baseGeometry = slab(THREE, W, D, BASE_T, 0.12, 0.028);
  baseGeometry.rotateX(-Math.PI / 2);
  baseGeometry.translate(0, BASE_T / 2, 0);
  group.add(new THREE.Mesh(baseGeometry, aluminium));

  // Ports on the right side.
  const side = W / 2 + 0.0005;
  const port = (z, w, h) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.01, h, w), new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.8 }));
    mesh.position.set(side, BASE_T / 2, z);
    group.add(mesh);
  };
  port(-0.55, 0.1, 0.032);
  port(-0.38, 0.1, 0.032);
  port(-0.12, 0.16, 0.05);
  port(0.15, 0.05, 0.05);
  // The power light, on the front edge.
  const ledMaterial = new THREE.MeshBasicMaterial({ color: 0x0b1210, toneMapped: false });
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.018, 0.01), ledMaterial);
  led.position.set(W / 2 - 0.4, BASE_T / 2, D / 2 + 0.0005);
  group.add(led);

  // Keyboard: a well that glows between the keys, the keys, their letters.
  const keys = keyboardLayout();
  const wellGlow = canvasTexture(THREE, 256, 8, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, "#ff2bd6");
    g.addColorStop(0.5, "#8a4dff");
    g.addColorStop(1, "#00e5ff");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  const wellMaterial = new THREE.MeshStandardMaterial({ color: 0x0e1014, roughness: 0.9, emissive: 0xffffff, emissiveMap: wellGlow, emissiveIntensity: 0 });
  const well = new THREE.Mesh(new THREE.PlaneGeometry(KW + 0.05, KD + 0.05), wellMaterial);
  well.rotation.x = -Math.PI / 2;
  well.position.set(0, BASE_T + 0.0008, KZ + KD / 2);
  group.add(well);

  const keyMaterial = new THREE.MeshStandardMaterial({ color: 0x1c1f25, roughness: 0.55, metalness: 0.15, emissive: 0x1a0f33, emissiveIntensity: 0 });
  const caps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), keyMaterial, keys.length);
  const matrix = new THREE.Matrix4();
  keys.forEach((k, i) => {
    matrix.makeScale(k.w - GAP, KEY_H, k.d - GAP);
    matrix.setPosition(k.x, BASE_T + KEY_H / 2, k.z);
    caps.setMatrixAt(i, matrix);
  });
  group.add(caps);

  const legends = (lit) => canvasTexture(THREE, 2048, Math.round((2048 * KD) / KW), (ctx, w, h) => {
    const scale = w / KW;
    if (lit) {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, "#ff6be6");
      g.addColorStop(0.5, "#b99bff");
      g.addColorStop(1, "#6ff4ff");
      ctx.fillStyle = g;
      ctx.shadowColor = "#d9a6ff";
      ctx.shadowBlur = 10;
    } else {
      ctx.fillStyle = "#c9ced6";
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const k of keys) {
      if (!k.label) continue;
      const big = k.label.length === 1 && k.d > U * 0.7;
      ctx.font = `${big ? 600 : 500} ${Math.round(U * scale * (big ? 0.36 : 0.22))}px system-ui, sans-serif`;
      ctx.fillText(k.label, (k.x + KW / 2) * scale, (k.z - KZ) * scale);
    }
  });
  const legendGeometry = new THREE.PlaneGeometry(KW, KD);
  legendGeometry.rotateX(-Math.PI / 2);
  const legendOff = new THREE.MeshBasicMaterial({ map: legends(false), transparent: true, opacity: 0.55, depthWrite: false });
  const legendOn = new THREE.MeshBasicMaterial({ map: legends(true), transparent: true, opacity: 0, depthWrite: false, toneMapped: false, blending: THREE.AdditiveBlending });
  for (const material of [legendOff, legendOn]) {
    const mesh = new THREE.Mesh(legendGeometry, material);
    mesh.position.set(0, BASE_T + KEY_H + 0.0008, KZ + KD / 2);
    group.add(mesh);
  }
  // Light from the keyboard, in the air just above it.
  const hazeMaterial = new THREE.MeshBasicMaterial({ map: glowTexture(THREE, "170,110,255", 0.8), transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const haze = new THREE.Mesh(new THREE.PlaneGeometry(KW * 1.35, KD * 2.2), hazeMaterial);
  haze.rotation.x = -Math.PI / 2;
  haze.position.set(0, BASE_T + KEY_H + 0.004, KZ + KD / 2);
  group.add(haze);

  // Touchpad.
  const pad = new THREE.Mesh(
    new THREE.ShapeGeometry(roundedRect(THREE, 1.2, 0.68, 0.05), 8),
    new THREE.MeshStandardMaterial({ color: 0x8b9199, metalness: 0.75, roughness: 0.5 }),
  );
  pad.rotation.x = -Math.PI / 2;
  pad.position.set(0, BASE_T + 0.0008, KZ + KD + (D / 2 - KZ - KD) / 2 + 0.02);
  group.add(pad);

  // Hinge.
  const hinge = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, W * 0.82, 24), dark);
  hinge.rotation.z = Math.PI / 2;
  hinge.position.set(HINGE[0], HINGE[1] + 0.01, HINGE[2]);
  group.add(hinge);

  // Lid: hinged at the back, leaning back.
  const lid = new THREE.Group();
  lid.position.set(...HINGE);
  lid.rotation.x = -TILT;
  group.add(lid);
  const lidGeometry = slab(THREE, W, LID_H, LID_T, 0.12, 0.022);
  lidGeometry.translate(0, LID_H / 2, 0);
  lid.add(new THREE.Mesh(lidGeometry, aluminium));
  const front = LID_T / 2;
  const bezel = new THREE.Mesh(
    new THREE.ShapeGeometry(roundedRect(THREE, W - 0.07, LID_H - 0.07, 0.1), 8),
    new THREE.MeshStandardMaterial({ color: 0x060608, roughness: 0.18, metalness: 0.2 }),
  );
  bezel.position.set(0, LID_H / 2, front + 0.0006);
  lid.add(bezel);
  const webcam = new THREE.Mesh(new THREE.CircleGeometry(0.018, 16), new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.1, metalness: 0.5 }));
  webcam.position.set(0, DISPLAY_Y + DH / 2 + (LID_H - DISPLAY_Y - DH / 2) / 2, front + 0.0012);
  lid.add(webcam);

  // The display: a canvas, drawn as it powers on.
  const screenCanvas = document.createElement("canvas");
  screenCanvas.width = 1024;
  screenCanvas.height = 640;
  const sctx = screenCanvas.getContext("2d");
  const screenTexture = new THREE.CanvasTexture(screenCanvas);
  screenTexture.colorSpace = THREE.SRGBColorSpace;
  screenTexture.anisotropy = 8;
  const screenMaterial = new THREE.MeshBasicMaterial({ map: screenTexture, color: 0x000000, toneMapped: false });
  const displayMesh = new THREE.Mesh(new THREE.PlaneGeometry(DW, DH), screenMaterial);
  displayMesh.position.set(0, DISPLAY_Y, front + 0.001);
  lid.add(displayMesh);
  // Glass: reflects the neon while the screen is dark.
  const glassMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff, metalness: 1, roughness: 0.06, transparent: true, opacity: 0.16, depthWrite: false });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(DW, DH), glassMaterial);
  glass.position.set(0, DISPLAY_Y, front + 0.0016);
  lid.add(glass);
  // Its light on the keyboard.
  const screenLight = new THREE.PointLight(0x9db8ff, 0, 5, 2);
  screenLight.position.set(0, DISPLAY_Y, front + 0.6);
  lid.add(screenLight);

  let drawn = "";
  function drawScreen(mode, cursor) {
    const key = `${mode}${cursor}`;
    if (key === drawn) return;
    drawn = key;
    const { width: w, height: h } = screenCanvas;
    sctx.fillStyle = "#000";
    sctx.fillRect(0, 0, w, h);
    if (mode === "splash") {
      // A firmware logo, like a laptop maker's: the site's ">_".
      sctx.fillStyle = "#8ae234";
      sctx.font = "bold 170px 'DejaVu Sans Mono', monospace";
      sctx.textAlign = "center";
      sctx.textBaseline = "middle";
      sctx.shadowColor = "#8ae234";
      sctx.shadowBlur = 24;
      sctx.fillText(">_", w / 2, h / 2 - 20);
      sctx.shadowBlur = 0;
      sctx.fillStyle = "#8a8f98";
      sctx.font = "22px 'DejaVu Sans Mono', monospace";
      sctx.textAlign = "left";
      sctx.fillText("<F2> Setup   <F12> Boot menu", 34, h - 40);
    } else if (mode === "cursor" && cursor) {
      sctx.fillStyle = "#d3d7cf";
      sctx.fillRect(22, 44, 16, 4);
    }
    screenTexture.needsUpdate = true;
  }

  const lit = new THREE.Color();
  let lastTime = 0;
  let mode = "off";
  const laptop = {
    group,
    inside: false,
    approach: 0,
    display: { centre: new THREE.Vector3(), normal: new THREE.Vector3(), up: new THREE.Vector3() },
    /// `power` 0..1, `since` seconds since the button was pressed.
    setPower(power, since) {
      const on = since > 0;
      // The keyboard flickers on, then glows.
      const flicker = since < 0.55 && on ? (Math.sin(since * 90) > 0 ? 1 : 0.25) : 1;
      const k = smooth(0.1, 0.7, since) * flicker;
      wellMaterial.emissiveIntensity = k * 3.5;
      keyMaterial.emissiveIntensity = k;
      legendOn.opacity = k;
      legendOff.opacity = 0.55 * (1 - k);
      hazeMaterial.opacity = k * 0.3;
      ledMaterial.color.setHex(on ? 0x4dffb8 : 0x0b1210);
      // The screen: backlight, maker's logo, then a cursor.
      const backlight = smooth(0.05, 0.45, since);
      screenMaterial.color.copy(lit.setScalar(backlight));
      glassMaterial.opacity = 0.16 * (1 - backlight * 0.75) * Math.max(0, 1 - laptop.approach);
      screenLight.intensity = backlight * 2.5 + k * 0.5;
      mode = !on ? "off" : since < 1.6 ? "splash" : "cursor";
      if (!on) screenMaterial.color.setScalar(0);
    },
    blink(time) {
      lastTime = time;
      drawScreen(mode, Math.floor(lastTime * 2) % 2 === 0);
    },
  };

  // Where the display is, once the lid is in place.
  group.updateMatrixWorld(true);
  displayMesh.getWorldPosition(laptop.display.centre);
  laptop.display.normal.set(0, 0, 1).applyQuaternion(lid.quaternion).normalize();
  laptop.display.up.set(0, 1, 0).applyQuaternion(lid.quaternion).normalize();
  return laptop;
}
