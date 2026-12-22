import assert from 'node:assert/strict';
import test from 'node:test';
import {OrthographicCamera, Vector3} from 'three';
import {canvasFrame} from './scene.ts';

test('a pin stays in the same place when the zoomed view is drawn without the review panel', () => {
  const target = new Vector3(8, 1, -6);
  const margin = 1.08;
  for (const [width, height, centreX, centreY] of [
    [384, 693, 0, -7],
    [1200, 800, 3, 0],
    [800, 800, 0, 0],
  ]) {
    const halfWidth = 10;
    const halfHeight = (halfWidth * height) / width;
    const camera = new OrthographicCamera(
      centreX - halfWidth,
      centreX + halfWidth,
      centreY + halfHeight,
      centreY - halfHeight,
    );
    camera.position.set(16, 20, -1);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    for (const zoom of [1, 5, 0.75]) {
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      const pin = new Vector3(0.3, 0.45, 0).unproject(camera);
      const {t, fit} = canvasFrame(camera, target);
      const replay = new OrthographicCamera(
        -fit[0] * margin,
        fit[0] * margin,
        fit[1] * margin,
        -fit[1] * margin,
      );
      replay.position
        .copy(camera.position)
        .sub(target)
        .add(new Vector3(...t));
      replay.lookAt(new Vector3(...t));
      replay.updateMatrixWorld();
      const before = pin.clone().project(camera);
      const after = pin.clone().project(replay);
      assert.ok(
        (Math.abs(after.x - before.x) * width) / 2 < 1,
        `horizontal drift at ${width} × ${height}, zoom ${zoom}`,
      );
      assert.ok(
        (Math.abs(after.y - before.y) * height) / 2 < 1,
        `vertical drift at ${width} × ${height}, zoom ${zoom}`,
      );
    }
  }
});
