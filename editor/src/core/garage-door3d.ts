// A sectional garage door in 3D (D-148): its sections, the two tracks they run in (up the opening's sides, round the bend,
// level under the ceiling), the steel angle across the tracks' ends and the opener on its rail under the ceiling. The scene
// places it (garageDoorSpot) and sets how far it is open (set); garage-door.ts gives where each section is.
import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {GARAGE_DOOR, sectionPoses, trackPoint, trackReach} from './garage-door.ts';
import type {GarageDoorShape} from './garage-door.ts';
import type {Point, Vector} from './types.ts';

/**
 * Where a garage door stands: the opening's ends on the plan, moved onto the plane the shut door's middle is in, and in the
 * order that puts the side it lifts into on the right of `start` → `end` (as seen from that side, `start` is on the left); its
 * shape across the wall.
 */
export interface GarageDoorSpot {
  start: Point;
  end: Point;
  shape: GarageDoorShape;
}

/**
 * The spot of a garage door in the opening from `a` to `b` on the plan that lifts toward `into` (a unit vector across the
 * wall), its shut middle `offset` metres from the line a–b that way.
 */
export function garageDoorSpot(
  a: Point,
  b: Point,
  into: Vector,
  offset: number,
  shape: GarageDoorShape,
): GarageDoorSpot {
  const along: Vector = [b[0] - a[0], b[1] - a[1]];
  const rightOfAlong: Vector = [along[1], -along[0]];
  const liftsLeft = rightOfAlong[0] * into[0] + rightOfAlong[1] * into[1] < 0;
  const first = liftsLeft ? b : a;
  const second = liftsLeft ? a : b;
  const onPlane = (point: Point): Point => [point[0] + into[0] * offset, point[1] + into[1] * offset];
  return {start: onPlane(first), end: onPlane(second), shape};
}

/** A garage door the scene shows: the sections in the wall's plane hide with its facade, the rest never hide. */
export interface GarageDoor3d {
  /** In the wall's plane: what of the door is there (the scene hides it with its facade). */
  upright: THREE.Group;
  /** Away from the wall: the tracks, the opener and the sections lifted off the opening. */
  away: THREE.Group;
  /** The door `open` (0 shut, 1 open). */
  set(open: number): void;
}

// The door's paint: white RAL 9016 steel, its ribs a touch darker; the seal and the handle black; galvanised tracks; the opener
// white plastic on a dark steel rail.
const panelMaterial = new THREE.MeshStandardMaterial({color: 0xeeeeea, roughness: 0.42, metalness: 0.12});
const ribMaterial = new THREE.MeshStandardMaterial({color: 0xcfd0cc, roughness: 0.5, metalness: 0.12});
const darkMaterial = new THREE.MeshStandardMaterial({color: 0x26282b, roughness: 0.7});
const trackMaterial = new THREE.MeshStandardMaterial({color: 0xb4b9be, roughness: 0.35, metalness: 0.75});
const openerMaterial = new THREE.MeshStandardMaterial({color: 0xf1f1ee, roughness: 0.55});
const railMaterial = new THREE.MeshStandardMaterial({color: 0x45494e, roughness: 0.45, metalness: 0.5});

/** The parts' sizes, metres. */
const PART = {
  /** Between two sections, as their joint shows. */
  sectionJoint: 0.006,
  /** A rib across a section's outer face: its height and how far it stands out. */
  ribHeight: 0.012,
  ribDepth: 0.003,
  /** The black seal along the door's foot. */
  sealHeight: 0.018,
  /** The handle on the lowest section's outer face: its size and height above the door's foot. */
  handleWidth: 0.14,
  handleHeight: 0.03,
  handleDepth: 0.025,
  handleAbove: 0.22,
  /** The tracks' steel: across the door's width, across its plane, and its gap from the door's side. */
  trackWidth: 0.025,
  trackDepth: 0.05,
  trackGap: 0.01,
  /** The pieces the bend is drawn with. */
  bendPieces: 8,
  /** The angle across the tracks' ends. */
  angleHeight: 0.04,
  angleDepth: 0.04,
  /** The opener's rail: from this far into the room, its size, and how far above the level tracks. */
  railStart: 0.15,
  railWidth: 0.04,
  railHeight: 0.035,
  railAbove: 0.06,
  /** The opener's motor: its size along the door, up and into the room. */
  motorWidth: 0.3,
  motorHeight: 0.13,
  motorLength: 0.4,
};

