import * as CANNON from 'cannon-es';

export function createWorld() {
  const world = new CANNON.World({
    // Heavier-feeling gravity for big dice — they snap down instead of floating.
    gravity: new CANNON.Vec3(0, -50, 0),
  });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.allowSleep = true;
  world.defaultContactMaterial.restitution = 0.15;
  world.defaultContactMaterial.friction = 0.55;

  const diceMat = new CANNON.Material('dice');
  const tableMat = new CANNON.Material('table');
  const wallMat = new CANNON.Material('wall');

  // Felt: high friction so dice grip and tip onto a face when slowing down,
  // moderate restitution for the micro-bounces a real die does on resin felt.
  world.addContactMaterial(new CANNON.ContactMaterial(diceMat, tableMat, {
    friction: 0.5,
    restitution: 0.25,
    contactEquationStiffness: 1e8,
    contactEquationRelaxation: 3,
  }));
  world.addContactMaterial(new CANNON.ContactMaterial(diceMat, wallMat, {
    friction: 0.35,
    restitution: 0.3,
  }));
  world.addContactMaterial(new CANNON.ContactMaterial(diceMat, diceMat, {
    friction: 0.3,
    restitution: 0.35,
  }));

  return { world, diceMat, tableMat, wallMat };
}
