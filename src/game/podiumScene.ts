import * as THREE from 'three';
import type { ArenaActorState, MapId } from '../shared/gameData.ts';
import { getMapTerrainHeight } from '../shared/gameData.ts';
import type { FighterPose } from './fighterBuilder.ts';
import type { VFXManager } from './vfxManager.ts';

export interface PodiumSlotAssignment {
  playerId: string;
  rank: number; // 1, 2, 3, ...
  tier: 'first' | 'second' | 'third' | 'crowd' | 'last';
  isTieBrawl: boolean;
  tiePartnerId: string | null;
  isLastPlace: boolean;
  worldX: number;
  offsetY: number;
  worldZ: number;
  facingRotY: number;
}

export function computePodiumStandings(
  actors: readonly ArenaActorState[],
  winnerId: string | null
): Map<string, PodiumSlotAssignment> {
  const result = new Map<string, PodiumSlotAssignment>();
  const contenders = actors.filter((a) => !a.isDummy && !a.isNpcBoss);
  if (contenders.length === 0) return result;

  const sorted = [...contenders].sort((a, b) => {
    const aWin = winnerId && a.playerId === winnerId ? 1 : 0;
    const bWin = winnerId && b.playerId === winnerId ? 1 : 0;
    if (bWin !== aWin) return bWin - aWin;
    if (b.wins !== a.wins) return b.wins - a.wins;
    const koDiff = Number(a.isKO) - Number(b.isKO);
    if (koDiff !== 0) return koDiff;
    if (b.kills !== a.kills) return b.kills - a.kills;
    return b.damageDealt - a.damageDealt;
  });

  const n = sorted.length;
  const firstPos = { x: 0, y: 1.88, z: 0 };
  const secondPos = { x: -2.65, y: 1.24, z: 0.25 };
  const thirdPos = { x: 2.65, y: 0.82, z: 0.25 };
  const lastPos = { x: n <= 2 ? 3.55 : 5.05, y: 0.04, z: 1.45 };

  // Check if 2nd & 3rd place contenders tie on wins & kills -> goofy fighting for the podium!
  const secondThirdTie =
    n >= 3 &&
    sorted[1].wins === sorted[2].wins &&
    sorted[1].kills === sorted[2].kills;

  // Check if 1st & 2nd tied on wins & kills when there was a draw (no explicit winnerId)
  const firstSecondTie =
    !winnerId &&
    n >= 2 &&
    sorted[0].wins === sorted[1].wins &&
    sorted[0].kills === sorted[1].kills;

  for (let i = 0; i < n; i++) {
    const actor = sorted[i];
    const isLast = n >= 2 && i === n - 1;

    if (firstSecondTie && (i === 0 || i === 1)) {
      const side = i === 0 ? -0.62 : 0.62;
      result.set(actor.playerId, {
        playerId: actor.playerId,
        rank: 1,
        tier: 'first',
        isTieBrawl: true,
        tiePartnerId: sorted[i === 0 ? 1 : 0].playerId,
        isLastPlace: false,
        worldX: firstPos.x + side,
        offsetY: firstPos.y,
        worldZ: firstPos.z,
        facingRotY: i === 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
      });
      continue;
    }

    if (i === 0) {
      result.set(actor.playerId, {
        playerId: actor.playerId,
        rank: 1,
        tier: 'first',
        isTieBrawl: false,
        tiePartnerId: null,
        isLastPlace: false,
        worldX: firstPos.x,
        offsetY: firstPos.y,
        worldZ: firstPos.z,
        facingRotY: 0,
      });
      continue;
    }

    if (secondThirdTie && (i === 1 || i === 2) && n >= 4) {
      // 2nd & 3rd fight comically on the Silver pedestal while nth player is pelted at Last Place
      const side = i === 1 ? -0.62 : 0.62;
      result.set(actor.playerId, {
        playerId: actor.playerId,
        rank: 2,
        tier: 'second',
        isTieBrawl: true,
        tiePartnerId: sorted[i === 1 ? 2 : 1].playerId,
        isLastPlace: false,
        worldX: secondPos.x + side,
        offsetY: secondPos.y,
        worldZ: secondPos.z,
        facingRotY: i === 1 ? Math.PI * 0.5 : -Math.PI * 0.5,
      });
      continue;
    }

    if (secondThirdTie && n === 3 && (i === 1 || i === 2)) {
      // In a 3-player tie for 2nd/3rd, they brawl on the Silver/Bronze tier AND lower-damage takes hits
      const side = i === 1 ? -0.62 : 0.62;
      result.set(actor.playerId, {
        playerId: actor.playerId,
        rank: 2,
        tier: 'second',
        isTieBrawl: true,
        tiePartnerId: sorted[i === 1 ? 2 : 1].playerId,
        isLastPlace: i === 2,
        worldX: secondPos.x + side,
        offsetY: secondPos.y,
        worldZ: secondPos.z,
        facingRotY: i === 1 ? Math.PI * 0.5 : -Math.PI * 0.5,
      });
      continue;
    }

    if (isLast) {
      result.set(actor.playerId, {
        playerId: actor.playerId,
        rank: n,
        tier: 'last',
        isTieBrawl: false,
        tiePartnerId: null,
        isLastPlace: true,
        worldX: lastPos.x,
        offsetY: lastPos.y,
        worldZ: lastPos.z,
        facingRotY: -0.25,
      });
      continue;
    }

    if (i === 1) {
      result.set(actor.playerId, {
        playerId: actor.playerId,
        rank: 2,
        tier: 'second',
        isTieBrawl: false,
        tiePartnerId: null,
        isLastPlace: false,
        worldX: secondPos.x,
        offsetY: secondPos.y,
        worldZ: secondPos.z,
        facingRotY: 0.14,
      });
    } else if (i === 2) {
      result.set(actor.playerId, {
        playerId: actor.playerId,
        rank: 3,
        tier: 'third',
        isTieBrawl: false,
        tiePartnerId: null,
        isLastPlace: false,
        worldX: thirdPos.x,
        offsetY: thirdPos.y,
        worldZ: thirdPos.z,
        facingRotY: -0.14,
      });
    } else {
      const extraIdx = i - 3;
      result.set(actor.playerId, {
        playerId: actor.playerId,
        rank: i + 1,
        tier: 'crowd',
        isTieBrawl: false,
        tiePartnerId: null,
        isLastPlace: false,
        worldX: -4.9 - extraIdx * 1.35,
        offsetY: 0.04,
        worldZ: 1.25 + extraIdx * 0.4,
        facingRotY: 0.25,
      });
    }
  }

  return result;
}

