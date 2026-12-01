import * as THREE from 'three';
import {
  CombatEvent,
  FighterId,
  MapId,
  TsbHitboxDebugBox,
  getMapTerrainHeight,
} from '../shared/gameData.ts';
import {
  VFXTextureAtlas,
  buildLightningRibbonGeometry,
  createFacetedCrystalSpireGeometry,
  createFacetedRidgeGeometry,
  createFacetedRockGeometry,
  createSpiralWindRibbonsGeometry,
  createTaperedCrescentGeometry,
  createTwistedVortexGeometry,
  createVFXTextureAtlas,
  updateLightningRibbonGeometry,
} from './vfxAtlas.ts';

function clampTsbCoreOpacity(opacity: number): number {
  return Math.max(0.35, Math.min(0.52, opacity));
}

function buildObbPrismGeometry(): THREE.BufferGeometry {
  // Unit prism [x: -1..1, y: 0..1, z: 0..1] for Forward OBB debug visualization (zero BoxGeometry)
  const positions = new Float32Array([
    -1, 0, 0,   1, 0, 0,   1, 1, 0,  -1, 1, 0, // back face (z=0)
    -1, 0, 1,   1, 0, 1,   1, 1, 1,  -1, 1, 1, // front face (z=1)
  ]);
  const indices = [
    0, 1, 2,  0, 2, 3,
    4, 6, 5,  4, 7, 6,
    0, 4, 5,  0, 5, 1,
    3, 2, 6,  3, 6, 7,
    0, 3, 7,  0, 7, 4,
    1, 5, 6,  1, 6, 2,
  ];
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}

function buildObbWireGeometry(): THREE.BufferGeometry {
  const pts = new Float32Array([
    -1, 0, 0,  1, 0, 0,   1, 0, 0,  1, 0, 1,   1, 0, 1, -1, 0, 1,  -1, 0, 1, -1, 0, 0,
    -1, 1, 0,  1, 1, 0,   1, 1, 0,  1, 1, 1,   1, 1, 1, -1, 1, 1,  -1, 1, 1, -1, 1, 0,
    -1, 0, 0, -1, 1, 0,   1, 0, 0,  1, 1, 0,   1, 0, 1,  1, 1, 1,  -1, 0, 1, -1, 1, 1,
  ]);
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(pts, 3));
  geom.computeBoundingSphere();
  return geom;
}

interface SlashSlot {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  life: number;
  maxLife: number;
  spinSpeed: number;
  growSpeed: number;
  peakOpacity: number;
}

interface ShockRingSlot {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  peakOpacity: number;
}

interface VortexSlot {
  funnel: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  ribbons: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  life: number;
  maxLife: number;
  spinSpeed: number;
  startScale: number;
  endScale: number;
  peakOpacity: number;
}

interface LightningSlot {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  life: number;
  maxLife: number;
  peakOpacity: number;
}

interface SmokePuffSlot {
  sprite: THREE.Sprite;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  peakOpacity: number;
  rotSpeed: number;
}

interface ShardSlot {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  floorY: number;
  life: number;
  maxLife: number;
}

interface CraterSlot {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  life: number;
  maxLife: number;
}

interface CoreFlareSlot {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  peakOpacity: number;
}

interface HitboxDebugSlot {
  fill: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  wire: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  life: number;
  maxLife: number;
}

const SLASH_POOL_SIZE = 44;
const RING_POOL_SIZE = 32;
const VORTEX_POOL_SIZE = 16;
const LIGHTNING_POOL_SIZE = 40;
const SMOKE_POOL_SIZE = 84;
const SHARD_POOL_SIZE = 60;
const CRATER_POOL_SIZE = 16;
const FLARE_POOL_SIZE = 28;
const HITBOX_POOL_SIZE = 10;

export class TsbVfxPool {
  private readonly scene: THREE.Scene;
  private readonly atlas: VFXTextureAtlas;

  // Shared non-primitive / faceted geometries (zero BoxGeometry/SphereGeometry/CylinderGeometry)
  private readonly crescentGeo: THREE.BufferGeometry;
  private readonly wideCrescentGeo: THREE.BufferGeometry;
  private readonly shockPlaneGeo: THREE.PlaneGeometry;
  private readonly craterPlaneGeo: THREE.PlaneGeometry;
  private readonly vortexGeo: THREE.BufferGeometry;
  private readonly windRibbonsGeo: THREE.BufferGeometry;
  private readonly rockShardGeo: THREE.BufferGeometry;
  private readonly ridgeGeo: THREE.BufferGeometry;
  private readonly crystalSpireGeo: THREE.BufferGeometry;
  private readonly coreFacetGeo: THREE.OctahedronGeometry;
  private readonly hexFlareGeo: THREE.IcosahedronGeometry;
  private readonly obbPrismGeo: THREE.BufferGeometry;
  private readonly obbWireGeo: THREE.BufferGeometry;

  private readonly slashPool: SlashSlot[] = [];
  private readonly ringPool: ShockRingSlot[] = [];
  private readonly vortexPool: VortexSlot[] = [];
  private readonly lightningPool: LightningSlot[] = [];
  private readonly smokePool: SmokePuffSlot[] = [];
  private readonly shardPool: ShardSlot[] = [];
  private readonly craterPool: CraterSlot[] = [];
  private readonly flarePool: CoreFlareSlot[] = [];
  private readonly hitboxPool: HitboxDebugSlot[] = [];

  private slashCursor = 0;
  private ringCursor = 0;
  private vortexCursor = 0;
  private lightningCursor = 0;
  private smokeCursor = 0;
  private shardCursor = 0;
  private craterCursor = 0;
  private flareCursor = 0;
  private hitboxCursor = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.atlas = createVFXTextureAtlas();

    this.crescentGeo = createTaperedCrescentGeometry(1.15, 2.05, Math.PI * 0.88, 36, 0);
    this.wideCrescentGeo = createTaperedCrescentGeometry(1.5, 2.85, Math.PI * 1.18, 40, 0);
    this.shockPlaneGeo = new THREE.PlaneGeometry(2.2, 2.2);
    this.shockPlaneGeo.rotateX(-Math.PI * 0.5);
    this.craterPlaneGeo = new THREE.PlaneGeometry(3.4, 3.4);
    this.craterPlaneGeo.rotateX(-Math.PI * 0.5);
    this.vortexGeo = createTwistedVortexGeometry(1.65, 0.38, 3.2, 32, 18, 2.3);
    this.windRibbonsGeo = createSpiralWindRibbonsGeometry(2.4, 0.42, 1.78, 3.2, 3, 36);
    this.rockShardGeo = createFacetedRockGeometry(0.32, 17);
    this.ridgeGeo = createFacetedRidgeGeometry(0.55, 0.52, 2.6, 6);
    this.crystalSpireGeo = createFacetedCrystalSpireGeometry(0.42, 2.5, 7, 29);
    this.coreFacetGeo = new THREE.OctahedronGeometry(0.9, 1);
    this.hexFlareGeo = new THREE.IcosahedronGeometry(1.35, 1);
    this.obbPrismGeo = buildObbPrismGeometry();
    this.obbWireGeo = buildObbWireGeometry();

