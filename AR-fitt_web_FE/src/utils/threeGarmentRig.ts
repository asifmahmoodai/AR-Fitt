import * as T from 'three';
import type { NormalizedLandmark, Landmark } from '@mediapipe/tasks-vision';

export const cameraDistance = 6;
export const cameraFov = 40;
const verticalSpan = 2 * cameraDistance * Math.tan(T.MathUtils.degToRad(cameraFov / 2));
const average = (a: T.Vector3, b: T.Vector3) => a.clone().lerp(b, 0.5);
export function projectVideoPoint(x: number, y: number, aspect: number) {
  return new T.Vector3((x - 0.5) * aspect * verticalSpan, (0.5 - y) * verticalSpan, 0);
}

// Fit the two shoulder sockets to camera landmarks while keeping the depth
// estimated from the world landmarks. At a profile angle, do not amplify an
// almost edge-on shoulder span into a large change in size or roll.
export function fitShirtShoulders(left: T.Vector3, right: T.Vector3, rotation: T.Quaternion, width: number) {
  const axis = new T.Vector3(1, 0, 0).applyQuaternion(rotation);
  const planar = Math.hypot(axis.x, axis.y);
  const confidence = T.MathUtils.smoothstep(planar, .33, .67);
  const fitted = rotation.clone();
  const near = new T.Vector3(), far = new T.Vector3();
  const flat = new T.Vector3(0, 0, 1);
  const unproject = () => {
    const offset = axis.z * width / (2 * cameraDistance);
    near.copy(left).multiplyScalar(1 - offset);
    far.copy(right).multiplyScalar(1 + offset);
  };
  for (let i = 0; i < 2; i++) {
    unproject();
    const spanX = near.x - far.x, spanY = near.y - far.y;
    width = T.MathUtils.lerp(width, T.MathUtils.clamp(Math.hypot(spanX, spanY) / Math.max(.35, planar),
      .40, verticalSpan * .80), confidence);
  }
  unproject();
  const turn = Math.atan2(near.y - far.y, near.x - far.x) - Math.atan2(axis.y, axis.x);
  const roll = Math.atan2(Math.sin(turn), Math.cos(turn));
  fitted.premultiply(new T.Quaternion().setFromAxisAngle(flat, T.MathUtils.clamp(roll, -.65, .65) * confidence));
  return { position: average(near, far), rotation: fitted, width };
}

const shortestAngle = (angle: number) => Math.atan2(Math.sin(angle), Math.cos(angle));

// Pose landmarks can briefly reverse their left and right labels when the
// face disappears. Resolve that ambiguity against the continuous body turn,
// not against whether a face is visible (the wearer can turn their head alone).
export function resolveShirtHeading(yaw: number, previous?: number) {
  if (previous === undefined) return { yaw, swapped: false };
  const delta = shortestAngle(yaw - previous);
  const swapped = Math.abs(delta) > Math.PI * .53;
  return { yaw: previous + shortestAngle(delta + (swapped ? Math.PI : 0)), swapped };
}

interface GarmentPose {
  position: T.Vector3;
  rotation: T.Quaternion;
  mouth?: T.Vector3;
  chin?: T.Vector3;
  width: number;
  waistFit?: number;
  waistTarget?: T.Vector3;
  waistConfidence?: number;
  shirtYaw?: number;
  directions: (T.Vector3 | undefined)[];
  tuckedArm: number;
  torsoHeight: number;
  torsoTwist: number;
  armTargets: ({ point: T.Vector3; depth: number } | undefined)[];
  hands: ({ a: T.Vector3; b: T.Vector3; forward: boolean } | undefined)[];
}