export function computePodiumFighterPose(
  slot: PodiumSlotAssignment,
  elapsed: number,
  lastPeltedAt: number
): Partial<FighterPose> {
  if (slot.isTieBrawl) {
    const dir = slot.facingRotY >= 0 ? 1 : -1;
    const freq = 14.5;
    const phase = dir > 0 ? 0 : Math.PI * 0.85;
    const shove = Math.sin(elapsed * 7.5 + phase) * 0.22;
    const hop = Math.abs(Math.sin(elapsed * freq + phase)) * 0.28;
    const flailA = Math.sin(elapsed * 18 + phase) * 1.15;
    const flailB = Math.cos(elapsed * 18 + phase) * 1.15;
    return {
      x: slot.worldX + dir * shove,
      y: slot.offsetY + hop,
      z: slot.worldZ + Math.sin(elapsed * 9 + phase) * 0.16,
      rotY: slot.facingRotY + Math.sin(elapsed * 11 + phase) * 0.18,
      leanX: 0.24 + Math.sin(elapsed * 14 + phase) * 0.14,
      leanZ: Math.cos(elapsed * 15 + phase) * 0.14,
      torsoPitch: 0.2,
      torsoYaw: Math.sin(elapsed * 16 + phase) * 0.45,
      headPitch: -0.1,
      headYaw: Math.sin(elapsed * 20 + phase) * 0.25,
      armLAngle: [-1.45 + flailA, 0.2, -0.45],
      elbowL: -0.75 + Math.sin(elapsed * 16) * 0.35,
      armRAngle: [-1.45 + flailB, -0.2, 0.45],
      elbowR: -0.75 - Math.sin(elapsed * 16) * 0.35,
      legLAngle: [Math.sin(elapsed * freq) * 0.55, 0, -0.08],
      kneeL: 0.35,
      legRAngle: [-Math.sin(elapsed * freq) * 0.55, 0, 0.08],
      kneeR: 0.35,
      squash: 0.92 + Math.abs(Math.sin(elapsed * freq)) * 0.14,
      eyeState: Math.floor(elapsed * 4) % 2 === 0 ? 'shock' : 'fierce',
      auraOpacity: 0.45,
      bodyOpacity: 1.0,
    };
  }

  if (slot.isLastPlace) {
    const timeSinceHit = elapsed - lastPeltedAt;
    const flinch = timeSinceHit >= 0 && timeSinceHit < 0.28 ? 1 - timeSinceHit / 0.28 : 0;
    const shiver = Math.sin(elapsed * 30) * (0.06 + flinch * 0.09);
    return {
      x: slot.worldX + shiver,
      y: slot.offsetY,
      z: slot.worldZ,
      rotY: slot.facingRotY + Math.sin(elapsed * 6) * 0.12,
      leanX: 0.22 + flinch * 0.28,
      leanZ: shiver * 1.4,
      torsoPitch: 0.28 + flinch * 0.22,
      torsoYaw: Math.sin(elapsed * 9) * 0.12,
      headPitch: 0.28 + flinch * 0.24,
      headYaw: Math.sin(elapsed * 14) * 0.25,
      // Arms raised shielding head from incoming tomatoes/poop/food
      armLAngle: [-2.25 - flinch * 0.25, 0.35, -0.48],
      elbowL: -1.45,
      armRAngle: [-2.25 - flinch * 0.25, -0.35, 0.48],
      elbowR: -1.45,
      legLAngle: [0.18, 0, -0.14],
      kneeL: 0.36 + flinch * 0.25,
      legRAngle: [0.18, 0, 0.14],
      kneeR: 0.36 + flinch * 0.25,
      squash: 1.0 - flinch * 0.24,
      eyeState: flinch > 0.2 ? 'shock' : 'cry',
      auraOpacity: 0,
      bodyOpacity: 1.0,
    };
  }

  if (slot.rank === 1) {
    // Champion proud hero victory pump & periodic celebratory hop
    const cycle = elapsed % 2.8;
    const hop = cycle < 0.55 ? Math.sin((cycle / 0.55) * Math.PI) * 0.42 : 0;
    const sway = Math.sin(elapsed * 2.8) * 0.06;
    const armPump = Math.sin(elapsed * 5.2) * 0.22;
    return {
      x: slot.worldX,
      y: slot.offsetY + hop,
      z: slot.worldZ,
      rotY: slot.facingRotY + sway,
      leanX: -0.06,
      leanZ: 0,
      torsoPitch: -0.08,
      torsoYaw: sway * 1.5,
      headPitch: -0.12,
      headYaw: -sway,
      armLAngle: [-2.45 + armPump, 0.12, -0.36],
      elbowL: -0.45,
      armRAngle: [-2.65 - armPump, -0.12, 0.42],
      elbowR: -0.35,
      legLAngle: [0.06, 0, -0.12],
      kneeL: 0.1,
      legRAngle: [-0.06, 0, 0.12],
      kneeR: 0.1,
      squash: hop > 0.05 ? 1.08 : 1.0,
      eyeState: cycle < 1.1 ? 'laugh' : 'smirk',
      auraOpacity: 0.92,
      bodyOpacity: 1.0,
    };
  }

  // 2nd / 3rd / crowd polite clap & cheer
  const clap = Math.abs(Math.sin(elapsed * 7.2));
  return {
    x: slot.worldX,
    y: slot.offsetY + Math.sin(elapsed * 4.5) * 0.04,
    z: slot.worldZ,
    rotY: slot.facingRotY,
    leanX: 0,
    leanZ: 0,
    torsoPitch: 0.04,
    torsoYaw: Math.sin(elapsed * 2.1) * 0.08,
    headPitch: -0.06,
    headYaw: slot.worldX < 0 ? 0.18 : -0.18,
    armLAngle: [-0.95, 0.35 + clap * 0.35, -0.15],
    elbowL: -1.05,
    armRAngle: [-0.95, -0.35 - clap * 0.35, 0.15],
    elbowR: -1.05,
    legLAngle: [0.04, 0, -0.08],
    kneeL: 0.1,
    legRAngle: [-0.04, 0, 0.08],
    kneeR: 0.1,
    squash: 1.0,
    eyeState: 'smirk',
    auraOpacity: 0.3,
    bodyOpacity: 1.0,
  };
}

