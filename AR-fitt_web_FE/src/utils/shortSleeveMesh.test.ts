import * as T from 'three';
import { tailorShortSleeves } from './shortSleeveMesh';
import { bindGarment, shortSleeveSpan } from './threeGarmentRig';

test('tailoring cuts the sleeve physically and keeps the adjacent torso vertices and UVs', () => {
  const geometry = new T.BufferGeometry();
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6]);
  geometry.setAttribute('position', new T.Float32BufferAttribute([
    .53, .44, .10, .72, .04, .13, .70, .05, -.12, .52, .42, -.10,
    .10, .40, .18, .19, -.40, .18, -.10, -.40, .18,
  ], 3));
  geometry.computeVertexNormals();
  geometry.setAttribute('uv', new T.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1, .2, .2, .3, .3, .4, .4], 2));
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute([
    1, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0,
  ], 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(Array.from({ length: 7 }, () => [1, 0, 0, 0]).flat(), 4));
  const bones = ['Spine', 'LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm'].map(name => Object.assign(new T.Bone(), { name }));
  const axis = new T.Vector3(.321, -.947, 0).normalize();
  const origin = new T.Vector3(.40, .57, 0);
  const span = .65;
  bones[0].add(bones[1], bones[3]);
  bones[1].add(bones[2]);
  bones[3].add(bones[4]);
  bones[1].position.copy(origin);
  bones[2].position.copy(axis).multiplyScalar(span);
  bones[3].position.set(-.4, .57, 0);
  bones[4].position.copy(bones[2].position).setX(-bones[2].position.x);
  const shirt = new T.SkinnedMesh(geometry);
  shirt.add(bones[0]);
  shirt.updateMatrixWorld(true);
  shirt.bind(new T.Skeleton(bones));
  tailorShortSleeves(shirt);
  const { position, uv, skinIndex, skinWeight } = shirt.geometry.attributes;
  const cuff = shirt.geometry.getAttribute('shortSleeveLength');
  const hem: number[] = [];
  let torso = 0, longest = 0;
  for (let i = 0; i < position.count; i++) {
    if (skinIndex.getX(i) === 1) {
      const along = new T.Vector3(position.getX(i) - .4, position.getY(i) - .57, position.getZ(i)).dot(axis);
      longest = Math.max(longest, along);
      if (cuff.getX(i) === 1) {
        hem.push(i);
        expect(skinWeight.getX(i)).toBe(1);
      }
    } else if (position.getY(i) < -.3) torso++;
    expect(skinWeight.getX(i) + skinWeight.getY(i) + skinWeight.getZ(i) + skinWeight.getW(i)).toBeCloseTo(1);
    expect(Number.isFinite(uv.getX(i))).toBe(true);
  }
  expect(longest).toBeLessThanOrEqual(span * shortSleeveSpan + .00001);
  expect(hem).toHaveLength(6);
  expect(torso).toBe(2);
  expect(shirt.geometry.getIndex()!.count).toBeGreaterThan(position.count);
  const rig = bindGarment(shirt, false, false, false, true);
  const pairDistance = () => shirt.applyBoneTransform(hem[0], new T.Vector3().fromBufferAttribute(position, hem[0]))
    .distanceTo(shirt.applyBoneTransform(hem[1], new T.Vector3().fromBufferAttribute(position, hem[1])));
  rig.root.updateMatrixWorld(true);
  const resting = pairDistance();
  for (let i = 0; i < 80; i++) rig.drive({ position: new T.Vector3(), rotation: new T.Quaternion(), width: 1,
    torsoHeight: 1, torsoTwist: 0, tuckedArm: -1, hands: [],
    directions: [new T.Vector3(1, 1, 0).normalize(), new T.Vector3(0, 1, 0)],
    armTargets: [{ point: new T.Vector3(2, 2, 0), depth: .7 }] }, .25);
  rig.root.updateMatrixWorld(true);
  expect(pairDistance()).toBeCloseTo(resting);
  expect(bones[2].position.length()).toBeCloseTo(span);
  expect(bones[2].quaternion.angleTo(new T.Quaternion())).toBeCloseTo(0);
});
