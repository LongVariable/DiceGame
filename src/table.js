import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { makeTableTexture } from './textures.js';

export const TABLE = {
  width: 80,   // X
  depth: 44,   // Z
  wallHeight: 16,  // safely tall — dice can't shoot over
};

export function createTable(scene, world, tableMat, wallMat) {
  // Visible floor
  const tex = makeTableTexture(TABLE.width / TABLE.depth);
  const geo = new THREE.PlaneGeometry(TABLE.width, TABLE.depth);
  const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0.0 });
  const floor = new THREE.Mesh(geo, mat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Wooden border (decorative, only barely peeks at the edges)
  const borderGeo = new THREE.BoxGeometry(TABLE.width + 4, 0.6, TABLE.depth + 4);
  const borderMat = new THREE.MeshStandardMaterial({ color: '#3a2412', roughness: 0.85 });
  const border = new THREE.Mesh(borderGeo, borderMat);
  border.position.y = -0.31;
  border.receiveShadow = true;
  scene.add(border);

  // Physics floor
  const floorBody = new CANNON.Body({ mass: 0, material: tableMat });
  floorBody.addShape(new CANNON.Plane());
  floorBody.quaternion.setFromAxisAngle(new CANNON.Vec3(1, 0, 0), -Math.PI / 2);
  world.addBody(floorBody);

  // Invisible walls
  const halfW = TABLE.width / 2;
  const halfD = TABLE.depth / 2;
  const wallTh = 1;
  const wallH = TABLE.wallHeight;

  function wall(sx, sy, sz, px, py, pz) {
    const body = new CANNON.Body({ mass: 0, material: wallMat });
    body.addShape(new CANNON.Box(new CANNON.Vec3(sx, sy, sz)));
    body.position.set(px, py, pz);
    world.addBody(body);
  }
  // left, right
  wall(wallTh, wallH, halfD, -halfW - wallTh, wallH, 0);
  wall(wallTh, wallH, halfD,  halfW + wallTh, wallH, 0);
  // near, far
  wall(halfW, wallH, wallTh, 0, wallH, -halfD - wallTh);
  wall(halfW, wallH, wallTh, 0, wallH,  halfD + wallTh);
}