/** A box from `from` to `to` in the door's own frame (x along the door, y up, z into the side it lifts into), `size` across. */
function boxBetween(
  from: THREE.Vector3,
  to: THREE.Vector3,
  width: number,
  depth: number,
): THREE.BufferGeometry {
  const length = from.distanceTo(to);
  const box = new THREE.BoxGeometry(width, length, depth);
  const direction = to.clone().sub(from).normalize();
  box.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction));
  const middle = from.clone().add(to).multiplyScalar(0.5);
  box.translate(middle.x, middle.y, middle.z);
  return box;
}

/** A box of this size with its middle at (x, y, z). */
function boxAt(
  width: number,
  height: number,
  depth: number,
  x: number,
  y: number,
  z: number,
): THREE.BufferGeometry {
  const box = new THREE.BoxGeometry(width, height, depth);
  box.translate(x, y, z);
  return box;
}

/**
 * One section, standing, its middle at the origin: the steel panel, the rib across its outer face (the outside is −z) and, on
 * the lowest one, the seal along its foot and the handle. Groups: panel, rib, black.
 */
function sectionGeometry(width: number, height: number, lowest: boolean): THREE.BufferGeometry {
  const thickness = GARAGE_DOOR.thickness;
  const panel = new THREE.BoxGeometry(width, height - PART.sectionJoint, thickness);
  const ribZ = -thickness / 2 - PART.ribDepth / 2;
  const rib = boxAt(width - 0.02, PART.ribHeight, PART.ribDepth, 0, 0, ribZ);
  if (!lowest) return mergeGeometries([panel, rib], true);
  const seal = boxAt(width, PART.sealHeight, thickness + 0.006, 0, -height / 2 + PART.sealHeight / 2, 0);
  const handleY = -height / 2 + PART.handleAbove;
  const handleZ = -thickness / 2 - PART.handleDepth / 2;
  const handle = boxAt(PART.handleWidth, PART.handleHeight, PART.handleDepth, 0, handleY, handleZ);
  const black = mergeGeometries([seal, handle], false);
  return mergeGeometries([panel, rib, black], true);
}

/** Both tracks and the angle across their ends, in the door's frame: one geometry. */
function tracksGeometry(shape: GarageDoorShape, width: number): THREE.BufferGeometry {
  const rise = shape.top - shape.bottom;
  const bendEnd = rise + (Math.PI / 2) * shape.bendRadius;
  const pointAt = (x: number, along: number): THREE.Vector3 => {
    const point = trackPoint(shape, along);
    return new THREE.Vector3(x, point.y, point.into);
  };
  const levelEnd = trackReach(shape);
  const sideOffset = GARAGE_DOOR.sideOverlap + PART.trackGap + PART.trackWidth / 2;
  const pieces: THREE.BufferGeometry[] = [];
  for (const x of [-sideOffset, width + sideOffset]) {
    pieces.push(boxBetween(pointAt(x, 0), pointAt(x, rise), PART.trackWidth, PART.trackDepth));
    for (let piece = 0; piece < PART.bendPieces; piece++) {
      const from = rise + ((bendEnd - rise) * piece) / PART.bendPieces;
      const to = rise + ((bendEnd - rise) * (piece + 1)) / PART.bendPieces;
      pieces.push(boxBetween(pointAt(x, from), pointAt(x, to), PART.trackWidth, PART.trackDepth));
    }
    const levelY = shape.top + shape.bendRadius;
    const levelStart = new THREE.Vector3(x, levelY, shape.bendRadius);
    const levelStop = new THREE.Vector3(x, levelY, levelEnd);
    pieces.push(boxBetween(levelStart, levelStop, PART.trackWidth, PART.trackDepth));
  }
  const angleY = shape.top + shape.bendRadius + PART.trackDepth / 2 + PART.angleHeight / 2;
  const angleWidth = width + 2 * sideOffset + PART.trackWidth;
  pieces.push(boxAt(angleWidth, PART.angleHeight, PART.angleDepth, width / 2, angleY, levelEnd));
  return mergeGeometries(pieces, false);
}

