import * as T from 'three';

/** The rectangular front has a flatter brow and a gently tapered lower rim. */
function contour<TPath extends T.Path>(path: TPath, width: number, height: number) {
  // Local +X follows the hinge. Straighter brows and a tapered outer
  // cheek edge match the front of molded acetate prescription frames.
  path.moveTo(-width, height * .53);
  path.bezierCurveTo(-width, height * .86, -width * .72, height * .94, -width * .39, height * .96);
  path.bezierCurveTo(width * .06, height, width * .69, height * 1.03, width * .91, height * .83);
  path.bezierCurveTo(width * 1.04, height * .68, width * .91, height * .06, width * .84, -height * .42);
  path.bezierCurveTo(width * .77, -height * .88, width * .53, -height, width * .07, -height);
  path.bezierCurveTo(-width * .53, -height, -width * .79, -height * .88, -width * .89, -height * .59);
  path.bezierCurveTo(-width * .97, -height * .32, -width, height * .21, -width, height * .53);
  path.closePath();
  return path;
}

type FashionShape = 'rectangle' | 'narrow' | 'cat-eye' | 'optical';

function frameContour<TPath extends T.Path>(path: TPath, style: FashionShape, width: number, height: number) {
  if (style !== 'cat-eye') return contour(path, width, height);
  path.moveTo(-width, height * .15);
  path.bezierCurveTo(-width * .55, height * .80, width * .25, height * .86, width, height * 1.20);
  path.bezierCurveTo(width * 1.04, height * .05, width * .53, -height, -width * .10, -height);
  path.bezierCurveTo(-width * .66, -height, -width, -height * .50, -width, height * .15);
  path.closePath();
  return path;
}