export function measureGarmentPose(rawPoints: NormalizedLandmark[], rawWorld: Landmark[], aspect: number, followRaisedArms = false,
  fittedShirt = false, previous?: GarmentPose, shortSleeves = false): GarmentPose | undefined {
  let points = rawPoints, world = rawWorld;
  const valid = (i: number) => points[i] && world[i] &&
    [points[i].x, points[i].y, world[i].x, world[i].y, world[i].z].every(Number.isFinite);
  const seen = (i: number, confidence = 0.55) => points[i]?.visibility >= confidence && valid(i);
  const metric = (i: number) => new T.Vector3(world[i].x, -world[i].y, -world[i].z);
  const torsoFirst = fittedShirt || shortSleeves;
  const lastYaw = torsoFirst ? previous?.shirtYaw : undefined;
  let trackedYaw: number | undefined;
  if (torsoFirst && valid(11) && valid(12) && (seen(11, .56) || seen(12, .56))) {
    const shoulderVector = metric(11).sub(metric(12));
    const hipVector = seen(23, .53) && seen(24, .53) ? metric(23).sub(metric(24)) : undefined;
    const width = Math.hypot(shoulderVector.x, shoulderVector.z);
    const hipWidth = hipVector ? Math.hypot(hipVector.x, hipVector.z) : 0;
    if (width > .10 || hipWidth > .12 || lastYaw !== undefined) {
      const rotate = (v: T.Vector3) => Math.atan2(-v.z, v.x);
      const shoulderYaw = width > .10 ? rotate(shoulderVector) : hipWidth > .12 && hipVector ? rotate(hipVector) : lastYaw!;
      const resolved = resolveShirtHeading(shoulderYaw, lastYaw);
      const hipYaw = hipWidth > .12 && hipVector ? resolveShirtHeading(rotate(hipVector), resolved.yaw).yaw : undefined;
      const shoulderTrust = width > .10 ? T.MathUtils.smoothstep(Math.min(points[11].visibility, points[12].visibility), .30, .70) : 0;
      const target = hipYaw === undefined ? resolved.yaw : resolved.yaw +
        T.MathUtils.clamp(shortestAngle(hipYaw - resolved.yaw), -.90, .90) * T.MathUtils.lerp(.84, shortSleeves ? .42 : .18, shoulderTrust);
      // A single unreliable shoulder can't suddenly turn the shirt. Retain the
      // previous heading until the nearer shoulder or hips provide a good update.
      const gain = hipYaw !== undefined ? 1 : T.MathUtils.lerp(.32, 1, shoulderTrust);
      trackedYaw = lastYaw === undefined ? target : lastYaw +
        T.MathUtils.clamp(shortestAngle(target - lastYaw), -.58, .58) * gain;
      if (resolved.swapped) {
        points = rawPoints.slice(); world = rawWorld.slice();
        for (const [a, b] of [[11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22], [23, 24]]) {
          points[a] = rawPoints[b]; points[b] = rawPoints[a]; world[a] = rawWorld[b]; world[b] = rawWorld[a];
        }
      }
    }
  }
  const oneShoulder = torsoFirst && lastYaw !== undefined && trackedYaw !== undefined &&
    !(seen(11, .50) && seen(12, .50));
  if (!oneShoulder && !(seen(11, .50) && seen(12, .50))) return;
  const shoulder = average(metric(11), metric(12));
  const shoulderAxis = metric(11).sub(metric(12));
  const metricWidth = oneShoulder ? T.MathUtils.clamp(shoulderAxis.length(), .23, .52) : shoulderAxis.length();
  const hipConfidence = [23, 24].every(i => seen(i, .43) && points[i].y <= .98)
    ? T.MathUtils.smoothstep(Math.min(points[23].visibility, points[24].visibility), .43, .72) *
      (1 - T.MathUtils.smoothstep(Math.max(points[23].y, points[24].y), .88, .98))
    : 0;
  const hips = shoulder.clone().add(new T.Vector3(0, -metricWidth * 1.55, 0));
  const hipSpan = trackedYaw === undefined ? shoulderAxis.clone().multiplyScalar(.82)
    : new T.Vector3(Math.cos(trackedYaw), 0, -Math.sin(trackedYaw)).multiplyScalar(metricWidth * .82);
  if (hipConfidence > 0) {
    hips.lerp(average(metric(23), metric(24)), hipConfidence);
    hipSpan.lerp(metric(23).sub(metric(24)), hipConfidence);
  }
  const torsoAxis = oneShoulder && previous
    ? new T.Vector3(0, 1, 0).applyQuaternion(previous.rotation).multiplyScalar(metricWidth * 1.55)
    : shoulder.clone().sub(hips);
  if (torsoAxis.y < 0.12 || torsoAxis.length() > 0.95 || metricWidth > 0.8) return;
  if (torsoFirst && !oneShoulder && hipConfidence > 0) {
    // Metric landmarks supply depth, but the camera image supplies the visible lean.
    const planarLength = Math.hypot(torsoAxis.x, torsoAxis.y);
    const screenUp = projectVideoPoint((points[11].x + points[12].x) / 2,
      (points[11].y + points[12].y) / 2, aspect).sub(projectVideoPoint((points[23].x + points[24].x) / 2,
      (points[23].y + points[24].y) / 2, aspect));
    if (screenUp.y > .1) {
      screenUp.setLength(planarLength);
      torsoAxis.x = T.MathUtils.lerp(torsoAxis.x, screenUp.x, hipConfidence * .75);
      torsoAxis.y = T.MathUtils.lerp(torsoAxis.y, screenUp.y, hipConfidence * .75);
    }
  }
  const up = torsoAxis.normalize();
  if (metricWidth < 0.12) return;
  const shoulderYaw = Math.atan2(-shoulderAxis.z, shoulderAxis.x);
  const hipYaw = Math.atan2(-hipSpan.z, hipSpan.x);
  const yawGap = Math.atan2(Math.sin(hipYaw - shoulderYaw), Math.cos(hipYaw - shoulderYaw));
  const yaw = trackedYaw ?? (shoulderYaw + T.MathUtils.clamp(yawGap, -.55, .55) * .20);
  const front = new T.Vector3().crossVectors(new T.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), up).normalize();
  if (front.lengthSq() < 0.5) return;
  const right = new T.Vector3().crossVectors(up, front).normalize();
  let rotation = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(right, up, front));
  const projected = Math.hypot((points[11].x - points[12].x) * aspect, points[11].y - points[12].y);
  const stableTorso = torsoFirst && previous ? previous.torsoHeight / verticalSpan * Math.max(.60, Math.hypot(up.x, up.y)) : undefined;
  const profile = torsoFirst ? T.MathUtils.smoothstep(Math.abs(front.x), .46, .90) : 0;
  const inferredTorso = stableTorso === undefined ? projected * 1.55 : T.MathUtils.lerp(projected * 1.55, stableTorso, oneShoulder ? 1 : profile);
  const torso = hipConfidence > 0 && !oneShoulder ? T.MathUtils.lerp(inferredTorso, Math.hypot(
    (points[11].x + points[12].x - points[23].x - points[24].x) * aspect * 0.5,
    (points[11].y + points[12].y - points[23].y - points[24].y) * 0.5,
  ), hipConfidence) : inferredTorso;
  if (!Number.isFinite(projected) || !Number.isFinite(torso) || torso < 0.05) return;
  const estimated = torso * metricWidth / Math.max(0.18, shoulder.distanceTo(hips));
  const apparentWidth = projected / Math.max(0.35, Math.hypot(right.x, right.y));
  const estimatedWidth = T.MathUtils.clamp(apparentWidth, estimated * 0.80, estimated * 1.18);
  const width = torsoFirst ? T.MathUtils.lerp(apparentWidth, estimatedWidth,
    T.MathUtils.smoothstep(Math.abs(front.x), .35, .85)) : estimatedWidth;
  if (!Number.isFinite(width)) return;
  let position = projectVideoPoint(
    (points[11].x + points[12].x) / 2, (points[11].y + points[12].y) / 2, aspect);
  let fittedWidth = T.MathUtils.clamp(width * verticalSpan, .40, verticalSpan * .80);
  if (torsoFirst && oneShoulder && previous) {
    const visible = seen(11, .56) ? 11 : 12;
    fittedWidth = previous.width;
    const offset = new T.Vector3(1, 0, 0).applyQuaternion(rotation).multiplyScalar(fittedWidth * (visible === 11 ? .5 : -.5));
    position = projectVideoPoint(points[visible].x, points[visible].y, aspect)
      .multiplyScalar(1 - offset.z / cameraDistance).sub(offset).setZ(0);
  } else if (torsoFirst) {
    const fit = fitShirtShoulders(projectVideoPoint(points[11].x, points[11].y, aspect),
      projectVideoPoint(points[12].x, points[12].y, aspect), rotation, fittedWidth);
    ({ position, rotation, width: fittedWidth } = fit);
    if (previous) fittedWidth = T.MathUtils.lerp(fittedWidth, previous.width, profile);
  }
  const mouth = seen(9, 0.65) && seen(10, 0.65)
    ? projectVideoPoint((points[9].x + points[10].x) / 2, (points[9].y + points[10].y) / 2, aspect)
    : undefined;
  const nose = fittedShirt && seen(0, .68) ? projectVideoPoint(points[0].x, points[0].y, aspect) : undefined;
  const noseToMouth = mouth && nose ? mouth.y - nose.y : 0;
  const chin = fittedShirt && front.z > .26 && mouth && noseToMouth < -width * verticalSpan * .028 &&
    noseToMouth > -width * verticalSpan * .28
    ? mouth.clone().setY(mouth.y + noseToMouth * 1.25) : undefined;
  const inverse = rotation.clone().invert();
  const direction = (a: number, b: number) => {
    if (!seen(a, 0.60) || !seen(b, 0.60)) return;
    const vector = metric(b).sub(metric(a));
    const length = vector.length();
    const videoDelta = new T.Vector3((points[b].x - points[a].x) * aspect,
      points[a].y - points[b].y, 0);
    if (length < 0.09 || length > 0.52) {
      return followRaisedArms && videoDelta.lengthSq() > .0025
        ? videoDelta.normalize().applyQuaternion(inverse) : undefined;
    }
    if (videoDelta.lengthSq() > 0.0025 && Math.hypot(vector.x, vector.y) > 0.045) {
      videoDelta.setLength(Math.hypot(vector.x, vector.y));
      vector.x = T.MathUtils.lerp(vector.x, videoDelta.x, followRaisedArms ? .78 : .24);
      vector.y = T.MathUtils.lerp(vector.y, videoDelta.y, followRaisedArms ? .78 : .24);
    }
    return vector.normalize().applyQuaternion(inverse);
  };
  const directions = [direction(11, 13), shortSleeves ? undefined : direction(13, 15),
    direction(12, 14), shortSleeves ? undefined : direction(14, 16)];
  const farSide = Math.abs(Math.sin(yaw)) > .67 ? (shoulderAxis.z < 0 ? 0 : 1) : -1;
  const farWrist = farSide === 0 ? 15 : 16;
  const tuckedArm = !shortSleeves && (!followRaisedArms || fittedShirt) && farSide >= 0 && (!seen(farWrist, .78) || !seen(farWrist - 2, .75)) ? farSide : -1;
  if (tuckedArm >= 0) {
    const side = tuckedArm === 0 ? 1 : -1;
    directions[tuckedArm * 2] = new T.Vector3(side * .08, -1, -.07).normalize();
    directions[tuckedArm * 2 + 1] = new T.Vector3(-side * .06, -1, -.04).normalize();
  }
  const hipAxis = hipSpan.clone().applyQuaternion(inverse);
  const torsoTwist = T.MathUtils.clamp(Math.atan2(-hipAxis.z, hipAxis.x), -0.28, 0.28);
  for (const arm of [0, 2]) {
    if (followRaisedArms && !shortSleeves) {
      const shoulderIndex = arm === 0 ? 11 : 12;
      const elbowIndex = shoulderIndex + 2;
      const wristIndex = shoulderIndex + 4;
      const upper = directions[arm] ?? direction(shoulderIndex, wristIndex);
      if (upper) {
        directions[arm] = upper;
        // When the wrist leaves the frame, extend from the visible upper arm
        // instead of keeping the forearm frozen in its previous pose.
        if (!directions[arm + 1] && (!seen(wristIndex, .60) || !seen(elbowIndex, .60))) {
          directions[arm + 1] = upper.clone();
        }
      }
    }
    const upper = directions[arm], lower = directions[arm + 1];
    if (!upper || !lower) { directions[arm + 1] = undefined; continue; }
    const bend = upper.angleTo(lower);
    const limit = T.MathUtils.degToRad(followRaisedArms ? 105 : 115);
    if (bend > limit) {
      const hinge = new T.Vector3().crossVectors(upper, lower);
      directions[arm + 1] = hinge.lengthSq() > 0.001
        ? upper.clone().applyAxisAngle(hinge.normalize(), limit) : undefined;
    }
  }
  if (fittedShirt) directions.forEach((vector, i) => {
    if (vector) return;
    const rest = new T.Vector3(i < 2 ? .16 : -.16, -1, -.03).normalize();
    const last = previous?.directions[i];
    directions[i] = last ? last.clone().lerp(rest, .20).normalize() : rest;
  });
  return {
    position, rotation, mouth, chin, width: fittedWidth, shirtYaw: torsoFirst ? yaw : undefined,
    waistTarget: fittedShirt && hipConfidence > 0 ? projectVideoPoint(
      (points[23].x + points[24].x) / 2, (points[23].y + points[24].y) / 2, aspect) : undefined,
    waistConfidence: fittedShirt ? hipConfidence : undefined,
    waistFit: fittedShirt ? shirtWaistFit(hipSpan.length() / metricWidth) : undefined,
    directions, tuckedArm, torsoHeight: torso * verticalSpan / Math.max(0.60, Math.hypot(up.x, up.y)), torsoTwist: oneShoulder ? previous?.torsoTwist ?? torsoTwist : torsoTwist,
    armTargets: [[11, 13], [11, 15], [12, 14], [12, 16]].map(([anchor, joint], index) => {
      if (Math.floor(index / 2) === tuckedArm || !directions[index] || !seen(joint, 0.68)) return undefined;
      const point = projectVideoPoint(points[joint].x, points[joint].y, aspect);
      return { point, depth: T.MathUtils.clamp((metric(joint).z - metric(anchor).z) / metricWidth, -0.85, 0.85) };
    }),
    hands: [15, 16].map((wrist, side) => {
      const finger = 19 + side;
      if (side === tuckedArm || !seen(wrist, 0.70) || !seen(finger, 0.70)) return undefined;
      const a = projectVideoPoint(points[wrist].x, points[wrist].y, aspect);
      const b = projectVideoPoint(points[finger].x, points[finger].y, aspect);
      if (a.distanceTo(b) < 0.03 || a.distanceTo(b) > verticalSpan * 0.25) return undefined;
      return { a, b, forward: metric(wrist).z - shoulder.z >= 0.16 };
    }),
  };
}

