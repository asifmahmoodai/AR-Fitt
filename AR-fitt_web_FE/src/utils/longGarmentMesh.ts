import * as T from 'three';
import { shortSleeveTextureV } from './catalogPhoto';
import { shortSleeveSpan } from './threeGarmentRig';

type Ring = { center: T.Vector3; across: T.Vector3; depth: number; bone: number; next?: number; blend?: number; neck?: number; shoulderLift?: number };

/** Build a long, open-hem garment in the same bind space as the upper-body tracker. */
export type DressDrape = { hemWidth: number };

export function createLongGarment(cut: 'dress' | 'skirt' | 'tee', openNeck: boolean, shortSleeves = cut === 'tee', straps = false, dressDrape?: DressDrape) {
  const sleeveless = cut === 'dress' && straps;
  const root = new T.Bone();
  root.name = 'Spine';
  const hips = new T.Bone();
  hips.name = 'Hips';
  hips.position.y = -.8;
  root.add(hips);
  const bones = [root, hips];
  const positions: number[] = [], uv: number[] = [], indices: number[] = [];
  const joints: number[] = [], weights: number[] = [], sleeveLengths: number[] = [];
  const segments = 40;
  const normalSeams: [number, number][] = [];

  const socketCenters = [10, 30];
  const socketTop = 1, socketBottom = cut === 'tee' ? 3 : 4, socketHalf = 5;
  const shoulderSocket = (middle: number) => {
    const left = middle - socketHalf, right = middle + socketHalf;
    const index = (row: number, col: number) => row * (segments + 1) + col;
    const perimeter: number[] = [];
    for (let col = left; col < right; col++) perimeter.push(index(socketTop, col));
    for (let row = socketTop; row < socketBottom; row++) perimeter.push(index(row, right));
    for (let col = right; col > left; col--) perimeter.push(index(socketBottom, col));
    for (let row = socketBottom; row > socketTop; row--) perimeter.push(index(row, left));
    return perimeter;
  };
  const vertex = (index: number) => new T.Vector3().fromArray(positions, index * 3);

  const surface = (rings: Ring[], sleeveUV = false, socket?: number[]) => {
    const sides = socket?.length ?? segments;
    const lengths = [0];
    for (let row = 1; row < rings.length; row++) {
      lengths.push(lengths[row - 1] + rings[row].center.distanceTo(rings[row - 1].center));
    }
    const length = lengths[lengths.length - 1];
    const sample = (ring: Ring, col: number) => {
      const angle = col / sides * Math.PI * 2 - Math.PI / 2;
      const cos = Math.cos(angle), sin = Math.sin(angle);
      const neckline = cut === 'tee' && !openNeck ? Math.max(0, sin) ** 2
        : Math.max(0, sin) * Math.max(0, 1 - Math.abs(cos) * 1.5);
      const dip = (ring.neck ?? 0) * neckline;
      return new T.Vector3(ring.center.x + ring.across.x * cos,
        ring.center.y + ring.across.y * cos - dip + (ring.shoulderLift ?? 0) * cos ** 2, ring.center.z + ring.depth * sin);
    };
    let shift = 0;
    if (socket) {
      let smallest = Infinity;
      for (let candidate = 0; candidate < sides; candidate++) {
        const cost = socket.reduce((total, index, col) =>
          total + vertex(index).distanceToSquared(sample(rings[0], col + candidate)), 0);
        if (cost < smallest) { smallest = cost; shift = candidate; }
      }
    }
    let previous = socket ? [...socket, socket[0]] : undefined;
    for (let row = 0; row < rings.length; row++) {
      const ring = rings[row];
      const first = positions.length / 3;
      const current: number[] = [];
      normalSeams.push([first, first + sides]);
      for (let col = 0; col <= sides; col++) {
        const point = sample(ring, col + shift);
        if (socket && row < 6) {
          point.lerp(vertex(socket[col % sides]), .74 * (1 - T.MathUtils.smoothstep(row / 6, 0, 1)));
        }
        positions.push(point.x, point.y, point.z);
        const short = sleeveUV && shortSleeves;
        sleeveLengths.push(short ? row / (rings.length - 1) : 0);
        uv.push(col / sides * (sleeveUV ? 1 / 3 : 1), short
          ? shortSleeveTextureV(row / (rings.length - 1) * shortSleeveSpan, 1, shortSleeveSpan)
          : 1 - lengths[row] / (sleeveUV ? 2.15 : length));
        joints.push(ring.bone, ring.next ?? ring.bone, 0, 0);
        weights.push(1 - (ring.blend ?? 0), ring.blend ?? 0, 0, 0);
        current.push(first + col);
        if (!previous || !col) continue;
        const socketHole = !sleeveUV && cut !== 'skirt' && !sleeveless && row > socketTop && row <= socketBottom &&
          socketCenters.some(middle => col > middle - socketHalf && col <= middle + socketHalf);
        if (!socketHole) indices.push(previous[col - 1], previous[col], current[col - 1],
          previous[col], current[col], current[col - 1]);
      }
      previous = current;
    }
    if (socket && previous && !shortSleeves) {
      const last = rings[rings.length - 1];
      const center = positions.length / 3;
      positions.push(last.center.x, last.center.y, last.center.z);
      sleeveLengths.push(0);
      uv.push(1 / 6, 1 - length / 2.15);
      joints.push(last.bone, 0, 0, 0);
      weights.push(1, 0, 0, 0);
      for (let col = 0; col < sides; col++) indices.push(previous[col], previous[col + 1], center);
    }
  };
  const torso = (y: number, width: number, depth: number, neck = 0, shoulderLift = 0): Ring => ({
    center: new T.Vector3(0, y, 0), across: new T.Vector3(width, 0, 0), depth, bone: 0, neck, shoulderLift,
  });
  const hem = cut === 'dress' && dressDrape ? dressDrape.hemWidth : .66;
  const skirtWidth = (fraction: number) => T.MathUtils.lerp(.46, hem, fraction);
  const lower = [
    torso(-.74, .46, .235), torso(-1.12, skirtWidth(.35), .245),
    torso(-1.60, skirtWidth(.70), .27), torso(-2.10, hem, .28),
  ];
  surface(cut === 'tee' ? [
    torso(.075, .218, .149, openNeck ? .145 : .088),
    torso(.048, .250, .166, openNeck ? .121 : .086),
    torso(-.055, .465, .189, .012, .022), torso(-.22, .514, .216),
    torso(-.37, .504, .226), torso(-.65, .488, .221),
    torso(-.98, .495, .225),
  ] : cut === 'skirt' ? lower : sleeveless ? [
    torso(-.18, .39, .20, .025), torso(-.32, .43, .21), torso(-.56, .39, .22), ...lower,
  ] : [
    torso(.077, .26, .145, openNeck ? .169 : .055),
    torso(-.028, .485, .207, openNeck ? .102 : .032, .074),
    torso(-.115, .555, .232, openNeck ? .045 : .01, .042),
    torso(-.23, .562, .243), torso(-.32, .553, .245), torso(-.56, .50, .23), ...lower,
  ]);

  for (const [side, label] of [[1, 'Left'], [-1, 'Right']] as const) {
    const shoulder = new T.Bone(), elbow = new T.Bone(), wrist = new T.Bone();
    shoulder.name = label + 'Arm'; elbow.name = label + 'ForeArm'; wrist.name = label + 'Hand';
    shoulder.position.set(side * .5, 0, 0);
    elbow.position.set(side * .26, -.41, 0);
    wrist.position.set(side * .10, -.42, 0);
    root.add(shoulder); shoulder.add(elbow); elbow.add(wrist);
    const arm = bones.length;
    bones.push(shoulder, elbow, wrist);
    if (sleeveless) {
      const strap = [[-.195, .163], [-.055, .105], [.045, 0], [-.055, -.105], [-.195, -.163]];
      const start = positions.length / 3;
      strap.forEach(([y, z], row) => {
        for (const edge of [-1, 1]) {
          positions.push(side * .29 + edge * .022, y, z);
          sleeveLengths.push(0);
          uv.push(.31 + side * .12 + edge * .016, .94 - row / 20);
          joints.push(0, 0, 0, 0);
          weights.push(1, 0, 0, 0);
        }
        if (row > 0) {
          const index = start + (row - 1) * 2;
          indices.push(index, index + 1, index + 2, index + 1, index + 3, index + 2);
        }
      });
    }
    if (cut === 'skirt' || sleeveless) continue;
    const a = shoulder.position.clone(), b = a.clone().add(elbow.position), c = b.clone().add(wrist.position);
    const tangent = (shortSleeves ? b : c).clone().sub(a).normalize();
    const across = new T.Vector3(-tangent.y, tangent.x, 0);
    const sleeve = (center: T.Vector3, width: number, bone: number, next?: number, blend?: number): Ring => {
      const radius = width;
      return { center, across: across.clone().multiplyScalar(radius), depth: radius * .89, bone, next, blend };
    };
    // Bury the sleeve opening inside the upper torso so its rim never forms a shoulder peak.
    const socket = shoulderSocket(side === 1 ? 10 : 30);
    const sleeveRoot = socket
      ? socket.reduce((center, index) => center.add(vertex(index)), new T.Vector3()).multiplyScalar(1 / socket.length)
      : new T.Vector3(side * .36, -.095, 0);
    const shoulderRings = Array.from({ length: 9 }, (_, index) => {
      const t = index / 8;
      const center = sleeveRoot.clone().lerp(a.clone().lerp(b, shortSleeves ? shortSleeveSpan * .72 : .51), t);
      center.y += (cut === 'tee' ? .012 : .024) * Math.sin(Math.PI * t);
      const radius = T.MathUtils.lerp(cut === 'tee' ? .126 : .15, cut === 'tee' ? .124 : .142,
        T.MathUtils.smootherstep(t, 0, .76));
      return sleeve(center, radius, 0, arm, T.MathUtils.smoothstep(t, .12, 1));
    });
    if (shortSleeves) {
      const cuff = sleeve(a.clone().lerp(b, shortSleeveSpan), cut === 'tee' ? .111 : .126, arm);
      cuff.depth = cuff.across.length();
      surface([...shoulderRings, cuff], true, socket);
      continue;
    }
    const elbowCurve = new T.QuadraticBezierCurve3(
      a.clone().lerp(b, .65), b.clone().lerp(c, .045), b.clone().lerp(c, .38),
    );
    const elbowRings = Array.from({ length: 9 }, (_, index) => {
      const t = index / 8;
      const center = elbowCurve.getPoint(t);
      const localAxis = elbowCurve.getTangent(t);
      const width = T.MathUtils.lerp(.132, .104, t);
      const ring = sleeve(center, width, arm, arm + 1, T.MathUtils.smoothstep(t, 0, 1));
      const radius = width;
      ring.across.set(-localAxis.y * radius, localAxis.x * radius, 0);
      return ring;
    });
    surface([...shoulderRings, ...elbowRings, sleeve(c, .087, arm + 1)], true, socket);
  }

  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('skinIndex', new T.Uint16BufferAttribute(joints, 4));
  geometry.setAttribute('skinWeight', new T.Float32BufferAttribute(weights, 4));
  geometry.setIndex(indices);
  if (shortSleeves && cut !== 'skirt' && !sleeveless) geometry.setAttribute('shortSleeveLength', new T.Float32BufferAttribute(sleeveLengths, 1));
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  const normal = new T.Vector3(), other = new T.Vector3();
  for (const [first, last] of normalSeams) {
    normal.fromBufferAttribute(normals, first).add(other.fromBufferAttribute(normals, last)).normalize();
    normals.setXYZ(first, normal.x, normal.y, normal.z);
    normals.setXYZ(last, normal.x, normal.y, normal.z);
  }
  normals.needsUpdate = true;
  const mesh = new T.SkinnedMesh(geometry, new T.MeshStandardMaterial());
  mesh.add(root);
  mesh.updateMatrixWorld(true);
  mesh.bind(new T.Skeleton(bones));
  return mesh;
}