/** The opener: its rail along the middle of the door, under the ceiling, and its motor at the rail's end. Groups: rail, motor. */
function openerGeometry(shape: GarageDoorShape, width: number): THREE.BufferGeometry {
  const railY = shape.top + shape.bendRadius + PART.railAbove;
  const railEnd = trackReach(shape) + 0.1;
  const railLength = railEnd - PART.railStart;
  const rail = boxAt(
    PART.railWidth,
    PART.railHeight,
    railLength,
    width / 2,
    railY,
    PART.railStart + railLength / 2,
  );
  const motor = boxAt(
    PART.motorWidth,
    PART.motorHeight,
    PART.motorLength,
    width / 2,
    railY,
    railEnd + PART.motorLength / 2,
  );
  return mergeGeometries([rail, motor], true);
}

/** Builds a garage door where `spot` says, shut; `set` opens it. */
export function buildGarageDoor(spot: GarageDoorSpot): GarageDoor3d {
  const {shape} = spot;
  const opening = Math.hypot(spot.end[0] - spot.start[0], spot.end[1] - spot.start[1]);
  // the door's frame: x along the opening from `start`, y up, z the way it lifts (plan [x, y] is three's [x, −z])
  const upright = new THREE.Group();
  const away = new THREE.Group();
  for (const group of [upright, away]) {
    group.position.set(spot.start[0], 0, -spot.start[1]);
    group.rotation.y = Math.atan2(spot.end[1] - spot.start[1], spot.end[0] - spot.start[0]);
  }
  const doorWidth = opening + 2 * GARAGE_DOOR.sideOverlap;
  const sectionHeight = (shape.top - shape.bottom) / shape.sections;
  const sections: THREE.Mesh[] = [];
  for (let index = 0; index < shape.sections; index++) {
    const lowest = index === 0;
    const materials = lowest ? [panelMaterial, ribMaterial, darkMaterial] : [panelMaterial, ribMaterial];
    const section = new THREE.Mesh(sectionGeometry(doorWidth, sectionHeight, lowest), materials);
    section.castShadow = true;
    section.receiveShadow = true;
    sections.push(section);
  }
  const tracks = new THREE.Mesh(tracksGeometry(shape, opening), trackMaterial);
  const opener = new THREE.Mesh(openerGeometry(shape, opening), [railMaterial, openerMaterial]);
  for (const part of [tracks, opener]) {
    part.castShadow = true;
    part.receiveShadow = true;
    away.add(part);
  }
  // a section still in the opening's plane goes with the wall (and its facade); one lifted off it stays in the room
  const UPRIGHT_TILT = 0.05;
  const UPRIGHT_INTO = 0.02;
  const set = (open: number): void => {
    const poses = sectionPoses(shape, open);
    poses.forEach((pose, index) => {
      const section = sections[index];
      section.position.set(opening / 2, pose.y, pose.into);
      section.rotation.x = pose.tilt;
      section.scale.y = pose.length / sectionHeight;
      const inWallPlane = pose.tilt < UPRIGHT_TILT && pose.into < UPRIGHT_INTO;
      const group = inWallPlane ? upright : away;
      if (section.parent !== group) group.add(section);
    });
  };
  set(0);
  return {upright, away, set};
}
