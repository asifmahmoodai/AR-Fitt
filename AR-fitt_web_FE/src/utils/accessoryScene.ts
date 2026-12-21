import * as T from 'three';
import type { Matrix, NormalizedLandmark } from '@mediapipe/tasks-vision';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { makeAcetateMaterial, makeClearLensMaterial, makeRectangleBridge, makeRectangleLens, makeRectangleRim, makeRoundLens, makeRoundRim } from './rectangleFrames';
import { createBurgundyFrames } from './burgundyFrames';
import { makeSoftHat } from './softHatMesh';
import { measureCapPose } from './capPose';
import { estimateEyewearLighting, unprojectEyewearPoint } from './eyewearAppearance';
import type { FabricColor } from './catalogFabric';
import type { AccessoryPreview } from './accessoryTryOn';

export const needsShoulders = (preview: AccessoryPreview) => preview.kind === 'jewelry' && preview.style !== 'earrings';

export function createAccessoryScene(canvas: HTMLCanvasElement, preview: AccessoryPreview, fabric?: { color: FabricColor; brim?: FabricColor }, photo?: string, faceTriangles?: number[]) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, .01, 5000);
  camera.position.z = 2000;
  const eyewearCamera = preview.kind === 'glasses' ? new T.PerspectiveCamera(45, 1, .1, 5000) : undefined;
  let eyewearFocal = 0;
  const capCamera = new T.PerspectiveCamera(45, 1, .1, 1000);
  const capPrincipal = new T.Vector2();
  let capFocal = 0;
  const fillLight = new T.HemisphereLight(0xffffff, 0x969696, preview.kind === 'glasses' ? 1.25 : 2);
  scene.add(fillLight);
  const light = new T.DirectionalLight(0xffffff, preview.kind === 'glasses' ? .95 : 1.3);
  light.position.set(-300, 500, 650);
  scene.add(light);
  const head = new T.Group();
  scene.add(head);
  const mask = new T.Mesh(new T.SphereGeometry(1, 28, 20), new T.MeshBasicMaterial({ colorWrite: false, depthWrite: true }));
  mask.renderOrder = -1;
  head.add(mask);
  const mount = new T.Group();
  const necklace = new T.Group();
  const earrings = [new T.Group(), new T.Group()];
  head.add(mount);
  scene.add(necklace, ...earrings);

  const roundFrames = preview.kind === 'glasses' && preview.frame === 'round';
  const burgundyFrames = preview.kind === 'glasses' && preview.frame === 'burgundy-rectangle';
  const frontShape = preview.kind === 'glasses' && preview.frame !== 'round' && preview.frame !== 'burgundy-rectangle' ? preview.frame : 'rectangle';
  const rectangleFrames = preview.kind === 'glasses' && preview.frame !== 'round';
  const fashionFrames = frontShape === 'narrow' || frontShape === 'cat-eye';
  const clearRectangles = preview.kind === 'glasses' && preview.frame === 'rectangle' && preview.lens === 'clear';
  const templeArms: { mesh: T.Mesh; side: number; material: T.Material }[] = [];
  const loader = new GLTFLoader();
  const base = process.env.PUBLIC_URL || '';
  const materials = new Set<T.Material>([mask.material]);
  const geometries = new Set<T.BufferGeometry>([mask.geometry]);
  const textures = new Set<T.Texture>();
  const armVisibility: { side: number; value: { value: number } }[] = [];
  const faceDepth = faceTriangles?.length ? new T.Mesh(
    new T.BufferGeometry()
      .setAttribute('position', new T.BufferAttribute(new Float32Array(468 * 3), 3).setUsage(T.DynamicDrawUsage))
      .setIndex(faceTriangles),
    new T.MeshBasicMaterial({ colorWrite: false, depthWrite: true, side: T.DoubleSide }),
  ) : undefined;
  if (faceDepth) {
    faceDepth.renderOrder = -1;
    faceDepth.visible = false;
    faceDepth.frustumCulled = false;
    scene.add(faceDepth);
    geometries.add(faceDepth.geometry);
    materials.add(faceDepth.material);
  }
  const lightSample = eyewearCamera ? document.createElement('canvas') : undefined;
  if (lightSample) { lightSample.width = 12; lightSample.height = 8; }
  const lightContext = lightSample?.getContext('2d', { willReadFrequently: true });
  let lastLightSample = -Infinity;
  const shadowUniforms = {
    leftPad: { value: new T.Vector2() }, rightPad: { value: new T.Vector2() },
    spread: { value: new T.Vector2(1, 1) }, strength: { value: .14 },
  };
  const contactShadow = faceDepth ? new T.Mesh(faceDepth.geometry, new T.ShaderMaterial({
    uniforms: shadowUniforms,
    transparent: true, depthWrite: false, side: T.DoubleSide,
    vertexShader: `void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec2 leftPad, rightPad, spread;
      uniform float strength;
      float falloff(vec2 center) {
        vec2 d = (gl_FragCoord.xy - center) / spread;
        return exp(-dot(d, d));
      }
      void main() {
        float alpha = strength * max(falloff(leftPad), falloff(rightPad));
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(0.0, 0.0, 0.0, alpha);
      }`,
  })) : undefined;
  if (contactShadow) {
    contactShadow.visible = false;
    contactShadow.frustumCulled = false;
    contactShadow.renderOrder = -1;
    materials.add(contactShadow.material);
    scene.add(contactShadow);
  }
  if (preview.kind === 'glasses') {
    // A broad neutral source gives glossy acetate and metal a soft reflection
    // without tinting the camera feed or requiring another network asset.
    const width = 128, height = 64;
    const pixels = new Uint8Array(width * height * 4);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const offset = (y * width + x) * 4;
        const key = Math.exp(-(((x - 79) / 13) ** 2 + ((y - 19) / 5) ** 2));
        const fill = Math.exp(-(((x - 40) / 7) ** 2 + ((y - 24) / 14) ** 2));
        const level = Math.round(29 + 200 * key + 53 * fill);
        pixels.set([level, level, level, 255], offset);
      }
    }
    const environment = new T.DataTexture(pixels, width, height);
    environment.colorSpace = T.SRGBColorSpace;
    environment.mapping = T.EquirectangularReflectionMapping;
    environment.needsUpdate = true;
    scene.environment = environment;
    textures.add(environment);
  }
  let closed = false;
  function attach(file: string, ...parents: T.Group[]) {
    return loader.loadAsync(`${base}/models/${file}.glb`).then(({ scene: asset }) => {
      const lenses: T.Mesh[] = [];
      const acetate = preview.kind === 'glasses' ? makeAcetateMaterial(preview.color, frontShape === 'optical' ? .34 : .29) : undefined;
      if (acetate) materials.add(acetate);
      asset.traverse(child => {
        const object = child as T.Mesh;
        if (!object.isMesh) return;
        geometries.add(object.geometry);
        let surface = acetate;
        if (rectangleFrames || roundFrames) {
          const geometry = object.geometry;
          geometry.computeBoundingBox();
          const bounds = geometry.boundingBox;
          if (bounds && bounds.min.z > .07 && (bounds.min.x > 0 || bounds.max.x < 0)) {
            const side = bounds.min.x > 0 ? 1 : -1;
            object.geometry = roundFrames ? makeRoundRim() : makeRectangleRim(frontShape);
            geometries.add(object.geometry);
            object.position.set(side * .265, 0, .117);
            if (!roundFrames) object.scale.x = side;
            const tinted = preview.kind === 'glasses' && preview.lens === 'dark';
            const tint = preview.kind === 'glasses' ? preview.tint : undefined;
            const lens = new T.Mesh(roundFrames ? makeRoundLens() : makeRectangleLens(frontShape), makeClearLensMaterial(tinted, tint));
            lens.position.set(side * .265, 0, .129);
            if (!roundFrames) lens.scale.x = side;
            geometries.add(lens.geometry);
            materials.add(lens.material);
            lenses.push(lens);
          } else if (bounds && bounds.min.z < -.2) {
            const vertices = geometry.getAttribute('position');
            const side = bounds.max.x < 0 ? -1 : 1;
            for (let i = 0; i < vertices.count; i++) {
              const z = vertices.getZ(i);
              const pastHinge = 1 - T.MathUtils.smoothstep(z, -.34, .085);
              vertices.setZ(i, z - .12 * pastHinge);
              // Preserve hinge alignment while returning the earpiece toward the skull.
              const x = Math.abs(vertices.getX(i));
              vertices.setX(i, side * T.MathUtils.lerp(x, .492 + (x - .53) * .35, pastHinge));
            }
            vertices.needsUpdate = true;
            geometry.computeVertexNormals();
            geometry.computeBoundingBox();
            geometry.computeBoundingSphere();
            if (acetate) {
              const temple = acetate.clone();
              const value = { value: 0 };
              armVisibility.push({ side, value });
              temple.transparent = true;
              temple.depthWrite = false;
              temple.onBeforeCompile = shader => {
                shader.uniforms.templeReveal = value;
                shader.vertexShader = shader.vertexShader
                  .replace('#include <common>', '#include <common>\nvarying float templeZ;')
                  .replace('#include <begin_vertex>', '#include <begin_vertex>\ntempleZ = position.z;');
                shader.fragmentShader = shader.fragmentShader
                  .replace('#include <common>', '#include <common>\nvarying float templeZ;\nuniform float templeReveal;')
                  .replace('#include <alphatest_fragment>', `
                    diffuseColor.a *= mix(templeReveal, 1.0, smoothstep(-0.10, 0.095, templeZ));
                    if (diffuseColor.a < 0.015) discard;
                    #include <alphatest_fragment>`);
              };
              temple.customProgramCacheKey = () => 'eyewear-temple-reveal';
              materials.add(temple);
              surface = temple;
            }
          } else if (rectangleFrames && frontShape !== 'narrow' && frontShape !== 'cat-eye' && bounds && bounds.min.x < 0 && bounds.max.x > 0) {
            object.geometry = makeRectangleBridge();
            geometries.add(object.geometry);
          }
        }
        for (const material of [object.material].flat() as T.MeshStandardMaterial[]) {
          materials.add(material);
          if (preview.kind === 'hat') {
            material.roughness = .9;
            material.metalness = 0;
            const visor = material.name === 'Visor';
            const sample = visor ? fabric?.brim ?? fabric?.color : fabric?.color;
            if (sample) material.color.setRGB(sample[0] / 255, sample[1] / 255, sample[2] / 255, T.SRGBColorSpace);
            else material.color.set(visor ? preview.visor : preview.crown);
            if (visor) object.position.y += .043;
          }
        }
        if (surface) object.material = surface;
      });
      if (preview.kind === 'glasses' && preview.lens === 'clear' &&
          (roundFrames || (frontShape === 'rectangle' && preview.color.toLowerCase() === '#294e3b'))) {
        const rivet = new T.SphereGeometry(1, 16, 12);
        const metal = new T.MeshStandardMaterial({ color: 0xa99470, roughness: .46, metalness: .28 });
        geometries.add(rivet);
        materials.add(metal);
        for (const side of [-1, 1]) {
          for (const x of roundFrames ? [.493, .511] : [.486]) {
            const pin = new T.Mesh(rivet, metal);
            pin.position.set(side * x, .066, roundFrames ? .144 : .126);
            pin.scale.set(roundFrames ? .006 : .011, .0048, .003);
            asset.add(pin);
          }
        }
      }
      if (lenses.length) asset.add(...lenses);
      if (closed) { disposeAssets(); return; }
      for (const parent of parents) parent.add(asset.clone());
    });
  }
  function disposeAssets() {
    textures.forEach(texture => texture.dispose());
    materials.forEach(material => material.dispose());
    geometries.forEach(geometry => geometry.dispose());
    textures.clear();
    materials.clear();
    geometries.clear();
  }

  const loads: Promise<unknown>[] = [];
  if (preview.kind === 'hat') {
    const style = preview.style;
    const soft = style === 'picnic' || style === 'wool' ? makeSoftHat(style, preview.crown, preview.visor) : undefined;
    const cap = soft ? Promise.resolve() : attach('baseball-cap', mount);
    loads.push(cap);
    mount.scale.set(1, 1.04, soft ? 1.12 : 1.22);
    mount.add(mask);
    mask.position.set(0, -.055, -.07);
    mask.scale.set(.55, .49, .42);

    const loadTexture = async (url: string) => {
      const texture = await new T.TextureLoader().loadAsync(url);
      if (closed) { texture.dispose(); return; }
      texture.colorSpace = T.SRGBColorSpace;
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      textures.add(texture);
      return texture;
    };
    const addEmbroidery = (texture: T.Texture, width: number, height: number, center: number) => {
      const panel = new T.PlaneGeometry(width, height, 24, 12);
      const vertex = panel.attributes.position;
      for (let i = 0; i < vertex.count; i++) {
        const x = vertex.getX(i), y = vertex.getY(i) + center;
        vertex.setXYZ(i, -x, y, -.07 + .487 * Math.sqrt(Math.max(0, 1 - (x / .62) ** 2 - (y / .54) ** 2)));
      }
      panel.computeVertexNormals();
      const print = new T.MeshBasicMaterial({ map: texture, alphaTest: .30, side: T.BackSide });
      materials.add(print);
      geometries.add(panel);
      mount.add(new T.Mesh(panel, print));
    };
    const cropTexture = (source: T.Texture, crop: readonly number[], embroidery?: 'kenzo' | 'shs') => {
      const image = source.image as HTMLImageElement;
      const [x, y, w, h] = crop;
      const tile = document.createElement('canvas');
      tile.width = 256;
      tile.height = embroidery ? 112 : 256;
      const context = tile.getContext('2d', { willReadFrequently: Boolean(embroidery) });
      if (!context) return;
      context.drawImage(image, x * image.width, y * image.height, w * image.width, h * image.height,
        0, 0, tile.width, tile.height);
      if (embroidery) {
        const pixels = context.getImageData(0, 0, tile.width, tile.height);
        for (let i = 0; i < pixels.data.length; i += 4) {
          const r = pixels.data[i], g = pixels.data[i + 1], b = pixels.data[i + 2];
          const signal = embroidery === 'kenzo' ? g - b + 20 : Math.max(g, b) - r;
          pixels.data[i + 3] = 255 * T.MathUtils.smoothstep(signal, 1, 19);
        }
        context.putImageData(pixels, 0, 0);
      }
      const texture = new T.CanvasTexture(tile);
      texture.colorSpace = T.SRGBColorSpace;
      textures.add(texture);
      return texture;
    };
    if (soft) {
      mount.add(soft.group);
      soft.group.traverse(object => {
        if (object instanceof T.Mesh) { geometries.add(object.geometry); materials.add(object.material); }
      });
    }
    if (photo && (soft || style === 'kenzo' || style === 'shs')) {
      loads.push(loadTexture(photo).then(source => {
        if (!source || closed) return;
        if (soft) {
          const samples = style === 'picnic' ? [[.31,.28,.18,.13],[.27,.40,.18,.11]] : [[.37,.41,.20,.15],[.35,.66,.20,.14]];
          [soft.fabric, soft.trim].forEach((material, index) => {
            const texture = cropTexture(source, samples[index]);
            if (!texture) return;
            texture.wrapS = texture.wrapT = T.MirroredRepeatWrapping;
            texture.repeat.set(style === 'picnic' ? 4 : 8, 2);
            material.map = texture;
            material.color.set(style === 'picnic' ? 0xffffff : 0x9aa1ba);
            material.needsUpdate = true;
          });
        } else if (style === 'kenzo' || style === 'shs') {
          const logo = cropTexture(source, style === 'kenzo' ? [.30,.438,.46,.15] : [.448,.472,.36,.173], style);
          if (logo) addEmbroidery(logo, style === 'kenzo' ? .73 : .46, .22, .19);
        }
      }).catch(() => undefined));
    }
    if (style === 'los-angeles') {
      loads.push(Promise.all([cap, loadTexture(`${base}/models/los-angeles-visor.png`)]).then(([, texture]) => {
        if (closed || !texture) return;
        mount.traverse(object => {
          if (!(object instanceof T.Mesh) || object.material.name !== 'Visor') return;
          const xyz = object.geometry.attributes.position;
          const uv = new Float32Array(xyz.count * 2);
          for (let i = 0; i < xyz.count; i++) {
            uv[i * 2] = .5 - xyz.getX(i) / 1.22;
            uv[i * 2 + 1] = 1 - (xyz.getZ(i) - .18) / .64;
          }
          object.geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
          object.material.color.set(0xffffff);
          object.material.map = texture;
          object.material.needsUpdate = true;
        });
      }).catch(() => undefined));
      loads.push(loadTexture(`${base}/models/los-angeles-embroidery.png`).then(texture => {
        if (texture) addEmbroidery(texture, .79, .24, .19);
      }).catch(() => undefined));
    }
  } else {
    mask.position.set(0, -.17, -.25);
    mask.scale.set(.51, .61, .36);
    if (roundFrames) {
      mask.position.set(0, -.15, -.35);
      mask.scale.set(.53, .60, .43);
    }
    if (rectangleFrames) {
      mount.scale.y = fashionFrames || burgundyFrames ? 1 : frontShape === 'rectangle' ? .95 : .88;
      mask.position.set(0, -.14, -.32);
      mask.scale.set(.53, .60, .39);
    }
    if (preview.kind === 'glasses' && burgundyFrames) {
      mask.position.set(0, -.115, -.36);
      mask.scale.set(.526, .59, .445);
      const { group, arms } = createBurgundyFrames(preview.color, preview.lens, preview.tint, preview.accent);
      group.traverse(object => {
        if (object instanceof T.Mesh) { materials.add(object.material); geometries.add(object.geometry); }
      });
      arms.forEach(({ side, surfaces }) => surfaces.forEach(mesh => {
        mesh.material.transparent = true;
        mesh.material.depthWrite = false;
        mesh.material.opacity = 0;
        templeArms.push({ mesh, side, material: mesh.material });
      }));
      mount.add(group);
    } else if (preview.kind === 'glasses') {
      // Keep a recessed skull proxy behind the landmark face surface.
      if (faceDepth) mask.position.z -= .08;
      loads.push(attach(`${rectangleFrames ? 'rectangle' : 'round'}-frames`, mount));
    } else {
      if (needsShoulders(preview)) loads.push(attach(preview.style === 'locket' ? 'heart-necklace' : 'pearl-necklace', necklace));
      if (preview.style === 'earrings' || preview.style === 'set') loads.push(attach('pearl-earring', ...earrings));
    }
  }

  let width = 0, height = 0, lastSeen = -Infinity;
  const horizontal = new T.Vector3();
  const up = new T.Vector3();
  const forward = new T.Vector3();
  const rotation = new T.Quaternion();
  const basis = new T.Matrix4();
  const midpoint = (a: T.Vector3, b: T.Vector3) => a.clone().add(b).multiplyScalar(.5);
  const vertex = new T.Vector3();
  const shadowPoint = new T.Vector3();
  const point = (landmark: NormalizedLandmark) => new T.Vector3(
    (landmark.x - .5) * width, (.5 - landmark.y) * height, -landmark.z * width);

  return {
    ready: Promise.all(loads),
    render(video: HTMLVideoElement, face: NormalizedLandmark[] | undefined, pose: NormalizedLandmark[] | undefined, now: number, faceMatrix?: Matrix) {
      if (width !== video.videoWidth || height !== video.videoHeight) {
        width = video.videoWidth;
        height = video.videoHeight;
        renderer.setSize(width, height, false);
        camera.left = -width / 2;
        camera.right = width / 2;
        camera.top = height / 2;
        camera.bottom = -height / 2;
        camera.updateProjectionMatrix();
        eyewearFocal = 0;
      }
      if (preview.kind === 'hat') {
        const fit = face && measureCapPose(faceMatrix, face, width, height);
        if (fit) {
          const blend = now - lastSeen > 180 ? 1 : .5;
          lastSeen = now;
          head.position.lerp(fit.position, blend);
          head.quaternion.slerp(fit.rotation, blend);
          head.scale.lerp(fit.scale, blend);
          capFocal = T.MathUtils.lerp(capFocal, fit.focal, blend);
          capPrincipal.lerp(fit.principal, blend);
          const near = capCamera.near / capFocal;
          capCamera.projectionMatrix.makePerspective(
            (-width / 2 - capPrincipal.x) * near, (width / 2 - capPrincipal.x) * near,
            (height / 2 - capPrincipal.y) * near, (-height / 2 - capPrincipal.y) * near,
            capCamera.near, capCamera.far,
          );
          capCamera.projectionMatrixInverse.copy(capCamera.projectionMatrix).invert();
        }
        head.visible = now - lastSeen < 180;
        renderer.render(scene, capCamera);
        return head.visible;
      }
      if (face) {
        const templeL = point(face[127]), templeR = point(face[356]);
        const templeWidth = templeL.distanceTo(templeR);
        const outerLeft = point(face[33]), outerRight = point(face[263]);
        const eyeCenter = midpoint(outerLeft, outerRight);
        const bridge = point(face[168]), chin = point(face[152]), forehead = point(face[10]);
        if (templeWidth > 8) {
          horizontal.subVectors(templeR, templeL).normalize();
          up.subVectors(forehead, chin).normalize();
          forward.crossVectors(horizontal, up).normalize();
          up.crossVectors(forward, horizontal).normalize();
          rotation.setFromRotationMatrix(basis.makeBasis(horizontal, up, forward));
          const elapsed = now - lastSeen;
          if (eyewearCamera) {
            const tracked = measureCapPose(faceMatrix, face, width, height);
            const focal = tracked?.focal ?? (eyewearFocal || height * 1.15);
            eyewearFocal = T.MathUtils.lerp(eyewearFocal || focal, focal, elapsed > 240 ? 1 : .09);
            eyewearCamera.position.z = eyewearFocal;
            eyewearCamera.fov = T.MathUtils.radToDeg(2 * Math.atan(height / (2 * eyewearFocal)));
            eyewearCamera.aspect = width / height;
            eyewearCamera.updateProjectionMatrix();
            if (tracked) {
              rotation.copy(tracked.rotation);
              up.set(0, 1, 0).applyQuaternion(rotation);
              forward.set(0, 0, 1).applyQuaternion(rotation);
            }
          }
          const blend = elapsed > 240 ? 1 : eyewearCamera ? 1 - Math.exp(-Math.max(elapsed, 0) / 42) : .45;
          lastSeen = now;
          const turn = preview.kind === 'glasses' ? Math.abs(forward.x) : 0;
          const anchor = eyeCenter.clone().lerp(bridge, .25 + .40 * T.MathUtils.smoothstep(turn, .35, .88));
          let size = templeWidth * (preview.kind === 'glasses' ? 1.12 : 1);
          if (roundFrames || rectangleFrames) {
            const eyeSpan = outerLeft.distanceTo(outerRight);
            // Convert eye span to the asset's frame width, with temple bounds for side turns.
            size = rectangleFrames
              ? T.MathUtils.clamp(eyeSpan / .64, templeWidth * .90, templeWidth * (clearRectangles || burgundyFrames ? .99 : 1.015))
              : T.MathUtils.clamp(eyeSpan / .62 * 1.045, templeWidth * .94, templeWidth * 1.045);
          }
          if (eyewearCamera) {
            // Match the frame's authored bridge to a nasal root estimated from
            // both inner eye corners and the ridge below the brow.
            const seat = face[133] && face[362] ? midpoint(point(face[133]), point(face[362])) : bridge.clone();
            seat.lerp(bridge, .46 + .25 * T.MathUtils.smoothstep(turn, .25, .85));
            if (face[6]) seat.z = T.MathUtils.lerp(bridge.z, point(face[6]).z, .42);
            unprojectEyewearPoint(anchor, seat.x, seat.y, seat.z, eyewearFocal);
            size *= 1 - seat.z / eyewearFocal;
            anchor.addScaledVector(up, -size * (burgundyFrames ? .077 : .051));
            anchor.addScaledVector(forward, -size * (burgundyFrames ? .122 : .111));
          }
          head.position.lerp(anchor, blend);
          head.quaternion.slerp(rotation, blend);
          if (templeArms.length) {
            const yaw = forward.set(0, 0, 1).applyQuaternion(head.quaternion).x;
            for (const { mesh, side, material } of templeArms) {
              // From straight ahead both arms sit behind the front rims. Show only
              // the camera-facing arm as the tracked head turns into profile.
              material.opacity = T.MathUtils.smoothstep(-yaw * side, .11, .49);
              mesh.visible = material.opacity > .01;
            }
          }
          head.scale.lerp(new T.Vector3().setScalar(size), blend);
          if (preview.kind === 'glasses') {
            const yaw = forward.set(0, 0, 1).applyQuaternion(head.quaternion).x;
            for (const { side, value } of armVisibility) value.value = T.MathUtils.smoothstep(-side * yaw, .14, .55);
            if (faceDepth) {
              const vertices = faceDepth.geometry.getAttribute('position');
              if (face.length >= vertices.count) {
                const depthBlend = faceDepth.visible ? blend : 1;
                for (let i = 0; i < vertices.count; i++) {
                  const landmark = face[i];
                  unprojectEyewearPoint(vertex, (landmark.x - .5) * width, (.5 - landmark.y) * height,
                    -landmark.z * width - templeWidth * .010, eyewearFocal);
                  vertices.setXYZ(i,
                    T.MathUtils.lerp(vertices.getX(i), vertex.x, depthBlend),
                    T.MathUtils.lerp(vertices.getY(i), vertex.y, depthBlend),
                    T.MathUtils.lerp(vertices.getZ(i), vertex.z, depthBlend));
                }
                vertices.needsUpdate = true;
                faceDepth.visible = true;
              }
            }
          }
          if (eyewearCamera && lightContext && now - lastLightSample > 180) {
            lastLightSample = now;
            const span = Math.max(1, templeWidth * .65);
            const left = T.MathUtils.clamp(width / 2 + eyeCenter.x - span / 2, 0, width - 1);
            const top = T.MathUtils.clamp(height / 2 - forehead.y, 0, height - 1);
            const sampleWidth = Math.min(span, width - left);
            const sampleHeight = Math.min(Math.max(1, forehead.y - eyeCenter.y), height - top);
            lightContext.drawImage(video, left, top, sampleWidth, sampleHeight, 0, 0, 12, 8);
            const { exposure, keyX } = estimateEyewearLighting(lightContext.getImageData(0, 0, 12, 8).data, 12);
            fillLight.intensity = T.MathUtils.lerp(fillLight.intensity, 1.25 * exposure, .20);
            light.intensity = T.MathUtils.lerp(light.intensity, .95 * exposure, .20);
            light.position.x = T.MathUtils.lerp(light.position.x, keyX * 470, .20);
            scene.environmentIntensity = T.MathUtils.lerp(scene.environmentIntensity, exposure, .20);
            shadowUniforms.strength.value = .15 + Math.abs(keyX) * .045;
          }
          if (eyewearCamera && contactShadow && faceDepth?.visible) {
            head.updateMatrixWorld(true);
            eyewearCamera.updateMatrixWorld(true);
            const pixelRatio = renderer.getPixelRatio();
            for (const [side, pad] of [[-1, shadowUniforms.leftPad.value], [1, shadowUniforms.rightPad.value]] as const) {
              shadowPoint.set(side * .043, .026, .12).applyMatrix4(head.matrixWorld).project(eyewearCamera);
              pad.set((shadowPoint.x + 1) * width * .5 * pixelRatio, (shadowPoint.y + 1) * height * .5 * pixelRatio);
            }
            shadowUniforms.spread.value.set(Math.max(1, templeWidth * .025 * pixelRatio), Math.max(1, templeWidth * .038 * pixelRatio));
          }
          const lobeIndices = [177, 401];
          earrings.forEach((earring, index) => {
            const lobe = point(face[lobeIndices[index]]);
            lobe.addScaledVector(horizontal, templeWidth * (index === 0 ? -.09 : .09));
            lobe.z += templeWidth * .16;
            earring.position.lerp(lobe, blend);
            earring.quaternion.slerp(rotation, blend);
            earring.scale.setScalar(templeWidth);
            const oppositeTemple = index === 0 ? templeR : templeL;
            const ownTemple = index === 0 ? templeL : templeR;
            earring.visible = ownTemple.z >= oppositeTemple.z - templeWidth * .34;
          });
          const shoulders = pose && [pose[11], pose[12]];
          necklace.visible = Boolean(shoulders?.every(p => p.visibility > .45));
          if (necklace.visible && shoulders) {
            const a = point(shoulders[0]), b = point(shoulders[1]);
            const collarbone = midpoint(a, b);
            collarbone.z = chin.z;
            necklace.position.lerp(collarbone.lerp(chin, .23), blend);
            necklace.rotation.set(0, Math.atan2(b.z - a.z, a.x - b.x), Math.atan2(a.y - b.y, a.x - b.x), 'ZYX');
            necklace.scale.setScalar(Math.hypot(a.x - b.x, a.y - b.y) * .65);
          }
        }
      }
      head.visible = now - lastSeen < 240;
      if (faceDepth && !head.visible) faceDepth.visible = false;
      if (contactShadow) contactShadow.visible = head.visible && Boolean(faceDepth?.visible);
      necklace.visible &&= head.visible;
      if (!head.visible) earrings.forEach(earring => { earring.visible = false; });
      renderer.render(scene, eyewearFocal ? eyewearCamera ?? camera : camera);
      return head.visible;
    },
    close() {
      closed = true;
      disposeAssets();
      renderer.dispose();
    },
  };
}
