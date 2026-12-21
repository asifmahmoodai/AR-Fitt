import * as T from 'three';

export type GarmentStyle = 'shirt' | 'tee' | 'jacket' | 'sweatshirt' | 'open neck' | 'stand collar';

export function getGarmentStyle(name = '', category = ''): GarmentStyle {
  const label = name + ' ' + category;
  if (/^velvet t-shirt$/i.test(name.trim()) || /\b(?:stand|band|mandarin|mao)[ -]collar\b/i.test(label)) return 'stand collar';
  if (/\b(?:v[\s-]*neck|split[\s-]*neck|open[\s-]*(?:neck|collar)|collar[ -]?less|tunics?|henleys?|kurtas?|kurtis?|kameez)\b/i.test(label)) return 'open neck';
  if (/\b(?:jackets?|bombers?|coats?|outerwear|windbreakers?)\b/i.test(label)) return 'jacket';
  if (/\b(?:child winter shirt|sweatshirts?|sweaters?|hoodies?|pullovers?|jumpers?|knitwear|fleeces?)\b/i.test(label)) return 'sweatshirt';
  if (/^funky disco t-shirt$/i.test(name.trim()) || /\b(?:polo|collared|button[ -](?:up|down)|oxford)\b/i.test(label)) return 'shirt';
  if (/\b(?:t[ -]?shirts?|tees?)\b/i.test(label) && !/\b(?:polo|collared|check t-shirt)\b/i.test(name)) return 'tee';
  if (/^(?:flower shirt|wild shark shirt|butterfly under shirt|be bright shirt|nylon stretch shirt)$/i.test(name.trim())) return 'tee';
  // Explicit crew/round neck catalog categories should not inherit a folded shirt collar.
  if (/\bround[ -]?neck(?: shirts?)?\b/i.test(label)) return 'tee';
  if (/\bcrew[ -]?necks?\b/i.test(label)) return 'sweatshirt';
  return 'shirt';
}

export type DressNeckline = 'shirt' | 'tee' | 'open neck' | 'stand collar';

export function getDressNeckline(name = '', category = '', saved?: DressNeckline): DressNeckline {
  if (saved) return saved;
  const label = name + ' ' + category;
  if (/\b(?:stand|band|mandarin|mao)[ -]collar\b/i.test(label)) return 'stand collar';
  if (/\b(?:collared|shirt[ -]dress|polo|button[ -](?:up|down)|folded collar)\b/i.test(label)) return 'shirt';
  if (/\b(?:round|crew|scoop)[ -]?neck\b/i.test(label)) return 'tee';
  return 'open neck';
}

export function canUseStandardPhotoShirt(style: GarmentStyle, label: string, sleeves?: 'short' | 'long') {
  return sleeves === 'long' && (style === 'tee' || style === 'shirt') &&
    !/\b(?:crew[ -]?neck|round[ -]?neck|(?:short|half)[ -]?sleeves?)\b/i.test(label);
}

export function isShortSleeve(name: string, style: GarmentStyle, inferred?: 'short' | 'long', pinstripe = false) {
  if (/\b(?:long|full)[ -]?sleeves?\b/i.test(name)) return false;
  if (/\b(?:short|half)[ -]?sleeves?\b/i.test(name) || pinstripe) return true;
  // These catalog photos have known silhouette ambiguities.
  if (/^(?:dot shirt|wool shirt|funky disco t-shirt|des(?:giner|igner) casual shirt)$/i.test(name.trim())) return false;
  if (/^(?:checkers shirt|classic cotton t-shirt)$/i.test(name.trim())) return true;
  // Model photos include bare arms inside the silhouette. An explicit tee
  // title defaults to short sleeves unless the product names a sleeve length.
  if (/\b(?:t[ -]?shirts?|tees?)\b/i.test(name)) return true;
  if (inferred) return inferred === 'short';
  return style === 'tee' || /\bpolo\b/i.test(name);
}

