import * as T from 'three';
import { shortSleeveTextureV } from './catalogPhoto';
import { shortSleeveSpan } from './threeGarmentRig';

type SleeveVertex = {
  position: T.Vector3;
  normal: T.Vector3;
  uv: T.Vector2;
  weights: Map<number, number>;
  edge: number;
  sleeveLength: number;
};

/** Tailor the bundled shirt in bind space so the opening is a skinned mesh edge. */
export function tailorShortSleeves(model: T.Object3D, vest = false) {
  model.updateMatrixWorld(true);
  model.traverse(child => {
    const object = child as T.SkinnedMesh;
    if (!object.isSkinnedMesh) return;
    const source = object.geometry;
    const position = source.getAttribute('position');
    const normal = source.getAttribute('normal');
    const uv = source.getAttribute('uv');
    const joints = source.getAttribute('skinIndex');
    const weights = source.getAttribute('skinWeight');
    if (!position || !normal || !uv || !joints || !weights) return;

    const rimWidth = .010;
    const sleeves = new Map<number, { origin: T.Vector3; axis: T.Vector3; span: number; hem: number; upper: number }>();
    const upperBones = new Map<number, number>();
    const boneList = object.skeleton.bones;
    const authoredChest = boneList.findIndex(bone => /^chest$/i.test(bone.name));
    const chest = authoredChest >= 0 ? authoredChest : boneList.findIndex(bone => /^spine$/i.test(bone.name));
    for (const [side, sign] of [['Left', 1], ['Right', -1]] as const) {
      const upper = boneList.findIndex(bone => bone.name === side + 'Arm');
      if (upper < 0) continue;
      const shoulder = object.worldToLocal(boneList[upper].getWorldPosition(new T.Vector3()));
      const forearm = boneList.find(bone => bone.name === side + 'ForeArm');
      const direction = forearm ? object.worldToLocal(forearm.getWorldPosition(new T.Vector3())).sub(shoulder) : new T.Vector3();
      const span = direction.length();
      if (span < .01) continue;
      sleeves.set(sign, { origin: shoulder, axis: direction.normalize(), span, hem: vest ? .035 : span * shortSleeveSpan, upper });
      for (const name of ['Arm', 'ForeArm', 'Hand']) {
        const joint = boneList.findIndex(bone => bone.name === side + name);
        if (joint >= 0) upperBones.set(joint, upper);
      }
    }
    if (!sleeves.size) return;

    const read = (index: number): SleeveVertex => {
      const point = new T.Vector3().fromBufferAttribute(position, index);
      const sleeve = sleeves.get(Math.sign(point.x) || 1);
      const along = sleeve ? point.clone().sub(sleeve.origin).dot(sleeve.axis) : 0;
      let armWeight = 0;
      const influences = new Map<number, number>();
      for (let component = 0; component < 4; component++) {
        const joint = joints.getComponent(index, component);
        const weight = weights.getComponent(index, component);
        if (weight <= 0) continue;
        if (upperBones.has(joint)) armWeight += weight;
        const linked = upperBones.has(joint) && Math.abs(point.x) < .20 && chest >= 0 ? chest : upperBones.get(joint) ?? joint;
        influences.set(linked, (influences.get(linked) ?? 0) + weight);
      }
      const outer = T.MathUtils.smoothstep(Math.abs(point.x), .43, .53);
      const sleeveCoverage = Math.max(armWeight, outer);
      const sleeveLength = sleeve && !vest && sleeveCoverage >= .25 ? along / sleeve.hem : 0;
      const texture = new T.Vector2(uv.getX(index), uv.getY(index));
      if (sleeve && !vest && sleeveCoverage > .12) {
        const rigid = T.MathUtils.smoothstep(along / sleeve.hem, .20, .86) * T.MathUtils.smoothstep(sleeveCoverage, .12, .58);
        influences.forEach((weight, joint) => influences.set(joint, weight * (1 - rigid)));
        influences.set(sleeve.upper, (influences.get(sleeve.upper) ?? 0) + rigid);
        texture.y = T.MathUtils.lerp(texture.y, shortSleeveTextureV(along, sleeve.span, shortSleeveSpan), rigid);
      }
      return {
        position: point,
        normal: new T.Vector3().fromBufferAttribute(normal, index),
        uv: texture,
        weights: influences,
        // Torso-dominant vertices stay on the body side of the cut.
        edge: sleeve ? along - sleeve.hem - (vest ? 1.85 : 1.4) * (1 - T.MathUtils.smoothstep(sleeveCoverage, vest ? .09 : .10, vest ? .42 : .25)) : -1,
        sleeveLength,
      };
    };
    const vertices = Array.from({ length: position.count }, (_, index) => read(index));
    if (!vest) {
      // UV and normal seams duplicate positions. Give both sides the same
      // bind position, skin weights, and cut distance so they cannot separate.
      const seams = new Map<string, SleeveVertex[]>();
      for (const vertex of vertices) {
        const key = vertex.position.toArray().map(value => Math.round(value * 100000)).join(',');
        const group = seams.get(key);
        if (group) group.push(vertex);
        else seams.set(key, [vertex]);
      }
      seams.forEach(group => {
        if (group.length < 2) return;
        const shared = new Map<number, number>();
        const point = new T.Vector3();
        let edge = 0, sleeveLength = 0;
        for (const vertex of group) {
          vertex.weights.forEach((weight, joint) => shared.set(joint, (shared.get(joint) ?? 0) + weight / group.length));
          point.addScaledVector(vertex.position, 1 / group.length);
          edge += vertex.edge / group.length;
          sleeveLength += vertex.sleeveLength / group.length;
        }
        for (const vertex of group) {
          vertex.position.copy(point);
          vertex.weights = shared;
          vertex.edge = edge;
          vertex.sleeveLength = sleeveLength;
        }
      });
    }
    const intersection = (from: SleeveVertex, to: SleeveVertex): SleeveVertex => {
      const t = from.edge / (from.edge - to.edge);
      const influences = new Map<number, number>();
      from.weights.forEach((weight, joint) => influences.set(joint, weight * (1 - t)));
      to.weights.forEach((weight, joint) => influences.set(joint, (influences.get(joint) ?? 0) + weight * t));
      return { position: from.position.clone().lerp(to.position, t),
        normal: from.normal.clone().lerp(to.normal, t).normalize(), uv: from.uv.clone().lerp(to.uv, t),
        weights: influences, edge: 0, sleeveLength: 0 };
    };
    const outPosition: number[] = [], outNormal: number[] = [], outUv: number[] = [];
    const outJoint: number[] = [], outWeight: number[] = [], outIndex: number[] = [], outLength: number[] = [];
    const written = new Map<SleeveVertex, number>();
    const hemEdges = new Map<string, SleeveVertex>();
    const hems = new Map<SleeveVertex, SleeveVertex>();
    const finishSleeveHem = (outer: SleeveVertex) => {
      const cached = hems.get(outer);
      if (cached) return cached;
      const sleeve = sleeves.get(Math.sign(outer.position.x) || 1);
      if (outer.edge !== 0 || !sleeve) return;
      const relative = outer.position.clone().sub(sleeve.origin);
      const along = relative.dot(sleeve.axis);
      // Clip intersections on the torso side seam stay attached to the torso.
      if (along > sleeve.hem + .045) return;
      const center = sleeve.origin.clone().addScaledVector(sleeve.axis, sleeve.hem);
      const radial = relative.addScaledVector(sleeve.axis, -along);
      if (radial.lengthSq() < 1e-8) radial.crossVectors(sleeve.axis, new T.Vector3(0, 0, 1));
      const radius = sleeve.span * .19;
      radial.setLength(radius);
      if (!vest) {
        outer.position.copy(center).add(radial);
        outer.weights = new Map([[sleeve.upper, 1]]);
        outer.sleeveLength = 1;
        outer.uv.y = shortSleeveTextureV(sleeve.hem, sleeve.span, shortSleeveSpan);
      }
      // The return follows the same rigid ring and gives the fabric edge thickness.
      const inner = outer.position.clone().addScaledVector(radial, -rimWidth / radius).addScaledVector(sleeve.axis, -.004);
      const lip = { ...outer, position: inner, normal: sleeve.axis.clone() };
      hems.set(outer, lip);
      return lip;
    };
    const append = (vertex: SleeveVertex) => {
      const existing = written.get(vertex);
      if (existing !== undefined) { outIndex.push(existing); return; }
      const next = outPosition.length / 3;
      written.set(vertex, next);
      outIndex.push(next);
      const { position: point, normal: direction, uv: texture, weights: influences } = vertex;
      const sleeve = sleeves.get(Math.sign(point.x) || 1);
      const along = sleeve ? point.clone().sub(sleeve.origin).dot(sleeve.axis) : 0;
      const pastCuff = sleeve && !vest && along > sleeve.hem + 1e-5;
      let x = point.x;
      let textureLength = vertex.sleeveLength;
      if (pastCuff) {
        // The cut retains torso-side triangles below the sleeve opening.
        // Bring their protruding edge back to the bodice without opening a hole.
        const drop = (sleeve.origin.y - point.y) / sleeve.span;
        const underarm = T.MathUtils.smoothstep(along / sleeve.hem, 1.08, 1.5) *
          (1 - T.MathUtils.smoothstep(drop, .90, 1.15));
        const side = Math.abs(sleeve.origin.x) * 1.02;
        x -= Math.sign(x) * Math.max(0, Math.abs(x) - side) * underarm;
        // These triangles are part of the bodice, even past the cuff plane.
        textureLength = Math.min(1, textureLength);
      }
      outPosition.push(x, point.y, point.z);
      outNormal.push(direction.x, direction.y, direction.z);
      outUv.push(texture.x, texture.y);
      outLength.push(textureLength);
      // Intersections along the side seam belong to the shirt body.
      const ranked = Array.from(influences)
        .filter(([joint, weight]) => weight > 0 && (!pastCuff || !upperBones.has(joint)))
        .sort((a, b) => b[1] - a[1]).slice(0, 4);
      if (!ranked.length) ranked.push([Math.max(0, chest), 1]);
      const total = ranked.reduce((sum, entry) => sum + entry[1], 0) || 1;
      for (let i = 0; i < 4; i++) {
        outJoint.push(ranked[i]?.[0] ?? 0);
        outWeight.push((ranked[i]?.[1] ?? 0) / total);
      }
    };
    const result = new T.BufferGeometry();
    const index = source.getIndex();
    const count = index?.count ?? position.count;
    const groups = source.groups.length ? source.groups : [{ start: 0, count, materialIndex: 0 }];
    for (const group of groups) {
      const start = outIndex.length;
      for (let i = group.start; i < Math.min(count, group.start + group.count); i += 3) {
        const ids = [0, 1, 2].map(offset => index ? index.getX(i + offset) : i + offset);
        const triangle = ids.map(vertex => vertices[vertex]);
        const clipped: SleeveVertex[] = [];
        for (let corner = 0; corner < 3; corner++) {
          const a = triangle[corner], b = triangle[(corner + 1) % 3];
          if (a.edge <= 0) clipped.push(a);
          if ((a.edge < 0 && b.edge > 0) || (a.edge > 0 && b.edge < 0)) {
            const from = ids[corner], to = ids[(corner + 1) % 3];
            const key = from < to ? from + ':' + to : to + ':' + from;
            const hem = hemEdges.get(key) ?? intersection(a, b);
            hemEdges.set(key, hem);
            clipped.push(hem);
          }
        }
        const rim = clipped.map(finishSleeveHem);
        for (let corner = 1; corner + 1 < clipped.length; corner++) {
          append(clipped[0]); append(clipped[corner]); append(clipped[corner + 1]);
        }
        for (let corner = 0; corner < clipped.length; corner++) {
          const next = (corner + 1) % clipped.length;
          const innerA = rim[corner], innerB = rim[next];
          if (!innerA || !innerB) continue;
          append(clipped[next]); append(clipped[corner]); append(innerA);
          append(clipped[next]); append(innerA); append(innerB);
        }
      }
      result.addGroup(start, outIndex.length - start, group.materialIndex);
    }
    result.setIndex(outIndex);
    result.setAttribute('position', new T.Float32BufferAttribute(outPosition, 3));
    result.setAttribute('normal', new T.Float32BufferAttribute(outNormal, 3));
    result.setAttribute('uv', new T.Float32BufferAttribute(outUv, 2));
    result.setAttribute('skinIndex', new T.Uint16BufferAttribute(outJoint, 4));
    result.setAttribute('skinWeight', new T.Float32BufferAttribute(outWeight, 4));
    if (!vest) result.setAttribute('shortSleeveLength', new T.Float32BufferAttribute(outLength, 1));
    result.computeBoundingBox();
    result.computeBoundingSphere();
    object.geometry = result;
    source.dispose();
  });
}
