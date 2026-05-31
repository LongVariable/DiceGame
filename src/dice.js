import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { makeDieFaceTexture } from './textures.js';

// Face order: [+X, -X, +Y, -Y, +Z, -Z]. Opposite faces sum to 7.
const FACE_PIPS = [1, 6, 2, 5, 3, 4];
const FACE_NORMALS = [
  new THREE.Vector3( 1, 0, 0),
  new THREE.Vector3(-1, 0, 0),
  new THREE.Vector3( 0, 1, 0),
  new THREE.Vector3( 0,-1, 0),
  new THREE.Vector3( 0, 0, 1),
  new THREE.Vector3( 0, 0,-1),
];

const SIZE = 6.3;          // edge length
const BEVEL = 1.2;          // corner radius — more rounded, rolls more naturally
const PIP_PLANE = SIZE * 0.6; // smaller so pips fit inside the flat face area

// Share pip textures across all dice
let pipTexCache = null;
function getPipTextures() {
  if (pipTexCache) return pipTexCache;
  pipTexCache = FACE_PIPS.map(p => makeDieFaceTexture(p));
  return pipTexCache;
}

// Build a compound rounded-cube collider that matches a RoundedBoxGeometry of
// matching size and radius. The collider is the Minkowski sum of an inner cube
// (side = size - 2*radius) and a sphere of `radius` — represented as 21
// primitive shapes: 1 box + 12 cylinders + 8 spheres.
function addRoundedCubeCollider(body, size, radius) {
  const innerH = size / 2 - radius;

  // Inner solid box
  body.addShape(new CANNON.Box(new CANNON.Vec3(innerH, innerH, innerH)));

  const makeCyl = () => new CANNON.Cylinder(radius, radius, innerH * 2, 16);

  // Cylinders along X axis — cannon's Cylinder default axis is Y, so rotate.
  const qX = new CANNON.Quaternion();
  qX.setFromAxisAngle(new CANNON.Vec3(0, 0, 1), Math.PI / 2);
  for (const sy of [1, -1]) for (const sz of [1, -1]) {
    body.addShape(makeCyl(), new CANNON.Vec3(0, sy * innerH, sz * innerH), qX);
  }

  // Cylinders along Y axis (default orientation)
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    body.addShape(makeCyl(), new CANNON.Vec3(sx * innerH, 0, sz * innerH));
  }

  // Cylinders along Z axis
  const qZ = new CANNON.Quaternion();
  qZ.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), Math.PI / 2);
  for (const sx of [1, -1]) for (const sy of [1, -1]) {
    body.addShape(makeCyl(), new CANNON.Vec3(sx * innerH, sy * innerH, 0), qZ);
  }

  // 8 corner spheres
  for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) {
    body.addShape(new CANNON.Sphere(radius), new CANNON.Vec3(sx * innerH, sy * innerH, sz * innerH));
  }
}