/** Lower the bundled collar locally while keeping the original skinned body and sleeves. */
export function reshapeStandardUpperBody(model: T.Object3D, style: Exclude<GarmentStyle, 'shirt'>, shortSleeves = false, relaxCollaredShirt = false) {
  model.traverse(object => {
    if (!(object instanceof T.SkinnedMesh)) return;
    const geometry = object.geometry;
    const position = geometry.getAttribute('position');
    const originalNormals = geometry.getAttribute('normal')?.clone();
    const skinIndex = geometry.getAttribute('skinIndex');
    const skinWeight = geometry.getAttribute('skinWeight');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const center = 1 - T.MathUtils.smoothstep(Math.abs(x), .13, .32);
      const front = T.MathUtils.smoothstep(z, -.12, .16);
      const shortTee = shortSleeves && style === 'tee';
      const base = style === 'jacket' ? .62 : shortTee ? .55 : .57;
      const neckline = base - .065 * front;
      const drop = center * Math.max(0, y - neckline) * (shortTee ? .62 : .54);
      if (style === 'stand collar') {
        const stand = center * T.MathUtils.smoothstep(y, .59, .81);
        position.setXYZ(i, x * (1 - .18 * stand), y - Math.max(0, y - .61) * center * .53, z);
      } else if (style === 'open neck') {
        const collar = (1 - T.MathUtils.smoothstep(Math.abs(x), .15, .30)) *
          T.MathUtils.smoothstep(y, .45, .66);
        const opening = Math.max(0, 1 - Math.abs(x) / .22);
        const frontDip = .155 * front * opening;
        position.setY(i, T.MathUtils.lerp(y, Math.min(y, .565 - frontDip), collar));
      } else if (relaxCollaredShirt) {
        let armWeight = 0;
        if (skinIndex && skinWeight) {
          if (skinIndex.getX(i) >= 4) armWeight += skinWeight.getX(i);
          if (skinIndex.getY(i) >= 4) armWeight += skinWeight.getY(i);
          if (skinIndex.getZ(i) >= 4) armWeight += skinWeight.getZ(i);
          if (skinIndex.getW(i) >= 4) armWeight += skinWeight.getW(i);
        }
        const torso = 1 - T.MathUtils.smoothstep(armWeight, .08, .48);
        const ease = .21 * torso * (1 - T.MathUtils.smoothstep(y, -.60, .08));
        // Compress the collar above the chest without folding its faces over.
        const collar = 1 - T.MathUtils.smoothstep(Math.abs(x), .17, .34);
        const collarBase = .57 - .07 * front;
        const collarDrop = .76 * collar * torso * Math.max(0, y - collarBase);
        position.setXYZ(i, x * (1 + ease), y - collarDrop, z);
      } else if (drop > 0) position.setY(i, y - drop);
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    if (originalNormals) {
      const normals = geometry.getAttribute('normal');
      for (let i = 0; i < position.count; i++) {
        if (!relaxCollaredShirt && (Math.abs(position.getX(i)) >= .32 || position.getY(i) <= .45)) {
          normals.setXYZ(i, originalNormals.getX(i), originalNormals.getY(i), originalNormals.getZ(i));
        }
      }
      normals.needsUpdate = true;
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  });
}

/** Give the bundled short-sleeve shoulder ridge a little ease above the cuff. */
export function coverShortShirtShoulders(model: T.Object3D) {
  model.traverse(object => {
    const mesh = object as T.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const geometry = mesh.geometry;
    const positions = geometry.getAttribute('position');
    const cuff = geometry.getAttribute('shortSleeveLength');
    if (!cuff) return;
    const originalNormals = geometry.getAttribute('normal')?.clone();
    const adjusted = new Uint8Array(positions.count);
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i);
      const across = Math.abs(x);
      const cap = T.MathUtils.smoothstep(across, .205, .34) *
        (1 - T.MathUtils.smoothstep(across, .46, .65)) *
        T.MathUtils.smoothstep(y, .41, .64) *
        (1 - T.MathUtils.smoothstep(cuff.getX(i), .70, .95));
      if (cap <= 0) continue;
      adjusted[i] = 1;
      positions.setX(i, x + Math.sign(x) * .026 * cap);
      positions.setY(i, y + .074 * cap);
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    if (originalNormals) {
      const normals = geometry.getAttribute('normal');
      for (let i = 0; i < positions.count; i++) {
        if (!adjusted[i]) normals.setXYZ(i, originalNormals.getX(i), originalNormals.getY(i), originalNormals.getZ(i));
      }
      normals.needsUpdate = true;
    }
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  });
}

/** Reuse the continuous shirt armholes and full sleeves for an open-neck frock. */
export function reshapeShirtAsFrock(model: T.Object3D, neckline: DressNeckline = 'open neck', hemWidth?: number) {
  if (neckline === 'tee' || neckline === 'stand collar') reshapeStandardUpperBody(model, neckline);
  const skirtExtension = hemWidth === undefined ? .64 : 1.16;
  const flare = hemWidth === undefined ? .19 : Math.max(0, hemWidth / .40 - 1);
  model.traverse(object => {
    if (!(object instanceof T.SkinnedMesh)) return;
    const geometry = object.geometry;
    const positions = geometry.getAttribute('position');
    const joints = geometry.getAttribute('skinIndex');
    const weights = geometry.getAttribute('skinWeight');
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
      const armWeight =
        (joints.getX(i) >= 4 ? weights.getX(i) : 0) +
        (joints.getY(i) >= 4 ? weights.getY(i) : 0) +
        (joints.getZ(i) >= 4 ? weights.getZ(i) : 0) +
        (joints.getW(i) >= 4 ? weights.getW(i) : 0);
      const bodice = 1 - T.MathUtils.smoothstep(armWeight, .05, .25);
      const hem = bodice * T.MathUtils.smoothstep(-y, .29, .92);
      const neckCenter = bodice * (1 - T.MathUtils.smoothstep(Math.abs(x), .145, .31));
      const collarDrop = neckline === 'open neck' ? Math.max(0, y - .60) * neckCenter * .98 : 0;
      positions.setXYZ(i, x * (1 + hem * flare), y - hem * skirtExtension - collarDrop, z);
    }
    positions.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  });
}
