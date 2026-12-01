import * as THREE from 'three';
import {
  ArenaActorState,
  FIGHTER_BY_ID,
  FighterId,
  MapId,
  SkinId,
  getFighterSkinMeta,
  getMapTerrainHeight,
} from '../shared/gameData.ts';
import { resolveSkinVfxPalette } from '../shared/skinVfxPalettes.ts';
import { computeContactShadowTransform, dampAngle, dampScalar } from './combatMath.ts';
import {
  DEFAULT_POSE,
  type EyeState,
  type FighterPose,
  type FighterRig,
} from './fighterBuilder.ts';
import { createVFXTextureAtlas } from './vfxAtlas.ts';

export type RobloxTsbFighterRig = FighterRig & { isTsbRoblox: true };

/**
 * Creates a classic beveled-cylinder Roblox head geometry (smoothly chamfered top & bottom edges).
 */
function createBeveledRobloxHeadGeo(radius = 0.31, height = 0.56): THREE.LatheGeometry {
  const halfH = height * 0.5;
  const bevel = 0.08;
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0, -halfH),
    new THREE.Vector2(radius - bevel, -halfH),
    new THREE.Vector2(radius - bevel * 0.32, -halfH + bevel * 0.28),
    new THREE.Vector2(radius, -halfH + bevel),
    new THREE.Vector2(radius, halfH - bevel),
    new THREE.Vector2(radius - bevel * 0.32, halfH - bevel * 0.28),
    new THREE.Vector2(radius - bevel, halfH),
    new THREE.Vector2(0, halfH),
  ];
  return new THREE.LatheGeometry(pts, 24);
}

/**
 * Generates crisp anime Roblox face decal on <canvas> with dynamic EyeState expressions.
 */