// Ease keeps the mesh over clothing already worn, while bounding unreliable
// hip estimates (e.g. while sitting or when one hip leaves the camera frame).
export function shirtWaistFit(hipToShoulder: number) {
  return T.MathUtils.clamp(1.08 + (hipToShoulder - .82) * .75, .94, 1.27);
}

// Compare the collar and chin in the same camera plane. Ignore unreliable
// head/shoulder ordering rather than distorting the shirt on a bad frame.
export function shirtCollarDrop(chin: T.Vector3 | undefined, collar: T.Vector3, shoulder: T.Vector3, width: number, bindHeight: number) {
  if (!chin || chin.y < shoulder.y - width * .24 || Math.abs(chin.x - shoulder.x) > width * .54 || bindHeight <= 0) return 0;
  const collarY = collar.y * cameraDistance / Math.max(cameraDistance * .5, cameraDistance - collar.z);
  return T.MathUtils.clamp((collarY - chin.y + width * .065) / bindHeight, 0, .23);
}

const armNames = ['LeftArm', 'LeftForeArm', 'RightArm', 'RightForeArm'] as const;
const endNames = ['LeftForeArm', 'LeftHand', 'RightForeArm', 'RightHand'] as const;
const normalize = (name: string) => name.toLowerCase().replace(/mixamorig|[-_:.\s]/g, '');

