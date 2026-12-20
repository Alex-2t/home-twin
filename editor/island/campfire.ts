import * as T from 'three';

export const hearth = {x: 22.65, y: -0.52, z: 0.94};

const FLAMES = 11;
const SPARKS = 9;
const TURN = Math.PI * 2;

// The stones and logs belong to the cached island. Only the fire and its
// soft light move with the waterfall, without adding another shadow pass.
export function campfire(parent: T.Group, halo: T.Texture) {
  const group = new T.Group();
  group.name = 'Lookout fire';
  group.position.copy(hearth);
  parent.add(group);
  const geometry = new T.IcosahedronGeometry(1);
  const points = geometry.attributes.position;
  const colours = new Float32Array(points.count * 3);
  const tint = new T.Color();
  for (let i = 0; i < points.count; i++) {
    const y = points.getY(i);
    const width = 1 - y * 0.68;
    points.setXYZ(i, points.getX(i) * width + 0.19 * y * y, y, points.getZ(i) * width);
    tint.set(y > 0.5 ? 0xff5719 : y > 0 ? 0xffbd39 : 0xfff1ad).toArray(colours, 3 * i);
  }
  geometry.setAttribute('color', new T.BufferAttribute(colours, 3));
  const fire = new T.InstancedMesh(
    geometry,
    new T.MeshBasicMaterial({vertexColors: true, toneMapped: false}),
    FLAMES + SPARKS,
  );
  fire.boundingSphere = new T.Sphere(new T.Vector3(0, 1.5, 0), 2.5);
  fire.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const glow = new T.Sprite(
    new T.SpriteMaterial({
      map: halo,
      color: 0xff7524,
      blending: T.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  glow.position.y = 0.73;
  const pool = new T.Mesh(
    new T.PlaneGeometry(4.3, 4.3),
    new T.MeshBasicMaterial({
      map: halo,
      color: 0xff7624,
      blending: T.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.21;
  group.add(fire, glow, pool);
  const pose = new T.Object3D();
  return (seconds: number, daylight: number, rain: number, economy: boolean): void => {
    const strength = (1 - daylight) * (1 - rain);
    group.visible = strength > 0.02;
    if (!group.visible) return;
    const pulse = 0.94 + 0.07 * Math.sin(seconds * 6) + 0.05 * Math.sin(seconds * 11.7);
    glow.scale.setScalar(5.8 * pulse);
    glow.material.opacity = strength * 0.85;
    pool.material.opacity = strength * pulse;
    const scale = Math.sqrt(strength);
    fire.count = economy ? FLAMES : FLAMES + SPARKS;
    for (let i = 0; i < fire.count; i++) {
      const angle = i * 2.4;
      if (i < FLAMES) {
        const radius = 0.41 * Math.sqrt(i / FLAMES);
        const height = (0.77 - radius) * (0.95 + 0.19 * Math.sin(seconds * (5 + i * 0.21) + angle)) * scale;
        pose.position.set(radius * Math.cos(angle), 0.24 + height * 0.88, radius * Math.sin(angle));
        pose.scale.set(0.235 * scale, height, 0.218 * scale);
        pose.rotation.set(0.19 * Math.cos(angle), angle, 0.26 * Math.sin(angle + 4 * seconds));
      } else {
        const age = (seconds * 0.63 + i * 0.618) % 1;
        const size = 0.046 * Math.sin(Math.PI * age) * scale;
        pose.position.set(
          0.41 * Math.sin(angle + age * 3) + age * age * 0.75,
          0.8 + 2.2 * age,
          0.32 * Math.cos(angle),
        );
        pose.scale.set(size, 1.7 * size, size);
        pose.rotation.set(0, 0, age - TURN / 8);
      }
      pose.updateMatrix();
      fire.setMatrixAt(i, pose.matrix);
    }
    fire.instanceMatrix.needsUpdate = true;
  };
}
