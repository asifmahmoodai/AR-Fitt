import { Bone, BufferGeometry, Group, MeshStandardMaterial, PerspectiveCamera, Quaternion, Skeleton, SkinnedMesh, Vector3 } from 'three';
import { bindGarment, cameraDistance, cameraFov, fitShirtShoulders, measureGarmentPose, measureJeansPose, projectVideoPoint, shirtCollarDrop } from './threeGarmentRig';

test('retargets an authored-style skeleton without a generated shirt', () => {
  const model = new Group();
  const bones: Bone[] = [];
  const bone = (name: string, parent: Group | Bone, x = 0, y = 0) => {
    const joint = new Bone();
    joint.name = name;
    joint.position.set(x, y, 0);
    parent.add(joint);
    bones.push(joint);
    return joint;
  };
  const spine = bone('Spine', model, 0, -0.7);
  const chest = bone('Chest', spine, 0, 0.7);
  for (const [side, sign] of [['Left', 1], ['Right', -1]] as const) {
    const upper = bone(side + 'Arm', chest, sign * 0.5);
    const elbow = bone(side + 'ForeArm', upper, sign * 0.5);
    bone(side + 'Hand', elbow, sign * 0.5);
  }
  const mesh = new SkinnedMesh(new BufferGeometry(), new MeshStandardMaterial());
  model.add(mesh);
  model.updateMatrixWorld(true);
  mesh.bind(new Skeleton(bones));
  const rig = bindGarment(model);
  const pose = {
    position: new Vector3(), rotation: new Quaternion(), width: 1, torsoHeight: 1.1, torsoTwist: 0, tuckedArm: -1, mouth: undefined, armTargets: [],
    directions: [new Vector3(0, -1, 0), new Vector3(0, 0, 1), undefined, undefined], hands: [],
  };
  for (let step = 0; step < 6; step++) rig.drive(pose, 1);
  const shoulder = rig.bones.leftarm.getWorldPosition(new Vector3());
  const elbow = rig.bones.leftforearm.getWorldPosition(new Vector3());
  const wrist = rig.bones.lefthand.getWorldPosition(new Vector3());
  expect(elbow.clone().sub(shoulder).normalize().y).toBeCloseTo(-1);
  expect(wrist.sub(elbow).normalize().z).toBeCloseTo(1);
  const raised = { ...pose, directions: [new Vector3(0, 1, 0), new Vector3(0, 1, 0), undefined, undefined],
    armTargets: [{ point: new Vector3(.58, .46, 0), depth: 0 }, { point: new Vector3(.63, 1.02, 0), depth: 0 }] };
  for (let step = 0; step < 20; step++) rig.drive(raised, .45);
  const raisedCuff = rig.bones.lefthand.getWorldPosition(new Vector3());
  expect(raisedCuff.distanceTo(raised.armTargets[1].point)).toBeLessThan(.12);
  expect(rig.fitHeight(pose)).toBeLessThanOrEqual(1.25);
  expect(() => bindGarment(new Group())).toThrow(/skinned/);
});

test.each([4 / 3, 16 / 9, 9 / 16])('video and projection align for aspect %s', aspect => {
  const camera = new PerspectiveCamera(cameraFov, aspect, 0.1, 25);
  camera.position.z = cameraDistance;
  camera.updateMatrixWorld(true);
  const screen = projectVideoPoint(0.12, 0.78, aspect).project(camera);
  expect(screen.x).toBeCloseTo(0.12 * 2 - 1);
  expect(screen.y).toBeCloseTo(1 - 0.78 * 2);
});

