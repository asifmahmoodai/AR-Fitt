import * as T from 'three';
import { createLongGarment } from './longGarmentMesh';
import { bindGarment, softLimbAngle } from './threeGarmentRig';
import { getCatalogCollaredShirt } from './garmentPhotoReference';

test.each([
  ['41c1b7a8-9e83-4a7b-abba-ac4cf94acce7', 'short'],
  ['86a66bf7-7bd5-4cc0-9645-d125e678b947', 'short'],
  ['2a407b4e-1b73-43b3-b9eb-355952178080', 'short'],
  ['38b00c45-05d0-4723-9c60-a0e016f00a6b', 'long'],
])('the Designer shirt structure uses the catalog sleeve length for %s', (image, sleeves) => {
  expect(getCatalogCollaredShirt(['/itemImage/' + image])?.sleeves).toBe(sleeves);
});
test('the reference collared shirt keeps each garment’s sleeve length', () => {
  expect(getCatalogCollaredShirt(['/itemImage/150bdadc-b197-4d2d-9383-c1ddeaf8be32'])?.sleeves).toBe('long');
  expect(getCatalogCollaredShirt(['/itemImage/4fcfcb4e-1fa0-4355-9f9c-ac31a6346371'])?.sleeves).toBe('short');
  expect(getCatalogCollaredShirt(['/itemImage/1fe69fe2-90f9-4052-9d48-da745cc33da0'])?.sleeves).toBe('long');
  expect(getCatalogCollaredShirt(['/different-image'])).toBeUndefined();
});

test('the polo, full-sleeve print, and bundled demo tee use their catalog sleeve lengths', () => {
  expect(getCatalogCollaredShirt(['/itemImage/92db0ccc-31a4-452c-8b63-bbcaff2cf26c'])?.sleeves).toBe('short');
  expect(getCatalogCollaredShirt(['/itemImage/cc7ccf07-1384-4f45-ac16-36fdb93a323a'])?.sleeves).toBe('long');
  expect(getCatalogCollaredShirt(['/product_images/2.jpg'])?.sleeves).toBe('short');
  expect(getCatalogCollaredShirt(['/unrelated/2.jpg'])).toBeUndefined();
});

test('the 3D frock has a dropped front neckline and extends below the hips', () => {
  const frock = createLongGarment('dress', true);
  const position = frock.geometry.getAttribute('position');
  expect(position.getY(20)).toBeLessThan(position.getY(0) - .15);
  frock.geometry.computeBoundingBox();
  expect(frock.geometry.boundingBox!.min.y).toBeLessThan(-2);
  expect(bindGarment(frock).bones.leftforearm).toBeInstanceOf(T.Bone);
});

test('raising one arm moves its skinned cuff and leaves the hem fixed', () => {
  const frock = createLongGarment('dress', true);
  const weights = frock.geometry.getAttribute('skinWeight');
  const joints = frock.geometry.getAttribute('skinIndex');
  const position = frock.geometry.getAttribute('position');
  const cuff = Array.from({ length: position.count }, (_, i) => i)
    .filter(i => joints.getX(i) === 3 && weights.getX(i) === 1).slice(-1)[0];
  const hem = 8 * 41 + 10;
  const beforeCuff = frock.getVertexPosition(cuff, new T.Vector3()).clone();
  const beforeHem = frock.getVertexPosition(hem, new T.Vector3()).clone();
  frock.skeleton.bones[2].rotation.z = 1.35;
  frock.updateMatrixWorld(true);
  expect(frock.getVertexPosition(cuff, new T.Vector3()).distanceTo(beforeCuff)).toBeGreaterThan(.35);
  expect(frock.getVertexPosition(hem, new T.Vector3()).distanceTo(beforeHem)).toBeLessThan(.001);
});

test('the raised-arm angle limit eases into its cap, preserving normal-range motion', () => {
  expect(softLimbAngle(.8, 1.92)).toBe(.8);
  expect(softLimbAngle(2, 1.92)).toBeGreaterThan(1.7);
  expect(softLimbAngle(Math.PI, 1.92)).toBeLessThan(1.92);
});

test('the repeating UV join and matched normals stay on the back of the neckline', () => {
  const frock = createLongGarment('dress', true);
  const { position, uv, normal } = frock.geometry.attributes;
  expect(position.getZ(0)).toBeLessThan(0);
  expect(position.getZ(40)).toBeCloseTo(position.getZ(0));
  expect(uv.getX(20)).toBeCloseTo(.5);
  expect(new T.Vector3().fromBufferAttribute(normal, 0).distanceTo(new T.Vector3().fromBufferAttribute(normal, 40))).toBeLessThan(.0001);
});