function wrapRectangleFront<TGeometry extends T.BufferGeometry>(geometry: TGeometry): TGeometry {
  const vertices = geometry.getAttribute('position');
  for (let i = 0; i < vertices.count; i++) {
    // The lens and its rim share the same curve away from the bridge.
    const wrap = T.MathUtils.smoothstep(vertices.getX(i), .02, .24);
    vertices.setZ(i, vertices.getZ(i) - .018 * wrap);
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function makeRectangleRim(style: FashionShape = 'rectangle') {
  const height = style === 'narrow' ? .122 : style === 'cat-eye' ? .148 : style === 'optical' ? .216 : .186;
  const rim = frameContour(new T.Shape(), style, .242, height);
  const hole = frameContour(new T.Path(), style, style === 'optical' ? .230 : style === 'narrow' ? .213 : .226, height - (style === 'optical' ? .014 : style === 'narrow' ? .023 : .017)).getPoints(12).reverse();
  rim.holes.push(new T.Path(hole));
  return wrapRectangleFront(new T.ExtrudeGeometry(rim, {
    depth: .020, bevelEnabled: true, bevelSize: .004, bevelThickness: .004,
    bevelSegments: 4, curveSegments: 24,
  }));
}

export function makeRectangleBridge() {
  const bridge = new T.Shape();
  bridge.moveTo(-.071, .074);
  bridge.bezierCurveTo(-.040, .071, -.026, .055, 0, .055);
  bridge.bezierCurveTo(.026, .055, .040, .071, .071, .074);
  bridge.lineTo(.071, .049);
  bridge.bezierCurveTo(.046, .048, .025, .037, 0, .037);
  bridge.bezierCurveTo(-.025, .037, -.046, .048, -.071, .049);
  bridge.closePath();
  return new T.ExtrudeGeometry(bridge, {
    depth: .017, bevelEnabled: true, bevelSize: .003, bevelThickness: .003,
    bevelSegments: 3, curveSegments: 20,
  }).translate(0, 0, .115);
}

export function makeRectangleLens(style: FashionShape = 'rectangle', curved = true) {
  const height = style === 'narrow' ? .103 : style === 'cat-eye' ? .133 : style === 'optical' ? .207 : .171;
  const width = style === 'optical' ? .233 : style === 'narrow' ? .218 : .230;
  const shape = frameContour(new T.Shape(), style, width, height);
  return wrapRectangleFront(curved ? makeCurvedLens(shape, .016) : new T.ShapeGeometry(shape, 24));
}

export function makeCurvedLens(shape: T.Shape, depth: number) {
  const border = shape.getPoints(16);
  border.pop();
  const positions = [0, 0, depth];
  const indices: number[] = [];
  const rings = 5;
  for (let ring = 1; ring <= rings; ring++) {
    const r = ring / rings;
    for (const point of border) positions.push(point.x * r, point.y * r, depth * (1 - r * r));
    const start = 1 + (ring - 1) * border.length;
    for (let i = 0; i < border.length; i++) {
      const j = (i + 1) % border.length;
      if (ring === 1) indices.push(0, start + j, start + i);
      else {
        const previous = start - border.length;
        indices.push(previous + i, start + j, start + i, previous + i, previous + j, start + j);
      }
    }
  }
  const lens = new T.BufferGeometry();
  lens.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  lens.setIndex(indices);
  lens.computeVertexNormals();
  return lens;
}

const roundRim = { x: .227, y: .221 };
const roundOpening = { x: .211, y: .205 };

export function makeRoundRim() {
  const rim = new T.Shape();
  rim.absellipse(0, 0, roundRim.x, roundRim.y, 0, 2 * Math.PI, false, 0);
  const opening = new T.Path();
  opening.absellipse(0, 0, roundOpening.x, roundOpening.y, 0, 2 * Math.PI, true, 0);
  rim.holes.push(opening);
  return new T.ExtrudeGeometry(rim, {
    depth: .022, bevelEnabled: true, bevelSize: .004, bevelThickness: .004, bevelSegments: 2, curveSegments: 28,
  });
}

export function makeRoundLens() {
  const lens = new T.Shape();
  lens.absellipse(0, 0, roundOpening.x + .006, roundOpening.y + .006, 0, 2 * Math.PI, true, 0);
  return makeCurvedLens(lens, .014);
}

export function makeAcetateMaterial(color: string, roughness = .29) {
  return new T.MeshPhysicalMaterial({
    color, roughness, metalness: 0, ior: 1.49,
    clearcoat: .72, clearcoatRoughness: .24, envMapIntensity: .68,
  });
}

export function makeClearLensMaterial(tinted = false, tint?: string, blackMirror = false) {
  const material = new T.MeshStandardMaterial({
    color: blackMirror ? 0x08090b : tinted ? tint ?? 0x222128 : tint && tint.toLowerCase() !== '#000000' ? tint : 0xf5f9fc,
    opacity: blackMirror ? .97 : tinted ? .76 : .12,
    roughness: tinted ? .20 : .24,
    metalness: 0,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
  });
  if (!tinted && !blackMirror) {
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 view = normalize(vViewPosition);
        vec3 reflection = reflect(-view, normalize(normal));
        float grazing = pow(1.0 - abs(dot(view, normalize(normal))), 3.0);
        float windowLight = pow(max(dot(reflection, normalize(vec3(-0.44, 0.48, 0.76))), 0.0), 24.0);
        outgoingLight = vec3(0.77, 0.84, 0.90);
        diffuseColor.a *= 0.06 + 0.50 * grazing + 0.39 * windowLight;
        #include <opaque_fragment>`);
    };
    material.customProgramCacheKey = () => 'arfitt-clear-curved-lens';
    return material;
  }

  // A broad, faint reflection follows the curved lens and rolls off at its edges.
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 reflectedView = reflect(-normalize(vViewPosition), normalize(normal));
      float softReflection = pow(max(dot(reflectedView, normalize(vec3(-0.37, 0.54, 0.76))), 0.0), 16.0);
      outgoingLight = diffuseColor.rgb * 0.54 +
        ${blackMirror ? 'vec3(0.042, 0.046, 0.054)' : 'vec3(0.085, 0.090, 0.10)'} * softReflection;
      #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => blackMirror ? 'arfitt-black-mirror-lens' : 'arfitt-dark-curved-lens';
  return material;
}