export class Dice {
  constructor(scene, world, diceMat) {
    this.scene = scene;
    this.world = world;

    // Rounded body — polished resin look using PhysicalMaterial with clearcoat.
    const bodyGeo = new RoundedBoxGeometry(SIZE, SIZE, SIZE, 12, BEVEL);
    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: '#f1e2bf',
      roughness: 0.42,
      metalness: 0.0,
      clearcoat: 0.55,
      clearcoatRoughness: 0.32,
      sheen: 0.15,
      sheenColor: '#fff7d5',
      sheenRoughness: 0.6,
    });
    this.mesh = new THREE.Mesh(bodyGeo, bodyMat);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    scene.add(this.mesh);

    // Pip decals: 6 transparent planes, one per face, just outside the flat area
    const pipTextures = getPipTextures();
    const offset = SIZE / 2 + 0.005;
    const decalGeo = new THREE.PlaneGeometry(PIP_PLANE, PIP_PLANE);

    const faces = [
      { normal: [ 1, 0, 0], rot: [0,  Math.PI / 2, 0] },
      { normal: [-1, 0, 0], rot: [0, -Math.PI / 2, 0] },
      { normal: [ 0, 1, 0], rot: [-Math.PI / 2, 0, 0] },
      { normal: [ 0,-1, 0], rot: [ Math.PI / 2, 0, 0] },
      { normal: [ 0, 0, 1], rot: [0, 0, 0] },
      { normal: [ 0, 0,-1], rot: [0, Math.PI, 0] },
    ];

    faces.forEach((f, i) => {
      const mat = new THREE.MeshStandardMaterial({
        map: pipTextures[i],
        transparent: true,
        roughness: 0.5,
        metalness: 0.0,
        depthWrite: false,
      });
      const decal = new THREE.Mesh(decalGeo, mat);
      decal.position.set(f.normal[0] * offset, f.normal[1] * offset, f.normal[2] * offset);
      decal.rotation.set(f.rot[0], f.rot[1], f.rot[2]);
      decal.castShadow = false;
      decal.receiveShadow = false;
      this.mesh.add(decal);
    });

    // Compound rounded-cube collider: inner box + 12 edge cylinders + 8 corner
    // spheres. The union exactly matches the visual RoundedBoxGeometry shape,
    // so rolling, micro-bounces, and corner contacts all behave as a real die.
    this.body = new CANNON.Body({
      mass: 1.4,
      material: diceMat,
      // Damping is intentionally higher than the textbook 0.1/0.05 — the dice
      // would otherwise rock on a rounded edge for a long time after their
      // momentum runs out. Plus a higher sleep threshold so they snap to rest.
      linearDamping: 0.22,
      angularDamping: 0.18,
      sleepSpeedLimit: 0.35,
      sleepTimeLimit: 0.18,
      allowSleep: true,
    });
    addRoundedCubeCollider(this.body, SIZE, BEVEL);

    // Override compound inertia with the analytical uniform-cube tensor so
    // rotation feels right (the compound's auto-computed inertia is approximate).
    const I = (1.4 * SIZE * SIZE) / 6;
    this.body.updateMassProperties();
    this.body.inertia.set(I, I, I);
    this.body.invInertia.set(1 / I, 1 / I, 1 / I);

    world.addBody(this.body);

    this.reset();
  }

  reset(x = (Math.random() - 0.5) * 10, z = (Math.random() - 0.5) * 6) {
    this.body.position.set(x, SIZE * 0.9, z);
    this.body.quaternion.setFromEuler(
      Math.random() * Math.PI,
      Math.random() * Math.PI,
      Math.random() * Math.PI
    );
    this.body.velocity.set(0, 0, 0);
    this.body.angularVelocity.set(0, 0, 0);
    this.body.wakeUp();
  }

  // Push the die along the felt. It starts sitting flat on the table and gets
  // a horizontal kick + matching rolling spin — like flicking a die across a
  // bar with your finger. Higher power = rolls further.
  throw(spawnX, spawnZ, dirX, dirZ, power) {
    // Sit the die ON the felt, on a random face. Pick one of the 6 face-up
    // orientations and then add small tilt so it isn't perfectly aligned.
    const facing = Math.floor(Math.random() * 6);
    const baseQuats = [
      [0, 0, 0],                  // 3 up
      [Math.PI, 0, 0],            // 4 up
      [-Math.PI / 2, 0, 0],       // 2 up
      [Math.PI / 2, 0, 0],        // 5 up
      [0, 0, -Math.PI / 2],       // 1 up
      [0, 0, Math.PI / 2],        // 6 up
    ][facing];
    this.body.quaternion.setFromEuler(
      baseQuats[0] + (Math.random() - 0.5) * 0.1,
      baseQuats[1] + Math.random() * Math.PI * 2,
      baseQuats[2] + (Math.random() - 0.5) * 0.1
    );
    this.body.position.set(spawnX, SIZE / 2 + 0.02, spawnZ);

    const r = SIZE / 2;
    // Minimum throw clears the centre of the table even at low power. Power 0
    // is still a noticeable roll; power 1 sails most of the way across.
    const speed = 28 + power * 22;        // 28 .. 50
    this.body.velocity.set(dirX * speed, 0, dirZ * speed);

    // Rolling spin: ω × r matches forward velocity so the die ROLLS, not
    // slides. Small over-spin so it scrubs a bit before settling. Add light
    // wobble on every axis for fairness.
    const rollMag = (speed / r) * 1.15;
    const rollAxisX =  dirZ;   // axis perpendicular to throw direction
    const rollAxisZ = -dirX;
    this.body.angularVelocity.set(
      rollAxisX * rollMag + (Math.random() - 0.5) * 3,
      (Math.random() - 0.5) * 3,
      rollAxisZ * rollMag + (Math.random() - 0.5) * 3
    );
    this.body.wakeUp();
  }

  sync() {
    this.mesh.position.copy(this.body.position);
    this.mesh.quaternion.copy(this.body.quaternion);
  }

  isResting() {
    return (
      this.body.sleepState === CANNON.Body.SLEEPING ||
      (this.body.velocity.length() < 0.1 && this.body.angularVelocity.length() < 0.1)
    );
  }

  getTopFace() {
    const q = new THREE.Quaternion(
      this.body.quaternion.x,
      this.body.quaternion.y,
      this.body.quaternion.z,
      this.body.quaternion.w
    );
    let bestI = 0;
    let bestY = -Infinity;
    const tmp = new THREE.Vector3();
    for (let i = 0; i < 6; i++) {
      tmp.copy(FACE_NORMALS[i]).applyQuaternion(q);
      if (tmp.y > bestY) {
        bestY = tmp.y;
        bestI = i;
      }
    }
    return FACE_PIPS[bestI];
  }

  // Returns the alignment of the top face normal with world +Y.
  // 1.0 = perfectly flat, ~0.7 = on an edge, ~0.58 = on a corner.
  topAlignment() {
    const q = new THREE.Quaternion(
      this.body.quaternion.x,
      this.body.quaternion.y,
      this.body.quaternion.z,
      this.body.quaternion.w
    );
    let bestY = -Infinity;
    const tmp = new THREE.Vector3();
    for (let i = 0; i < 6; i++) {
      tmp.copy(FACE_NORMALS[i]).applyQuaternion(q);
      if (tmp.y > bestY) bestY = tmp.y;
    }
    return bestY;
  }

  // Apply a small impulse + torque to topple the die onto a flat face when it
  // ends up resting on an edge or stuck against a wall.
  nudge() {
    this.body.wakeUp();
    // Impulse roughly perpendicular to current "up" direction
    this.body.velocity.set(
      (Math.random() - 0.5) * 4,
      3 + Math.random() * 2,
      (Math.random() - 0.5) * 4
    );
    this.body.angularVelocity.set(
      (Math.random() - 0.5) * 14,
      (Math.random() - 0.5) * 14,
      (Math.random() - 0.5) * 14
    );
  }
}
