import * as T from 'three';

const interval = 130;
const crossing = 12;

// Time comes from the island clock, which stops when the view is hidden.
// The team starts just beyond the open edge of the editor or the dashboard.
export function flight(elapsed: number, fromRight: boolean) {
  const pass = Math.floor(elapsed / interval);
  const progress = (elapsed - pass * interval) / crossing;
  if (progress < 0 || progress >= 1) return null;
  const direction = fromRight !== (pass % 2 === 1) ? -1 : 1;
  return {progress, direction, pass};
}

export function festiveFlights(horizon: T.Group) {
  let start: number | undefined;
  let sleigh: ReturnType<typeof makeSleigh> | undefined;
  let fromRight = false;
  return (
    seconds: number,
    enabled: boolean,
    aspect: number,
    compact: boolean,
    editor: boolean,
    fog: number,
  ) => {
    if (!enabled || seconds === 0) {
      start = undefined;
      if (sleigh) sleigh.group.visible = false;
      return;
    }
    if (start === undefined) {
      start = seconds;
      fromRight = editor;
    }
    const trip = flight(seconds - start, fromRight);
    if (!trip) {
      if (sleigh) sleigh.group.visible = false;
      return;
    }
    if (!sleigh) {
      sleigh = makeSleigh();
      horizon.add(sleigh.group);
    }
    const {progress, direction, pass} = trip;
    const {group} = sleigh;
    group.visible = true;
    const scale = Math.min(0.031, aspect * 0.038);
    const span = aspect + 17 * scale;
    const x = progress * span - 11 * scale;
    const phase = Math.PI * progress;
    // Leave clearance for the toolbar along the top of the editor.
    const arc =
      (compact ? 0.56 : editor ? 0.775 : 0.8) + 0.065 * Math.sin(phase) + 0.018 * Math.sin(phase * 3 + pass);
    group.position.set(direction > 0 ? x : aspect - x, arc, 0.3);
    group.scale.set(direction * scale, scale, scale);
    group.rotation.z = direction * (0.095 * Math.cos(phase) + 0.025 * Math.sin(phase * 3 + pass));
    sleigh.draw(seconds, fog);
  };
}

