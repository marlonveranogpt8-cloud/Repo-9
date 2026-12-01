import * as THREE from 'three';
import { BiomeVisualProfile, computeToonRampBytes } from './mapThemes.ts';

/**
 * Creates a crisp nearest-filtered toon gradient texture for anime cel shading.
 */
export function createAnimeGradientMap(bands = 4): THREE.DataTexture {
  const bytes = computeToonRampBytes(bands);
  const tex = new THREE.DataTexture(bytes, bytes.length, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Injects subtle anime Fresnel rim illumination & lifted shadow floor into a PBR
 * MeshStandardMaterial while preserving RoomEnvironment IBL, bumpMap, and vertexColors.
 */
export function applyAnimeCelRim(
  mat: THREE.MeshStandardMaterial,
  rimHex: number,
  rimStrength = 0.24
): void {
  const rimCol = new THREE.Color(rimHex);
  mat.customProgramCacheKey = () => `anime-cel-rim-${rimHex.toString(16)}-${rimStrength.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAnimeRimColor = { value: rimCol };
    shader.uniforms.uAnimeRimStrength = { value: rimStrength };

    shader.fragmentShader =
      `uniform vec3 uAnimeRimColor;\nuniform float uAnimeRimStrength;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 animeViewDir = normalize(vViewPosition);
        float animeNdotV = clamp(dot(normalize(normal), animeViewDir), 0.0, 1.0);
        float animeRim = step(0.54, 1.0 - animeNdotV) * smoothstep(0.35, 0.85, 1.0 - animeNdotV);
        gl_FragColor.rgb += uAnimeRimColor * (animeRim * uAnimeRimStrength);
        #include <dithering_fragment>
        `
      );
  };
}

export interface AnimeSkyController {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  setTime: (elapsed: number) => void;
  setStormAmount: (stormAmt: number) => void;
}

/**
 * Custom 1-draw-call GLSL Anime Sky Dome featuring:
 * - Multi-stop zenith -> mid -> horizon atmospheric gradient
 * - Stylized cel-banded sun/moon disc (or crescent moon) + soft bloom halo
 * - Scrolling layered FBM anime cumulus clouds with lit top / cool shadow underside
 * - Twinkling starfield & subtle aurora ribbons on twilight/arcane maps
 * - Storm darkening support for Marjohn's Tempest Typhoon
 */
export function createAnimeSkyDome(profile: BiomeVisualProfile): AnimeSkyController {
  const geo = new THREE.SphereGeometry(245, 32, 20);
  const sunDirVec = new THREE.Vector3(...profile.sunDir).normalize();

  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTime: { value: 0 },
      uStorm: { value: 0 },
      uZenithColor: { value: new THREE.Color(profile.skyZenithHex) },
      uMidColor: { value: new THREE.Color(profile.skyMidHex) },
      uHorizonColor: { value: new THREE.Color(profile.skyHorizonHex) },
      uGlowColor: { value: new THREE.Color(profile.skyGlowHex) },
      uSunDir: { value: sunDirVec },
      uSunColor: { value: new THREE.Color(profile.sunColorHex) },
      uSunSize: { value: profile.sunSize },
      uSunHalo: { value: profile.sunHaloStrength },
      uIsCrescent: { value: profile.isCrescentMoon ? 1.0 : 0.0 },
      uStarDensity: { value: profile.starDensity },
      uAuroraStrength: { value: profile.auroraStrength },
      uAuroraColor: { value: new THREE.Color(profile.auroraHex) },
      uCloudColor: { value: new THREE.Color(profile.cloudColorHex) },
      uCloudShadow: { value: new THREE.Color(profile.cloudShadowHex) },
      uCloudSpeed: { value: profile.cloudSpeed },
      uCloudCoverage: { value: profile.cloudCoverage },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uStorm;
      uniform vec3 uZenithColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uGlowColor;
      uniform vec3 uSunDir;
      uniform vec3 uSunColor;
      uniform float uSunSize;
      uniform float uSunHalo;
      uniform float uIsCrescent;
      uniform float uStarDensity;
      uniform float uAuroraStrength;
      uniform vec3 uAuroraColor;
      uniform vec3 uCloudColor;
      uniform vec3 uCloudShadow;
      uniform float uCloudSpeed;
      uniform float uCloudCoverage;

      varying vec3 vWorldDir;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float noise2(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = hash21(i);
        float b = hash21(i + vec2(1.0, 0.0));
        float c = hash21(i + vec2(0.0, 1.0));
        float d = hash21(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float amp = 0.5;
        for (int i = 0; i < 4; i++) {
          v += amp * noise2(p);
          p = p * 2.07 + vec2(17.1, 31.7);
          amp *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -0.15, 1.0);
        float up = clamp(h, 0.0, 1.0);

        // 1. Anime 3-stop sky gradient
        vec3 sky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, up));
        sky = mix(sky, uZenithColor, smoothstep(0.28, 0.88, up));

        // 2. Warm/neon horizon glow band concentrated toward sun azimuth
        float sunDot = max(0.0, dot(dir, normalize(uSunDir)));
        float horizonGlow = exp(-abs(h - 0.03) * 8.5) * (0.45 + 0.55 * pow(sunDot, 2.0));
        sky = mix(sky, uGlowColor, clamp(horizonGlow * 0.65, 0.0, 0.72));

        // 3. Twinkling starfield on twilight / night / arcane maps
        if (uStarDensity > 0.01 && h > 0.04) {
          vec2 starUv = vec2(atan(dir.z, dir.x) * 42.0, dir.y * 68.0);
          vec2 grid = floor(starUv);
          vec2 cell = fract(starUv) - 0.5;
          float rnd = hash21(grid);
          if (rnd > 1.0 - uStarDensity * 0.14) {
            float twinkle = 0.55 + 0.45 * sin(uTime * (2.2 + rnd * 4.0) + rnd * 25.0);
            float starDot = smoothstep(0.24, 0.02, length(cell));
            sky += vec3(0.92, 0.96, 1.0) * starDot * twinkle * smoothstep(0.06, 0.35, h);
          }
        }

        // 4. Stylized twilight/volcanic aurora ribbon
        if (uAuroraStrength > 0.01 && h > 0.06) {
          float az = atan(dir.z, dir.x);
          float ribbon = sin(az * 3.0 + uTime * 0.25 + sin(az * 5.0 - uTime * 0.18) * 1.4);
          float bandMask = exp(-pow((h - 0.32 - ribbon * 0.06) * 8.5, 2.0));
          float shimmer = 0.65 + 0.35 * noise2(vec2(az * 4.0 + uTime * 0.15, h * 9.0));
          sky += uAuroraColor * bandMask * shimmer * uAuroraStrength;
        }

        // 5. Crisp anime celestial disc (sun or crescent moon) + soft atmospheric bloom
        float angDist = acos(clamp(dot(dir, normalize(uSunDir)), -1.0, 1.0));
        float halo = exp(-angDist * (6.2 / max(0.02, uSunSize * 12.0))) * uSunHalo;
        sky += uSunColor * halo * 0.42;

        float disc = smoothstep(uSunSize + 0.008, uSunSize - 0.004, angDist);
        if (uIsCrescent > 0.5) {
          vec3 offsetDir = normalize(normalize(uSunDir) + vec3(uSunSize * 0.45, uSunSize * 0.34, 0.0));
          float cutDist = acos(clamp(dot(dir, offsetDir), -1.0, 1.0));
          float cutMask = smoothstep(uSunSize * 0.86, uSunSize * 0.94, cutDist);
          disc *= cutMask;
        }
        sky = mix(sky, uSunColor * 1.15, disc);

        // 6. Cel-shaded layered anime cumulus cloud layer
        if (h > 0.015) {
          vec2 cloudUv = dir.xz / (h + 0.19);
          vec2 animUv = cloudUv * 0.42 + vec2(uTime * uCloudSpeed, uTime * uCloudSpeed * 0.35);
          float n1 = fbm(animUv);
          float n2 = fbm(animUv * 1.85 + vec2(4.2, -1.7));
          float cloudShape = n1 * 0.68 + n2 * 0.32;
          float thresh = 1.0 - uCloudCoverage * 0.58;
          float cloudMask = smoothstep(thresh - 0.05, thresh + 0.04, cloudShape);
          // Stepped anime underside shading vs crisp lit tops
          float shadeStep = smoothstep(thresh + 0.02, thresh + 0.19, cloudShape);
          vec3 cloudCol = mix(uCloudShadow, uCloudColor, shadeStep);
          float horizonFade = smoothstep(0.015, 0.14, h) * (1.0 - smoothstep(0.75, 0.98, h));
          sky = mix(sky, cloudCol, cloudMask * horizonFade * 0.88);
        }

        // 7. Storm darkening blend for Marjohn's Tempest Typhoon
        vec3 stormCol = vec3(0.043, 0.133, 0.161);
        sky = mix(sky, stormCol, clamp(uStorm * 0.84, 0.0, 0.88));

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.frustumCulled = false;

  return {
    mesh,
    material,
    setTime: (elapsed: number) => {
      material.uniforms.uTime.value = elapsed;
    },
    setStormAmount: (stormAmt: number) => {
      material.uniforms.uStorm.value = stormAmt;
    },
  };
}

/**
 * Animated GLSL anime water material with flowing dual-layer caustics and crisp shoreline foam.
 */
export function createAnimeWaterMaterial(
  shallowHex: number,
  deepHex: number,
  foamHex = 0xf0f9ff
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    uniforms: {
      uTime: { value: 0 },
      uShallowColor: { value: new THREE.Color(shallowHex) },
      uDeepColor: { value: new THREE.Color(deepHex) },
      uFoamColor: { value: new THREE.Color(foamHex) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uFoamColor;
      varying vec2 vUv;

      void main() {
        vec2 centered = (vUv - 0.5) * 2.0;
        float edgeDist = clamp(length(centered), 0.0, 1.25);

        float w1 = sin(vUv.x * 22.0 + uTime * 2.3 + sin(vUv.y * 14.0 - uTime * 1.4));
        float w2 = cos(vUv.y * 20.0 - uTime * 1.9 + cos(vUv.x * 16.0 + uTime * 1.6));
        float caustic = (w1 + w2) * 0.5;

        // Cel-stepped deep vs shallow water body
        vec3 col = mix(uDeepColor, uShallowColor, smoothstep(-0.35, 0.35, caustic));

        // Crisp stylized anime glint highlights
        float glint = step(0.62, caustic);
        col = mix(col, uFoamColor, glint * 0.42);

        // Animated shoreline foam ring
        float foamWave = sin(uTime * 2.6 + vUv.x * 12.0 + vUv.y * 12.0) * 0.03;
        float shore = smoothstep(0.84 + foamWave, 0.96 + foamWave, edgeDist);
        col = mix(col, uFoamColor, shore * 0.85);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Animated GLSL anime magma/lava material with dark fractured basalt crust and pulsing veins.
 */
export function createAnimeLavaMaterial(
  crustHex = 0x7c2d12,
  magmaHex = 0xff4500,
  coreHex = 0xfef08a
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    uniforms: {
      uTime: { value: 0 },
      uCrustColor: { value: new THREE.Color(crustHex) },
      uMagmaColor: { value: new THREE.Color(magmaHex) },
      uCoreColor: { value: new THREE.Color(coreHex) },
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uCrustColor;
      uniform vec3 uMagmaColor;
      uniform vec3 uCoreColor;
      varying vec2 vUv;

      void main() {
        vec2 p = vUv * 6.5;
        float f1 = sin(p.x * 2.4 + uTime * 1.6 + cos(p.y * 2.1 - uTime * 1.1));
        float f2 = cos(p.y * 2.7 - uTime * 1.3 + sin(p.x * 1.9 + uTime * 1.4));
        float flow = (f1 + f2) * 0.5;

        float vein = smoothstep(-0.35, 0.2, flow);
        float hot = smoothstep(0.18, 0.62, flow + 0.18 * sin(uTime * 3.8));
        float edgeDist = max(abs(vUv.x - 0.5), abs(vUv.y - 0.5)) * 2.0;
        float rimGlow = smoothstep(0.72, 0.98, edgeDist) * 0.45;

        vec3 col = mix(uCrustColor, uMagmaColor, 0.35 + 0.65 * vein);
        col = mix(col, uCoreColor, hot);
        col += vec3(1.0, 0.42, 0.08) * rimGlow;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}