test('jeans track hip, knee and ankle targets and reject a missing ankle', () => {
  const screen = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  const world = screen.map(point => ({ ...point }));
  for (const [index, x, y, z] of [[23, .58, .36, .04], [24, .42, .36, -.04], [25, .6, .60, -.08],
    [26, .39, .66, 0], [27, .61, .85, -.14], [28, .36, .91, 0]]) {
    screen[index] = { x, y, z, visibility: .95 };
    world[index] = { x: (x - .5) * 2, y: y * 1.7, z, visibility: .95 };
  }
  const pose = measureJeansPose(screen, world, 4 / 3)!;
  expect(pose.armTargets[1]?.point.distanceTo(projectVideoPoint(.61, .85, 4 / 3))).toBeCloseTo(0);
  expect(pose.width).toBeGreaterThan(0);
  screen[27].visibility = .1;
  expect(measureJeansPose(screen, world, 4 / 3)).toBeUndefined();
  expect(measureJeansPose(screen, world, 4 / 3, true)?.directions[0]).toBeDefined();
  expect(measureJeansPose(screen, world, 4 / 3, true)?.directions[1]).toBeUndefined();
});

test.each([-1, 1])('jeans stay aligned when turning sideways (%s)', sign => {
  const screen = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  const world = screen.map(point => ({ ...point }));
  for (const [i, x, y, z] of [[23, .505, .36, .16], [24, .495, .36, -.16],
    [25, .50, .60, .16], [27, .50, .86, .16]]) {
    screen[i] = { x, y, z, visibility: i === 24 ? .2 : .95 };
    world[i] = { x: (x - .5) * 2, y, z: z * sign, visibility: screen[i].visibility };
  }
  const pose = measureJeansPose(screen, world, 4 / 3)!;
  expect(new Vector3(1, 0, 0).applyQuaternion(pose.rotation).z * sign).toBeLessThan(-.9);
  expect(pose.width / pose.torsoHeight).toBeCloseTo(.31);
  expect(pose.armTargets[1]).toBeDefined();
  expect(pose.armTargets[3]).toBeUndefined();
  expect(pose.directions[3]!.y).toBeLessThan(-.95);

  world[23].z *= -1;
  world[24].z *= -1;
  const noisyFrame = measureJeansPose(screen, world, 4 / 3, false, pose)!;
  expect(noisyFrame.rotation.angleTo(pose.rotation)).toBeCloseTo(0);
  expect(noisyFrame.width).toBeCloseTo(pose.width);
});
test('rejects low-confidence torso frames and limits an acute raised-elbow bend', () => {
  const screen = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  const world = screen.map(point => ({ ...point }));
  for (const [i, x, y, z] of [[11, .67, .24, 0], [12, .33, .24, 0], [23, .64, .74, 0],
    [24, .36, .74, 0], [13, .71, .49, 0], [15, .69, .25, -.06]]) {
    screen[i] = { x, y, z, visibility: .96 };
    world[i] = { x: x - .5, y: y - .5, z, visibility: .96 };
  }
  const pose = measureGarmentPose(screen, world, 4 / 3)!;
  expect(pose.directions[0]!.angleTo(pose.directions[1]!)).toBeCloseTo(115 * Math.PI / 180);
  screen[11].visibility = .1;
  expect(measureGarmentPose(screen, world, 4 / 3)).toBeUndefined();
});

test.each([-1, 1])('world-landmark depth drives side turn %s without collapsing shoulder scale', sign => {
  const screen = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  const world = screen.map(point => ({ ...point }));
  for (const [index, x, y, z] of [[11, 0.54, 0.25, 0.16], [12, 0.46, 0.25, -0.16],
    [23, 0.53, 0.70, 0.13], [24, 0.47, 0.70, -0.13]]) {
    screen[index] = { x, y, z: 0, visibility: 0.95 };
    world[index] = { x: (x - 0.5) * 2, y, z: z * sign, visibility: 0.95 };
  }
  const pose = measureGarmentPose(screen, world, 4 / 3)!;
  expect(new Vector3(1, 0, 0).applyQuaternion(pose.rotation).z * sign).toBeLessThan(-0.7);
  expect(pose.width).toBeGreaterThan(0.9);
  expect(pose.tuckedArm).toBe(sign > 0 ? 0 : 1);
  expect(pose.directions[pose.tuckedArm * 2]?.y).toBeLessThan(-0.95);
  expect(measureGarmentPose([], [], 4 / 3)).toBeUndefined();
});

