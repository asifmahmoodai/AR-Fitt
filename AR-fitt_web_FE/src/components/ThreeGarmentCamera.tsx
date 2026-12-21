import type { MutableRefObject } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as T from 'three';
import type { MPMask, PoseLandmarker } from '@mediapipe/tasks-vision';
import { buildFabricTile, createCutoutFrontPanel, hasDressStraps, inferDressSleeves, measureDressDrape, sampleCutoutFabric, defaultFabric, detectFabric, readFabricSettings, type FabricSettings } from '../utils/fabricSettings';
import { canUseStandardPhotoShirt, coverShortShirtShoulders, getDressNeckline, getGarmentStyle, isShortSleeve, reshapeShirtAsFrock, reshapeStandardUpperBody } from '../utils/garmentStyle';
import { tailorShortSleeves } from '../utils/shortSleeveMesh';
import { createLongGarment, type DressDrape } from '../utils/longGarmentMesh';
import { inferShirtSleeves, recoverClothSilhouette } from '../utils/catalogFabric';
import { loadCatalogPhoto } from '../utils/catalogPhoto';
import { getCatalogCollaredShirt } from '../utils/garmentPhotoReference';
import { greyShirtLight, greyShirtPalette } from '../utils/greyShirtLighting';
import { bindGarment, cameraDistance, cameraFov, measureGarmentPose, measureJeansPose, shirtCollarDrop } from '../utils/threeGarmentRig';


const neutralGarmentColor = '#808080';
const wasm = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';
const model = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const dracoPath = 'https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/';
type Rig = ReturnType<typeof bindGarment>;
type Pose = NonNullable<ReturnType<typeof measureGarmentPose>>;
type Fabric = T.MeshStandardMaterial;
type FittedShirtUniforms = {
  waist: { value: number }; waistShift: { value: number }; collarDrop: { value: number };
  outline: { value: T.DataTexture | null }; outlineOn: { value: number };
  renderSize: { value: T.Vector2 }; outlineMargin: { value: T.Vector2 };
  dark: { value: T.Color }; light: { value: T.Color }; tint: { value: T.Vector3 }; keyX: { value: number };
};

function fabricMap(tile: HTMLCanvasElement, base: T.Texture | null, settings: FabricSettings) {
  const texture = new T.CanvasTexture(tile);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.repeat.set(settings.repeat, settings.repeat);
  texture.flipY = base?.flipY ?? true;
  texture.rotation = T.MathUtils.degToRad(settings.angle);
  texture.center.set(.5, .5);
  texture.anisotropy = 4;
  if (base) texture.channel = base.channel;
  return texture;
}

// Cut heights are in the standard jeans model's bind space. Higher hems show more thigh.
const catalogShortsCuts: Record<string, { hem: number; cuff?: boolean }> = {
  'jeans shorts': { hem: .10 },
  'red bed shorts': { hem: .33 },
  'round-up jeans': { hem: .48, cuff: true },
  'nylon shorts': { hem: .29 },
  'nightie shorts': { hem: .25 },
};