export function measureJeansPose(points: NormalizedLandmark[], world: Landmark[], aspect: number, shorts = false,
  previous?: ReturnType<typeof measureGarmentPose>): ReturnType<typeof measureGarmentPose> {
  const validWorld = (i: number) => world[i] && [world[i].x, world[i].y, world[i].z].every(Number.isFinite);
  const seen = (i: number) => validWorld(i) && points[i]?.visibility >= .49 &&
    [points[i].x, points[i].y].every(Number.isFinite);
  if (!validWorld(23) || !validWorld(24) || (!seen(23) && !seen(24))) return;
  const screen = (i: number) => projectVideoPoint(points[i].x, points[i].y, aspect);
  const metric = (i: number) => new T.Vector3(world[i].x, -world[i].y, -world[i].z);
  const hipAxis = metric(23).sub(metric(24));
  const metricWidth = hipAxis.length();
  if (metricWidth < .12 || metricWidth > .65) return;
  const lateral = Math.hypot(hipAxis.x, hipAxis.z);
  if (lateral < .1) return;
  const sideWeight = T.MathUtils.smoothstep(Math.abs(hipAxis.z) / lateral, .50, .91);
  const lengths = [[23, 25, 27], [24, 26, 28]].flatMap(([hip, knee, ankle]) => {
    if (!seen(hip) || !seen(knee) || (!shorts && !seen(ankle))) return [];
    const thigh = screen(hip).distanceTo(screen(knee));
    return [shorts ? thigh * 2 : thigh + screen(knee).distanceTo(screen(ankle))];
  });
  if (!lengths.length || (lengths.length < 2 && sideWeight < .5)) return;
  const legHeight = lengths.reduce((sum, length) => sum + length, 0) / lengths.length;
  if (legHeight < .28) return;
  const yaw = Math.atan2(-hipAxis.z, hipAxis.x);
  const roll = T.MathUtils.clamp(Math.atan2(hipAxis.y, Math.max(.14, lateral)), -.35, .35);
  const rotation = new T.Quaternion().setFromEuler(new T.Euler(0, yaw, roll, 'YXZ'));
  // A hidden hip can jump to the opposite side of the estimated skeleton.
  if (previous && lengths.length === 1 && rotation.angleTo(previous.rotation) > Math.PI / 2) {
    rotation.copy(previous.rotation);
  }
  const inverse = rotation.clone().invert();
  const bothHips = seen(23) && seen(24);
  const estimatedWidth = previous?.width ?? legHeight * .31;
  const frontWidth = bothHips
    ? screen(23).distanceTo(screen(24)) / Math.max(.43, Math.abs(Math.cos(yaw))) : estimatedWidth;
  const width = T.MathUtils.clamp(T.MathUtils.lerp(frontWidth, estimatedWidth, sideWeight), legHeight * .24, legHeight * .40);
  const visibleHip = seen(23) ? 23 : 24;
  const position = bothHips ? average(screen(23), screen(24)) : screen(visibleHip).addScaledVector(
    hipAxis.clone().setZ(0), (visibleHip === 23 ? -.5 : .5) * width / metricWidth);
  const segments = [[23, 25], [25, 27], [24, 26], [26, 28]];
  const directions = segments.map(([a, b], i) => {
    if (shorts && i % 2) return;
    const direction = seen(a) && seen(b) ? metric(b).sub(metric(a)) : undefined;
    return direction && direction.lengthSq() > .001
      ? direction.normalize().applyQuaternion(inverse)
      : previous?.directions[i] ?? new T.Vector3(0, -1, 0).applyQuaternion(inverse);
  });
  return {
    position, rotation, width, directions,
    torsoHeight: legHeight, torsoTwist: 0, tuckedArm: -1, mouth: undefined, hands: [],
    armTargets: [25, 27, 26, 28].map((joint, i) => (shorts && i % 2) || !seen(joint) || !seen(i < 2 ? 23 : 24) ? undefined : ({
      point: screen(joint),
      depth: T.MathUtils.clamp((metric(joint).z - metric(i < 2 ? 23 : 24).z) / metricWidth, -1.3, 1.3),
    })),
  };
}