test('a raised dress sleeve follows the visible elbow when the wrist leaves the frame', () => {
  const screen = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  const world = screen.map(point => ({ ...point }));
  for (const [i, x, y] of [[11, .65, .30], [12, .35, .30], [23, .62, .69], [24, .38, .69], [13, .84, .12]]) {
    screen[i] = { x, y, z: 0, visibility: .95 };
    world[i] = { x: x - .5, y: y - .5, z: 0, visibility: .95 };
  }
  const pose = measureGarmentPose(screen, world, 4 / 3, true)!;
  expect(pose.directions[0]!.y).toBeGreaterThan(.3);
  expect(pose.directions[1]!.distanceTo(pose.directions[0]!)).toBeLessThan(.001);
  expect(pose.armTargets[1]).toBeUndefined();
});

test('raised short sleeves use elbows while wrist movement leaves sleeve directions unchanged', () => {
  const screen = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  const world = screen.map(point => ({ ...point }));
  for (const [i, x, y] of [[11, .65, .30], [12, .35, .30], [23, .62, .69], [24, .38, .69], [13, .84, .12], [14, .16, .12], [15, .90, .04], [16, .10, .04]]) {
    screen[i] = { x, y, z: 0, visibility: .95 };
    world[i] = { x: x - .5, y: y - .5, z: 0, visibility: .95 };
  }
  const raised = measureGarmentPose(screen, world, 4 / 3, true, false, undefined, true)!;
  expect(raised.directions[0]!.y).toBeGreaterThan(.3);
  expect(raised.directions[2]!.y).toBeGreaterThan(.3);
  expect(raised.directions[1]).toBeUndefined();
  expect(raised.directions[3]).toBeUndefined();
  const extendedScreen = screen.map(point => ({ ...point }));
  const extendedWorld = world.map(point => ({ ...point }));
  for (const [i, x, y] of [[13, .94, .30], [14, .06, .30], [15, .99, .35], [16, .01, .35]]) {
    extendedScreen[i] = { x, y, z: 0, visibility: .95 };
    extendedWorld[i] = { x: x - .5, y: y - .5, z: 0, visibility: .95 };
  }
  const extended = measureGarmentPose(extendedScreen, extendedWorld, 4 / 3, true, false, undefined, true)!;
  expect(extended.position).toEqual(raised.position);
  expect(extended.rotation.angleTo(raised.rotation)).toBeCloseTo(0);
  expect(extended.width).toBeCloseTo(raised.width);
  expect(extended.torsoHeight).toBeCloseTo(raised.torsoHeight);
  expect(extended.directions[0]!.y).toBeLessThan(raised.directions[0]!.y);
  screen[15].y = .7;
  world[15].y = .2;
  expect(measureGarmentPose(screen, world, 4 / 3, true, false, undefined, true)?.directions).toEqual(raised.directions);
  screen[13].visibility = 0;
  expect(measureGarmentPose(screen, world, 4 / 3, true, false, undefined, true)?.directions[0]).toBeUndefined();
});