type GagProjectileKind = 'tomato' | 'poop' | 'burger' | 'banana';

interface ActiveGagProjectile {
  mesh: THREE.Group;
  kind: GagProjectileKind;
  startX: number;
  startY: number;
  startZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  elapsed: number;
  duration: number;
  spinX: number;
  spinY: number;
}

function makePlaqueTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 8;
  ctx.strokeRect(8, 8, 240, 112);
  ctx.fillStyle = fg;
  ctx.font = 'bold 64px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 128, 66);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class PodiumShowcaseManager {
  public readonly root = new THREE.Group();
  private crownRing: THREE.Mesh | null = null;
  private crownGroup: THREE.Group | null = null;
  private textures: THREE.Texture[] = [];
  private geometries: THREE.BufferGeometry[] = [];
  private materials: THREE.Material[] = [];

  private activeProjectiles: ActiveGagProjectile[] = [];
  private spawnTimer = 0.25;
  private confettiTimer = 0.15;
  private brawlSparkTimer = 0.2;
  private gagSeq = 0;
  public lastPeltedAt = -10;
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene, mapId: MapId) {
    this.scene = scene;
    const baseY = getMapTerrainHeight(mapId, 0, 0);
    this.root.position.set(0, baseY, 0);
    this.buildStage();
    this.scene.add(this.root);
  }

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometries.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materials.push(m);
    return m;
  }

  private buildStage(): void {
    // Grand circular stage apron
    const stageBaseGeo = this.trackGeo(new THREE.CylinderGeometry(5.6, 6.1, 0.18, 40));
    const stageBaseMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.45, metalness: 0.35 })
    );
    const stageBase = new THREE.Mesh(stageBaseGeo, stageBaseMat);
    stageBase.position.set(0, 0.04, 0.1);
    this.root.add(stageBase);

    const trimRingGeo = this.trackGeo(new THREE.RingGeometry(5.3, 5.65, 48));
    trimRingGeo.rotateX(-Math.PI * 0.5);
    const trimRingMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
    );
    const trimRing = new THREE.Mesh(trimRingGeo, trimRingMat);
    trimRing.position.set(0, 0.145, 0.1);
    this.root.add(trimRing);

    const addPedestal = (
      x: number,
      z: number,
      height: number,
      radius: number,
      bodyHex: number,
      rimHex: number,
      label: string,
      labelBg: string,
      labelFg: string
    ) => {
      const colGeo = this.trackGeo(new THREE.CylinderGeometry(radius, radius * 1.08, height, 8));
      const colMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: bodyHex, roughness: 0.3, metalness: 0.5 })
      );
      const colMesh = new THREE.Mesh(colGeo, colMat);
      colMesh.position.set(x, height * 0.5, z);
      this.root.add(colMesh);

      const capGeo = this.trackGeo(new THREE.CylinderGeometry(radius * 1.06, radius * 1.06, 0.12, 8));
      const capMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: rimHex,
          emissive: rimHex,
          emissiveIntensity: 0.35,
          roughness: 0.25,
          metalness: 0.6,
        })
      );
      const capMesh = new THREE.Mesh(capGeo, capMat);
      capMesh.position.set(x, height, z);
      this.root.add(capMesh);

      const plaqueTex = makePlaqueTexture(label, labelBg, labelFg);
      this.textures.push(plaqueTex);
      const plaqueGeo = this.trackGeo(new THREE.PlaneGeometry(1.1, 0.55));
      const plaqueMat = this.trackMat(new THREE.MeshBasicMaterial({ map: plaqueTex }));
      const plaqueMesh = new THREE.Mesh(plaqueGeo, plaqueMat);
      plaqueMesh.position.set(x, Math.min(height - 0.34, height * 0.62), z + radius * 1.01);
      this.root.add(plaqueMesh);
    };

    // 1st (Gold), 2nd (Silver), 3rd (Bronze)
    addPedestal(0, 0, 1.88, 1.32, 0xf59e0b, 0xfef08a, '#1', '#78350f', '#fef08a');
    addPedestal(-2.65, 0.25, 1.24, 1.12, 0x94a3b8, 0xe2e8f0, '#2', '#1e293b', '#f8fafc');
    addPedestal(2.65, 0.25, 0.82, 1.06, 0xb45309, 0xfb923c, '#3', '#451a03', '#fed7aa');

    // Floating Crown Halo above 1st place
    const crownGroup = new THREE.Group();
    crownGroup.position.set(0, 4.1, 0);
    const haloGeo = this.trackGeo(new THREE.TorusGeometry(0.68, 0.08, 10, 24));
    haloGeo.rotateX(Math.PI * 0.5);
    const haloMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0xfde047 })
    );
    const halo = new THREE.Mesh(haloGeo, haloMat);
    crownGroup.add(halo);
    for (let i = 0; i < 4; i++) {
      const spikeGeo = this.trackGeo(new THREE.ConeGeometry(0.11, 0.3, 4));
      const spike = new THREE.Mesh(spikeGeo, haloMat);
      const a = (i / 4) * Math.PI * 2;
      spike.position.set(Math.cos(a) * 0.68, 0.16, Math.sin(a) * 0.68);
      crownGroup.add(spike);
    }
    this.crownRing = halo;
    this.crownGroup = crownGroup;
    this.root.add(crownGroup);

    // Last-Place Comical Mud/Dunce Mat
    const dunceX = 5.05;
    const dunceZ = 1.45;
    const mudGeo = this.trackGeo(new THREE.CircleGeometry(1.15, 24));
    mudGeo.rotateX(-Math.PI * 0.5);
    const mudMat = this.trackMat(
      new THREE.MeshBasicMaterial({ color: 0x713f12, side: THREE.DoubleSide })
    );
    const mud = new THREE.Mesh(mudGeo, mudMat);
    mud.position.set(dunceX, 0.03, dunceZ);
    this.root.add(mud);

    const signTex = makePlaqueTexture('LAST!', '#7f1d1d', '#fecaca');
    this.textures.push(signTex);
    const postGeo = this.trackGeo(new THREE.CylinderGeometry(0.05, 0.06, 1.3, 6));
    const postMat = this.trackMat(new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 }));
    const post = new THREE.Mesh(postGeo, postMat);
    post.position.set(dunceX + 1.1, 0.65, dunceZ - 0.55);
    post.rotation.z = -0.14;
    this.root.add(post);

    const signGeo = this.trackGeo(new THREE.PlaneGeometry(0.95, 0.48));
    const signMat = this.trackMat(new THREE.MeshBasicMaterial({ map: signTex, side: THREE.DoubleSide }));
    const sign = new THREE.Mesh(signGeo, signMat);
    sign.position.set(dunceX + 1.18, 1.25, dunceZ - 0.52);
    sign.rotation.z = -0.12;
    sign.rotation.y = -0.3;
    this.root.add(sign);
  }

  private createProjectileMesh(kind: GagProjectileKind): THREE.Group {
    const g = new THREE.Group();
    if (kind === 'tomato') {
      const body = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 })
      );
      body.scale.set(1.15, 0.9, 1.15);
      g.add(body);
      const stem = new THREE.Mesh(
        new THREE.ConeGeometry(0.11, 0.14, 5),
        new THREE.MeshBasicMaterial({ color: 0x22c55e })
      );
      stem.position.y = 0.22;
      g.add(stem);
    } else if (kind === 'poop') {
      const poopMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.7 });
      const b1 = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.09, 7, 12), poopMat);
      b1.rotation.x = Math.PI * 0.5;
      const b2 = new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.08, 7, 12), poopMat);
      b2.rotation.x = Math.PI * 0.5;
      b2.position.y = 0.12;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.18, 8), poopMat);
      tip.position.y = 0.25;
      g.add(b1, b2, tip);
    } else if (kind === 'burger') {
      const bunMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.6 });
      const pattyMat = new THREE.MeshStandardMaterial({ color: 0x57240a, roughness: 0.8 });
      const cheeseMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
      const bot = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.22, 0.1, 10), bunMat);
      const pat = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.1, 10), pattyMat);
      pat.position.y = 0.09;
      const chz = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.04, 0.42), cheeseMat);
      chz.position.y = 0.15;
      chz.rotation.y = 0.4;
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5), bunMat);
      top.position.y = 0.17;
      g.add(bot, pat, chz, top);
    } else {
      // Banana peel / yellow snack
      const peelMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.45 });
      const arc = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.075, 6, 12, Math.PI * 0.85), peelMat);
      arc.rotation.z = 0.5;
      g.add(arc);
    }
    return g;
  }

  private disposeMeshGroup(g: THREE.Group): void {
    g.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose());
        else obj.material.dispose();
      }
    });
  }

  public update(
    dt: number,
    elapsed: number,
    standings: Map<string, PodiumSlotAssignment>,
    vfx: VFXManager
  ): void {
    if (this.crownGroup) {
      this.crownGroup.rotation.y = elapsed * 1.8;
      this.crownGroup.position.y = 4.05 + Math.sin(elapsed * 3.1) * 0.16;
    }

    const baseY = this.root.position.y;

    // 1. Confetti bursts over 1st Place Champion
    this.confettiTimer -= dt;
    if (this.confettiTimer <= 0) {
      this.confettiTimer = 0.24;
      const confettiColors = [0xfacc15, 0x38bdf8, 0xf43f5e, 0x4ade80, 0xc084fc];
      const col = confettiColors[this.gagSeq % confettiColors.length];
      vfx.spawnSparks(
        (Math.random() - 0.5) * 3.2,
        baseY + 3.2 + Math.random() * 1.4,
        (Math.random() - 0.5) * 1.8,
        col,
        7,
        0.5,
        7,
        0.65
      );
    }

    // 2. Comic dust & stars between fighting tied fighters
    let hasTieBrawl = false;
    let tieCenterX = 0;
    let tieCenterY = 0;
    let tieCenterZ = 0;
    let lastPlaceSlot: PodiumSlotAssignment | null = null;
    for (const slot of standings.values()) {
      if (slot.isTieBrawl && !hasTieBrawl) {
        hasTieBrawl = true;
        tieCenterX = slot.tier === 'first' ? 0 : -2.65;
        tieCenterY = baseY + slot.offsetY + 1.0;
        tieCenterZ = slot.worldZ;
      }
      if (slot.isLastPlace) {
        lastPlaceSlot = slot;
      }
    }

    if (hasTieBrawl) {
      this.brawlSparkTimer -= dt;
      if (this.brawlSparkTimer <= 0) {
        this.brawlSparkTimer = 0.22;
        vfx.spawnSparks(tieCenterX, tieCenterY, tieCenterZ, 0xfacc15, 5, 0.7, 6, 0.26);
        vfx.spawnPuffs(tieCenterX, tieCenterY - 0.4, tieCenterZ, 0xf8fafc, 3, 0.85, 0.7, 0.2, 0.6, 0.25, 0.3);
      }
    }

    // 3. Throw 3D Tomatoes, Poop, and Food at Last Place!
    if (lastPlaceSlot) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        this.spawnTimer = 0.42;
        const kinds: GagProjectileKind[] = ['tomato', 'poop', 'burger', 'tomato', 'banana', 'poop'];
        const kind = kinds[this.gagSeq++ % kinds.length];
        const mesh = this.createProjectileMesh(kind);
        const side = this.gagSeq % 2 === 0 ? 1 : -1;
        const startX = lastPlaceSlot.worldX + side * (5.2 + Math.random() * 2.5);
        const startY = baseY + 2.4 + Math.random() * 1.4;
        const startZ = lastPlaceSlot.worldZ + 5.8 + Math.random() * 2.5;
        mesh.position.set(startX, startY, startZ);
        this.scene.add(mesh);
        this.activeProjectiles.push({
          mesh,
          kind,
          startX,
          startY,
          startZ,
          targetX: lastPlaceSlot.worldX + (Math.random() - 0.5) * 0.32,
          targetY: baseY + lastPlaceSlot.offsetY + 0.9 + Math.random() * 0.45,
          targetZ: lastPlaceSlot.worldZ + (Math.random() - 0.5) * 0.25,
          elapsed: 0,
          duration: 0.46,
          spinX: (Math.random() - 0.5) * 14,
          spinY: (Math.random() - 0.5) * 14,
        });
      }
    }

    // Update flying gag projectiles & splat on impact
    for (let i = this.activeProjectiles.length - 1; i >= 0; i--) {
      const p = this.activeProjectiles[i];
      p.elapsed += dt;
      const t = Math.min(1, p.elapsed / p.duration);
      const x = THREE.MathUtils.lerp(p.startX, p.targetX, t);
      const z = THREE.MathUtils.lerp(p.startZ, p.targetZ, t);
      const arc = Math.sin(t * Math.PI) * 1.65;
      const y = THREE.MathUtils.lerp(p.startY, p.targetY, t) + arc;
      p.mesh.position.set(x, y, z);
      p.mesh.rotation.x += p.spinX * dt;
      p.mesh.rotation.y += p.spinY * dt;

      if (t >= 1) {
        this.lastPeltedAt = elapsed;
        if (p.kind === 'tomato') {
          vfx.spawnSparks(p.targetX, p.targetY, p.targetZ, 0xef4444, 8, 1.1, 8, 0.34);
          vfx.spawnPuffs(p.targetX, p.targetY, p.targetZ, 0xdc2626, 4, 0.75, 0.5, 0.25, 0.8, 0.28, 0.35);
        } else if (p.kind === 'poop') {
          vfx.spawnPuffs(p.targetX, p.targetY, p.targetZ, 0x78350f, 5, 0.9, 0.6, 0.3, 0.75, 0.34, 0.45);
          vfx.spawnPuffs(p.targetX, p.targetY + 0.3, p.targetZ, 0x84cc16, 3, 0.7, 0.8, 0.22, 0.55, 0.24, 0.55);
        } else {
          vfx.spawnSparks(p.targetX, p.targetY, p.targetZ, 0xfacc15, 7, 1.0, 7, 0.32);
          vfx.spawnPuffs(p.targetX, p.targetY, p.targetZ, 0xfef08a, 3, 0.7, 0.45, 0.22, 0.7, 0.25, 0.3);
        }
        this.scene.remove(p.mesh);
        this.disposeMeshGroup(p.mesh);
        this.activeProjectiles.splice(i, 1);
      }
    }
  }

  public dispose(): void {
    for (const p of this.activeProjectiles) {
      this.scene.remove(p.mesh);
      this.disposeMeshGroup(p.mesh);
    }
    this.activeProjectiles = [];
    this.scene.remove(this.root);
    for (const t of this.textures) t.dispose();
    for (const g of this.geometries) g.dispose();
    for (const m of this.materials) m.dispose();
    this.textures = [];
    this.geometries = [];
    this.materials = [];
  }
}