test('extreme raised-arm targets keep frock joints within rotation and length limits', () => {
  const rig = bindGarment(createLongGarment('dress', true), false, true);
  const { leftarm, leftforearm, lefthand } = rig.bones;
  const upperRest = leftarm.quaternion.clone();
  const elbowRest = leftforearm.quaternion.clone();
  const upperLength = leftforearm.position.length();
  const lowerLength = lefthand.position.length();
  const pose = {
    position: new T.Vector3(), rotation: new T.Quaternion(), width: 1, torsoHeight: 1, torsoTwist: 1,
    tuckedArm: -1, mouth: undefined, hands: [],
    directions: [new T.Vector3(0, 1, 0), new T.Vector3(0, -1, 0), undefined, undefined],
    armTargets: [{ point: new T.Vector3(.6, .85, 0), depth: 0 }, { point: new T.Vector3(.7, -.8, 0), depth: 0 }],
  };
  for (let frame = 0; frame < 40; frame++) rig.drive(pose, .4);
  expect(leftarm.quaternion.angleTo(upperRest)).toBeGreaterThan(.8);
  expect(leftarm.quaternion.angleTo(upperRest)).toBeLessThan(2.48);
  expect(leftforearm.quaternion.angleTo(elbowRest)).toBeLessThan(1.52);
  expect(leftforearm.position.length()).toBeLessThanOrEqual(upperLength * 1.041);
  expect(lefthand.position.length()).toBeLessThanOrEqual(lowerLength * 1.041);
});

test('frock sleeves share torso socket indices and both cuffs are capped', () => {
  const dress = createLongGarment('dress', true);
  const geometry = dress.geometry;
  const triangles = Array.from(geometry.getIndex()!.array);
  const torsoVertices = 10 * 41;
  const sleeveVertices = 19 * 27 + 1;
  const cuffCenters = [torsoVertices + sleeveVertices - 1, torsoVertices + sleeveVertices * 2 - 1];
  const socketTopEdges = [[41 + 5, 41 + 6], [41 + 25, 41 + 26]];
  for (const edge of socketTopEdges) {
    const incident = [];
    for (let offset = 0; offset < triangles.length; offset += 3) {
      const triangle = triangles.slice(offset, offset + 3);
      if (edge.every(index => triangle.includes(index))) incident.push(triangle);
    }
    expect(incident).toHaveLength(2);
    expect(incident.filter(triangle => triangle.some(index => index >= torsoVertices))).toHaveLength(1);
  }
  for (const center of cuffCenters) {
    expect(triangles.filter(index => index === center)).toHaveLength(26);
  }
  expect((dress.material as T.MeshStandardMaterial).side).toBe(T.FrontSide);
});

test('the crew-neck mesh has a shallow single rim and sleeves that end above the elbow', () => {
  const tee = createLongGarment('tee', false);
  const position = tee.geometry.getAttribute('position');
  expect(position.getY(20)).toBeCloseTo(-.013);
  expect(position.getY(41 + 20)).toBeLessThan(position.getY(20));
  const torsoVertices = 7 * 41;
  const cuff = torsoVertices + 9 * 25;
  expect(position.getY(cuff)).toBeGreaterThan(-.41);
  const indices = Array.from(tee.geometry.getIndex()!.array);
  const socketEdge = [41 + 5, 41 + 6];
  const joined = Array.from({ length: indices.length / 3 }, (_, i) => indices.slice(i * 3, i * 3 + 3))
    .filter(triangle => socketEdge.every(index => triangle.includes(index)));
  expect(joined).toHaveLength(2);
  expect(joined.some(triangle => triangle.some(index => index >= torsoVertices))).toBe(true);
  expect(tee.geometry.getAttribute('shortSleeveLength').getX(cuff)).toBe(1);
  expect(tee.geometry.getAttribute('skinWeight').getX(cuff)).toBe(1);
  expect(indices.filter(index => index === cuff)).toHaveLength(2);
});

test('the frock shoulder panel reaches the tracked shoulder line while retaining a V opening', () => {
  const dress = createLongGarment('dress', true);
  const positions = dress.geometry.getAttribute('position');
  const shoulderPanel = 41 + 10;
  expect(positions.getY(shoulderPanel)).toBeGreaterThan(.04);
  expect(positions.getX(shoulderPanel)).toBeCloseTo(.485);
  expect(positions.getY(20)).toBeLessThan(positions.getY(shoulderPanel) - .13);
});

test('a dress with straps has a bodice and shoulder straps without sleeve vertices', () => {
  const dress = createLongGarment('dress', false, false, true);
  const geometry = dress.geometry;
  const skin = geometry.getAttribute('skinIndex');
  const position = geometry.getAttribute('position');
  expect(position.count).toBe(7 * 41 + 20);
  expect(Array.from(skin.array).every(joint => joint < 2)).toBe(true);
  expect(Array.from(position.array).every(Number.isFinite)).toBe(true);
  geometry.dispose();
  dress.material.dispose();
});

test('measured hem width changes the dress skirt and keeps the shoulder and sleeves on the same rig', () => {
  const baseline = createLongGarment('dress', false, false);
  const narrow = createLongGarment('dress', false, false, false, { hemWidth: .48 });
  const original = baseline.geometry.getAttribute('position');
  const measured = narrow.geometry.getAttribute('position');
  expect(measured.count).toBe(original.count);
  const hem = 9 * 41 + 10;
  expect(Math.abs(measured.getX(hem))).toBeCloseTo(.48);
  expect(Math.abs(original.getX(hem))).toBeCloseTo(.66);
  expect(measured.getX(41)).toBeCloseTo(original.getX(41));
  expect(narrow.skeleton.bones.map(bone => bone.name)).toEqual(baseline.skeleton.bones.map(bone => bone.name));
  for (const mesh of [baseline, narrow]) { mesh.geometry.dispose(); mesh.material.dispose(); }
});