function createRobloxFaceTexture(
  id: FighterId,
  accentHex: number,
  skinTone: string
): THREE.CanvasTexture & { userData: { drawState: (s: EyeState) => boolean } } {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  const tex = new THREE.CanvasTexture(canvas) as THREE.CanvasTexture & {
    userData: { drawState: (s: EyeState) => boolean };
  };
  tex.colorSpace = THREE.SRGBColorSpace;
  const accentCss = '#' + new THREE.Color(accentHex).getHexString();
  let lastState: EyeState | null = null;

  const drawState = (state: EyeState): boolean => {
    if (lastState === state) return false;
    lastState = state;

    ctx.fillStyle = skinTone;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle cheek & nose shading
    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.fillRect(123, 134, 10, 12);

    const drawEye = (cx: number, cy: number, side: -1 | 1) => {
      if (state === 'ko') {
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx - 22, cy - 16);
        ctx.lineTo(cx + 22, cy + 16);
        ctx.moveTo(cx + 22, cy - 16);
        ctx.lineTo(cx - 22, cy + 16);
        ctx.stroke();
        return;
      }

      if (state === 'shock') {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(cx, cy, 24, 28, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(cx, cy + 2, 7, 0, Math.PI * 2);
        ctx.fill();
        return;
      }

      // Anime sclera + iris
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(cx, cy, 24, state === 'fierce' || state === 'glow' ? 19 : 23, 0, 0, Math.PI * 2);
      ctx.fill();

      const irisColor = state === 'glow' ? accentCss : id === 'khen' ? '#dc2626' : id === 'jm' ? '#f59e0b' : id === 'marjohn' ? '#0284c7' : '#1e293b';
      ctx.fillStyle = irisColor;
      ctx.beginPath();
      ctx.arc(cx, cy + 1, 13, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      ctx.arc(cx, cy + 2, 7, 0, Math.PI * 2);
      ctx.fill();

      // Gloss catchlight
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(cx - 5, cy - 5, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(cx + 5, cy + 6, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Sharp brow line
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.beginPath();
      const browSlant = state === 'fierce' || state === 'glow' ? 12 : state === 'smirk' ? 7 : 3;
      ctx.moveTo(cx - 26, cy - 22 - side * browSlant * 0.65);
      ctx.lineTo(cx + 26, cy - 22 + side * browSlant * 0.65);
      ctx.stroke();
    };

    drawEye(76, 108, -1);
    drawEye(180, 108, 1);

    // Expressive Roblox anime mouth
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (state === 'ko') {
      ctx.ellipse(128, 182, 18, 11, 0, 0, Math.PI * 2);
    } else if (state === 'shock') {
      ctx.fillStyle = '#7f1d1d';
      ctx.ellipse(128, 182, 16, 20, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (state === 'fierce' || state === 'glow') {
      // Determined grit / smirk
      ctx.moveTo(98, 182);
      ctx.quadraticCurveTo(128, 174, 158, 182);
    } else if (state === 'smirk' || state === 'laugh') {
      ctx.moveTo(100, 178);
      ctx.quadraticCurveTo(132, 198, 160, 173);
    } else {
      ctx.moveTo(104, 180);
      ctx.quadraticCurveTo(128, 188, 152, 180);
    }
    ctx.stroke();

    // Fighter-specific face scar / detail
    if (id === 'khen') {
      ctx.strokeStyle = '#991b1b';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(186, 76);
      ctx.lineTo(176, 134);
      ctx.stroke();
    }

    tex.needsUpdate = true;
    return true;
  };

  drawState('fierce');
  tex.userData = { drawState };
  return tex;
}

function updateRobloxOverheadBar(rig: FighterRig, actor: ArenaActorState): void {
  if (actor.isKO) {
    rig.overheadSprite.visible = false;
    return;
  }
  rig.overheadSprite.visible = true;
  const dummyHits = actor.isDummy ? actor.tsbDummyComboHits ?? 0 : 0;
  const dummyDmg = actor.isDummy ? actor.tsbDummyComboDmg ?? 0 : 0;
  const key = `${actor.name}|${Math.round(actor.hp)}|${actor.shieldActive ? 1 : 0}|${actor.tsbGuardBreakTimer ? 1 : 0}|${actor.tsbRagdollTimer ? 1 : 0}|${rig.isLocalPlayer ? 1 : 0}|${dummyHits}|${dummyDmg}`;
  if (rig.lastBarKey === key) return;
  rig.lastBarKey = key;

  const ctx = rig.overheadCtx;
  ctx.save();
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  ctx.clearRect(0, 0, 180, 48);

  ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
  ctx.fillRect(8, 4, 164, actor.isDummy ? 38 : 28);
  ctx.strokeStyle = (actor.tsbGuardBreakTimer ?? 0) > 0
    ? '#f59e0b'
    : actor.shieldActive
    ? '#38bdf8'
    : rig.isLocalPlayer
    ? '#ef4444'
    : 'rgba(148, 163, 184, 0.55)';
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 4, 164, actor.isDummy ? 38 : 28);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 10px sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(actor.name.slice(0, 13), 14, 16);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#cbd5e1';
  ctx.fillText(`${Math.ceil(actor.hp)}%`, 166, 16);

  const hpPct = Math.max(0, Math.min(1, actor.hp / Math.max(1, actor.maxHp)));
  ctx.fillStyle = '#334155';
  ctx.fillRect(14, 20, 152, 7);
  ctx.fillStyle = hpPct > 0.45 ? '#ef4444' : '#dc2626';
  ctx.fillRect(14, 20, Math.round(152 * hpPct), 7);

  if (actor.isDummy) {
    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#38bdf8';
    ctx.fillText(`${dummyHits} HITS`, 14, 38);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fbbf24';
    ctx.fillText(`${dummyDmg.toFixed(0)} DMG`, 166, 38);
  }
  ctx.restore();
  rig.overheadTex.needsUpdate = true;
}

export function createRobloxTsbFighter(
  id: FighterId,
  isLocalPlayer: boolean,
  skinId: SkinId = 'classic'
): RobloxTsbFighterRig {
  const skinMeta = getFighterSkinMeta(id, skinId);
  const vfxPal = resolveSkinVfxPalette(id, skinId);
  const fxAtlas = createVFXTextureAtlas();

  const root = new THREE.Group();
  const leanPivot = new THREE.Group();
  const squashGroup = new THREE.Group();
  root.add(leanPivot);
  leanPivot.add(squashGroup);

  const bodyMaterials: THREE.Material[] = [];
  const standardMaterials: Array<{
    mat: THREE.MeshStandardMaterial;
    baseEmissive: number;
    baseIntensity: number;
  }> = [];

  const regStd = (
    color: number,
    roughness = 0.56,
    metalness = 0.14,
    emissive = 0x000000,
    emissiveIntensity = 0
  ): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness,
      metalness,
      emissive,
      emissiveIntensity,
    });
    bodyMaterials.push(mat);
    standardMaterials.push({ mat, baseEmissive: emissive, baseIntensity: emissiveIntensity });
    return mat;
  };

  // Distinct Roblox skin tones & outfit palettes per fighter
  const skinToneHex =
    id === 'khen' ? 0xf1d2b6 : id === 'damen' ? 0xeab892 : id === 'marjohn' ? 0xf5cfa8 : 0xf6d4b1;
  const skinToneCss = '#' + new THREE.Color(skinToneHex).getHexString();
  const skinMat = regStd(skinToneHex, 0.62, 0.04);

  const outfitHex =
    id === 'prime'
      ? skinId === 'special'
        ? 0xf59e0b
        : 0xfacc15
      : id === 'jm'
      ? skinId === 'special'
        ? 0x1e293b
        : 0xf8fafc
      : id === 'khen'
      ? 0x1e1b4b
      : id === 'marjohn'
      ? 0x0f766e
      : 0x78350f;
  const pantsHex =
    id === 'prime'
      ? 0x2563eb
      : id === 'jm'
      ? 0x0f172a
      : id === 'khen'
      ? 0x090d16
      : id === 'marjohn'
      ? 0x1e293b
      : 0x292524;
  const trimHex = vfxPal.primaryHex;

  const torsoMat = regStd(outfitHex, 0.52, 0.15);
  const pantsMat = regStd(pantsHex, 0.62, 0.08);
  const trimMat = regStd(trimHex, 0.36, 0.25, trimHex, 0.16);
  const gloveMat = regStd(
    id === 'prime' ? 0xdc2626 : id === 'jm' ? 0x111827 : id === 'damen' ? 0x92400e : trimHex,
    0.48,
    0.16
  );
  const darkMat = regStd(0x111827, 0.55, 0.2);

  // Hips positioned cleanly so legs reach y=0
  const hips = new THREE.Group();
  hips.position.y = 1.05;
  squashGroup.add(hips);

  // Blocky R6/R15 Torso (centered above hips)
  const torso = new THREE.Group();
  hips.add(torso);

  const torsoBox = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.06, 0.50), torsoMat);
  torsoBox.position.y = 0.54;
  torsoBox.castShadow = true;
  torsoBox.receiveShadow = true;
  torso.add(torsoBox);

  // Crisp Roblox chest/collar belt trim
  const beltMesh = new THREE.Mesh(new THREE.BoxGeometry(1.00, 0.14, 0.54), darkMat);
  beltMesh.position.y = 0.08;
  torso.add(beltMesh);
  const chestTrim = new THREE.Mesh(new THREE.BoxGeometry(0.99, 0.12, 0.53), trimMat);
  chestTrim.position.y = 0.88;
  torso.add(chestTrim);

  // Classic Beveled Cylinder Roblox Head + Face Decal Plane
  const head = new THREE.Group();
  head.position.set(0, 1.12, 0);
  torso.add(head);

  const headGeo = createBeveledRobloxHeadGeo(0.31, 0.56);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.position.y = 0.29;
  headMesh.castShadow = true;
  head.add(headMesh);

  const eyeTex = createRobloxFaceTexture(id, trimHex, skinToneCss);
  const faceMat = new THREE.MeshBasicMaterial({ map: eyeTex, transparent: false });
  bodyMaterials.push(faceMat);
  const facePlane = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), faceMat);
  facePlane.position.set(0, 0.28, 0.305);
  head.add(facePlane);

  // Articulated R15 Blocky Arms (Upper Arm -> Elbow -> Forearm + Glove)
  const makeBlockyArm = (side: -1 | 1) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.72, 0.96, 0);
    torso.add(shoulder);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.52, 0.44), id === 'prime' ? torsoMat : torsoMat);
    upper.position.y = -0.22;
    upper.castShadow = true;
    shoulder.add(upper);

    const elbow = new THREE.Group();
    elbow.position.y = -0.46;
    shoulder.add(elbow);

    const lower = new THREE.Mesh(
      new THREE.BoxGeometry(0.40, 0.52, 0.42),
      id === 'prime' ? gloveMat : id === 'jm' ? skinMat : torsoMat
    );
    lower.position.y = -0.24;
    lower.castShadow = true;
    elbow.add(lower);

    const hand = new THREE.Mesh(new THREE.BoxGeometry(0.41, 0.22, 0.43), gloveMat);
    hand.position.y = -0.44;
    elbow.add(hand);

    return { shoulder, elbow };
  };

  const { shoulder: armL, elbow: elbowL } = makeBlockyArm(-1);
  const { shoulder: armR, elbow: elbowR } = makeBlockyArm(1);

  // Articulated R15 Blocky Legs (Thigh -> Knee -> Shin/Boot)
  const makeBlockyLeg = (side: -1 | 1) => {
    const hipJoint = new THREE.Group();
    hipJoint.position.set(side * 0.25, 0.0, 0);
    hips.add(hipJoint);

    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.52, 0.46), pantsMat);
    upper.position.y = -0.25;
    upper.castShadow = true;
    hipJoint.add(upper);

    const knee = new THREE.Group();
    knee.position.y = -0.50;
    hipJoint.add(knee);

    const lower = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.54, 0.46), pantsMat);
    lower.position.y = -0.26;
    lower.castShadow = true;
    knee.add(lower);

    const boot = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.50), darkMat);
    boot.position.set(0, -0.46, 0.02);
    knee.add(boot);

    return { hipJoint, knee };
  };

  const { hipJoint: legL, knee: kneeL } = makeBlockyLeg(-1);
  const { hipJoint: legR, knee: kneeR } = makeBlockyLeg(1);

  // Character-Specific Hair, Hats, Scarves, Badges & Accessories
  let cowboyHat: THREE.Group | null = null;
  let glassesGlint: THREE.Group | null = null;
  let crownHalo: THREE.Group | null = null;
  let idBadge: THREE.Mesh | null = null;
  let coatTail: THREE.Mesh | null = null;
  const hairTufts: THREE.Mesh[] = [];
  const sashRibbons: THREE.Mesh[] = [];

  if (id === 'prime') {
    // Bold crimson cape + hero zipper trim
    const cape = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.05, 0.07), regStd(0xdc2626, 0.65, 0.08));
    cape.position.set(0, 0.42, -0.30);
    cape.rotation.x = 0.14;
    torso.add(cape);
    coatTail = cape;
  } else if (id === 'jm') {
    // Spiky anime hair crown + trailing golden sash ribbons
    const hairMat = regStd(skinId === 'special' ? 0xfacc15 : 0x111827, 0.45, 0.2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.34, 6), hairMat);
      spike.position.set(Math.sin(a) * 0.22, 0.57, Math.cos(a) * 0.22 - 0.04);
      spike.rotation.set(-0.35 + Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35);
      spike.userData = { baseRx: spike.rotation.x, baseRz: spike.rotation.z, idx: i };
      head.add(spike);
      hairTufts.push(spike);
    }
    for (let s = -1; s <= 1; s += 2) {
      const rib = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.65, 0.05), trimMat);
      rib.position.set(s * 0.24, -0.18, -0.26);
      torso.add(rib);
      sashRibbons.push(rib);
    }
  } else if (id === 'khen') {
    // Crimson ninja scarf + swept void hair + twin forearm daggers
    const scarf = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.38, 0.22, 12), regStd(0xb91c1c, 0.55, 0.1));
    scarf.position.set(0, 1.04, 0);
    torso.add(scarf);
    const hairMat = regStd(0x0f172a, 0.42, 0.24);
    for (let i = 0; i < 5; i++) {
      const spike = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.36, 5), hairMat);
      spike.position.set((i - 2) * 0.11, 0.56, -0.16);
      spike.rotation.set(-0.75, 0, (i - 2) * 0.14);
      spike.userData = { baseRx: spike.rotation.x, baseRz: spike.rotation.z, idx: i };
      head.add(spike);
      hairTufts.push(spike);
    }
    const bladeMat = regStd(0xcbd5e1, 0.22, 0.85, trimHex, 0.35);
    const bladeL = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.58, 4), bladeMat);
    bladeL.rotation.x = Math.PI * 0.5;
    bladeL.position.set(0, -0.45, 0.32);
    elbowL.add(bladeL);
    const bladeR = bladeL.clone();
    elbowR.add(bladeR);
  } else if (id === 'marjohn') {
    // Ronin bamboo hat brim + wind katana sheath + cyan sash
    const hatGroup = new THREE.Group();
    const hatCone = new THREE.Mesh(new THREE.ConeGeometry(0.62, 0.24, 16), regStd(0xd97706, 0.72, 0.08));
    hatCone.position.y = 0.62;
    hatGroup.add(hatCone);
    head.add(hatGroup);
    cowboyHat = hatGroup;

    const sheath = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.18, 8), darkMat);
    sheath.rotation.set(0.45, 0, 0.88);
    sheath.position.set(-0.35, 0.22, -0.22);
    torso.add(sheath);
  } else if (id === 'damen') {
    // Golden Outlaw Cowboy Hat + Shades + Sheriff Badge
    const hatGroup = new THREE.Group();
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.58, 0.05, 18), regStd(0x78350f, 0.65, 0.1));
    brim.position.y = 0.54;
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.33, 0.26, 16), regStd(0x92400e, 0.65, 0.1));
    crown.position.y = 0.67;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.335, 0.335, 0.06, 16), trimMat);
    band.position.y = 0.57;
    hatGroup.add(brim, crown, band);
    head.add(hatGroup);
    cowboyHat = hatGroup;

    const visor = new THREE.Group();
    const lensMat = regStd(0x090d16, 0.15, 0.85, 0xfbbf24, 0.35);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.11, 0.06), lensMat);
    glass.position.set(0, 0.31, 0.31);
    visor.add(glass);
    head.add(visor);
    glassesGlint = visor;

    const badge = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.04, 6), trimMat);
    badge.rotation.x = Math.PI * 0.5;
    badge.position.set(0.24, 0.72, 0.26);
    torso.add(badge);
    idBadge = badge;
  }

  // Aura ring + contact shadow + overhead bar
  const auraMat = new THREE.MeshBasicMaterial({
    color: trimHex,
    transparent: true,
    opacity: 0.42,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const auraRing = new THREE.Mesh(new THREE.RingGeometry(0.68, 0.94, 32), auraMat);
  auraRing.rotation.x = -Math.PI / 2;
  auraRing.position.y = 0.04;
  root.add(auraRing);

  let heroInnerRing: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null = null;
  if (isLocalPlayer) {
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    heroInnerRing = new THREE.Mesh(new THREE.RingGeometry(0.52, 0.64, 32), innerMat);
    heroInnerRing.rotation.x = -Math.PI / 2;
    heroInnerRing.position.y = 0.045;
    root.add(heroInnerRing);
  }

  // Hex/Spherical Block Barrier Shell (0.22 opacity baseline)
  const shieldMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    wireframe: true,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const goldenShield = new THREE.Mesh(new THREE.IcosahedronGeometry(1.42, 1), shieldMat);
  goldenShield.position.y = 1.45;
  goldenShield.visible = false;
  root.add(goldenShield);

  const shadowMat = new THREE.MeshBasicMaterial({
    color: 0x020617,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const contactShadow = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), shadowMat);
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.y = 0.025;
  root.add(contactShadow);

  const overheadCanvas = document.createElement('canvas');
  overheadCanvas.width = 360;
  overheadCanvas.height = 96;
  const overheadCtx = overheadCanvas.getContext('2d')!;
  const overheadTex = new THREE.CanvasTexture(overheadCanvas);
  overheadTex.colorSpace = THREE.SRGBColorSpace;
  const overheadMat = new THREE.SpriteMaterial({ map: overheadTex, transparent: true, depthTest: false });
  const overheadSprite = new THREE.Sprite(overheadMat);
  overheadSprite.scale.set(2.35, 0.62, 1);
  overheadSprite.position.y = 3.22;
  root.add(overheadSprite);

  const dummyBillboardCanvas = document.createElement('canvas');
  dummyBillboardCanvas.width = 16;
  dummyBillboardCanvas.height = 16;
  const dummyBillboardCtx = dummyBillboardCanvas.getContext('2d')!;
  const dummyBillboardTex = new THREE.CanvasTexture(dummyBillboardCanvas);
  const dummyBillboardSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: dummyBillboardTex, transparent: true }));
  dummyBillboardSprite.visible = false;
  root.add(dummyBillboardSprite);

  const silencedRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.65, 0.04, 8, 24),
    new THREE.MeshBasicMaterial({ color: 0xa855f7, transparent: true, opacity: 0.85 })
  );
  silencedRing.rotation.x = Math.PI / 2;
  silencedRing.position.y = 2.4;
  silencedRing.visible = false;
  root.add(silencedRing);

  const snareMarkRing = new THREE.Mesh(
    new THREE.RingGeometry(0.85, 1.05, 24),
    new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
  );
  snareMarkRing.rotation.x = -Math.PI / 2;
  snareMarkRing.position.y = 0.06;
  snareMarkRing.visible = false;
  root.add(snareMarkRing);

  // Suppress unused meta lint cleanly
  void skinMeta;

  return {
    isTsbRoblox: true,
    id,
    skinId,
    isLocalPlayer,
    root,
    leanPivot,
    squashGroup,
    hips,
    torso,
    head,
    armL,
    elbowL,
    armR,
    elbowR,
    legL,
    kneeL,
    legR,
    kneeR,
    eyeTex,
    auraRing,
    heroInnerRing,
    outlineMaterial: null,
    cowboyHat,
    glassesGlint,
    crownHalo,
    wingL: null,
    wingR: null,
    extraArmL: null,
    extraArmR: null,
    extraElbowL: null,
    extraElbowR: null,
    rainCloud: null,
    revolverHalo: null,
    roninWindRing: null,
    companionGroup: null,
    companionArmL: null,
    companionArmR: null,
    companionTail: null,
    teardrops: null,
    goldenShield,
    shieldShards: null,
    dissolveCloud: null,
    bodyMaterials,
    standardMaterials,
    hairTufts: hairTufts.length ? hairTufts : null,
    hitFlashTimer: 0,
    lastBodyOpacity: 1,
    lastPoseTime: 0,
    staffGroup: null,
    sashRibbons: sashRibbons.length ? sashRibbons : null,
    coatTail,
    idBadge,
    tailwindRibbons: null,
    tailwindExtraRibbons: null,
    magmaVeins: null,
    frenzyFlameShell: null,
    deadeyeRing: null,
    voidWisps: null,
    jmHandGlows: null,
    contactShadow,
    overheadSprite,
    overheadCanvas,
    overheadCtx,
    overheadTex,
    dummyBillboardSprite,
    dummyBillboardCanvas,
    dummyBillboardCtx,
    dummyBillboardTex,
    lastDummyBoardKey: '',
    lastBarKey: '',
    smoothedPose: null,
    walkPhase: 0,
    landingSquash: 0,
    lastSpeed: 0,
    awakenedParts: [],
    awakenedOrbiters: [],
    silencedRing,
    snareMarkRing,
    transformFlashTime: 0,
    fxAtlas,
    teacupGroup: new THREE.Group(),
    broomGroup: new THREE.Group(),
  };
}

