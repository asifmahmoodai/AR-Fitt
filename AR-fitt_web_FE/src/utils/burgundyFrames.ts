import * as T from 'three';
import { makeClearLensMaterial, makeCurvedLens } from './rectangleFrames';

function outline<TPath extends T.Path>(path: TPath, width: number, height: number) {
  // Local +X is the hinge side. The opposite rim mirrors this contour.
  path.moveTo(-width, height * .54);
  path.bezierCurveTo(-width * .99, height * .86, -width * .41, height, width * .64, height);
  path.bezierCurveTo(width, height, width, height * .88, width, height * .68);
  path.bezierCurveTo(width * .81, height * .33, width * .76, -height * .61, width * .22, -height * .87);
  path.bezierCurveTo(-width * .17, -height * 1.03, -width * .69, -height * 1.02, -width * .80, -height * .60);
  path.bezierCurveTo(-width * .97, -height * .26, -width * .99, height * .10, -width, height * .54);
  path.closePath();
  return path;
}

export function createBurgundyFrames(color: string, lens: 'clear' | 'dark', tint: string, accent = '#5c1622') {
  const group = new T.Group();
  const frame = new T.MeshPhysicalMaterial({
    vertexColors: true, roughness: .22, clearcoat: .8, clearcoatRoughness: .18, envMapIntensity: .75,
  });
  const bridgeMaterial = new T.MeshPhysicalMaterial({ color, roughness: .22, clearcoat: .8, envMapIntensity: .65 });
  const metal = new T.MeshStandardMaterial({ color: '#8e949a', roughness: .28, metalness: .85, envMapIntensity: .95 });
  const tip = new T.MeshStandardMaterial({ color: '#181818', roughness: .53 });
  const endPiece = new T.MeshStandardMaterial({ color: '#9ea4aa', roughness: .34, metalness: .78 });
  const gold = new T.MeshStandardMaterial({ color: '#b3915e', roughness: .32, metalness: .68 });
  const bevel = new T.MeshPhysicalMaterial({ color: '#c8b59e', roughness: .30, metalness: .20, clearcoat: .35 });
  const glass = lens === 'dark' ? makeClearLensMaterial(true, tint, tint.toLowerCase() === '#000000')
    : new T.MeshPhysicalMaterial({
      color: '#f6faff', transparent: true, opacity: .14, roughness: .06, ior: 1.46,
      clearcoat: .35, depthWrite: false, side: T.DoubleSide,
    });
  if (lens === 'clear') {
    glass.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 view = normalize(vViewPosition);
        vec3 reflected = reflect(-view, normalize(normal));
        float grazing = pow(1.0 - abs(dot(view, normalize(normal))), 3.0);
        float highlight = pow(max(dot(reflected, normalize(vec3(-0.30, 0.48, 0.83))), 0.0), 36.0);
        outgoingLight = vec3(0.78, 0.85, 0.90);
        diffuseColor.a *= 0.05 + 0.52 * grazing + 0.24 * highlight;
        #include <opaque_fragment>`);
    };
    glass.customProgramCacheKey = () => 'burgundy-clear-glass';
  }

  const rim = outline(new T.Shape(), .246, .154);
  const opening = outline(new T.Path(), .230, .137);
  rim.holes.push(new T.Path(opening.getPoints(32).reverse()));
  const rimGeometry = new T.ExtrudeGeometry(rim, {
    depth: .017, bevelEnabled: true, bevelSize: .0045, bevelThickness: .0045,
    bevelSegments: 3, curveSegments: 24,
  });
  const positions = rimGeometry.getAttribute('position');
  const colors = [];
  const lower = new T.Color(color), brow = new T.Color(accent), mixed = new T.Color();
  for (let i = 0; i < positions.count; i++) {
    const blend = T.MathUtils.smoothstep(positions.getY(i), .091, .142);
    mixed.copy(lower).lerp(brow, blend);
    const polish = .90 + .14 * T.MathUtils.smoothstep(positions.getZ(i), 0, .020);
    mixed.multiplyScalar(polish);
    colors.push(mixed.r, mixed.g, mixed.b);
  }
  rimGeometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const liner = outline(new T.Shape(), .2315, .139);
  liner.holes.push(new T.Path(outline(new T.Path(), .227, .134).getPoints(32).reverse()));
  const linerGeometry = new T.ExtrudeGeometry(liner, {
    depth: .004, bevelEnabled: false, curveSegments: 24,
  });
  const padGeometry = new T.SphereGeometry(1, 16, 10);
  const lensGeometry = makeCurvedLens(outline(new T.Shape(), .233, .140), .016);
  const tube = (points: number[][], radius: number, material: T.MeshStandardMaterial) =>
    new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(
      points.map(([x, y, z]) => new T.Vector3(x, y, z))), 20, radius, 10, false), material);

  const bridge = new T.Shape();
  bridge.moveTo(-.069, .114);
  bridge.bezierCurveTo(-.035,.086,.035,.086,.069,.114);
  bridge.lineTo(.063,.046);
  bridge.bezierCurveTo(.032,.063,-.032,.063,-.063,.046);
  bridge.closePath();
  const saddle = new T.Mesh(new T.ExtrudeGeometry(bridge, {
    depth: .019, bevelSize: .004, bevelThickness: .005, bevelSegments: 3, curveSegments: 12,
  }), bridgeMaterial);
  saddle.position.z = .112;
  group.add(saddle);

  const arms = [-1, 1].map(side => {
    const border = new T.Mesh(rimGeometry, frame);
    const lensMesh = new T.Mesh(lensGeometry, glass);
    border.position.set(side * .269, 0, .117);
    lensMesh.position.set(side * .269, 0, .117);
    const innerRim = new T.Mesh(linerGeometry, bevel);
    innerRim.position.set(side * .269, 0, .129);
    border.scale.x = innerRim.scale.x = lensMesh.scale.x = side;
    const pad = new T.Mesh(padGeometry, bridgeMaterial);
    pad.position.set(side * .064, .018, .098);
    pad.scale.set(.014, .043, .012);
    pad.rotation.z = -side * .31;
    const hinge = new T.Mesh(new T.BoxGeometry(.037,.028,.043), bridgeMaterial);
    hinge.position.set(side * .517,.119,.107);
    const cap = new T.Mesh(new T.BoxGeometry(.031, .015, .010), endPiece);
    cap.position.set(side * .513, .120, .132);
    const arm = new T.Group();
    const shaft = tube([[.517,.119,.11],[.538,.116,.021],[.551,.106,-.27],[.537,.093,-.52]], .009, metal.clone());
    const earpiece = tube([[.537,.093,-.51],[.530,.074,-.62],[.516,.027,-.73],[.503,-.018,-.79]], .014, tip.clone());
    const collar = tube([[.539,.096,-.486],[.537,.093,-.521]], .011, gold.clone());
    arm.add(shaft, earpiece, collar);
    arm.scale.x = side;
    group.add(border, innerRim, lensMesh, hinge, cap, pad, arm);
    return { side, surfaces: [shaft, collar, earpiece] };
  });
  metal.dispose();
  tip.dispose();
  gold.dispose();
  return { group, arms };
}