test('upper-body tracking estimates a torso from the shoulders when hips leave the frame', () => {
  const screen = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  const world = screen.map(point => ({ ...point }));
  screen[11] = { x: .65, y: .32, z: 0, visibility: .95 };
  screen[12] = { x: .35, y: .32, z: 0, visibility: .95 };
  world[11] = { x: .2, y: -.25, z: 0, visibility: .95 };
  world[12] = { x: -.2, y: -.25, z: 0, visibility: .95 };
  screen[23] = { x: .6, y: 1.14, z: 0, visibility: .97 };
  screen[24] = { x: .4, y: 1.15, z: 0, visibility: .97 };
  const cropped = measureGarmentPose(screen, world, 4 / 3)!;
  expect(cropped.torsoHeight / cropped.width).toBeCloseTo(1.55);
  screen[23].visibility = screen[24].visibility = 0;
  expect(measureGarmentPose(screen, world, 4 / 3)?.torsoHeight).toBeCloseTo(cropped.torsoHeight);
  screen[12].visibility = .1;
  expect(measureGarmentPose(screen, world, 4 / 3)).toBeUndefined();
});

test('fitted shirt keeps its visible shoulder width and adapts to the wearer’s waist', () => {
  const screen = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  const world = screen.map(point => ({ ...point }));
  for (const [i, sx, sy, wx, wy] of [
    [11, .68, .33, .19, -.26], [12, .32, .33, -.19, -.26],
    [23, .70, .66, .19, .30], [24, .43, .66, -.14, .30],
  ]) {
    screen[i] = { x: sx, y: sy, z: 0, visibility: 1 };
    world[i] = { x: wx, y: wy, z: 0, visibility: 1 };
  }
  const aspect = 4 / 3;
  const pose = measureGarmentPose(screen, world, aspect, true, true)!;
  const shoulder = new Vector3(1, 0, 0).applyQuaternion(pose.rotation).multiplyScalar(pose.width);
  const projectedShoulder = Math.hypot(shoulder.x, shoulder.y);
  expect(projectedShoulder).toBeCloseTo(projectVideoPoint(.68, .33, aspect).distanceTo(projectVideoPoint(.32, .33, aspect)));
  expect(shoulder.y).toBeCloseTo(0);
  expect(pose.waistTarget!.x).toBeGreaterThan(pose.position.x);
  expect(pose.waistFit).toBeGreaterThan(1.08);
  expect(measureGarmentPose(screen, world, aspect)?.waistFit).toBeUndefined();
  screen[23].visibility = screen[24].visibility = 0;
  expect(measureGarmentPose(screen, world, aspect, true, true)?.waistFit).toBeCloseTo(1.08);
});

test('fitted collar lowers for a nearby chin and ignores missing or implausible tracking', () => {
  const shoulder = new Vector3();
  const collar = new Vector3(0, .17, -.12);
  const closeChin = new Vector3(0, .08);
  expect(shirtCollarDrop(closeChin, collar, shoulder, 1, 1)).toBeGreaterThan(.10);
  expect(shirtCollarDrop(new Vector3(0, .36), collar, shoulder, 1, 1)).toBe(0);
  expect(shirtCollarDrop(new Vector3(0, -.21), collar, shoulder, 1, 1)).toBe(.23);
  expect(shirtCollarDrop(new Vector3(0, -.30), collar, shoulder, 1, 1)).toBe(0);
  expect(shirtCollarDrop(new Vector3(.60, .08), collar, shoulder, 1, 1)).toBe(0);
  expect(shirtCollarDrop(undefined, collar, shoulder, 1, 1)).toBe(0);
});

test('only the fitted shirt estimates chin height and it falls back when the face is hidden', () => {
  const points = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
  for (const [i, x, y] of [[11, .65, .45], [12, .35, .45], [0, .5, .31], [9, .48, .34], [10, .52, .34]]) {
    points[i] = { x, y, z: 0, visibility: .98 };
  }
  const world = points.map(point => ({ ...point }));
  const pose = measureGarmentPose(points, world, 4 / 3, true, true)!;
  expect(pose.chin?.y).toBeCloseTo(projectVideoPoint(.5, .3775, 4 / 3).y);
  expect(measureGarmentPose(points, world, 4 / 3)?.chin).toBeUndefined();
  points[0].visibility = .1;
  expect(measureGarmentPose(points, world, 4 / 3, true, true)?.chin).toBeUndefined();
});