/**
 * Dedicated TSB Roblox R6/R15 animator supporting weighted M1 punches, crossed-arm Block,
 * Side Dash lean, 2-stage 360° Back Roll, Cartwheel Front Dash, and articulated Ragdoll physics.
 */
export function poseRobloxTsbFighter(
  rig: RobloxTsbFighterRig,
  actor: ArenaActorState,
  mapId: MapId | null,
  time: number
): void {
  const dt = rig.lastPoseTime > 0 ? Math.min(0.05, Math.max(0.001, time - rig.lastPoseTime)) : 0.016;
  rig.lastPoseTime = time;
  rig.fxAtlas.updateScrolling(dt);

  const pose: FighterPose = {
    ...DEFAULT_POSE,
    x: actor.x,
    y: actor.y,
    z: actor.z,
    rotY: actor.rotY,
    armLAngle: [...DEFAULT_POSE.armLAngle] as [number, number, number],
    armRAngle: [...DEFAULT_POSE.armRAngle] as [number, number, number],
    legLAngle: [...DEFAULT_POSE.legLAngle] as [number, number, number],
    legRAngle: [...DEFAULT_POSE.legRAngle] as [number, number, number],
  };

  const horizSpeed = Math.hypot(actor.vx, actor.vz);
  const progress =
    actor.actionDuration > 0.01 ? 1 - Math.max(0, Math.min(1, actor.actionTimer / actor.actionDuration)) : 0;

  if (actor.isKO) {
    pose.hipY = -0.82;
    pose.leanX = Math.PI * 0.46;
    pose.armLAngle = [-0.4, 0, -0.9];
    pose.armRAngle = [-0.2, 0, 0.85];
    pose.legLAngle = [0.2, 0, -0.25];
    pose.legRAngle = [-0.2, 0, 0.25];
    pose.eyeState = 'ko';
    pose.bodyOpacity = 0.55;
  } else if ((actor.tsbRagdollTimer ?? 0) > 0 || actor.actionState === 'ragdoll' || actor.actionState === 'roll' || actor.actionState === 'wall_slam') {
    // Articulated limb ragdoll tumble!
    const spin = time * (actor.actionState === 'roll' ? 14 : 7.5);
    pose.hipY = -0.45 + Math.abs(Math.sin(spin * 0.5)) * 0.25;
    pose.leanX = Math.PI * 0.42 + Math.sin(spin) * 0.45;
    pose.leanZ = Math.cos(spin * 0.8) * 0.55;
    pose.torsoYaw = Math.sin(spin * 1.1) * 0.5;
    pose.armLAngle = [-1.4 + Math.sin(spin * 1.4) * 0.9, 0.4, -0.9];
    pose.elbowL = -0.8;
    pose.armRAngle = [-1.1 - Math.cos(spin * 1.4) * 0.9, -0.4, 0.9];
    pose.elbowR = -0.8;
    pose.legLAngle = [Math.sin(spin * 1.2) * 0.85, 0, -0.3];
    pose.legRAngle = [-Math.sin(spin * 1.2) * 0.85, 0, 0.3];
    pose.eyeState = 'shock';
  } else if ((actor.tsbHitstunTimer ?? 0) > 0 || (actor.tsbGuardBreakTimer ?? 0) > 0 || actor.actionState === 'stagger' || actor.actionState === 'whiff') {
    const flinch = Math.sin(progress * Math.PI);
    pose.torsoPitch = -0.34 * flinch - 0.12;
    pose.headPitch = -0.28;
    pose.armLAngle = [-0.2, 0.2, -0.75];
    pose.armRAngle = [-0.2, -0.2, 0.75];
    pose.eyeState = 'shock';
  } else if (actor.actionState === 'guard' || actor.shieldActive) {
    // Crossed-Arm Roblox Block Guard
    pose.hipY = -0.14;
    pose.torsoPitch = 0.14;
    pose.armLAngle = [-1.32, 0.78, -0.18];
    pose.elbowL = -1.65;
    pose.armRAngle = [-1.38, -0.78, 0.18];
    pose.elbowR = -1.65;
    pose.legLAngle = [-0.25, 0, -0.14];
    pose.kneeL = 0.44;
    pose.legRAngle = [0.28, 0, 0.14];
    pose.kneeR = 0.36;
    pose.eyeState = 'fierce';
  } else if (actor.actionState === 'dash') {
    const sub = actor.tsbDashSubType;
    if (sub === 'back_cartwheel' || sub === 'back_roll') {
      // Backward Cartwheel ONLY (S+Q): smooth 2-stage backward acrobatic cartwheel
      const spin = progress * Math.PI * 4.0;
      pose.hipY = 0.12 + Math.abs(Math.sin(spin * 0.5)) * 0.42;
      pose.leanZ = spin;
      pose.leanX = -0.28;
      pose.armLAngle = [-2.55, 0, -0.52];
      pose.elbowL = -0.15;
      pose.armRAngle = [-2.55, 0, 0.52];
      pose.elbowR = -0.15;
      pose.legLAngle = [0.22, 0, -0.56];
      pose.kneeL = 0.16;
      pose.legRAngle = [-0.22, 0, 0.56];
      pose.kneeR = 0.16;
    } else if (sub === 'front_superman' || sub === 'front_cartwheel_punch') {
      // 0.50s Superman Flying Front Dash -> End-of-Dodge Impact Strike
      const strikeSnap = progress > 0.85 ? (progress - 0.85) / 0.15 : 0;
      pose.hipY = 0.28 + Math.sin(progress * Math.PI) * 0.14;
      pose.leanX = Math.PI * 0.43 - strikeSnap * 0.22;
      pose.leanZ = 0;
      pose.headPitch = -0.58 + strikeSnap * 0.2;
      pose.torsoYaw = -0.12 - strikeSnap * 0.35;
      pose.armRAngle = [-Math.PI * 0.96, 0, 0.08];
      pose.elbowR = -0.06;
      pose.armLAngle = strikeSnap > 0 ? [-0.9 - strikeSnap * 0.65, 0.15, -0.18] : [0.42, 0.18, -0.22];
      pose.elbowL = -0.25;
      pose.legLAngle = [0.24, 0, -0.06];
      pose.kneeL = 0.14;
      pose.legRAngle = [0.16, 0, 0.06];
      pose.kneeR = 0.10;
    } else if (sub === 'front_pure_cartwheel' || sub === 'cartwheel_evade') {
      const spin = progress * Math.PI * 2.0;
      pose.hipY = 0.1 + Math.abs(Math.sin(spin * 0.5)) * 0.42;
      pose.leanZ = spin;
      pose.leanX = 0.22;
      pose.armLAngle = [-2.55, 0, -0.48];
      pose.armRAngle = [-2.55, 0, 0.48];
      pose.legLAngle = [0.22, 0, -0.55];
      pose.legRAngle = [-0.22, 0, 0.55];
    } else {
      // Side Dash Lean (side_left / side_right)
      const sign = sub === 'side_left' ? 1 : -1;
      pose.leanZ = sign * 0.50;
      pose.torsoPitch = 0.22;
      pose.armLAngle = [0.35, 0.2, -0.48];
      pose.armRAngle = [0.35, -0.2, 0.48];
      pose.legLAngle = [-0.35, 0, -0.25];
      pose.legRAngle = [0.35, 0, 0.25];
    }
    pose.eyeState = 'fierce';
  } else if (actor.actionState === 'attack' || actor.actionState === 'uppercut_launch' || actor.actionState === 'downslam') {
    // Weighted 4-hit TSB M1 animation (Windup coil -> Snap Punch -> Follow-through)
    const step = actor.comboStep || 1;
    const isRight = step === 2 || step === 4;
    const strikePeak = progress < 0.30 ? progress / 0.30 * -0.5 : progress < 0.58 ? 1.0 : Math.max(0.25, 1 - (progress - 0.58) / 0.42);
    pose.hipY = -0.14;
    pose.torsoPitch = 0.26 * Math.max(0, strikePeak);
    pose.torsoYaw = (isRight ? -1 : 1) * 0.58 * strikePeak;
    if (actor.actionState === 'uppercut_launch') {
      pose.armRAngle = [-2.45 * Math.max(0.2, strikePeak), -0.15, 0.22];
      pose.elbowR = -0.35;
      pose.torsoPitch = -0.16;
    } else if (actor.actionState === 'downslam') {
      pose.armLAngle = [-1.95 * Math.max(0.2, strikePeak), 0.2, -0.18];
      pose.armRAngle = [-1.95 * Math.max(0.2, strikePeak), -0.2, 0.18];
      pose.torsoPitch = 0.42;
    } else if (isRight) {
      pose.armRAngle = [-1.62 * Math.max(0.2, strikePeak), -0.14, 0.16];
      pose.elbowR = -0.12;
      pose.armLAngle = [-0.55, 0.35, -0.35];
      pose.elbowL = -1.25;
    } else {
      pose.armLAngle = [-1.62 * Math.max(0.2, strikePeak), 0.14, -0.16];
      pose.elbowL = -0.12;
      pose.armRAngle = [-0.55, -0.35, 0.35];
      pose.elbowR = -1.25;
    }
    pose.eyeState = step === 4 ? 'glow' : 'fierce';
  } else if (actor.actionState === 'skill' || actor.actionState === 'counter_stance') {
    const slot = actor.abilitySlot ?? 2;
    if (actor.actionState === 'counter_stance') {
      pose.hipY = -0.16;
      pose.armLAngle = [-0.9, 0.65, -0.35];
      pose.elbowL = -1.45;
      pose.armRAngle = [-1.45, -0.35, 0.35];
      pose.elbowR = -0.45;
      pose.eyeState = 'glow';
    } else {
      const surge = Math.sin(progress * Math.PI);
      pose.torsoPitch = 0.28 * surge;
      pose.torsoYaw = (slot % 2 === 0 ? -0.5 : 0.5) * surge;
      pose.armRAngle = [-1.7 * surge - 0.3, -0.2, 0.35];
      pose.armLAngle = [-1.1 * surge - 0.3, 0.2, -0.35];
      pose.eyeState = 'glow';
    }
  } else if (!actor.grounded) {
    pose.hipY = -0.05;
    pose.torsoPitch = 0.12;
    pose.armLAngle = [-0.85, 0.15, -0.55];
    pose.armRAngle = [-0.85, -0.15, 0.55];
    pose.legLAngle = [-0.62, 0, -0.12];
    pose.kneeL = 0.95;
    pose.legRAngle = [0.22, 0, 0.12];
    pose.kneeR = 0.35;
  } else if (horizSpeed > 0.6) {
    // Crisp, grounded Roblox run/sprint cycle (zero mushy ice lean)
    rig.walkPhase += dt * Math.min(16, Math.max(7, horizSpeed * 1.15));
    const s = Math.sin(rig.walkPhase);
    const c = Math.cos(rig.walkPhase);
    pose.hipY = Math.abs(c) * 0.08 - 0.04;
    pose.torsoPitch = 0.16;
    pose.torsoYaw = s * 0.14;
    pose.armLAngle = [s * 0.92, 0, -0.18];
    pose.elbowL = -0.55 - Math.max(0, -s) * 0.35;
    pose.armRAngle = [-s * 0.92, 0, 0.18];
    pose.elbowR = -0.55 - Math.max(0, s) * 0.35;
    pose.legLAngle = [-s * 0.95, 0, -0.06];
    pose.kneeL = Math.max(0.06, s * 0.72 + 0.18);
    pose.legRAngle = [s * 0.95, 0, 0.06];
    pose.kneeR = Math.max(0.06, -s * 0.72 + 0.18);
  } else {
    // Crisp Martial Idle Breathing
    const b = Math.sin(time * 3.2);
    pose.hipY = -0.05 + b * 0.02;
    pose.torsoPitch = 0.08;
    pose.armLAngle = [-0.55 + b * 0.04, 0.25, -0.22];
    pose.elbowL = -1.05;
    pose.armRAngle = [-0.42 - b * 0.04, -0.22, 0.25];
    pose.elbowR = -0.95;
    pose.legLAngle = [-0.14, 0, -0.08];
    pose.kneeL = 0.22;
    pose.legRAngle = [0.16, 0, 0.08];
    pose.kneeR = 0.18;
  }

  // Smooth interpolation
  if (!rig.smoothedPose) {
    rig.smoothedPose = {
      ...pose,
      armLAngle: [...pose.armLAngle],
      armRAngle: [...pose.armRAngle],
      legLAngle: [...pose.legLAngle],
      legRAngle: [...pose.legRAngle],
    };
  }
  const sp = rig.smoothedPose;
  const snapRoll = actor.actionState === 'dash' || (actor.tsbRagdollTimer ?? 0) > 0;
  const lambda = snapRoll ? 44 : 28;
  sp.x = dampScalar(sp.x, pose.x, 38, dt);
  sp.y = dampScalar(sp.y, pose.y, 38, dt);
  sp.z = dampScalar(sp.z, pose.z, 38, dt);
  sp.rotY = dampAngle(sp.rotY, pose.rotY, 28, dt);
  sp.leanX = snapRoll ? pose.leanX : dampScalar(sp.leanX, pose.leanX, lambda, dt);
  sp.leanZ = snapRoll ? pose.leanZ : dampScalar(sp.leanZ, pose.leanZ, lambda, dt);
  sp.hipY = dampScalar(sp.hipY, pose.hipY, lambda, dt);
  sp.torsoPitch = dampScalar(sp.torsoPitch, pose.torsoPitch, lambda, dt);
  sp.torsoYaw = dampScalar(sp.torsoYaw, pose.torsoYaw, lambda, dt);
  sp.torsoRoll = dampScalar(sp.torsoRoll, pose.torsoRoll, lambda, dt);
  sp.headPitch = dampScalar(sp.headPitch, pose.headPitch, lambda, dt);
  sp.headYaw = dampScalar(sp.headYaw, pose.headYaw, lambda, dt);
  for (let i = 0; i < 3; i++) {
    sp.armLAngle[i] = dampScalar(sp.armLAngle[i], pose.armLAngle[i], lambda, dt);
    sp.armRAngle[i] = dampScalar(sp.armRAngle[i], pose.armRAngle[i], lambda, dt);
    sp.legLAngle[i] = dampScalar(sp.legLAngle[i], pose.legLAngle[i], lambda, dt);
    sp.legRAngle[i] = dampScalar(sp.legRAngle[i], pose.legRAngle[i], lambda, dt);
  }
  sp.elbowL = dampScalar(sp.elbowL, pose.elbowL, lambda, dt);
  sp.elbowR = dampScalar(sp.elbowR, pose.elbowR, lambda, dt);
  sp.kneeL = dampScalar(sp.kneeL, pose.kneeL, lambda, dt);
  sp.kneeR = dampScalar(sp.kneeR, pose.kneeR, lambda, dt);
  sp.bodyOpacity = dampScalar(sp.bodyOpacity, pose.bodyOpacity, 18, dt);

  const groundH = mapId ? getMapTerrainHeight(mapId, sp.x, sp.z) : 0;
  rig.root.position.set(sp.x, groundH + sp.y, sp.z);
  rig.root.rotation.y = sp.rotY;
  rig.leanPivot.rotation.set(sp.leanX, 0, sp.leanZ);
  rig.hips.position.y = 1.05 + sp.hipY;
  rig.torso.rotation.set(sp.torsoPitch, sp.torsoYaw, sp.torsoRoll);
  rig.head.rotation.set(sp.headPitch, sp.headYaw, 0);
  rig.armL.rotation.set(sp.armLAngle[0], sp.armLAngle[1], sp.armLAngle[2]);
  rig.elbowL.rotation.x = sp.elbowL;
  rig.armR.rotation.set(sp.armRAngle[0], sp.armRAngle[1], sp.armRAngle[2]);
  rig.elbowR.rotation.x = sp.elbowR;
  rig.legL.rotation.set(sp.legLAngle[0], sp.legLAngle[1], sp.legLAngle[2]);
  rig.kneeL.rotation.x = sp.kneeL;
  rig.legR.rotation.set(sp.legRAngle[0], sp.legRAngle[1], sp.legRAngle[2]);
  rig.kneeR.rotation.x = sp.kneeR;

  rig.eyeTex.userData.drawState(pose.eyeState);

  // Hex shield sphere (0.22 baseline opacity during active block)
  if (rig.goldenShield) {
    const blocking = Boolean(actor.shieldActive) && !actor.isKO;
    rig.goldenShield.visible = blocking;
    if (blocking) {
      rig.goldenShield.rotation.y = time * 1.4;
      rig.goldenShield.material.opacity = 0.22 + Math.sin(time * 9) * 0.03;
    }
  }

  // Aura & Shadow
  rig.auraRing.visible = !actor.isKO;
  rig.auraRing.position.y = -sp.y + 0.04;
  if (rig.heroInnerRing) {
    rig.heroInnerRing.visible = !actor.isKO;
    rig.heroInnerRing.position.y = -sp.y + 0.045;
  }
  const shadowMeta = computeContactShadowTransform(sp.y);
  rig.contactShadow.visible = !actor.isKO;
  rig.contactShadow.position.y = -sp.y + 0.025;
  rig.contactShadow.scale.setScalar(shadowMeta.scale);
  (rig.contactShadow.material as THREE.MeshBasicMaterial).opacity = shadowMeta.opacity * sp.bodyOpacity;

  // Hit flash
  if (rig.hitFlashTimer > 0) {
    rig.hitFlashTimer = Math.max(0, rig.hitFlashTimer - dt);
    const flash = Math.min(1, rig.hitFlashTimer / 0.11);
    for (const entry of rig.standardMaterials) {
      entry.mat.emissive.setHex(0xfef08a);
      entry.mat.emissiveIntensity = 0.34 * flash + entry.baseIntensity * (1 - flash);
    }
  } else {
    for (const entry of rig.standardMaterials) {
      if (entry.mat.emissive.getHex() !== entry.baseEmissive) {
        entry.mat.emissive.setHex(entry.baseEmissive);
      }
      entry.mat.emissiveIntensity = entry.baseIntensity;
    }
  }

  if (Math.abs(sp.bodyOpacity - rig.lastBodyOpacity) > 0.01) {
    rig.lastBodyOpacity = sp.bodyOpacity;
    const fade = sp.bodyOpacity < 0.99;
    for (const mat of rig.bodyMaterials) {
      if (mat.transparent !== fade) {
        mat.transparent = fade;
        mat.depthWrite = !fade;
        mat.needsUpdate = true;
      }
      mat.opacity = fade ? sp.bodyOpacity : 1.0;
    }
  }

  updateRobloxOverheadBar(rig, actor);
}