function matchCatalogColor(material: Fabric, catalogMap: boolean, color: T.Color, shortsCut: { hem: number; cuff?: boolean } | undefined, verticalGrainRepeat = 0, frockNeck = false, artwork?: T.Texture, procedural = false, collar?: T.Color, pantsArtwork?: { value: number }, sleeveColor?: T.Color, ribbing?: readonly [string, string], fullPhotoFront = false, photoLength?: 'dress' | 'skirt', continuousSleeveTexture = false, shirtFit?: FittedShirtUniforms, referenceChecks = false, dressDrape?: DressDrape, collarFront = false, shortSleeveCuff = false, clearInnerCollar = false) {
  material.color.copy(catalogMap ? new T.Color(0xffffff) : color);
  material.vertexColors = false;
  material.toneMapped = false;
  material.onBeforeCompile = shader => {
    if (clearInnerCollar || collarFront || shirtFit || shortsCut || frockNeck || verticalGrainRepeat > 0 || continuousSleeveTexture || artwork || collar || sleeveColor || ribbing) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 catalogRest;\nvarying float catalogSleeve;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          catalogRest = position;
          catalogSleeve = 0.0;
          #ifdef USE_SKINNING
            vec4 arm = step(vec4(${procedural ? '1.5' : '3.5'}), skinIndex);
            catalogSleeve = dot(skinWeight, arm);
          #endif`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
        '#include <common>\nvarying vec3 catalogRest;\nvarying float catalogSleeve;');
    }
    if (shortSleeveCuff) {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float shortSleeveLength;\nvarying float sleeveDistance;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nsleeveDistance = shortSleeveLength;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float sleeveDistance;')
        .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
          // CPU topology ends at the cuff. Reject any residual samples beyond it.
          if (smoothstep(1.0, 1.025, sleeveDistance) > 0.5) discard;
        `);
    }
    if (shirtFit) {
      shader.uniforms.shirtWaist = shirtFit.waist;
      shader.uniforms.shirtWaistShift = shirtFit.waistShift;
      shader.uniforms.shirtCollarDrop = shirtFit.collarDrop;
      shader.uniforms.personOutline = shirtFit.outline;
      shader.uniforms.outlineOn = shirtFit.outlineOn;
      shader.uniforms.garmentRenderSize = shirtFit.renderSize;
      shader.uniforms.outlineMargin = shirtFit.outlineMargin;
      shader.uniforms.threadDark = shirtFit.dark;
      shader.uniforms.threadLight = shirtFit.light;
      shader.uniforms.cameraTint = shirtFit.tint;
      shader.uniforms.cameraKeyX = shirtFit.keyX;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float shirtWaist;\nuniform float shirtWaistShift;\nuniform float shirtCollarDrop;\nvarying vec3 clothRestNormal;')
        .replace('#include <morphtarget_vertex>', `
          #include <morphtarget_vertex>
          clothRestNormal = normal;
          // Fade torso shaping out before the armholes, keeping the mesh joined.
          float bodice = 1.0 - smoothstep(0.12, 0.72, catalogSleeve);
          float waist = bodice * (1.0 - smoothstep(-0.72, 0.10, position.y));
          transformed.x = transformed.x * mix(1.0, shirtWaist, waist) + shirtWaistShift * waist;
          // Reshape the original folded collar, not its visibility. Compress the
          // high band into a shallow neckline with a soft dip at the front.
          // The vertical mapping is monotonic, so no folded-over or detached strip.
          float across = abs(position.x);
          float collar = (1.0 - smoothstep(0.16, 0.33, across)) * bodice;
          float frontNeck = smoothstep(-0.12, 0.13, position.z);
          float placket = 1.0 - smoothstep(0.025, 0.21, across);
          float neckBase = 0.52 - 0.095 * frontNeck * placket - shirtCollarDrop;
          float compression = mix(0.75, 0.84, frontNeck);
          transformed.y -= max(position.y - neckBase, 0.0) * compression * collar;
        `);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 clothRestNormal;
          uniform sampler2D personOutline;
          uniform float outlineOn;
          uniform vec2 garmentRenderSize;
          uniform vec2 outlineMargin;
          uniform vec3 threadDark;
          uniform vec3 threadLight;
          uniform vec3 cameraTint;
          uniform float cameraKeyX;
          float threadWave(float coordinate) {
            // Blend unresolved checks into their average instead of letting
            // video distance and motion turn them into broad moire stripes.
            float visible = 1.0 - smoothstep(0.24, 0.85, fwidth(coordinate));
            return cos(coordinate * 6.2831853) * visible;
          }
          float checkedWeave(vec2 point) {
            float warp = threadWave(point.x * 142.0);
            float weft = threadWave(point.y * 131.0);
            return 0.5 + 0.19 * warp + 0.16 * weft + 0.12 * warp * weft;
          }
        `)
        .replace('#include <alphatest_fragment>', `
          #include <alphatest_fragment>
          // Clip only sleeve spill clearly outside the pose silhouette. The
          // expanded boundary leaves room for fabric ease and camera/rig lag.
          float sleeveCoverage = 1.0;
          if (outlineOn > 0.5 && catalogSleeve > 0.16) {
            vec2 frameUV = gl_FragCoord.xy / garmentRenderSize;
            frameUV.y = 1.0 - frameUV.y;
            float cover = texture2D(personOutline, frameUV).r;
            for (int i = 0; i < 8; i++) {
              float a = float(i) * 0.78539816;
              cover = max(cover, texture2D(personOutline, frameUV + vec2(cos(a), sin(a)) * outlineMargin).r);
            }
            float edge = smoothstep(0.12, 0.52, cover);
            sleeveCoverage = mix(1.0, edge, smoothstep(0.16, 0.49, catalogSleeve));
            if (sleeveCoverage < 0.015) discard;
          }
        `);
    }
    if (referenceChecks) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
          vec3 w = pow(abs(normalize(clothRestNormal)), vec3(4.0));
          w /= max(dot(w, vec3(1.0)), 0.001);
          vec3 p = catalogRest;
          float checks = dot(w, vec3(checkedWeave(p.zy), checkedWeave(p.xz), checkedWeave(p.xy)));
          diffuseColor.rgb = mix(threadDark, threadLight, checks);
        `);
    }
    if (verticalGrainRepeat > 0) {
      shader.uniforms.fabricGrainRepeat = { value: verticalGrainRepeat };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\nuniform float fabricGrainRepeat;')
        .replace('#include <map_fragment>', `
          #ifdef USE_MAP
            // Bind-space coordinates keep the photographed grain vertical across both front panels.
            float sleeveGrain = smoothstep(0.40, 0.82, catalogSleeve);
            float warp = mix(catalogRest.x, catalogRest.z + catalogRest.x * 0.22, sleeveGrain);
            diffuseColor *= texture2D(map, vec2(warp * fabricGrainRepeat + 0.5, 0.5));
          #endif`);
    }
    if (!referenceChecks && continuousSleeveTexture && verticalGrainRepeat === 0) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `
        #ifdef USE_MAP
          // The sleeve and bodice meshes have different UV islands. One bind-space
          // sampler keeps the fabric scale and stripe direction continuous at the join.
          vec2 clothUV = vec2(-catalogRest.x * 2.2, catalogRest.y * 3.4) + vec2(0.5);
          diffuseColor *= texture2D(map, clothUV);
        #endif
      `);
    }
    if (shortsCut) {
      shader.uniforms.shortsHem = { value: shortsCut.hem };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float shortsHem;')
        .replace('#include <alphatest_fragment>', `
          #include <alphatest_fragment>
          float aboveHem = catalogRest.y - shortsHem;
          if (aboveHem < 0.0) discard;
          ${shortsCut.cuff ? 'diffuseColor.rgb = mix(diffuseColor.rgb * 1.38, diffuseColor.rgb, smoothstep(0.045, 0.065, aboveHem));' : ''}
        `);
    }
    if (frockNeck) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
        #include <alphatest_fragment>
        float frontNeck = mix(0.60, 0.39 + abs(catalogRest.x) * 1.05, smoothstep(-0.02, 0.14, catalogRest.z));
        if (catalogRest.y > frontNeck && abs(catalogRest.x) < 0.215 && catalogSleeve < 0.1) discard;
      `);
    }
    if (clearInnerCollar) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', `
        #include <alphatest_fragment>
        // Remove the inner back panel visible through the folded collar.
        // Keep the front lapels and both sides of the collar in the mesh.
        float collarSide = abs(catalogRest.x);
        if (collarSide < 0.195 && catalogRest.y > 0.565 + collarSide * 0.34 &&
          catalogRest.z < 0.015 && catalogSleeve < 0.10) discard;
      `);
    }
    if (artwork) {
      shader.uniforms.catalogArtwork = { value: artwork };
      shader.uniforms.catalogArtworkSize = { value: new T.Vector2(
        photoLength ? 1.32 : fullPhotoFront ? (procedural ? 1.04 : .86) : (procedural ? .87 : .72),
        photoLength ? (photoLength === 'dress' ? (procedural ? 2.18 : 2.72) : 1.36) : collarFront ? 1.55 : fullPhotoFront ? (procedural ? 1.06 : 1.37) : (procedural ? .83 : 1.18),
      ) };
      shader.uniforms.catalogArtworkBottom = { value: photoLength ? -2.10 : collarFront ? -.89 : fullPhotoFront ? (procedural ? -.98 : -.69) : (procedural ? -.84 : -.67) };
      if (photoLength) shader.uniforms.dressHemWidth = { value: dressDrape?.hemWidth ?? .66 };
      if (pantsArtwork) shader.uniforms.pantsFrontVisibility = pantsArtwork;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <map_pars_fragment>', '#include <map_pars_fragment>\nuniform sampler2D catalogArtwork;\nuniform vec2 catalogArtworkSize;\nuniform float catalogArtworkBottom;' +
          (pantsArtwork ? '\nuniform float pantsFrontVisibility;' : '') + (photoLength ? '\nuniform float dressHemWidth;' : ''))
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          ${pantsArtwork ? `
          // The bundled jeans are roughly 1.9 units tall in bind space.
          // The gap between the legs opens from the crotch to the cuffs.
          float rise = clamp((catalogRest.y - ${shortsCut ? 'shortsHem' : '-0.948'}) /
            (0.947 - ${shortsCut ? 'shortsHem' : '-0.948'}), 0.002, 0.998);
          float inner = 0.073 * (1.0 - smoothstep(0.04, 0.66, rise));
          float outer = 0.317 + 0.03 * sin(3.14159 * rise);
          float across = clamp((abs(catalogRest.x) - inner) / (outer - inner), 0.002, 0.998);
          vec2 artworkUV = vec2(0.5 - sign(catalogRest.x) * 0.5 * across, rise);
          ` : `
          ${photoLength ? `
          // The photo's rows are normalized independently to follow the waist and flared hem.
          float halfWidth = catalogRest.y >= -0.74
            ? mix(0.46, 0.39, smoothstep(-0.74, -0.18, catalogRest.y))
            : mix(dressHemWidth, 0.46, clamp((catalogRest.y + 2.10) / 1.36, 0.0, 1.0));
          float photoWidth = halfWidth * 2.0;
          ` : 'float photoWidth = catalogArtworkSize.x;'}
          vec2 artworkUV = vec2(-catalogRest.x / photoWidth + 0.5,
            (catalogRest.y - catalogArtworkBottom) / catalogArtworkSize.y);
          `}
          ${referenceChecks ? `
          // Preserve the photographed buttons and placket without pasting the
          // entire differently lit rectangular photo over the curved cloth.
          float panelEdge = (1.0 - smoothstep(0.033, 0.10, abs(artworkUV.x - 0.5)))
            * smoothstep(0.0, 0.16, artworkUV.y) * (1.0 - smoothstep(0.68, 1.0, artworkUV.y));
          float onShoulder = 1.0 - smoothstep(0.06, 0.45, catalogSleeve);
          ` : continuousSleeveTexture ? `
          // Feather the original front photo into the sleeve fabric across the shoulder.
          float panelEdge = smoothstep(0.0, 0.12, artworkUV.x) *
            (1.0 - smoothstep(0.88, 1.0, artworkUV.x));
          float onShoulder = 1.0 - smoothstep(0.20, 0.78, catalogSleeve);
          ` : shortSleeveCuff ? 'float panelEdge = 1.0; float onShoulder = 1.0 - smoothstep(0.15, 0.75, catalogSleeve);' : 'float panelEdge = 1.0; float onShoulder = 1.0;'}
          if (catalogRest.z > 0.0 && all(greaterThan(artworkUV, vec2(0.0))) && all(lessThan(artworkUV, vec2(1.0)))) {
            vec4 ink = texture2D(catalogArtwork, artworkUV);
            float front = ${collarFront ? 'smoothstep(0.0, 0.095, catalogRest.z)' : 'smoothstep(0.08, 0.16, catalogRest.z)'};
            diffuseColor.rgb = mix(diffuseColor.rgb, ink.rgb, ink.a * front * panelEdge * onShoulder${pantsArtwork ? ' * pantsFrontVisibility' : ''});
          }
        `);
    }
    if (collar) {
      shader.uniforms.catalogCollar = { value: collar };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 catalogCollar;')
        .replace('#include <roughnessmap_fragment>', `
          #include <roughnessmap_fragment>
          float collarBand = smoothstep(0.63, 0.71, catalogRest.y) *
            (1.0 - smoothstep(0.18, 0.26, abs(catalogRest.x)));
          float placket = smoothstep(0.11, 0.20, catalogRest.z) *
            smoothstep(0.28, 0.34, catalogRest.y) * (1.0 - smoothstep(0.026, 0.046, abs(catalogRest.x)));
          diffuseColor.rgb = mix(diffuseColor.rgb, catalogCollar, max(collarBand, placket));
        `);
    }
    if (sleeveColor) {
      shader.uniforms.catalogSleeveColor = { value: sleeveColor };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 catalogSleeveColor;')
        .replace('#include <opaque_fragment>', `
          float contrastTrim = smoothstep(0.18, 0.72, catalogSleeve);
          ${procedural ? `
          float neckEdge = mix(0.068, -0.025, smoothstep(0.015, 0.17, catalogRest.z));
          float neckBand = smoothstep(neckEdge - 0.055, neckEdge - 0.025, catalogRest.y)
            * (1.0 - smoothstep(0.19, 0.23, abs(catalogRest.x)));
          contrastTrim = max(contrastTrim, neckBand);
          ` : ''}
          diffuseColor.rgb = mix(diffuseColor.rgb, catalogSleeveColor, contrastTrim);
          #include <opaque_fragment>`);
    }
    if (ribbing) {
      shader.uniforms.ribBase = { value: new T.Color(ribbing[0]) };
      shader.uniforms.ribStripe = { value: new T.Color(ribbing[1]) };
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 ribBase;\nuniform vec3 ribStripe;')
        .replace('#include <opaque_fragment>', `
          float onSleeve = smoothstep(0.36, 0.72, catalogSleeve);
          float hemBand = smoothstep(0.73, 0.75, -catalogRest.y) * (1.0 - onSleeve);
          float cuffBand = smoothstep(0.64, 0.66, -catalogRest.y) * onSleeve;
          float ribRow = mix((-catalogRest.y - 0.74) / 0.19, (-catalogRest.y - 0.65) / 0.13, onSleeve);
          float ribs = smoothstep(0.24, 0.29, ribRow) * (1.0 - smoothstep(0.40, 0.45, ribRow))
            + smoothstep(0.57, 0.62, ribRow) * (1.0 - smoothstep(0.73, 0.78, ribRow));
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(ribBase, ribStripe, ribs), max(hemBand, cuffBand));
          #include <opaque_fragment>`);
    }
    // Neutral, bounded shading in linear space preserves the sampled sRGB tone.
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      float clothFacing = max(0.0, dot(normalize(normal), normalize(vec3(${shirtFit ? 'cameraKeyX' : '-0.28'}, 0.58, 0.74))));
      ${referenceChecks ? `
      // Narrow front placket and off-white buttons distinguish the actual
      // shirt from a plain gray shell without reintroducing the photo plane.
      vec3 rest = catalogRest;
      float frontDetail = smoothstep(0.10, 0.23, rest.z) * (1.0 - smoothstep(0.06, 0.45, catalogSleeve));
      float strip = (1.0 - smoothstep(0.026, 0.048, abs(rest.x)))
        * smoothstep(-0.83, -0.73, rest.y) * (1.0 - smoothstep(0.34, 0.45, rest.y));
      diffuseColor.rgb *= 1.0 - 0.14 * strip * frontDetail;
      float buttonRow = (rest.y - 0.214) / 0.181;
      vec2 buttonUV = vec2((rest.x + 0.006) / 0.018, (fract(buttonRow + 0.5) - 0.5) * 0.181 / 0.018);
      float buttonR = length(buttonUV);
      float feather = max(fwidth(buttonR), 0.08);
      float button = (1.0 - smoothstep(0.79, 0.79 + feather, buttonR))
        * step(-0.80, rest.y) * step(rest.y, 0.26) * frontDetail;
      vec3 sheen = mix(vec3(0.36, 0.33, 0.24), vec3(0.64, 0.60, 0.47), 1.0 - smoothstep(0.28, 0.79, buttonR));
      diffuseColor.rgb = mix(diffuseColor.rgb, sheen, button * 0.87);
      // Soft directional shading gives the sleeve folds and sides visible volume
      // without adding the glossy highlights of a hard plastic surface.
      float rim = pow(1.0 - max(0.0, normal.z), 2.0);
      outgoingLight = diffuseColor.rgb * cameraTint * (mix(0.55, 1.05, clothFacing) + rim * 0.045);
      ` : collarFront ? `
      // Keep the button band visible even when the photo sampler can only recover fabric.
      vec3 rest = catalogRest;
      float bodice = 1.0 - smoothstep(0.12, 0.48, catalogSleeve);
      float frontDetail = smoothstep(0.07, 0.18, rest.z) * bodice;
      float placketHeight = smoothstep(-0.83, -0.72, rest.y) * (1.0 - smoothstep(0.36, 0.47, rest.y));
      float placketSide = abs(rest.x - 0.008);
      float placket = (1.0 - smoothstep(0.022, 0.033, placketSide)) * placketHeight * frontDetail;
      float placketEdge = (1.0 - smoothstep(0.002, 0.009, abs(placketSide - 0.027))) * placketHeight * frontDetail;
      diffuseColor.rgb *= (1.0 - 0.10 * placket) * (1.0 - 0.18 * placketEdge);
      float row = (rest.y - 0.29) / 0.176;
      vec2 buttonUV = vec2((rest.x - 0.008) / 0.014, (fract(row + 0.5) - 0.5) * 0.176 / 0.014);
      float radius = length(buttonUV);
      float feather = max(0.06, fwidth(radius));
      float button = (1.0 - smoothstep(0.78, 0.78 + feather, radius)) * placketHeight * frontDetail;
      float buttonShadow = (1.0 - smoothstep(0.95, 1.20 + feather, radius)) * placketHeight * frontDetail;
      diffuseColor.rgb *= 1.0 - 0.35 * buttonShadow;
      vec3 buttonColor = mix(vec3(0.16, 0.20, 0.23), vec3(0.42, 0.47, 0.51), 1.0 - smoothstep(0.28, 0.78, radius));
      diffuseColor.rgb = mix(diffuseColor.rgb, buttonColor, button * 0.85);
      float innerCollar = smoothstep(0.46, 0.62, rest.y)
        * (1.0 - smoothstep(0.10, 0.22, abs(rest.x))) * (1.0 - smoothstep(0.025, 0.12, rest.z)) * bodice;
      outgoingLight = diffuseColor.rgb * mix(0.57, 0.97, clothFacing) * (1.0 - 0.31 * innerCollar);
      ` : 'outgoingLight = diffuseColor.rgb * mix(0.81, 1.0, clothFacing);'}
      #include <opaque_fragment>
      ${shirtFit ? 'gl_FragColor.a *= sleeveCoverage;' : ''}`);

  };
  material.customProgramCacheKey = () => JSON.stringify([catalogMap, Boolean(shortsCut), Boolean(shortsCut?.cuff), verticalGrainRepeat > 0, frockNeck, Boolean(artwork), procedural, Boolean(collar), Boolean(pantsArtwork), Boolean(sleeveColor), Boolean(ribbing), Boolean(photoLength), continuousSleeveTexture, Boolean(shirtFit), referenceChecks, collarFront, shortSleeveCuff, clearInnerCollar]);
}

function meshes(object: T.Object3D) {
  const found: T.Mesh[] = [];
  object.traverse(child => { if ((child as T.Mesh).isMesh) found.push(child as T.Mesh); });
  return found;
}

function disposeModel(model: T.Object3D) {
  const materials = new Set<T.Material>();
  const textures = new Set<T.Texture>();
  const skeletons = new Set<T.Skeleton>();
  meshes(model).forEach(mesh => {
    mesh.geometry.dispose();
    (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(material => materials.add(material));
    if ((mesh as T.SkinnedMesh).isSkinnedMesh) skeletons.add((mesh as T.SkinnedMesh).skeleton);
  });
  materials.forEach(material => {
    Object.values(material).forEach(value => { if (value?.isTexture) textures.add(value as T.Texture); });
    material.dispose();
  });
  textures.forEach(texture => {
    texture.dispose();
    if (typeof ImageBitmap !== 'undefined' && texture.image instanceof ImageBitmap) texture.image.close();
  });
  skeletons.forEach(skeleton => skeleton.dispose());
}

function createScene(canvas: HTMLCanvasElement, jeans: boolean, shorts: boolean) {
  const renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.setClearColor(0, 0);
  renderer.setPixelRatio(1);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(cameraFov, 4 / 3, 0.1, 25);
  camera.position.z = cameraDistance;
  scene.add(new T.HemisphereLight('#ffffff', '#cecece', 1.15));
  const key = new T.DirectionalLight('#ffffff', 0.55);
  key.position.set(-2, 3, 4);
  scene.add(key);
  const occluder = new T.Group();
  const depth = new T.MeshBasicMaterial({ colorWrite: false, depthWrite: true });
  const torso = new T.Mesh(new T.SphereGeometry(1, 16, 12), depth);
  torso.position.y = -0.56;
  torso.scale.set(0.35, 0.53, 0.14);
  occluder.add(torso);
  const occlusionGeometry = new T.CapsuleGeometry(1, 1, 5, 12);
  const hands = Array.from({ length: 2 }, () => {
    const arm = new T.Mesh(occlusionGeometry, depth);
    arm.renderOrder = -1;
    arm.visible = false;
    scene.add(arm);
    return arm;
  });
  torso.renderOrder = -1;
  scene.add(occluder);
  let rig: Rig | undefined;
  let shortTee = false, openNeck = false, dressFit = false, tailoredSleeves = false, fittedShirt = false;
  let shortSleeves = false, hasShortCuffs = false;
  let shirtBasedDress = false;
  const shirtFit: FittedShirtUniforms = { waist: { value: 1.08 }, waistShift: { value: 0 }, collarDrop: { value: 0 },
    outline: { value: null }, outlineOn: { value: 0 }, renderSize: { value: new T.Vector2(1, 1) },
    outlineMargin: { value: new T.Vector2(.014, .014) }, dark: { value: new T.Color() }, light: { value: new T.Color() }, tint: { value: new T.Vector3(1, 1, 1) }, keyX: { value: -.28 } };
  let lastOutline = -Infinity;
  const collarPoint = new T.Vector3(), collarScale = new T.Vector3();
  const waistPoint = new T.Vector3(), waistAxis = new T.Vector3();
  let sourceMaterials = new Map<Fabric, { opacity: number; transparent: boolean; map: T.Texture | null }>();
  let artworkMap: T.CanvasTexture | undefined;
  const pantsFrontVisibility = { value: 1 };
  const release = () => {
    if (!rig) return;
    artworkMap?.dispose();
    artworkMap = undefined;
    sourceMaterials.forEach((original, material) => {
      if (material.map !== original.map) {
        material.map?.dispose();
        material.map = original.map;
      }
    });
    disposeModel(rig.model);
  };
  const setRig = (next: Rig, tile: HTMLCanvasElement | undefined, fabricSettings: FabricSettings,
    lowerNeck: boolean, tee: boolean, isDress: boolean, frockNeck = false, hasTailoredSleeves = false, artwork?: HTMLCanvasElement, procedural = false, collarColor?: string, sleeveColor?: string, ribbing?: readonly [string, string], shortsCut?: { hem: number; cuff?: boolean }, fullPhotoFront = false, photoLength?: 'dress' | 'skirt', continuousSleeveTexture = false, wrapsShirt = false, referenceChecks = false, dressDrape?: DressDrape, collarFront = false, hasShortSleeves = false, standardCollaredFit = false, clearInnerCollar = false) => {
    // The collared top uses the standard shirt's body fit. Its cuff geometry
    // and upper-arm-only drive are set separately when the rig is bound.
    hasShortCuffs = hasShortSleeves;
    shortSleeves = hasShortSleeves && !standardCollaredFit;
    fittedShirt = wrapsShirt;
    shirtFit.waist.value = 1.08;
    shirtFit.waistShift.value = 0;
    shirtFit.collarDrop.value = 0;
    lastOutline = -Infinity;
    tailoredSleeves = hasTailoredSleeves && !standardCollaredFit;
    shortTee = tee;
    openNeck = lowerNeck;
    dressFit = isDress;
    shirtBasedDress = isDress && !procedural;
    if (rig) {
      next.root.position.copy(rig.root.position);
      next.root.quaternion.copy(rig.root.quaternion);
      next.root.scale.copy(rig.root.scale);
      scene.remove(rig.root);
      release();
    }
    rig = next;
    if (artwork) {
      artworkMap = new T.CanvasTexture(artwork);
      artworkMap.colorSpace = T.SRGBColorSpace;
      artworkMap.anisotropy = 4;
    }
    sourceMaterials = new Map();
    const color = new T.Color(fabricSettings.color);
    if (referenceChecks) {
      const palette = greyShirtPalette(tile, color);
      shirtFit.dark.value.copy(palette.dark);
      shirtFit.light.value.copy(palette.light);
    }
    const collar = collarColor ? new T.Color(collarColor) : undefined;
    const sleeves = sleeveColor ? new T.Color(sleeveColor) : undefined;
    meshes(rig.model).forEach(mesh => {
      (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach(material => {
        if ((material as Fabric).isMeshStandardMaterial) {
          const fabric = material as Fabric;
          if (sourceMaterials.has(fabric)) return;
          sourceMaterials.set(fabric, { map: fabric.map, opacity: fabric.opacity, transparent: fabric.transparent });
          fabric.roughness = 0.88;
          fabric.envMapIntensity = 0.2;
          fabric.metalness = 0;
          fabric.map = tile && !referenceChecks ? fabricMap(tile, fabric.map, fabricSettings) : null;
          matchCatalogColor(fabric, Boolean(tile && !referenceChecks), color, shortsCut,
            !referenceChecks && tile && fabricSettings.grain === 'vertical' ? fabricSettings.repeat : 0, frockNeck, artworkMap, procedural, collar, jeans && artwork ? pantsFrontVisibility : undefined, sleeves, ribbing, fullPhotoFront, photoLength, continuousSleeveTexture, fittedShirt ? shirtFit : undefined, referenceChecks, dressDrape, collarFront, Boolean(mesh.geometry.getAttribute('shortSleeveLength')), clearInnerCollar);
          fabric.needsUpdate = true;
        }
      });
    });
    scene.add(rig.root);
  };
  const point = new T.Vector3(), axis = new T.Vector3(), up = new T.Vector3(0, 1, 0);
  const handRotation = new T.Quaternion();
  const poseOccluders = (rig: Rig, pose: Pose, blend: number) => {
    occluder.position.copy(rig.root.position);
    occluder.quaternion.copy(rig.root.quaternion);
    occluder.scale.copy(rig.root.scale);
    const span = rig.root.scale.x;
    hands.forEach((mesh, index) => {
      const hand = pose.hands[index];
      if (hasShortCuffs || shortTee || dressFit || tailoredSleeves || !hand?.forward) { mesh.visible = false; return; }
      const amount = mesh.visible ? blend : 1;
      mesh.visible = true;
      const z = rig.root.position.z + span * 0.49;
      point.copy(hand.a).lerp(hand.b, 0.93).multiplyScalar(1 - z / cameraDistance);
      point.z = z;
      mesh.position.lerp(point, amount);
      axis.subVectors(hand.b, hand.a);
      const length = axis.length();
      const radius = Math.min(span * 0.054, length * 0.17);
      handRotation.setFromUnitVectors(up, axis.normalize());
      mesh.quaternion.slerp(handRotation, amount);
      mesh.scale.lerp(point.set(radius, length * 0.13, radius * 0.42), amount);
    });
  };
  let tracking = false;
  return {
    setRig,
    followsRaisedArms: () => shortSleeves || dressFit || shortTee || tailoredSleeves || fittedShirt,
    hasShortSleeves: () => shortSleeves,
    fitsShirt: () => fittedShirt,
    trackShirtOutline(mask: MPMask | undefined, now: number) {
      if (!mask || now - lastOutline < 85) return;
      const { width, height } = mask;
      const pixels = mask.getAsUint8Array();
      let texture = shirtFit.outline.value;
      if (!texture || texture.image.width !== width || texture.image.height !== height) {
        texture?.dispose();
        texture = new T.DataTexture(new Uint8Array(pixels.length), width, height, T.RedFormat);
        texture.minFilter = texture.magFilter = T.LinearFilter;
        shirtFit.outline.value = texture;
      }
      (texture.image.data as Uint8Array).set(pixels);
      texture.needsUpdate = true;
      lastOutline = now;
    },
    updateShirtOutline(now: number) {
      shirtFit.outlineOn.value = now - lastOutline < 210 ? 1 : 0;
    },
    lightShirt(video: HTMLVideoElement, context: CanvasRenderingContext2D) {
      const { width, height } = context.canvas;
      context.drawImage(video, 0, 0, width, height);
      const light = greyShirtLight(context.getImageData(0, 0, width, height).data, width);
      shirtFit.tint.value.lerp(light.tint, .18);
      shirtFit.keyX.value = T.MathUtils.lerp(shirtFit.keyX.value, light.keyX, .15);
    },
    resize(width: number, height: number) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      const scale = Math.min(1, 960 / Math.max(width, height));
      renderer.setSize(Math.round(width * scale), Math.round(height * scale), false);
      renderer.getDrawingBufferSize(shirtFit.renderSize.value);
      const margin = Math.max(5, Math.min(shirtFit.renderSize.value.x, shirtFit.renderSize.value.y) * .024);
      shirtFit.outlineMargin.value.set(margin / shirtFit.renderSize.value.x, margin / shirtFit.renderSize.value.y);
    },
    draw(pose: Pose | undefined, alpha: number, blend: number) {
      if (!rig) { occluder.visible = false; hands.forEach(hand => { hand.visible = false; }); renderer.render(scene, camera); return; }
      rig.root.visible = Boolean(pose && alpha > 0);
      // The fitted shirt uses its mesh depth; a generic torso sphere can
      // punch holes through the fabric during turns or crossed-arm poses.
      occluder.visible = !jeans && !fittedShirt && !hasShortCuffs && rig.root.visible;
      if (!rig.root.visible) {
        hands.forEach(hand => { hand.visible = false; });
        tracking = false;
      }
      if (pose && alpha > 0) {
        const amount = tracking ? blend : 1;
        const sideTurn = Math.abs(axis.set(0, 0, 1).applyQuaternion(pose.rotation).x);
        const widthMultiplier = shorts ? 1.26 : jeans ? 1.08 : fittedShirt ? 1 : 1.04;
        const measuredHeight = rig.fitHeight(pose) * (shorts ? 1.10 : 1);
        const height = shortSleeves ? T.MathUtils.clamp(measuredHeight, pose.width * .90, pose.width * 1.15) : measuredHeight;
        const depthFit = shortSleeves ? pose.width : pose.width * ((shorts ? 1.24 : fittedShirt ? .98 : 1) + sideTurn * (jeans ? .20 : fittedShirt ? .045 : .12));
        const anchor = shorts ? .10 : jeans ? 0 : dressFit && !shirtBasedDress ? .035 : shortTee ? -.045 : openNeck ? -.102 : fittedShirt ? 0 : -.085;
        point.copy(pose.position).addScaledVector(shortSleeves ? axis.copy(up).applyQuaternion(pose.rotation) : up, pose.width * anchor);
        if ((shortTee || dressFit) && tracking) {
          point.sub(rig.root.position).clampLength(0, pose.width * .31).add(rig.root.position);
        }
        rig.root.position.lerp(point, amount);
      if (tracking) {
        const turn = rig.root.quaternion.angleTo(pose.rotation);
        const turnBlend = shortSleeves ? amount : Math.min(1, amount * (1 + sideTurn * .85));
        rig.root.quaternion.rotateTowards(pose.rotation, Math.min(turn * turnBlend, turnBlend * 1.15));
        const scale = rig.root.scale.x;
        const size = T.MathUtils.clamp(pose.width * widthMultiplier, scale * 0.87, scale * 1.16);
        axis.set(size, height, depthFit);
        if (!jeans) {
          axis.y = T.MathUtils.clamp(axis.y, rig.root.scale.y * .87, rig.root.scale.y * 1.15);
          axis.z = T.MathUtils.clamp(axis.z, rig.root.scale.z * .87, rig.root.scale.z * 1.15);
        }
        rig.root.scale.lerp(axis, amount);
      } else {
        rig.root.quaternion.copy(pose.rotation);
        rig.root.scale.set(pose.width * widthMultiplier, height, depthFit);
      }
        if (fittedShirt) shirtFit.waist.value = T.MathUtils.lerp(shirtFit.waist.value, pose.waistFit ?? 1.08, amount);
        rig.drive(pose, amount);
        if (jeans) {
          const facing = axis.set(0, 0, 1).applyQuaternion(rig.root.quaternion).z;
          pantsFrontVisibility.value = T.MathUtils.smoothstep(facing, .08, .58);
        }
        rig.root.updateMatrixWorld(true);
        if (fittedShirt) {
          // The clavicle line defines the fit. The chin only adds clearance;
          // it never pulls the shoulder sockets or collar upward.
          rig.model.localToWorld(collarPoint.set(0, .63, -.17));
          const scaleY = rig.model.getWorldScale(collarScale).y;
          const drop = shirtCollarDrop(pose.chin, collarPoint, pose.position, pose.width, scaleY * .75);
          const collarBlend = drop > shirtFit.collarDrop.value ? Math.min(1, amount * 2) : amount * .20;
          shirtFit.collarDrop.value = T.MathUtils.lerp(shirtFit.collarDrop.value, drop, collarBlend);
          let waistShift = 0;
          if (pose.waistTarget && pose.waistConfidence) {
            rig.model.localToWorld(waistPoint.set(0, -.76, .02));
            rig.model.localToWorld(waistAxis.set(1, -.76, .02));
            waistPoint.multiplyScalar(cameraDistance / (cameraDistance - waistPoint.z)).setZ(0);
            waistAxis.multiplyScalar(cameraDistance / (cameraDistance - waistAxis.z)).setZ(0).sub(waistPoint);
            const span = waistAxis.lengthSq();
            if (span > pose.width * pose.width * .22) {
              waistShift = T.MathUtils.clamp(pose.waistTarget.clone().sub(waistPoint).dot(waistAxis) / span, -.2, .2)
                * pose.waistConfidence;
            }
          }
          shirtFit.waistShift.value = T.MathUtils.lerp(shirtFit.waistShift.value, waistShift, amount * .5);
        }
        if (!jeans) poseOccluders(rig, pose, amount);
        sourceMaterials.forEach((original, material) => {
          material.opacity = original.opacity * alpha;
          const transparent = fittedShirt || original.transparent || alpha < 1;
          if (material.transparent !== transparent) {
            material.transparent = transparent;
            material.needsUpdate = true;
          }
        });
        tracking = true;
      }
      renderer.render(scene, camera);
    },
    dispose() {
      release();
      shirtFit.outline.value?.dispose();
      torso.geometry.dispose();
      occlusionGeometry.dispose();
      depth.dispose();
      renderer.dispose();
    },
  };
}

export interface GarmentPreview {
  modelUrl?: string | null;
  photos: string[];
  productName?: string;
  categoryName?: string;
  jeans?: boolean;
  shorts?: boolean;
  lensId?: string;
  swatch?: string;
  longCut?: 'dress' | 'skirt';
  preparedPhoto?: HTMLCanvasElement;
}

function useGarmentModel(engine: MutableRefObject<ReturnType<typeof createScene> | undefined>, ready: MutableRefObject<boolean>,
  garment?: GarmentPreview, onUnavailable?: () => void) {
  const [modelStatus, setModelStatus] = useState('');
  useEffect(() => {
    const scene = engine.current;
    if (!scene || !garment) return;
    const { photos, productName, categoryName, jeans = false, shorts = false, longCut, lensId, swatch, preparedPhoto } = garment;
    const stockTop = !jeans && !longCut;
    const modelUrl = stockTop ? undefined : garment.modelUrl;
    const abort = new AbortController();
    const active = () => !abort.signal.aborted && engine.current === scene;
    ready.current = false;
    setModelStatus(jeans ? 'Loading lower-body garment…' : 'Loading rigged shirt…');
    const load = async () => {
      const assetUrl = modelUrl || `${process.env.PUBLIC_URL || ''}/models/${jeans ? 'jeans' : 'shirt'}.glb`;
      try {
          const override = readFabricSettings(lensId);
          const style = getGarmentStyle(productName, categoryName);
          const manualFabric = override && override.pattern !== 'auto' ? override : undefined;
          const label = productName ?? '';
          const dotShirt = stockTop && /^dot shirt$/i.test(label.trim());
          const standardCollaredFit = stockTop && (!override?.neckline || override.neckline === 'shirt');
          const keepCollar = dotShirt && standardCollaredFit;
          const greyShirt = /^fainted grey shirt$/i.test(label.trim());
          const linesDressShirt = /^lines dress shirt$/i.test(label.trim());
          // Keep the Lines Dress Shirt's saved pinstripe swatch on the mesh,
          // and use its registered photo for the button and pocket detail.
          const pinstripeFront = linesDressShirt && manualFabric?.pattern === 'custom' && manualFabric.grain === 'vertical';
          const photoDetail = style === 'jacket' && /\b(?:denim|jeans)\b/i.test(label) ? true
            : /\b(?:plaid|check(?:ers?|ered)?|tartan|box shirt)\b/i.test(label) ? 'pattern' : false;
          // Automatic catalogue cutouts are clean texture sources for the same pose-tracked rig.
          const fabricPhotos = preparedPhoto ? [preparedPhoto.toDataURL('image/png')] : photos;
          const photo = fabricPhotos.length && (!modelUrl || !manualFabric)
            ? await detectFabric(fabricPhotos, abort.signal, jeans, preparedPhoto ? true : photoDetail,
                !preparedPhoto && !modelUrl && !longCut && (!manualFabric || pinstripeFront)).catch(() => undefined)
            : undefined;
          if (!active()) return;
          const canInferCollar = !modelUrl && !jeans && !longCut &&
            !/\b(?:crew[ -]?neck|round[ -]?neck|stripe[ds]?)\b/i.test(label + ' ' + (categoryName ?? ''));
          const collaredShirt = !modelUrl && !jeans && !longCut ? getCatalogCollaredShirt(photos) : undefined;
          const cutout = !modelUrl && !jeans && !manualFabric && !photo?.registeredFront
            ? preparedPhoto ?? await loadCatalogPhoto(photos, abort.signal, dotShirt && photo
              ? image => {
                const rgb = new T.Color(photo.color).getRGB(new T.Color(), T.SRGBColorSpace);
                return recoverClothSilhouette(image, [rgb.r * 255, rgb.g * 255, rgb.b * 255]);
              }
              : undefined) : undefined;
          if (!active()) return;
          const straps = longCut === 'dress' && !override?.sleeves && (
            /\b(?:spaghetti straps?|sleeveless|strappy)\b/i.test(label) || Boolean(cutout && hasDressStraps(cutout))
          );
          const dressSleeves = longCut === 'dress' && cutout && !straps ? inferDressSleeves(cutout) : undefined;
          const dressDrape = longCut === 'dress' && cutout ? measureDressDrape(cutout) : undefined;
          const photoFront = cutout && createCutoutFrontPanel(cutout, Boolean(longCut), dressSleeves === 'long', photo?.color, keepCollar);
          if (longCut && !modelUrl && !manualFabric && fabricPhotos.length && !photoFront && !photo?.sampledTile) {
            throw new Error('No usable garment texture');
          }
          const contrastCollar = canInferCollar || collaredShirt ? photo?.collarColor : undefined;
          const cutoutContext = !longCut && cutout ? cutout.getContext('2d') : undefined;
          const cutoutSleeves = cutout && cutoutContext
            ? inferShirtSleeves(cutoutContext.getImageData(0, 0, cutout.width, cutout.height).data,
                cutout.width, { left: 0, top: 0, width: cutout.width, height: cutout.height })
            : undefined;
          const standardPhotoShirt = !longCut && !override?.neckline && override?.sleeves !== 'short' && Boolean(photoFront) &&
            canUseStandardPhotoShirt(style, label + ' ' + (categoryName ?? ''), cutoutSleeves ?? photo?.sleeves);
          const cut = override?.neckline ?? (collaredShirt || greyShirt || standardPhotoShirt ? 'shirt' : photo?.cut ??
            (style === 'tee' && contrastCollar && !preparedPhoto ? 'shirt' : style));
          const extraTile = cutout && photo && !photo.sampledTile && (dotShirt || photo.front || cutoutSleeves === 'long' || dressSleeves === 'long')
            ? sampleCutoutFabric(cutout, photo.color, jeans, dotShirt) : undefined;
          const settings = {
            ...(manualFabric ?? photo ?? defaultFabric),
            color: manualFabric?.color ?? photo?.color ?? swatch ?? neutralGarmentColor,
            ...(extraTile ? { repeat: 3 } : {}),
          };
          const artwork = photoFront ?? (!modelUrl && !longCut &&
            (photo?.registeredFront ? !manualFabric || pinstripeFront : !jeans && !manualFabric && photoDetail !== 'pattern')
            ? photo?.front : undefined);
          const fabric = manualFabric
            ? manualFabric.pattern === 'solid' ? undefined : await buildFabricTile(manualFabric, abort.signal).catch(() => undefined)
            : artwork && !photo?.registeredFront && !photoFront ? undefined : photo?.sampledTile ?? extraTile;
          if (!active()) return;
          const namedHalfSleeve = stockTop && /\b(?:short|half)[ -]?sleeves?\b/i.test(label + ' ' + (categoryName ?? ''));
          const short = !modelUrl && !jeans && longCut !== 'skirt' && (
            override?.sleeves ? override.sleeves === 'short'
              : longCut === 'dress' ? !straps && (
                /\b(?:short|half)[ -]?sleeves?\b/i.test(label) ||
                (!/\b(?:long|full)[ -]?sleeves?\b/i.test(label) && dressSleeves === 'short')
              )
                : namedHalfSleeve ? true : greyShirt || standardPhotoShirt ? false : collaredShirt?.sleeves ? collaredShirt.sleeves === 'short'
                : cutoutSleeves === 'long' && !/\b(?:short|half)[ -]?sleeves?\b/i.test(label) ? false
                  : isShortSleeve(label, preparedPhoto ? cut : override?.neckline ?? style, photo?.sleeves ?? cutoutSleeves, linesDressShirt)
          );
          const shirtBasedFrock = !modelUrl && longCut === 'dress' && !straps;
          const dressNeckline = getDressNeckline(label, categoryName, override?.neckline);
          const proceduralCut = !modelUrl && !shirtBasedFrock ? longCut : undefined;
          const vest = photo?.vest && !namedHalfSleeve;
          const tailoredSleeves = !proceduralCut && Boolean(short || vest);
          let garment: T.Object3D;
          if (proceduralCut) {
            garment = createLongGarment(proceduralCut, cut === 'open neck', short, straps, dressDrape);
          } else {
            const [{ GLTFLoader }, { DRACOLoader }] = await Promise.all([
              import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/loaders/DRACOLoader.js'),
            ]);
            if (!active()) return;
            const draco = new DRACOLoader().setDecoderPath(dracoPath).setWorkerLimit(2);
            try {
              const response = await fetch(assetUrl, { signal: abort.signal });
              if (!response.ok) throw new Error('Garment download failed.');
              const bytes = await response.arrayBuffer();
              if (!active()) return;
              const base = new URL('.', response.url || new URL(assetUrl, window.location.href)).href;
              ({ scene: garment } = await new GLTFLoader().setDRACOLoader(draco).parseAsync(bytes, base));
            } finally { draco.dispose(); }
          }
            if (!active()) { disposeModel(garment); return; }
            try {
              if (shirtBasedFrock) reshapeShirtAsFrock(garment, dressNeckline, dressDrape?.hemWidth ?? .66);
              else if (stockTop && !standardCollaredFit) reshapeStandardUpperBody(garment, 'sweatshirt', short);
              if (tailoredSleeves) tailorShortSleeves(garment, vest);
              const rigidSleeves = short && !vest && !straps;
              if (standardCollaredFit && rigidSleeves) coverShortShirtShoulders(garment);
              const clearInnerCollar = standardCollaredFit && rigidSleeves && cut === 'shirt';
              scene.setRig(bindGarment(garment, jeans, longCut === 'dress', false, rigidSleeves), fabric, settings,
                shirtBasedFrock && dressNeckline === 'open neck',
                false, longCut === 'dress', shirtBasedFrock && dressNeckline === 'open neck', tailoredSleeves,
                artwork, Boolean(proceduralCut), (cut === 'shirt' || cut === 'stand collar') ? contrastCollar : undefined,
                photo?.sleeveColor, collaredShirt && cut === 'shirt' && !short ? photo?.ribbing : undefined,
                shorts && !modelUrl ? catalogShortsCuts[label.trim().toLowerCase()] ?? { hem: .24 } : undefined, Boolean(photoFront), photoFront ? longCut : undefined,
                Boolean(photoFront && fabric && !short && !longCut && !jeans), false, false, longCut === 'dress' ? dressDrape : undefined, keepCollar, rigidSleeves, standardCollaredFit, clearInnerCollar);
            }
            catch (error) { disposeModel(garment); throw error; }
            ready.current = true;
            setModelStatus(modelUrl ? '' : stockTop ? `${standardCollaredFit ? 'Collared shirt fit' : 'Live top preview'} with ${vest ? 'no sleeves' : short ? 'short sleeves' : 'full-length sleeves'}` : shirtBasedFrock ? '3D dress fit with tailored shoulders and sleeves' : longCut ? `3D ${straps ? 'strappy dress' : longCut} fit` : jeans ? `Catalog fabric on a standard ${shorts ? 'shorts' : /\b(?:jeans|denim)\b/i.test(label) ? 'jeans' : 'trouser'} fit` : `Catalog fabric on a standard ${photo?.vest ? 'vest' : cut} fit`);
      } catch {
          if (active()) {
            setModelStatus('Try On is temporarily unavailable for this item.');
            onUnavailable?.();
          }
      }
    };
    void load();
    return () => { abort.abort(); ready.current = false; };
  }, [engine, ready, garment, onUnavailable]);

  return modelStatus;
}

export default function ThreeGarmentCamera({ modelUrl, photos, productName, categoryName, onUnavailable, onGraphicsUnavailable, jeans = false, shorts = false, longCut, lensId, swatch, preparedPhoto, outfitBottom }: GarmentPreview & { onUnavailable?: () => void; onGraphicsUnavailable: () => void; outfitBottom?: GarmentPreview }) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ReturnType<typeof createScene>>();
  const ready = useRef(false);
  const [status, setStatus] = useState('Starting camera and body tracking…');
  const bottomCanvas = useRef<HTMLCanvasElement>(null);
  const bottomEngine = useRef<ReturnType<typeof createScene>>();
  const bottomReady = useRef(false);
  const hasOutfit = Boolean(outfitBottom);
  const outfitShorts = Boolean(outfitBottom?.shorts);
  const garment = useMemo(() => ({ modelUrl, photos, productName, categoryName, jeans, shorts, longCut, lensId, swatch, preparedPhoto }),
    [modelUrl, photos, productName, categoryName, jeans, shorts, longCut, lensId, swatch, preparedPhoto]);
  const [ratio, setRatio] = useState(4 / 3);
  useEffect(() => {
    const feed = video.current!;
    const surface = canvas.current!;
    const lowerSurface = bottomCanvas.current;
    let scene: ReturnType<typeof createScene>;
    let bottom: ReturnType<typeof createScene> | undefined;
    try {
      bottom = hasOutfit ? createScene(lowerSurface!, true, outfitShorts) : undefined;
      bottomEngine.current = bottom;
      scene = createScene(surface, jeans, shorts);
      engine.current = scene;
    } catch {
      bottom?.dispose();
      bottomEngine.current = undefined;
      onGraphicsUnavailable();
      return;
    }
    let disposed = false;
    let stream: MediaStream | undefined;
    let tracker: PoseLandmarker | undefined;
    let frame = 0, lastFrame = 0, lastDetection = -Infinity, lastVideo = -1, lastPose = -Infinity;
    let width = 0, height = 0;
    let pose: Pose | undefined;
    let bottomPose: Pose | undefined, lastBottomPose = -Infinity;
    let shown = true;
    let lightContext: CanvasRenderingContext2D | null | undefined;
    let lastLight = -Infinity;
    const stop = () => {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach(track => track.stop());
      feed.srcObject = null;
      tracker?.close();
      scene.dispose();
      bottom?.dispose();
      bottomEngine.current = undefined;
      engine.current = undefined;
    };
    const draw = (now: number) => {
      if (disposed || !tracker) return;
      try {
        if (feed.readyState >= 2 && feed.videoWidth && feed.videoHeight) {
          if (width !== feed.videoWidth || height !== feed.videoHeight) {
            width = feed.videoWidth;
            height = feed.videoHeight;
            scene.resize(width, height);
            bottom?.resize(width, height);
            bottomPose = undefined;
            lastBottomPose = -Infinity;
            pose = undefined;
            lastPose = -Infinity;
            setRatio(width / height);
          }
          if (feed.currentTime !== lastVideo && now - lastDetection >= 30) {
            tracker.detectForVideo(feed, now, result => {
              const points = result.landmarks[0] ?? [];
              const world = result.worldLandmarks[0] ?? [];
              const next = jeans ? measureJeansPose(points, world, width / height, shorts, now - lastPose < 900 ? pose : undefined)
                : measureGarmentPose(points, world, width / height, scene.followsRaisedArms(), scene.fitsShirt(), now - lastPose < 650 ? pose : undefined, scene.hasShortSleeves());
              if (bottom) {
                const lower = measureJeansPose(points, world, width / height, outfitShorts, now - lastBottomPose < 900 ? bottomPose : undefined);
                if (lower) { bottomPose = lower; lastBottomPose = now; }
              }
              if (next) {
                pose = next; lastPose = now;
                if (scene.fitsShirt()) {
                  try { scene.trackShirtOutline(result.segmentationMasks?.[0], now); } catch { /* Keep the 3D preview if a mask cannot be read. */ }
                }
              }
            });
            lastDetection = now;
            lastVideo = feed.currentTime;
          }
          const alpha = T.MathUtils.clamp(1 - (now - lastPose - 500) / 240, 0, 1);
          const blend = 1 - Math.pow(0.65, Math.min(80, now - lastFrame) / (1000 / 60));
          if (scene.fitsShirt() && ready.current && pose && alpha > 0 && now - lastLight > 170) {
            lastLight = now;
            if (lightContext === undefined) {
              const sample = document.createElement('canvas');
              sample.width = 24; sample.height = 16;
              lightContext = sample.getContext('2d', { willReadFrequently: true });
            }
            // Sampling is optional: a camera-rendering failure here must not stop try-on.
            if (lightContext) try { scene.lightShirt(feed, lightContext); } catch { lightContext = null; }
          }
          if (scene.fitsShirt()) scene.updateShirtOutline(now);
          scene.draw(ready.current ? pose : undefined, alpha, blend);
          const lowerAlpha = T.MathUtils.clamp(1 - (now - lastBottomPose - 500) / 240, 0, 1);
          bottom?.draw(bottomReady.current ? bottomPose : undefined, lowerAlpha, blend);
          const visible = Boolean(alpha) && (!bottom || Boolean(lowerAlpha));
          if (shown !== visible) {
            shown = visible;
            setStatus(shown ? '' : bottom ? 'Step back until your shoulders, hips, and legs are in view.' : shorts ? 'Keep your hips and knees in view.' : jeans ? 'Keep your hips, knees, and ankles in view.' : 'Keep both shoulders in view.');
          } else if (shown && lastFrame === 0) setStatus('');
          lastFrame = now;
        }
        frame = requestAnimationFrame(draw);
      } catch {
        stop();
        setStatus('Live rendering stopped. Reopen Try On to retry.');
      }
    };
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable');
        const camera = await navigator.mediaDevices.getUserMedia({
          audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
        });
        if (disposed) { camera.getTracks().forEach(track => track.stop()); return; }
        stream = camera;
        feed.srcObject = camera;
        await feed.play();
        if (disposed) return;
        const { FilesetResolver, PoseLandmarker: Tracker } = await import('@mediapipe/tasks-vision');
        const vision = await FilesetResolver.forVisionTasks(wasm);
        if (disposed) return;
        const options = { runningMode: 'VIDEO' as const, numPoses: 1 };
        const detector = await Tracker.createFromOptions(vision, {
          ...options, baseOptions: { modelAssetPath: model, delegate: 'GPU' },
        }).catch(() => disposed ? undefined : Tracker.createFromOptions(vision, {
          ...options, baseOptions: { modelAssetPath: model, delegate: 'CPU' },
        }));
        if (disposed || !detector) { detector?.close(); return; }
        tracker = detector;
        frame = requestAnimationFrame(draw);
      } catch (error) {
        if (disposed) return;
        stop();
        setStatus(error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'Allow camera access, then reopen Try On.'
          : 'Could not start camera or body tracking. Use HTTPS or localhost and reopen Try On.');
      }
    };
    const onContextLost = (event: Event) => {
      event.preventDefault();
      stop();
      onGraphicsUnavailable();
    };
    surface.addEventListener('webglcontextlost', onContextLost);
    lowerSurface?.addEventListener('webglcontextlost', onContextLost);
    void start();
    return () => {
      surface.removeEventListener('webglcontextlost', onContextLost);
      lowerSurface?.removeEventListener('webglcontextlost', onContextLost);
      stop();
    };
  }, [jeans, shorts, hasOutfit, outfitShorts, onGraphicsUnavailable]);
  const modelStatus = useGarmentModel(engine, ready, garment, onUnavailable);
  const outfitStatus = useGarmentModel(bottomEngine, bottomReady, outfitBottom);


  return (
    <div className="bg-black text-white">
      <div className="relative mx-auto overflow-hidden" style={{ aspectRatio: ratio, width: `min(100%, ${ratio * 58}dvh)` }}>
        <div className="absolute inset-0" style={{ transform: 'scaleX(-1)' }}>
          <video ref={video} muted playsInline className="absolute inset-0 block h-full w-full object-fill" />
          {hasOutfit && <canvas ref={bottomCanvas} className="absolute inset-0 h-full w-full" aria-label="Live lower-body preview" />}
          <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-label="Live 3D garment preview" />
        </div>
      </div>
      {status && <p className="px-4 text-sm" role="status">{status}</p>}
      {outfitStatus && <p className="px-4 pb-2 text-sm" role="status">{outfitStatus}</p>}
      {modelStatus && <p className="px-4 pb-2 text-sm" role="status">{modelStatus}</p>}
    </div>
  );
}