test('fitted shoulder sockets match the camera slope even when depth differs', () => {
  const left = new Vector3(.93, .64), right = new Vector3(-.39, .38);
  const pose = fitShirtShoulders(left, right, new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .64), 1.65);
  const axis = new Vector3(1, 0, 0).applyQuaternion(pose.rotation);
  expect(axis.z).toBeCloseTo(-Math.sin(.64));
  const cameraPlane = (sign: number) => {
    const joint = pose.position.clone().addScaledVector(axis, pose.width * sign / 2);
    return joint.multiplyScalar(cameraDistance / (cameraDistance - joint.z)).setZ(0);
  };
  expect(cameraPlane(1).distanceTo(left)).toBeLessThan(.01);
  expect(cameraPlane(-1).distanceTo(right)).toBeLessThan(.01);
});

test('near-profile shoulder estimates do not wildly resize or rotate the shirt', () => {
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 1.5);
  const fit = fitShirtShoulders(new Vector3(.03, .55), new Vector3(.02, .25), rotation, 1.5);
  expect(fit.width).toBeCloseTo(1.5);
  expect(fit.rotation.angleTo(rotation)).toBeCloseTo(0);
});

test.each([1, -1])('fitted shirt follows a full turn in direction %s', sign => {
  let previous: ReturnType<typeof measureGarmentPose>;
  const aspect = 4 / 3;
  const span = projectVideoPoint(.5, 0, aspect).y * 2;
  const levels = [[11, .21, .30, 0], [12, -.21, .30, 0], [23, .17, -.26, 0], [24, -.17, -.26, 0],
    [13, .23, .02, .02], [14, -.23, .02, .02], [15, .24, -.23, .03], [16, -.24, -.23, .03]];
  let initialWidth = 0, initialTorso = 0, oneShoulderFrames = 0;
  for (let degrees = 0; degrees <= 360; degrees += 5) {
    const angle = sign * degrees * Math.PI / 180;
    const rot = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), angle);
    const screen = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0 }));
    const world = screen.map(p => ({ ...p }));
    const swapped = degrees >= 125 && degrees <= 245;
    const profiles = Math.abs(Math.cos(angle)) < .22;
    for (const [i, x, y, z] of levels) {
      const m = new Vector3(x, y, z).applyQuaternion(rot);
      const depth = m.z * 3;
      const projection = cameraDistance / (cameraDistance - depth);
      const visibility = profiles && m.z < 0 && i <= 16 ? .25 : .98;
      const index = swapped ? i + (i % 2 ? 1 : -1) : i;
      world[index] = { x: m.x, y: -m.y, z: -m.z, visibility };
      screen[index] = { x: .5 + m.x * 3 * projection / (span * aspect), y: .5 - m.y * 3 * projection / span,
        z: -m.z, visibility };
    }
    const pose = measureGarmentPose(screen, world, aspect, true, true, previous);
    expect(pose).toBeDefined();
    if (!pose) throw Error(`No pose at ${degrees}`);
    if (!initialWidth) { initialWidth = pose.width; initialTorso = pose.torsoHeight; }
    const heading = pose.shirtYaw!;
    expect(Math.abs(heading - angle)).toBeLessThan(.20);
    expect(pose.width / initialWidth).toBeGreaterThan(.83);
    expect(pose.width / initialWidth).toBeLessThan(1.15);
    expect(pose.torsoHeight / initialTorso).toBeGreaterThan(.88);
    expect(pose.torsoHeight / initialTorso).toBeLessThan(1.15);
    if (profiles) { oneShoulderFrames++; expect(pose.directions.every(Boolean)).toBe(true); }
    const front = new Vector3(0, 0, 1).applyQuaternion(pose.rotation);
    if (degrees === 180) expect(front.z).toBeLessThan(-.95);
    previous = pose;
  }
  expect(oneShoulderFrames).toBeGreaterThan(0);
});
