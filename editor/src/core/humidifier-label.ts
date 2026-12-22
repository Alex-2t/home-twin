// A label following the two diameters of the humidifier. The tank carries the target,
// the base carries the action. Leave the step between them free of ink.
import * as THREE from 'three';

// Fractions of the full body shared with the furniture builder.
export const HUMIDIFIER_BASE_HEIGHT = 0.32;
export const HUMIDIFIER_TANK_HEIGHT = 0.5;
export const HUMIDIFIER_TANK_RADIUS = 0.92;
const LABEL_ARC = Math.PI * 0.7;
const CLEARANCE_M = 0.001;

export function humidifierLabelGeometry(diameter: number, height: number): THREE.LatheGeometry {
  const base = diameter / 2 + CLEARANCE_M;
  const tank = (diameter / 2) * HUMIDIFIER_TANK_RADIUS + CLEARANCE_M;
  const shoulder = height * HUMIDIFIER_BASE_HEIGHT;
  const top = shoulder + height * HUMIDIFIER_TANK_HEIGHT;
  const profile = [
    new THREE.Vector2(base, 0),
    new THREE.Vector2(base, shoulder),
    new THREE.Vector2(tank, shoulder),
    new THREE.Vector2(tank, top),
  ];
  const geometry = new THREE.LatheGeometry(profile, 40, -LABEL_ARC / 2, LABEL_ARC);
  // LatheGeometry normally gives each pair of points equal space in the texture.
  // Match the printed height to the actual height along the body.
  const uv = geometry.getAttribute('uv');
  for (let index = 0; index < uv.count; index++) {
    uv.setY(index, profile[index % profile.length].y / top);
  }
  return geometry;
}

/** Draw the digits alone on the transparent tank. The smaller percent sign wraps around its right edge. */
export function printHumidity(context: CanvasRenderingContext2D, target: number): void {
  const digits = String(Math.round(target));
  context.textAlign = 'center';
  context.lineJoin = 'round';
  context.lineWidth = 0.85;
  context.strokeStyle = 'rgba(247,255,255,0.8)';
  context.fillStyle = '#113138';
  const width = digits.length === 1 ? 11 : 21;
  context.font = '650 16px system-ui, sans-serif';
  context.strokeText(digits, 12, 15.5, width);
  context.fillText(digits, 12, 15.5, width);
  context.font = '650 10px system-ui, sans-serif';
  const percentX = 16.5 + width / 2;
  context.strokeText('%', percentX, 12.5, 8);
  context.fillText('%', percentX, 12.5, 8);
}