    // 1. Tapered Slash Ribbons Pool
    for (let i = 0; i < SLASH_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.atlas.taperedSlashTex,
        alphaMap: this.atlas.scrollingEnergyTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.45,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(i % 2 === 0 ? this.crescentGeo : this.wideCrescentGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 14;
      scene.add(mesh);
      this.slashPool.push({ mesh, life: 0, maxLife: 0.25, spinSpeed: 0, growSpeed: 0, peakOpacity: 0.45 });
    }

    // 2. Ground / Impact Shockwave Rings Pool
    for (let i = 0; i < RING_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.atlas.shockRingTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.48,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.shockPlaneGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 12;
      scene.add(mesh);
      this.ringPool.push({ mesh, life: 0, maxLife: 0.35, startScale: 0.5, endScale: 2.5, peakOpacity: 0.48 });
    }

    // 3. Swirling Wind / Energy Vortex Pool
    for (let i = 0; i < VORTEX_POOL_SIZE; i++) {
      const fMat = new THREE.MeshBasicMaterial({
        map: this.atlas.scrollingWindTex,
        alphaMap: this.atlas.scrollingTurbulenceTex,
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const rMat = new THREE.MeshBasicMaterial({
        map: this.atlas.taperedSlashTex,
        color: 0xe0f2fe,
        transparent: true,
        opacity: 0.46,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const funnel = new THREE.Mesh(this.vortexGeo, fMat);
      const ribbons = new THREE.Mesh(this.windRibbonsGeo, rMat);
      funnel.visible = false;
      ribbons.visible = false;
      funnel.renderOrder = 13;
      ribbons.renderOrder = 14;
      scene.add(funnel);
      scene.add(ribbons);
      this.vortexPool.push({
        funnel,
        ribbons,
        life: 0,
        maxLife: 0.5,
        spinSpeed: 8,
        startScale: 0.7,
        endScale: 1.5,
        peakOpacity: 0.44,
      });
    }

    // 4. Branching Lightning Ribbons Pool
    for (let i = 0; i < LIGHTNING_POOL_SIZE; i++) {
      const geom = buildLightningRibbonGeometry(16);
      const mat = new THREE.MeshBasicMaterial({
        map: this.atlas.taperedSlashTex,
        color: 0xf43f5e,
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      mesh.renderOrder = 16;
      scene.add(mesh);
      this.lightningPool.push({ mesh, life: 0, maxLife: 0.25, peakOpacity: 0.5 });
    }

    // 5. NormalBlending Volumetric Smoke & Dust Puffs Pool
    for (let i = 0; i < SMOKE_POOL_SIZE; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.atlas.smokePuffTex,
        color: 0x1e293b,
        transparent: true,
        opacity: 0.5,
        blending: THREE.NormalBlending,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      sprite.renderOrder = 11;
      scene.add(sprite);
      this.smokePool.push({
        sprite,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 0.6,
        startScale: 0.5,
        endScale: 1.6,
        peakOpacity: 0.5,
        rotSpeed: 1,
      });
    }

    // 6. Faceted Debris Rocks / Crystal Shards / Earth Ridges Pool
    for (let i = 0; i < SHARD_POOL_SIZE; i++) {
      const geom = i % 5 === 0 ? this.crystalSpireGeo : i % 4 === 0 ? this.ridgeGeo : this.rockShardGeo;
      const mat = new THREE.MeshStandardMaterial({
        color: 0x64748b,
        roughness: 0.85,
        metalness: 0.12,
        flatShading: true,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(geom, mat);
      mesh.visible = false;
      scene.add(mesh);
      this.shardPool.push({
        mesh,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        floorY: 0,
        life: 0,
        maxLife: 0.8,
      });
    }

    // 7. Ground Impact Craters Pool (always y >= surfaceY + 0.25, depthWrite: false)
    for (let i = 0; i < CRATER_POOL_SIZE; i++) {
      const mat = new THREE.MeshBasicMaterial({
        map: this.atlas.spiderwebCraterTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      });
      const mesh = new THREE.Mesh(this.craterPlaneGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 6;
      scene.add(mesh);
      this.craterPool.push({ mesh, life: 0, maxLife: 2.2 });
    }

    // 8. Faceted Energy Core & Hex Shield Flare Pool (additive capped 0.35..0.52)
    for (let i = 0; i < FLARE_POOL_SIZE; i++) {
      const useHex = i % 3 === 0;
      const mat = new THREE.MeshBasicMaterial({
        map: this.atlas.scrollingTurbulenceTex,
        color: 0xffffff,
        transparent: true,
        opacity: 0.44,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        wireframe: useHex,
      });
      const mesh = new THREE.Mesh(useHex ? this.hexFlareGeo : this.coreFacetGeo, mat);
      mesh.visible = false;
      mesh.renderOrder = 15;
      scene.add(mesh);
      this.flarePool.push({
        mesh,
        life: 0,
        maxLife: 0.3,
        startScale: 0.5,
        endScale: 1.5,
        peakOpacity: 0.44,
      });
    }

    // 9. Forward OBB Hitbox Debug Visualizer Pool (Green = Hit, Red = Whiff)
    for (let i = 0; i < HITBOX_POOL_SIZE; i++) {
      const fillMat = new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const wireMat = new THREE.LineBasicMaterial({
        color: 0x4ade80,
        transparent: true,
        opacity: 0.88,
      });
      const fill = new THREE.Mesh(this.obbPrismGeo, fillMat);
      const wire = new THREE.LineSegments(this.obbWireGeo, wireMat);
      fill.visible = false;
      wire.visible = false;
      fill.renderOrder = 18;
      wire.renderOrder = 19;
      scene.add(fill);
      scene.add(wire);
      this.hitboxPool.push({ fill, wire, life: 0, maxLife: 0.28 });
    }
  }

  private spawnSlash(
    x: number,
    y: number,
    z: number,
    rotY: number,
    tiltX: number,
    tiltZ: number,
    colorHex: number,
    scale: number,
    life: number,
    spinSpeed: number,
    growSpeed: number,
    peakOpacity = 0.46
  ): void {
    const slot = this.slashPool[this.slashCursor++ % this.slashPool.length];
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(tiltX, rotY, tiltZ);
    slot.mesh.scale.setScalar(scale);
    slot.mesh.material.color.setHex(colorHex);
    slot.peakOpacity = clampTsbCoreOpacity(peakOpacity);
    slot.mesh.material.opacity = slot.peakOpacity;
    slot.spinSpeed = spinSpeed;
    slot.growSpeed = growSpeed;
    slot.life = life;
    slot.maxLife = life;
    slot.mesh.visible = true;
  }

  private spawnRing(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    startScale: number,
    endScale: number,
    life: number,
    peakOpacity = 0.46
  ): void {
    const slot = this.ringPool[this.ringCursor++ % this.ringPool.length];
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
    slot.mesh.scale.setScalar(startScale);
    slot.mesh.material.color.setHex(colorHex);
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.peakOpacity = clampTsbCoreOpacity(peakOpacity);
    slot.mesh.material.opacity = slot.peakOpacity;
    slot.life = life;
    slot.maxLife = life;
    slot.mesh.visible = true;
  }

  private spawnVortex(
    x: number,
    y: number,
    z: number,
    funnelHex: number,
    ribbonHex: number,
    startScale: number,
    endScale: number,
    life: number,
    spinSpeed = 11.5,
    peakOpacity = 0.44
  ): void {
    const slot = this.vortexPool[this.vortexCursor++ % this.vortexPool.length];
    slot.funnel.position.set(x, y + 1.35 * startScale, z);
    slot.ribbons.position.set(x, y, z);
    slot.funnel.scale.setScalar(startScale);
    slot.ribbons.scale.setScalar(startScale);
    slot.funnel.material.color.setHex(funnelHex);
    slot.ribbons.material.color.setHex(ribbonHex);
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.spinSpeed = spinSpeed;
    slot.peakOpacity = clampTsbCoreOpacity(peakOpacity);
    slot.funnel.material.opacity = slot.peakOpacity;
    slot.ribbons.material.opacity = slot.peakOpacity;
    slot.life = life;
    slot.maxLife = life;
    slot.funnel.visible = true;
    slot.ribbons.visible = true;
  }

  private spawnLightningArc(
    sx: number,
    sy: number,
    sz: number,
    ex: number,
    ey: number,
    ez: number,
    colorHex: number,
    width: number,
    jitter: number,
    life: number,
    peakOpacity = 0.50
  ): void {
    const slot = this.lightningPool[this.lightningCursor++ % this.lightningPool.length];
    updateLightningRibbonGeometry(
      slot.mesh.geometry,
      sx,
      sy,
      sz,
      ex,
      ey,
      ez,
      width,
      jitter,
      this.lightningCursor * 1.73
    );
    slot.mesh.material.color.setHex(colorHex);
    slot.peakOpacity = clampTsbCoreOpacity(peakOpacity);
    slot.mesh.material.opacity = slot.peakOpacity;
    slot.life = life;
    slot.maxLife = life;
    slot.mesh.visible = true;
  }

  private spawnSmokeBurst(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    count: number,
    speed: number,
    startScale: number,
    endScale: number,
    life: number,
    peakOpacity = 0.55
  ): void {
    for (let i = 0; i < count; i++) {
      const slot = this.smokePool[this.smokeCursor++ % this.smokePool.length];
      const ang = (i / Math.max(1, count)) * Math.PI * 2 + Math.random() * 0.6;
      const spd = speed * (0.55 + Math.random() * 0.75);
      slot.sprite.position.set(
        x + (Math.random() - 0.5) * 0.55,
        y + Math.random() * 0.35,
        z + (Math.random() - 0.5) * 0.55
      );
      slot.vx = Math.cos(ang) * spd;
      slot.vy = 0.65 + Math.random() * 1.45;
      slot.vz = Math.sin(ang) * spd;
      slot.startScale = startScale * (0.85 + Math.random() * 0.3);
      slot.endScale = endScale * (0.85 + Math.random() * 0.35);
      slot.peakOpacity = peakOpacity;
      slot.rotSpeed = (Math.random() - 0.5) * 3.0;
      slot.sprite.scale.setScalar(slot.startScale);
      slot.sprite.material.color.setHex(colorHex);
      slot.sprite.material.opacity = peakOpacity;
      slot.life = life;
      slot.maxLife = life;
      slot.sprite.visible = true;
    }
  }

  private spawnShards(
    x: number,
    y: number,
    z: number,
    floorY: number,
    colorHex: number,
    count: number,
    outSpeed: number,
    upSpeed: number,
    scale = 1.0
  ): void {
    for (let i = 0; i < count; i++) {
      const slot = this.shardPool[this.shardCursor++ % this.shardPool.length];
      const ang = Math.random() * Math.PI * 2;
      const spd = outSpeed * (0.45 + Math.random() * 0.85);
      slot.mesh.position.set(
        x + (Math.random() - 0.5) * 0.45,
        y + 0.15,
        z + (Math.random() - 0.5) * 0.45
      );
      slot.mesh.scale.setScalar(scale * (0.6 + Math.random() * 0.65));
      slot.mesh.material.color.setHex(colorHex);
      slot.mesh.material.opacity = 1;
      slot.vx = Math.cos(ang) * spd;
      slot.vy = upSpeed * (0.65 + Math.random() * 0.7);
      slot.vz = Math.sin(ang) * spd;
      slot.rx = (Math.random() - 0.5) * 11;
      slot.ry = (Math.random() - 0.5) * 11;
      slot.rz = (Math.random() - 0.5) * 11;
      slot.floorY = floorY + 0.14;
      slot.life = 0.72 + Math.random() * 0.35;
      slot.maxLife = slot.life;
      slot.mesh.visible = true;
    }
  }

  private spawnCrater(x: number, groundY: number, z: number, scale: number, tintHex = 0xffffff): void {
    const slot = this.craterPool[this.craterCursor++ % this.craterPool.length];
    // Strict floor offset >= 0.25 to prevent Z-fighting
    slot.mesh.position.set(x, groundY + 0.26, z);
    slot.mesh.rotation.set(0, Math.random() * Math.PI * 2, 0);
    slot.mesh.scale.setScalar(scale);
    slot.mesh.material.color.setHex(tintHex);
    slot.mesh.material.opacity = 0.88;
    slot.life = 2.4;
    slot.maxLife = 2.4;
    slot.mesh.visible = true;
  }

  private spawnCoreFlare(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    startScale: number,
    endScale: number,
    life: number,
    peakOpacity = 0.45
  ): void {
    const slot = this.flarePool[this.flareCursor++ % this.flarePool.length];
    slot.mesh.position.set(x, y, z);
    slot.mesh.rotation.set(Math.random() * 3, Math.random() * 3, 0);
    slot.mesh.scale.setScalar(startScale);
    slot.mesh.material.color.setHex(colorHex);
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.peakOpacity = clampTsbCoreOpacity(peakOpacity);
    slot.mesh.material.opacity = slot.peakOpacity;
    slot.life = life;
    slot.maxLife = life;
    slot.mesh.visible = true;
  }

  public spawnHitboxDebug(box: TsbHitboxDebugBox, mapId: MapId): void {
    const slot = this.hitboxPool[this.hitboxCursor++ % this.hitboxPool.length];
    const groundY = getMapTerrainHeight(mapId, box.x, box.z);
    const len = Math.max(0.2, box.maxFwd - box.minFwd);
    const height = Math.max(0.4, box.maxH - box.minH);
    const fx = Math.sin(box.rotY);
    const fz = Math.cos(box.rotY);
    const startX = box.x + fx * box.minFwd;
    const startZ = box.z + fz * box.minFwd;
    const baseY = groundY + box.y + box.minH;

    const fillHex = box.hit ? 0x22c55e : 0xef4444;
    const wireHex = box.hit ? 0x86efac : 0xfca5a5;

    slot.fill.position.set(startX, baseY, startZ);
    slot.fill.rotation.set(0, box.rotY, 0);
    slot.fill.scale.set(box.halfW, height, len);
    slot.fill.material.color.setHex(fillHex);
    slot.fill.material.opacity = 0.24;
    slot.fill.visible = true;

    slot.wire.position.set(startX, baseY, startZ);
    slot.wire.rotation.set(0, box.rotY, 0);
    slot.wire.scale.set(box.halfW, height, len);
    slot.wire.material.color.setHex(wireHex);
    slot.wire.material.opacity = 0.9;
    slot.wire.visible = true;

    slot.life = 0.30;
    slot.maxLife = 0.30;
  }

  private emitSkillSignatureVfx(
    fighterId: FighterId,
    slot: 1 | 2 | 3 | 4,
    x: number,
    y: number,
    groundY: number,
    z: number,
    rotY: number,
    primaryHex: number
  ): void {
    const fx = Math.sin(rotY);
    const fz = Math.cos(rotY);
    const rx = -Math.cos(rotY);
    const rz = Math.sin(rotY);

    if (fighterId === 'prime') {
      if (slot === 1) {
        // Seismic Shove: Crimson shoulder shockwave + ground dust + ridge shards
        this.spawnSlash(x + fx * 1.1, y + 0.1, z + fz * 1.1, rotY, Math.PI * 0.42, 0.2, 0xf43f5e, 1.15, 0.26, 9, 2.2, 0.48);
        this.spawnRing(x + fx * 1.5, groundY + 0.28, z + fz * 1.5, 0xfb7185, 0.45, 2.1, 0.34, 0.46);
        this.spawnSmokeBurst(x + fx * 1.4, y - 0.6, z + fz * 1.4, 0x334155, 6, 4.5, 0.45, 1.45, 0.48, 0.55);
        this.spawnShards(x + fx * 1.4, y - 0.5, z + fz * 1.4, groundY, 0x64748b, 5, 5.2, 4.5, 0.85);
      } else if (slot === 2) {
        // Consecutive Magma Punches: Rapid multi-crescent flaming punch arcs + ember sparks
        for (let i = 0; i < 4; i++) {
          const side = (i % 2 === 0 ? -1 : 1) * (0.35 + i * 0.12);
          this.spawnSlash(
            x + fx * (1.2 + i * 0.4) + rx * side,
            y + (i - 1.5) * 0.22,
            z + fz * (1.2 + i * 0.4) + rz * side,
            rotY,
            Math.PI * 0.5 + (i % 2 === 0 ? 0.35 : -0.35),
            (i - 1.5) * 0.25,
            i % 2 === 0 ? 0xf97316 : 0xf43f5e,
            0.85 + i * 0.12,
            0.24 + i * 0.04,
            12,
            2.6,
            0.48
          );
        }
        this.spawnSmokeBurst(x + fx * 1.8, y, z + fz * 1.8, 0x1c1917, 6, 4.2, 0.4, 1.35, 0.5, 0.55);
      } else if (slot === 3) {
        // Tectonic Slam: Spiderweb ground crater + radial rock shards + dark smoke plume
        this.spawnCrater(x + fx * 1.2, groundY, z + fz * 1.2, 1.75, 0xfb7185);
        this.spawnRing(x + fx * 1.2, groundY + 0.3, z + fz * 1.2, 0xf97316, 0.6, 4.6, 0.44, 0.50);
        this.spawnShards(x + fx * 1.2, y - 0.4, z + fz * 1.2, groundY, 0x475569, 10, 7.8, 7.2, 1.15);
        this.spawnSmokeBurst(x + fx * 1.2, y - 0.3, z + fz * 1.2, 0x0f172a, 10, 6.2, 0.65, 2.25, 0.65, 0.62);
      } else {
        // Crimson Normal Punch: Massive forward crimson shockcone, crater trail, dark blast smoke, lightning
        this.spawnCoreFlare(x + fx * 1.6, y + 0.1, z + fz * 1.6, 0xf43f5e, 0.55, 2.3, 0.38, 0.52);
        this.spawnSlash(x + fx * 2.2, y + 0.15, z + fz * 2.2, rotY, Math.PI * 0.5, 0.15, 0xf43f5e, 1.85, 0.38, 7, 3.8, 0.50);
        this.spawnCrater(x + fx * 2.4, groundY, z + fz * 2.4, 2.2, 0xf43f5e);
        this.spawnRing(x + fx * 1.8, groundY + 0.32, z + fz * 1.8, 0xfb7185, 0.7, 5.4, 0.48, 0.50);
        this.spawnSmokeBurst(x + fx * 2.4, y, z + fz * 2.4, 0x090d16, 12, 8.5, 0.7, 2.7, 0.75, 0.65);
        this.spawnShards(x + fx * 2.0, y - 0.3, z + fz * 2.0, groundY, 0x334155, 11, 9.5, 8.0, 1.25);
        for (let b = 0; b < 3; b++) {
          this.spawnLightningArc(
            x + fx * 0.9,
            y + 0.1,
            z + fz * 0.9,
            x + fx * 4.5 + rx * (b - 1) * 1.3,
            y + 0.2 + Math.random() * 0.8,
            z + fz * 4.5 + rz * (b - 1) * 1.3,
            0xf43f5e,
            0.15,
            0.45,
            0.30,
            0.50
          );
        }
      }
      return;
    }

    if (fighterId === 'jm') {
      if (slot === 1) {
        // Flash-Step Barrage: Multi-angle golden speed slashes + crisp lightning ribbons
        for (let i = 0; i < 3; i++) {
          this.spawnSlash(
            x + fx * (1.2 + i * 0.7),
            y + (i - 1) * 0.3,
            z + fz * (1.2 + i * 0.7),
            rotY + (i - 1) * 0.5,
            Math.PI * 0.45 + i * 0.25,
            0.35,
            0xfacc15,
            1.1,
            0.28,
            15,
            2.4,
            0.48
          );
        }
        this.spawnLightningArc(x, y, z, x + fx * 4.2, y + 0.4, z + fz * 4.2, 0xfef08a, 0.12, 0.38, 0.24, 0.50);
      } else if (slot === 2) {
        // Rising Dragon Whirlwind: Golden spiraling cyclone vortex + upward wind slash ribbons
        this.spawnVortex(x + fx * 1.1, groundY + 0.1, z + fz * 1.1, 0xf59e0b, 0xfef08a, 0.75, 1.55, 0.55, 14, 0.46);
        this.spawnRing(x + fx * 1.1, groundY + 0.28, z + fz * 1.1, 0xfacc15, 0.5, 3.2, 0.38, 0.46);
        this.spawnSmokeBurst(x + fx * 1.1, y - 0.5, z + fz * 1.1, 0x475569, 6, 4.8, 0.45, 1.5, 0.5, 0.5);
      } else if (slot === 3) {
        // Instant Palm Grasp: Converging amber shockring + crisp electric snap
        this.spawnCoreFlare(x + fx * 1.4, y + 0.1, z + fz * 1.4, 0xf59e0b, 0.9, 0.25, 0.26, 0.50);
        this.spawnRing(x + fx * 1.4, groundY + 0.28, z + fz * 1.4, 0xfacc15, 2.2, 0.4, 0.28, 0.48);
        this.spawnShards(x + fx * 1.4, y - 0.4, z + fz * 1.4, groundY, 0x94a3b8, 6, 6.2, 5.2, 0.85);
      } else {
        // Dragon Counter: Golden hex counter aura + crisp lightning crackle
        this.spawnCoreFlare(x, y + 0.1, z, 0xfacc15, 0.7, 1.45, 0.38, 0.46);
        this.spawnRing(x, groundY + 0.28, z, 0xfef08a, 0.6, 2.8, 0.38, 0.46);
        this.spawnLightningArc(x - rx * 1.2, y + 0.4, z - rz * 1.2, x + rx * 1.2, y + 1.1, z + rz * 1.2, 0xfacc15, 0.1, 0.32, 0.32, 0.48);
      }
      return;
    }

    if (fighterId === 'khen') {
      if (slot === 1) {
        // Phantom Flashstrike: Void violet crescent ribbon + black-violet smoke dash wake
        this.spawnSlash(x + fx * 2.2, y + 0.1, z + fz * 2.2, rotY, Math.PI * 0.48, 0.42, 0xa855f7, 1.45, 0.30, 14, 2.8, 0.50);
        this.spawnLightningArc(x, y + 0.2, z, x + fx * 5.2, y + 0.3, z + fz * 5.2, 0xc084fc, 0.13, 0.4, 0.26, 0.48);
        this.spawnSmokeBurst(x + fx * 1.6, y, z + fz * 1.6, 0x0f0720, 7, 4.5, 0.45, 1.6, 0.52, 0.62);
      } else if (slot === 2) {
        // Shadow Shuriken Volley: Triple directional violet crescent flare + smoke wisps
        for (let s = -1; s <= 1; s++) {
          this.spawnSlash(
            x + fx * 1.5 + rx * s * 0.65,
            y + 0.15,
            z + fz * 1.5 + rz * s * 0.65,
            rotY + s * 0.14,
            Math.PI * 0.5,
            0,
            0x9333ea,
            0.78,
            0.25,
            16,
            2.2,
            0.46
          );
        }
        this.spawnSmokeBurst(x + fx * 1.2, y, z + fz * 1.2, 0x1e1b4b, 5, 3.8, 0.35, 1.2, 0.45, 0.52);
      } else if (slot === 3) {
        // Abyssal Scatter: Wide 360 violet void sweep + dark ink smoke + crater
        this.spawnSlash(x + fx * 0.8, y + 0.05, z + fz * 0.8, rotY, Math.PI * 0.5, 0, 0x9333ea, 1.9, 0.36, 12, 3.2, 0.50);
        this.spawnCrater(x + fx * 0.8, groundY, z + fz * 0.8, 1.75, 0xa855f7);
        this.spawnSmokeBurst(x + fx * 0.8, y - 0.3, z + fz * 0.8, 0x090514, 10, 6.2, 0.55, 2.0, 0.6, 0.64);
        this.spawnShards(x + fx * 0.8, y - 0.4, z + fz * 0.8, groundY, 0x3b0764, 7, 6.5, 5.5, 0.9);
      } else {
        // Split-Second Shadow Counter: Crimson/violet mirror flash + dark shroud
        this.spawnCoreFlare(x, y + 0.15, z, 0xa855f7, 0.75, 1.5, 0.38, 0.48);
        this.spawnSmokeBurst(x, y, z, 0x090514, 7, 3.6, 0.45, 1.5, 0.48, 0.60);
      }
      return;
    }

    if (fighterId === 'marjohn') {
      if (slot === 1) {
        // Gale Pull: Forward spiraling lasso vortex pulling inward
        this.spawnVortex(x + fx * 4.2, groundY + 0.1, z + fz * 4.2, 0x0ea5e9, 0xe0f2fe, 1.25, 0.55, 0.42, -14, 0.45);
        this.spawnSlash(x + fx * 2.8, y + 0.1, z + fz * 2.8, rotY + Math.PI, Math.PI * 0.42, 0.3, 0x38bdf8, 1.25, 0.28, -11, -1.6, 0.46);
      } else if (slot === 2) {
        // Twin Cyclone Blades: Two counter-rotating cyan wind crescents + swirling wake
        this.spawnSlash(x + fx * 1.5, y + 0.15, z + fz * 1.5, rotY, Math.PI * 0.44, 0.42, 0x38bdf8, 1.25, 0.32, 14, 2.5, 0.48);
        this.spawnSlash(x + fx * 1.9, y + 0.35, z + fz * 1.9, rotY + 0.5, Math.PI * 0.44, -0.42, 0x7dd3fc, 1.35, 0.34, -14, 2.6, 0.46);
        this.spawnVortex(x + fx * 1.6, groundY + 0.1, z + fz * 1.6, 0x0284c7, 0xbae6fd, 0.6, 1.25, 0.44, 15, 0.42);
      } else if (slot === 3) {
        // Tempest Crush: Radial wind implosion + tall spiral cyclone + skyward dust
        this.spawnVortex(x + fx * 0.8, groundY + 0.1, z + fz * 0.8, 0x0ea5e9, 0xe0f2fe, 0.85, 1.95, 0.58, 16, 0.48);
        this.spawnRing(x + fx * 0.8, groundY + 0.3, z + fz * 0.8, 0x38bdf8, 0.6, 4.8, 0.45, 0.48);
        this.spawnSmokeBurst(x + fx * 0.8, y - 0.3, z + fz * 0.8, 0x64748b, 8, 6.2, 0.5, 1.9, 0.55, 0.52);
      } else {
        // Skyfall Gale Drop: Soaring double wind helix + crater slam
        this.spawnVortex(x + fx * 1.4, groundY + 0.1, z + fz * 1.4, 0x0284c7, 0xf0f9ff, 0.9, 1.8, 0.62, 18, 0.48);
        this.spawnCrater(x + fx * 1.4, groundY, z + fz * 1.4, 1.85, 0x38bdf8);
        this.spawnShards(x + fx * 1.4, y - 0.3, z + fz * 1.4, groundY, 0x94a3b8, 9, 7.2, 6.5, 1.0);
      }
      return;
    }

    // Damen (Solar Outlaw)
    if (slot === 1) {
      // Rapid Revolver Fan: 6 crisp solar tracer flashes + muzzle smoke
      for (let i = 0; i < 4; i++) {
        const ang = rotY + (i - 1.5) * 0.18;
        this.spawnLightningArc(
          x + fx * 0.9,
          y + 0.15,
          z + fz * 0.9,
          x + Math.sin(ang) * 7.5,
          y + 0.1 + (Math.random() - 0.5) * 0.4,
          z + Math.cos(ang) * 7.5,
          0xfacc15,
          0.09,
          0.12,
          0.20,
          0.48
        );
      }
      this.spawnSmokeBurst(x + fx * 1.1, y + 0.1, z + fz * 1.1, 0x334155, 5, 3.5, 0.32, 1.1, 0.42, 0.50);
    } else if (slot === 2) {
      // Solar Ignition Burst: Radial solar fireball blast + dark smoke + rock shrapnel
      this.spawnCoreFlare(x, y + 0.1, z, 0xf97316, 0.65, 2.4, 0.38, 0.52);
      this.spawnRing(x, groundY + 0.3, z, 0xfacc15, 0.6, 4.6, 0.44, 0.48);
      this.spawnCrater(x, groundY, z, 1.75, 0xf97316);
      this.spawnSmokeBurst(x, y - 0.2, z, 0x1c1917, 10, 7.2, 0.55, 2.2, 0.62, 0.62);
      this.spawnShards(x, y - 0.2, z, groundY, 0x78350f, 8, 8.2, 6.5, 0.95);
    } else if (slot === 3) {
      // High-Noon Blitz Shot: Long-range golden plasma arc + shockrings
      this.spawnCoreFlare(x + fx * 1.0, y + 0.1, z + fz * 1.0, 0xfacc15, 0.5, 1.8, 0.32, 0.50);
      this.spawnLightningArc(x + fx * 0.9, y + 0.1, z + fz * 0.9, x + fx * 15.5, y + 0.1, z + fz * 15.5, 0xfef08a, 0.18, 0.28, 0.32, 0.52);
      this.spawnRing(x + fx * 1.4, groundY + 0.3, z + fz * 1.4, 0xf97316, 0.5, 2.8, 0.34, 0.46);
    } else {
      // Outlaw Dive Kick: Flaming meteor plunge slash + crater + dust plume
      this.spawnSlash(x + fx * 1.5, y, z + fz * 1.5, rotY, 0.25, Math.PI * 0.45, 0xf97316, 1.45, 0.32, 11, 2.8, 0.50);
      this.spawnCrater(x + fx * 1.8, groundY, z + fz * 1.8, 1.7, 0xfacc15);
      this.spawnRing(x + fx * 1.8, groundY + 0.28, z + fz * 1.8, 0xeab308, 0.55, 3.8, 0.42, 0.48);
      this.spawnSmokeBurst(x + fx * 1.8, y - 0.3, z + fz * 1.8, 0x292524, 8, 5.8, 0.5, 1.9, 0.55, 0.58);
      this.spawnShards(x + fx * 1.8, y - 0.3, z + fz * 1.8, groundY, 0x57534e, 8, 6.8, 6.2, 0.95);
    }
    void primaryHex;
  }

  public handleEvent(ev: CombatEvent, mapId: MapId, showHitboxes = false): void {
    const groundY = getMapTerrainHeight(mapId, ev.x, ev.z);
    const wy = groundY + ev.y;
    const rotY = ev.dirX !== undefined && ev.dirZ !== undefined ? Math.atan2(ev.dirX, ev.dirZ) : 0;

    if (showHitboxes && ev.tsbHitboxDebug) {
      this.spawnHitboxDebug(ev.tsbHitboxDebug, mapId);
    }

    // 1. Dedicated Skill VFX (All 20 TSB Skills)
    if (ev.tsbSkillSlot && ev.fighterId && (ev.kind === 'cast' || ev.kind === 'shockwave' || ev.kind === 'beam')) {
      this.emitSkillSignatureVfx(
        ev.fighterId,
        ev.tsbSkillSlot,
        ev.x,
        wy,
        groundY,
        ev.z,
        rotY,
        ev.colorHex
      );
      return;
    }

    // 2. Black Flash: Jagged crimson-black branching lightning ribbons + shockwave ring + crater
    if (ev.kind === 'lightning' && ev.callout === 'BLACK FLASH!') {
      this.spawnCoreFlare(ev.x, wy, ev.z, 0xef4444, 0.6, 2.5, 0.36, 0.52);
      this.spawnRing(ev.x, groundY + 0.30, ev.z, 0xf43f5e, 0.55, 5.2, 0.45, 0.52);
      this.spawnCrater(ev.x, groundY, ev.z, 1.9, 0xf43f5e);
      this.spawnSmokeBurst(ev.x, wy - 0.2, ev.z, 0x050508, 12, 8.2, 0.6, 2.4, 0.68, 0.72);
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * Math.PI * 2 + Math.random() * 0.5;
        const reach = 3.2 + Math.random() * 2.4;
        this.spawnLightningArc(
          ev.x,
          wy,
          ev.z,
          ev.x + Math.cos(ang) * reach,
          wy + (Math.random() - 0.2) * 2.4,
          ev.z + Math.sin(ang) * reach,
          i % 2 === 0 ? 0xef4444 : 0x111827,
          0.16,
          0.55,
          0.32,
          0.52
        );
      }
      return;
    }

    // 3. Directional Dashes (Side Dash / Backward Cartwheel / 0.5s Superman Front Dash / Evasive)
    if (ev.kind === 'dash' || ev.kind === 'evade') {
      const sub = ev.dashSubType;
      if (sub === 'back_cartwheel' || sub === 'back_roll') {
        this.spawnRing(ev.x, groundY + 0.28, ev.z, 0xe2e8f0, 0.4, 1.85, 0.30, 0.42);
        this.spawnSlash(ev.x, wy, ev.z, rotY, 0.15, Math.PI * 0.45, ev.colorHex || 0xe2e8f0, 0.95, 0.28, 13, 1.9, 0.40);
        this.spawnSmokeBurst(ev.x, groundY + 0.15, ev.z, 0x64748b, 5, 3.8, 0.36, 1.15, 0.42, 0.46);
      } else if (sub === 'front_superman' || sub === 'front_cartwheel_punch' || sub === 'front_pure_cartwheel' || sub === 'cartwheel_evade') {
        this.spawnSlash(ev.x, wy + 0.1, ev.z, rotY, Math.PI * 0.48, 0, ev.colorHex || 0x38bdf8, 1.15, 0.36, 6, 2.2, 0.44);
        this.spawnRing(ev.x, groundY + 0.3, ev.z, ev.colorHex || 0xfacc15, 0.45, 2.1, 0.32, 0.42);
        this.spawnSmokeBurst(ev.x, groundY + 0.18, ev.z, 0x94a3b8, 6, 4.4, 0.36, 1.25, 0.44, 0.46);
      } else if (sub === 'side_left' || sub === 'side_right') {
        this.spawnSlash(ev.x, wy, ev.z, rotY, Math.PI * 0.48, sub === 'side_left' ? -0.35 : 0.35, 0xe2e8f0, 0.9, 0.22, 12, 1.8, 0.40);
        this.spawnSmokeBurst(ev.x, groundY + 0.15, ev.z, 0x94a3b8, 4, 3.2, 0.3, 1.0, 0.36, 0.42);
      } else {
        // Evasive Ragdoll Cancel burst
        this.spawnRing(ev.x, groundY + 0.3, ev.z, 0x22d3ee, 0.45, 2.8, 0.32, 0.48);
        this.spawnCoreFlare(ev.x, wy, ev.z, 0x38bdf8, 0.5, 1.4, 0.26, 0.46);
      }
      return;
    }

    // 4. Weighted M1 Swings / Hits / Uppercut / Downslam
    if (ev.kind === 'cast' && ev.abilitySlot === 0) {
      const step = ev.comboStep ?? 1;
      const tiltZ = step % 2 === 0 ? -0.35 : 0.35;
      this.spawnSlash(
        ev.x,
        wy,
        ev.z,
        rotY,
        Math.PI * 0.46,
        tiltZ,
        ev.colorHex || 0xe2e8f0,
        step === 4 ? 1.35 : 0.95,
        0.22,
        step % 2 === 0 ? 12 : -12,
        step === 4 ? 2.6 : 1.8,
        0.44
      );
      if (step === 4) {
        this.spawnSmokeBurst(ev.x, groundY + 0.2, ev.z, 0x475569, 4, 3.5, 0.3, 1.1, 0.35, 0.42);
      }
      return;
    }

    if (ev.kind === 'hit') {
      const isBig = Boolean(ev.isCrit || (ev.damage ?? 0) >= 12);
      this.spawnCoreFlare(ev.x, wy, ev.z, ev.isCrit ? 0xfacc15 : ev.colorHex, 0.42, isBig ? 1.55 : 0.95, 0.22, 0.46);
      this.spawnRing(ev.x, wy, ev.z, ev.isCrit ? 0xfacc15 : 0xffffff, 0.3, isBig ? 2.4 : 1.35, 0.24, 0.44);
      if (isBig) {
        this.spawnSmokeBurst(ev.x, wy - 0.3, ev.z, 0x1e293b, 6, 4.8, 0.38, 1.35, 0.44, 0.52);
        this.spawnShards(ev.x, wy - 0.3, ev.z, groundY, 0x64748b, 5, 5.2, 4.5, 0.75);
      }
      if (ev.callout === 'DOWNSLAM!') {
        this.spawnCrater(ev.x, groundY, ev.z, 1.65, 0xf97316);
        this.spawnShards(ev.x, groundY + 0.15, ev.z, groundY, 0x475569, 8, 6.8, 6.2, 0.9);
      }
      return;
    }

    // 5. Block Impact Flare & Perfect Block Golden Counter Burst
    if (ev.kind === 'block') {
      this.spawnCoreFlare(ev.x, wy, ev.z, 0x38bdf8, 0.65, 1.35, 0.24, 0.42);
      this.spawnRing(ev.x, wy, ev.z, 0x7dd3fc, 0.35, 1.5, 0.22, 0.40);
      return;
    }

    if (ev.kind === 'parry') {
      this.spawnCoreFlare(ev.x, wy, ev.z, 0xfacc15, 0.55, 1.9, 0.30, 0.50);
      this.spawnRing(ev.x, groundY + 0.3, ev.z, 0xfef08a, 0.45, 3.2, 0.34, 0.50);
      this.spawnLightningArc(ev.x - 0.8, wy, ev.z, ev.x + 0.8, wy + 0.9, ev.z, 0xfacc15, 0.11, 0.35, 0.26, 0.50);
      return;
    }

    // 6. Shockwaves (Wall Combo, Guard Break, Debris Impact)
    if (ev.kind === 'shockwave') {
      const rad = Math.max(1.8, ev.radius ?? 3.2);
      this.spawnRing(ev.x, groundY + 0.3, ev.z, ev.colorHex, 0.5, rad * 0.75, 0.38, 0.48);
      this.spawnCrater(ev.x, groundY, ev.z, Math.min(2.2, rad * 0.45), ev.colorHex);
      this.spawnShards(ev.x, wy - 0.2, ev.z, groundY, 0x64748b, 7, 6.5, 5.8, 0.9);
      this.spawnSmokeBurst(ev.x, wy - 0.2, ev.z, 0x1e293b, 7, 5.2, 0.45, 1.65, 0.5, 0.55);
      return;
    }
  }

  public update(dt: number): void {
    if (dt <= 0) return;
    this.atlas.updateScrolling(dt);

    for (let i = 0; i < this.slashPool.length; i++) {
      const s = this.slashPool[i];
      if (!s.mesh.visible) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.mesh.visible = false;
        continue;
      }
      const p = 1 - s.life / s.maxLife;
      s.mesh.rotation.z += s.spinSpeed * dt;
      s.mesh.scale.addScalar(s.growSpeed * dt);
      s.mesh.material.opacity = s.peakOpacity * (1 - p * p);
    }

    for (let i = 0; i < this.ringPool.length; i++) {
      const r = this.ringPool[i];
      if (!r.mesh.visible) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.mesh.visible = false;
        continue;
      }
      const p = 1 - r.life / r.maxLife;
      const ease = 1 - Math.pow(1 - p, 2);
      r.mesh.scale.setScalar(r.startScale + (r.endScale - r.startScale) * ease);
      r.mesh.material.opacity = r.peakOpacity * (1 - p);
    }

    for (let i = 0; i < this.vortexPool.length; i++) {
      const v = this.vortexPool[i];
      if (!v.funnel.visible) continue;
      v.life -= dt;
      if (v.life <= 0) {
        v.funnel.visible = false;
        v.ribbons.visible = false;
        continue;
      }
      const p = 1 - v.life / v.maxLife;
      const sc = v.startScale + (v.endScale - v.startScale) * p;
      v.funnel.scale.setScalar(sc);
      v.ribbons.scale.setScalar(sc);
      v.funnel.rotation.y += v.spinSpeed * dt;
      v.ribbons.rotation.y += v.spinSpeed * 1.25 * dt;
      const op = v.peakOpacity * Math.sin((1 - p) * Math.PI * 0.5);
      v.funnel.material.opacity = op;
      v.ribbons.material.opacity = op;
    }

    for (let i = 0; i < this.lightningPool.length; i++) {
      const l = this.lightningPool[i];
      if (!l.mesh.visible) continue;
      l.life -= dt;
      if (l.life <= 0) {
        l.mesh.visible = false;
        continue;
      }
      const p = 1 - l.life / l.maxLife;
      l.mesh.material.opacity = l.peakOpacity * (1 - p);
    }

    for (let i = 0; i < this.smokePool.length; i++) {
      const p = this.smokePool[i];
      if (!p.sprite.visible) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.sprite.visible = false;
        continue;
      }
      const t = 1 - p.life / p.maxLife;
      p.sprite.position.x += p.vx * dt;
      p.sprite.position.y += p.vy * dt;
      p.sprite.position.z += p.vz * dt;
      p.vx *= Math.exp(-3.8 * dt);
      p.vz *= Math.exp(-3.8 * dt);
      const sc = p.startScale + (p.endScale - p.startScale) * t;
      p.sprite.scale.setScalar(sc);
      p.sprite.material.rotation += p.rotSpeed * dt;
      p.sprite.material.opacity = p.peakOpacity * (1 - t);
    }

    for (let i = 0; i < this.shardPool.length; i++) {
      const sh = this.shardPool[i];
      if (!sh.mesh.visible) continue;
      sh.life -= dt;
      if (sh.life <= 0) {
        sh.mesh.visible = false;
        continue;
      }
      sh.mesh.position.x += sh.vx * dt;
      sh.mesh.position.y += sh.vy * dt;
      sh.mesh.position.z += sh.vz * dt;
      sh.vy -= 22.0 * dt;
      if (sh.mesh.position.y < sh.floorY) {
        sh.mesh.position.y = sh.floorY;
        sh.vy = Math.abs(sh.vy) * 0.28;
        sh.vx *= 0.65;
        sh.vz *= 0.65;
      }
      sh.mesh.rotation.x += sh.rx * dt;
      sh.mesh.rotation.y += sh.ry * dt;
      sh.mesh.rotation.z += sh.rz * dt;
      if (sh.life < 0.25) {
        sh.mesh.material.opacity = Math.max(0, sh.life / 0.25);
      }
    }

    for (let i = 0; i < this.craterPool.length; i++) {
      const c = this.craterPool[i];
      if (!c.mesh.visible) continue;
      c.life -= dt;
      if (c.life <= 0) {
        c.mesh.visible = false;
        continue;
      }
      if (c.life < 0.7) {
        c.mesh.material.opacity = 0.88 * (c.life / 0.7);
      }
    }

    for (let i = 0; i < this.flarePool.length; i++) {
      const f = this.flarePool[i];
      if (!f.mesh.visible) continue;
      f.life -= dt;
      if (f.life <= 0) {
        f.mesh.visible = false;
        continue;
      }
      const t = 1 - f.life / f.maxLife;
      f.mesh.scale.setScalar(f.startScale + (f.endScale - f.startScale) * t);
      f.mesh.rotation.y += 4.5 * dt;
      f.mesh.material.opacity = f.peakOpacity * (1 - t);
    }

    for (let i = 0; i < this.hitboxPool.length; i++) {
      const hb = this.hitboxPool[i];
      if (!hb.fill.visible) continue;
      hb.life -= dt;
      if (hb.life <= 0) {
        hb.fill.visible = false;
        hb.wire.visible = false;
        continue;
      }
      const alpha = hb.life / hb.maxLife;
      hb.fill.material.opacity = 0.24 * alpha;
      hb.wire.material.opacity = 0.9 * alpha;
    }
  }

  public dispose(): void {
    for (const s of this.slashPool) {
      this.scene.remove(s.mesh);
      s.mesh.material.dispose();
    }
    for (const r of this.ringPool) {
      this.scene.remove(r.mesh);
      r.mesh.material.dispose();
    }
    for (const v of this.vortexPool) {
      this.scene.remove(v.funnel);
      this.scene.remove(v.ribbons);
      v.funnel.material.dispose();
      v.ribbons.material.dispose();
    }
    for (const l of this.lightningPool) {
      this.scene.remove(l.mesh);
      l.mesh.geometry.dispose();
      l.mesh.material.dispose();
    }
    for (const p of this.smokePool) {
      this.scene.remove(p.sprite);
      p.sprite.material.dispose();
    }
    for (const sh of this.shardPool) {
      this.scene.remove(sh.mesh);
      sh.mesh.material.dispose();
    }
    for (const c of this.craterPool) {
      this.scene.remove(c.mesh);
      c.mesh.material.dispose();
    }
    for (const f of this.flarePool) {
      this.scene.remove(f.mesh);
      f.mesh.material.dispose();
    }
    for (const hb of this.hitboxPool) {
      this.scene.remove(hb.fill);
      this.scene.remove(hb.wire);
      hb.fill.material.dispose();
      hb.wire.material.dispose();
    }
    this.crescentGeo.dispose();
    this.wideCrescentGeo.dispose();
    this.shockPlaneGeo.dispose();
    this.craterPlaneGeo.dispose();
    this.vortexGeo.dispose();
    this.windRibbonsGeo.dispose();
    this.rockShardGeo.dispose();
    this.ridgeGeo.dispose();
    this.crystalSpireGeo.dispose();
    this.coreFacetGeo.dispose();
    this.hexFlareGeo.dispose();
    this.obbPrismGeo.dispose();
    this.obbWireGeo.dispose();
    this.atlas.dispose();
  }
}