// Two instanced meshes for the whole procession, including harnesses, hooves and sparks.
// Bake a soft key light into the unit shapes so the house's lamps don't light the sky.
function makeSleigh() {
  const group = new T.Group();
  group.name = 'Winter sleigh';
  const material = new T.MeshBasicMaterial({vertexColors: true, fog: false, toneMapped: false});
  function batch(geometry: T.BufferGeometry, capacity: number) {
    const n = geometry.getAttribute('normal');
    const rgb = new T.BufferAttribute(new Float32Array(n.count * 3), 3);
    for (let i = 0; i < n.count; i++) {
      const v = 0.68 + n.getY(i) * 0.28 + n.getZ(i) * 0.15;
      rgb.setXYZ(i, v, v, v + 0.05);
    }
    geometry.setAttribute('color', rgb);
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(mesh);
    return mesh;
  }
  const balls = batch(new T.IcosahedronGeometry(1, 1), 128);
  const rods = batch(new T.CylinderGeometry(1, 1, 2, 7), 128);
  const pose = new T.Object3D();
  const color = new T.Color();
  const red = 0xe52b38,
    wine = 0x941b33,
    gold = 0xffbf42,
    ice = 0xfff7e4,
    dark = 0x321d32;
  let painted = false;
  function part(
    mesh: T.InstancedMesh,
    tint: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    angle = 0,
  ) {
    pose.position.set(x, y, z);
    pose.scale.set(w, h, d);
    pose.rotation.z = angle;
    pose.updateMatrix();
    if (!painted) mesh.setColorAt(mesh.count, color.setHex(tint));
    mesh.setMatrixAt(mesh.count++, pose.matrix);
  }
  function rod(tint: number, x: number, y: number, u: number, v: number, z: number, radius: number) {
    part(
      rods,
      tint,
      (x + u) / 2,
      (y + v) / 2,
      z,
      radius,
      Math.hypot(u - x, v - y) / 2,
      radius,
      Math.atan2(x - u, v - y),
    );
  }
  function deer(x: number, y: number, stride: number) {
    const coat = 0xbd693b,
      velvet = 0x693638;
    // Opposing pairs extend, tuck at the knee and sweep back in flight.
    for (const side of [-1, 1]) {
      for (const end of [-1, 1]) {
        const beat = stride + side * 0.63 + end * 0.42;
        const hip = x + end * 0.41;
        const knee = hip + 0.39 * Math.sin(beat) + end * 0.19;
        const ankle = knee + 0.44 * Math.sin(beat - 0.85) - 0.19;
        const h = y - 0.48 + 0.12 * Math.cos(beat);
        const foot = h - 0.36 + 0.15 * Math.sin(beat - 1.4);
        const z = side * 0.12;
        rod(side > 0 ? coat : velvet, hip, y, knee, h, z, 0.088);
        rod(velvet, knee, h, ankle, foot, z, 0.058);
        part(balls, dark, ankle, foot, z, 0.1, 0.07, 0.09);
      }
    }
    part(balls, ice, x - 0.72, y + 0.14, 0, 0.21, 0.11, 0.13, -0.42);
    part(balls, coat, x, y, 0, 0.74, 0.34, 0.36);
    part(balls, coat, x + 0.5, y + 0.29, 0, 0.25, 0.5, 0.27, -0.43);
    part(balls, ice, x + 0.69, y + 0.28, 0.05, 0.12, 0.34, 0.2, -0.36);
    part(balls, red, x + 0.57, y + 0.44, 0, 0.3, 0.092, 0.31, 0.39);
    part(balls, gold, x + 0.81, y + 0.47, 0.19, 0.099, 0.1, 0.1);
    part(balls, coat, x + 0.82, y + 0.82, 0, 0.4, 0.26, 0.28, -0.24);
    part(balls, dark, x + 0.92, y + 0.89, 0.25, 0.05, 0.059, 0.05);
    part(balls, dark, x + 1.18, y + 0.74, 0, 0.104, 0.09, 0.1);
    part(balls, coat, x + 0.46, y + 0.95, 0.15, 0.22, 0.082, 0.08, -0.52);
    for (const side of [-1, 1]) {
      const a = x + side * 0.16;
      const z = side * 0.1;
      rod(gold, x + 0.69, y + 0.98, a + 0.28, y + 1.39, z, 0.057);
      rod(gold, a + 0.28, y + 1.36, a + 0.12, y + 1.68, z, 0.043);
      rod(gold, a + 0.32, y + 1.32, a + 0.55, y + 1.62, z, 0.042);
      rod(gold, a + 0.23, y + 1.44, a - 0.12, y + 1.48, z, 0.038);
    }
  }
  function draw(t: number, fog: number) {
    balls.count = rods.count = 0;
    material.color.setScalar(1 - fog * 0.38);
    const bob = Math.sin(t * 2) * 0.09;
    // Curled brass runners, a painted hull and a sack tied with a ribbon.
    rod(gold, -1.64, bob - 0.68, 1.28, bob - 0.68, 0, 0.067);
    rod(gold, 1.26, bob - 0.68, 1.6, bob - 0.45, 0, 0.074);
    rod(gold, 1.6, bob - 0.45, 1.64, bob - 0.23, 0, 0.074);
    part(balls, gold, 1.58, bob - 0.22, 0, 0.12, 0.12, 0.12);
    for (const side of [-1, 1]) rod(gold, side * 0.85, bob - 0.68, side * 0.66, bob - 0.25, 0, 0.08);
    part(balls, wine, 0, bob, 0, 1.47, 0.45, 0.55);
    part(balls, red, -1.13, bob + 0.3, 0, 0.33, 0.72, 0.54, 0.48);
    part(balls, red, 1.1, bob + 0.16, 0, 0.24, 0.56, 0.44, -0.62);
    part(balls, 0x176960, -0.73, bob + 0.72, 0, 0.61, 0.66, 0.55);
    part(balls, 0x239478, -0.93, bob + 1.46, 0, 0.24, 0.19, 0.24);
    rod(gold, -1.06, bob + 1.23, -0.67, bob + 1.29, 0.21, 0.07);
    // The driver, fur-trimmed coat, beard and a raised mitten.
    part(balls, red, 0.24, bob + 0.7, 0, 0.54, 0.69, 0.48);
    part(balls, ice, 0.23, bob + 1.23, 0, 0.45, 0.18, 0.46);
    part(balls, 0xffb987, 0.34, bob + 1.54, 0, 0.36, 0.36, 0.39);
    part(balls, ice, 0.6, bob + 1.24, 0.24, 0.24, 0.46, 0.25, 0.51);
    part(balls, 0xffa187, 0.69, bob + 1.49, 0.17, 0.12, 0.1, 0.13);
    part(balls, dark, 0.53, bob + 1.59, 0.31, 0.05, 0.054, 0.05);
    part(balls, red, 0.21, bob + 1.91, 0, 0.43, 0.38, 0.43, 0.38);
    part(balls, ice, 0.29, bob + 1.73, 0, 0.48, 0.125, 0.46, 0.08);
    const wave = -0.39 + 0.13 * Math.sin(t * 4);
    rod(red, 0.16, bob + 0.87, wave, bob + 1.27, 0.49, 0.16);
    part(balls, ice, wave, bob + 1.27, 0.49, 0.2, 0.1, 0.19, 0.32);
    part(balls, red, wave - 0.04, bob + 1.45, 0.5, 0.16, 0.19, 0.16);
    rod(gold, -1.36, bob + 0.52, 1.22, bob + 0.34, 0.55, 0.07);
    for (let i = -1; i <= 1; i++) part(balls, gold, i * 0.6, bob + 0.05, 0.55, 0.1, 0.13, 0.08);
    let last = bob + 0.3;
    for (let i = 0; i < 3; i++) {
      const x = 3.54 + i * 2.9;
      const stride = t * 5.4 - i * 1.26;
      const y = 0.28 + i * 0.075 + 0.14 * Math.sin(stride);
      deer(x, y, stride);
      rod(gold, i ? x - 2.5 : 1.19, last, x + 0.54, y + 0.37, -0.18, 0.03);
      last = y + 0.37;
    }
    // A finite, repeating trail. Stars shrink to zero at both ends.
    for (let i = 0; i < 18; i++) {
      const u = (t * 0.61 + i / 18) % 1;
      const x = -1.27 - u * 4.5;
      const y = -0.46 + u * (0.54 * Math.sin(7 * i) - 0.48) + 0.16 * Math.sin(t * 2 + i);
      const s = 0.115 * Math.sin(u * Math.PI) * (0.76 + 0.24 * Math.sin(t * 7 + i));
      part(balls, 0xffe498, x, y, 0, s * 0.38, s * 1.65, s * 0.38);
      part(balls, ice, x, y, 0, s * 1.26, s * 0.38, s * 0.4);
    }
    painted = true;
    balls.instanceMatrix.needsUpdate = rods.instanceMatrix.needsUpdate = true;
  }
  return {group, draw};
}