export function softLimbAngle(angle: number, limit: number) {
  const softStart = limit * .76;
  const range = limit - softStart;
  return angle <= softStart ? angle : softStart + range * (1 - Math.exp(-(angle - softStart) / range));
}

export const shortSleeveSpan = .38;

export function bindGarment(model: T.Object3D, jeans = false, stableLongSleeves = false, fittedShirt = false, shortSleeves = false) {
  const bones: Record<string, T.Bone> = {};
  let skinned = false;
  model.traverse(object => {
    if ((object as T.SkinnedMesh).isSkinnedMesh) {
      const mesh = object as T.SkinnedMesh;
      mesh.frustumCulled = false;
      skinned = true;
      mesh.skeleton.bones.forEach(bone => { bones[normalize(bone.name)] = bone; });
    }
  });
  const limbNames = jeans ? ['LeftUpLeg', 'LeftLeg', 'RightUpLeg', 'RightLeg'] : armNames;
  const joints = jeans ? ['LeftLeg', 'LeftFoot', 'RightLeg', 'RightFoot'] : endNames;
  if (!skinned || limbNames.some(name => !bones[normalize(name)])) throw new Error('The GLB needs skinned limb bones on both sides.');
  model.updateMatrixWorld(true);
  const left = bones[normalize(limbNames[0])].getWorldPosition(new T.Vector3());
  const right = bones[normalize(limbNames[2])].getWorldPosition(new T.Vector3());
  const breadth = left.distanceTo(right);
  if (breadth < 0.001) throw new Error('The GLB shoulder joints overlap.');
  const origin = average(left, right);
  const waistBone = bones.hips ?? bones.pelvis ?? bones.spine;
  const restTorso = waistBone ? Math.abs(origin.y - waistBone.getWorldPosition(new T.Vector3()).y) / breadth : 1;
  const restLeg = jeans && bones.leftfoot ? left.distanceTo(bones.leftfoot.getWorldPosition(new T.Vector3())) / breadth : 4.5;
  const root = new T.Group();
  const fit = new T.Group();
  // Normalize authored shoulder position and width without breaking the skeleton's bind pose.
  fit.scale.setScalar(1 / breadth);
  fit.position.copy(origin).multiplyScalar(-1 / breadth);
  root.add(fit);
  fit.add(model);
  root.updateMatrixWorld(true);
  const drives = limbNames.map((name, index) => {
    const bone = bones[normalize(name)];
    const end = bones[normalize(joints[index])];
    const worldDir = end ? end.getWorldPosition(new T.Vector3()).sub(bone.getWorldPosition(new T.Vector3()))
      : bone.children.find(child => (child as T.Bone).isBone)?.getWorldPosition(new T.Vector3())
        .sub(bone.getWorldPosition(new T.Vector3()));
    const parent = bone.parent?.getWorldQuaternion(new T.Quaternion()) ?? new T.Quaternion();
    const rest = bone.quaternion.clone();
    const axis = worldDir && worldDir.lengthSq() > 0.000001
      ? worldDir.normalize().applyQuaternion(parent.invert())
      : new T.Vector3(index < 2 ? 1 : -1, 0, 0);
    const endRest = end?.parent === bone ? end.position.clone() : undefined;
    return { bone, rest, axis, end, endRest };
  });
  const inverse = new T.Quaternion();
  const current = new T.Quaternion();
  const delta = new T.Quaternion();
  const limited = new T.Quaternion();
  const target = new T.Vector3();
  const trackedJoint = new T.Vector3(), shoulderPosition = new T.Vector3();
  const down = new T.Vector3(0, -1, 0);
  const torsoJoints = [bones.spine, bones.chest ?? bones.spine2].filter((bone): bone is T.Bone => Boolean(bone))
    .map(bone => ({ bone, rest: bone.quaternion.clone(),
      up: new T.Vector3(0, 1, 0).applyQuaternion(bone.getWorldQuaternion(new T.Quaternion()).invert()) }));
  return {
    root, model, bones,
    fitHeight(pose: NonNullable<ReturnType<typeof measureGarmentPose>>) {
      if (jeans) return T.MathUtils.clamp(pose.torsoHeight / restLeg, pose.width * .50, pose.width * 1.30);
      return T.MathUtils.clamp(pose.torsoHeight / T.MathUtils.clamp(restTorso, 0.65, 1.7), pose.width * 0.80, pose.width * 1.25);
    },
    drive(pose: NonNullable<ReturnType<typeof measureGarmentPose>>, amount: number) {
      const screenWeight = jeans ? T.MathUtils.smoothstep(
        Math.abs(target.set(1, 0, 0).applyQuaternion(pose.rotation).x), .11, .63) : 1;
      torsoJoints.forEach(({ bone, rest, up }, index) => {
        if (shortSleeves) {
          bone.quaternion.slerp(rest, amount);
          return;
        }
        const twist = stableLongSleeves ? T.MathUtils.clamp(pose.torsoTwist, -.55, .55) : pose.torsoTwist;
        delta.setFromAxisAngle(up, twist * (index === 0 ? 0.45 : -0.45)).premultiply(rest);
        bone.quaternion.slerp(delta, amount);
      });
      drives.forEach(({ bone, axis, rest, end, endRest }, index) => {
        if (shortSleeves && index % 2 === 1) return;
        const direction = pose.directions[index];
        if (!direction) return;
        if (!Number.isFinite(direction.lengthSq()) || direction.lengthSq() < 0.0001) return;
        const parent = bone.parent?.getWorldQuaternion(current) ?? current.identity();
        inverse.copy(parent).invert();
        target.copy(direction).applyQuaternion(root.quaternion).applyQuaternion(inverse).normalize();
        const tracked = !shortSleeves && screenWeight > 0 ? pose.armTargets?.[index] : undefined;
        if (pose.tuckedArm === Math.floor(index / 2) && end && endRest) end.position.lerp(endRest, stableLongSleeves ? amount * .45 : amount);
        if (tracked && end && endRest && bone.parent) {
          drives[index - index % 2].bone.getWorldPosition(shoulderPosition);
          const z = shoulderPosition.z + tracked.depth * pose.width;
          trackedJoint.copy(tracked.point).multiplyScalar(1 - z / cameraDistance).setZ(z);
          bone.parent.worldToLocal(trackedJoint);
          trackedJoint.sub(bone.position);
          const length = trackedJoint.length();
          const proportion = length / Math.max(endRest.length(), 0.001);
          const minStretch = jeans ? .73 : fittedShirt ? .75 : stableLongSleeves ? .96 : .86;
          const maxStretch = jeans ? 1.32 : fittedShirt ? 1.30 : stableLongSleeves ? 1.04 : 1.15;
          if (proportion > 0.48 && proportion < (fittedShirt ? 2.1 : 1.85)) {
            const confidence = stableLongSleeves
              ? (index % 2 === 0 ? .52 : .67) * (1 - T.MathUtils.smoothstep(Math.abs(proportion - 1), .18, .60))
              : fittedShirt ? .94 : index % 2 === 0 ? .72 : .80;
            target.lerp(trackedJoint.normalize(), confidence * screenWeight).normalize();
            const stretch = T.MathUtils.lerp(1, T.MathUtils.clamp(proportion, minStretch, maxStretch), screenWeight);
            end.position.lerp(shoulderPosition.copy(endRest).multiplyScalar(stretch), stableLongSleeves ? amount * .45 : amount);
          } else {
            end.position.lerp(endRest, stableLongSleeves ? amount * .45 : amount);
          }
        } else if (end && endRest) {
          end.position.lerp(endRest, stableLongSleeves ? amount * .45 : amount);
        }
        delta.setFromUnitVectors(axis, target).multiply(rest);
        if (stableLongSleeves && !shortSleeves) {
          const angle = rest.angleTo(delta);
          const raised = index % 2 === 0 && direction.y > .18;
          const limit = index % 2 === 0 ? T.MathUtils.lerp(1.92, 2.48, raised ? T.MathUtils.smoothstep(direction.y, .18, .83) : 0) : 1.52;
          if (angle > 0.0001) {
            limited.copy(rest).slerp(delta, softLimbAngle(angle, limit) / angle);
            delta.copy(limited);
          }
        }
        if (shortSleeves) {
          const swing = rest.angleTo(delta);
          const maxSwing = T.MathUtils.degToRad(112);
          if (swing > 0.0001) delta.slerp(rest, 1 - softLimbAngle(swing, maxSwing) / swing);
          const lift = down.angleTo(direction);
          const damp = T.MathUtils.lerp(1, .42, T.MathUtils.smoothstep(lift, T.MathUtils.degToRad(75), T.MathUtils.degToRad(125)));
          bone.quaternion.slerp(delta, 1 - Math.pow(1 - amount, damp));
        } else if (stableLongSleeves) {
          const remaining = bone.quaternion.angleTo(delta);
          if (remaining > .0001) bone.quaternion.slerp(delta, Math.min(amount * .69, amount * .60 / remaining));
        } else {
          bone.quaternion.rotateTowards(delta, Math.min(amount * (jeans ? 1.2 : .88), bone.quaternion.angleTo(delta) * amount));
        }
      });
    },
  };
}
