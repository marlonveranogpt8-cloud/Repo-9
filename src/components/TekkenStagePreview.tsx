import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { FighterId, SkinId } from '../shared/gameData.ts';
import { resolveSkinVfxPalette } from '../shared/skinVfxPalettes.ts';
import { EmoteId } from '../shared/emotes.ts';
import {
  FighterRig,
  computeEmotePose,
  createArticulatedFighter,
  disposeFighterRig,
  getSelectionPose,
  getStancePose,
  poseFighter,
} from '../game/fighterBuilder.ts';
import { detectSoftwareWebGL } from '../game/mapBuilder.ts';
import { detectQualityTier, resolveRenderProfile } from '../game/perfConfig.ts';

interface TekkenStagePreviewProps {
  fighterId: FighterId;
  skinId: SkinId;
  emoteId?: EmoteId | null;
  pulseSeq?: number;
  paused?: boolean;
  variant?: 'dark' | 'light' | 'semi-light';
  interactive?: boolean;
  useSelectionPose?: boolean;
  onTapFighter?: () => void;
}

export const TekkenStagePreview: React.FC<TekkenStagePreviewProps> = React.memo(
  ({
    fighterId,
    skinId,
    emoteId = null,
    pulseSeq = 0,
    paused = false,
    variant = 'semi-light',
    interactive = true,
    useSelectionPose = true,
    onTapFighter,
  }) => {
    const mountRef = useRef<HTMLDivElement | null>(null);
    const fighterIdRef = useRef<FighterId>(fighterId);
    const skinIdRef = useRef<SkinId>(skinId);
    const emoteIdRef = useRef<EmoteId | null>(emoteId);
    const emoteStartMsRef = useRef<number>(performance.now());
    const pulseSeqRef = useRef<number>(pulseSeq);
    const pausedRef = useRef<boolean>(paused);
    const interactiveRef = useRef<boolean>(interactive);
    const useSelectionPoseRef = useRef<boolean>(useSelectionPose);
    const onTapFighterRef = useRef<(() => void) | undefined>(onTapFighter);
    const dragYawRef = useRef<number>(0);
    const swapPulseRef = useRef<number>(0);
    const flourishTimerRef = useRef<number>(0);
    const zoomOffsetRef = useRef<number>(0);
    const cameraPunchRef = useRef<number>(0);
    const resumeTickRef = useRef<(() => void) | null>(null);

    if (emoteIdRef.current !== emoteId) {
      emoteIdRef.current = emoteId;
      emoteStartMsRef.current = performance.now();
      if (emoteId) {
        swapPulseRef.current = 0.85;
      }
    }
    if (pulseSeqRef.current !== pulseSeq) {
      pulseSeqRef.current = pulseSeq;
      swapPulseRef.current = 1.0;
      flourishTimerRef.current = 0.72;
      cameraPunchRef.current = -0.58;
    }
    fighterIdRef.current = fighterId;
    skinIdRef.current = skinId;
    pausedRef.current = paused;
    interactiveRef.current = interactive;
    useSelectionPoseRef.current = useSelectionPose;
    onTapFighterRef.current = onTapFighter;

    useEffect(() => {
      if (!paused) {
        resumeTickRef.current?.();
      }
    }, [paused]);

    useEffect(() => {
      const container = mountRef.current;
      if (!container) return;

      const isDark = variant === 'dark';
      const isSemiLight = variant === 'semi-light';
      const isSoftwareGl = detectSoftwareWebGL();
      const hasCoarsePointer =
        typeof window !== 'undefined' &&
        (window.matchMedia?.('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
      const navWithMem = navigator as Navigator & { deviceMemory?: number };
      const qualityTier = detectQualityTier({
        isSoftwareGl,
        viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 1280,
        viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 720,
        devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1,
        hardwareConcurrency: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : 4,
        deviceMemoryGb: navWithMem?.deviceMemory,
        hasCoarsePointer,
      });
      const profile = resolveRenderProfile(
        qualityTier,
        typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1
      );
      const renderer = new THREE.WebGLRenderer({
        antialias: profile.antialias,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = isDark ? 1.08 : isSemiLight ? 1.05 : 1.02;
      renderer.setPixelRatio(profile.initialPixelRatio);
      renderer.shadowMap.enabled = profile.shadowMapEnabled;

      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.display = 'block';

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 40);
      camera.position.set(0, 1.4, 4.65);
      camera.lookAt(0, 0.96, 0);

      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = new RoomEnvironment();
      const envTex = pmrem.fromScene(roomEnv, 0.04).texture;
      roomEnv.dispose();
      scene.environment = envTex;
      pmrem.dispose();

      const hemi = new THREE.HemisphereLight(
        isDark ? 0xfef3c7 : isSemiLight ? 0xf8fafc : 0xffffff,
        isDark ? 0x1e293b : isSemiLight ? 0x64748b : 0x94a3b8,
        isDark ? 1.15 : isSemiLight ? 1.22 : 1.2
      );
      scene.add(hemi);

      const key = new THREE.DirectionalLight(
        isDark ? 0xffe4b5 : isSemiLight ? 0xfff3db : 0xfff7e6,
        isDark ? 1.75 : isSemiLight ? 1.7 : 1.65
      );
      key.position.set(3, 5, 4);
      key.castShadow = profile.shadowMapEnabled;
      scene.add(key);

      const rim = new THREE.DirectionalLight(0x38bdf8, isDark ? 1.15 : 0.98);
      rim.position.set(-3.5, 3, -3.5);
      scene.add(rim);

      const pedestalGeom = new THREE.CylinderGeometry(1.15, 1.38, 0.24, 6);
      const pedestalMat = new THREE.MeshStandardMaterial({
        color: isDark ? 0x1e293b : isSemiLight ? 0x3b485c : 0xe2e8f0,
        metalness: isDark ? 0.45 : isSemiLight ? 0.34 : 0.25,
        roughness: isDark ? 0.38 : isSemiLight ? 0.42 : 0.42,
      });
      const pedestal = new THREE.Mesh(pedestalGeom, pedestalMat);
      pedestal.position.y = -0.12;
      pedestal.receiveShadow = true;
      scene.add(pedestal);

      const ringGeom = new THREE.RingGeometry(1.06, 1.2, 6);
      const ringMat = new THREE.MeshBasicMaterial({
        color: resolveSkinVfxPalette(fighterId, skinId).additiveHex,
        transparent: true,
        opacity: isDark ? 0.9 : 0.88,
        side: THREE.DoubleSide,
      });
      const ring = new THREE.Mesh(ringGeom, ringMat);
      ring.rotation.x = -Math.PI * 0.5;
      ring.position.y = 0.01;
      scene.add(ring);

      const pulseRingGeom = new THREE.RingGeometry(1.0, 1.15, 24);
      const pulseRingMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.NormalBlending,
      });
      const pulseRing = new THREE.Mesh(pulseRingGeom, pulseRingMat);
      pulseRing.rotation.x = -Math.PI * 0.5;
      pulseRing.position.y = 0.03;
      scene.add(pulseRing);

      const impactSlashGeom = new THREE.RingGeometry(0.95, 1.08, 28);
      const impactSlashMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
      });
      const impactSlashRing = new THREE.Mesh(impactSlashGeom, impactSlashMat);
      impactSlashRing.rotation.set(-Math.PI * 0.36, 0.24, 0.32);
      impactSlashRing.position.y = 0.92;
      scene.add(impactSlashRing);

      // Pooled ambient energy motes orbiting pedestal (0 per-frame allocations)
      const moteCount = 8;
      const moteGeom = new THREE.OctahedronGeometry(0.052, 0);
      const moteMat = new THREE.MeshBasicMaterial({
        color: resolveSkinVfxPalette(fighterId, skinId).additiveHex,
        transparent: true,
        opacity: 0.72,
      });
      const moteMeshes: THREE.Mesh[] = [];
      for (let i = 0; i < moteCount; i++) {
        const m = new THREE.Mesh(moteGeom, moteMat);
        scene.add(m);
        moteMeshes.push(m);
      }

      let activeRig: FighterRig | null = null;
      let builtFighter: FighterId | null = null;
      let builtSkin: SkinId | null = null;

      const ensureActiveRig = (fid: FighterId, sid: SkinId) => {
        if (activeRig && builtFighter === fid && builtSkin === sid) return activeRig;
        if (activeRig) {
          disposeFighterRig(activeRig, scene);
        }
        activeRig = createArticulatedFighter(fid, scene, sid, false);
        activeRig.overheadSprite.visible = false;
        ringMat.color.setHex(resolveSkinVfxPalette(fid, sid).additiveHex);
        builtFighter = fid;
        builtSkin = sid;
        swapPulseRef.current = 1.0;
        flourishTimerRef.current = 0.65;
        cameraPunchRef.current = -0.55;
        return activeRig;
      };

      ensureActiveRig(fighterIdRef.current, skinIdRef.current);

      let baseCamX = 0;
      let baseCamY = 1.4;
      let baseCamZ = 4.7;
      let lookY = 0.96;

      const applyCameraFraming = () => {
        const z = THREE.MathUtils.clamp(
          baseCamZ + zoomOffsetRef.current + cameraPunchRef.current,
          2.9,
          6.4
        );
        camera.position.set(baseCamX, baseCamY, z);
        camera.lookAt(0, lookY, 0);
      };

      const resize = () => {
        const w = Math.max(90, container.clientWidth);
        const h = Math.max(90, container.clientHeight);
        const aspect = w / h;
        camera.aspect = aspect;
        if (aspect < 0.95) {
          camera.fov = 47;
          baseCamX = 0;
          baseCamY = 1.38;
          baseCamZ = 5.25;
          lookY = 0.9;
        } else if (aspect > 1.45) {
          camera.fov = 42;
          baseCamX = 0;
          baseCamY = 1.42;
          baseCamZ = 4.9;
          lookY = 0.92;
        } else {
          camera.fov = 41;
          baseCamX = 0;
          baseCamY = 1.4;
          baseCamZ = 4.7;
          lookY = 0.92;
        }
        applyCameraFraming();
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(profile.initialPixelRatio);
        renderer.setSize(w, h, false);
      };

      container.innerHTML = '';
      container.appendChild(renderer.domElement);
      resize();

      const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
      ro?.observe(container);
      window.addEventListener('resize', resize);
      window.addEventListener('orientationchange', resize);

      let dragging = false;
      let startX = 0;
      let startY = 0;
      let lastX = 0;
      let movedDist = 0;
      let dragVel = 0;
      const onDown = (e: PointerEvent) => {
        if (!interactiveRef.current) return;
        dragging = true;
        startX = e.clientX;
        startY = e.clientY;
        lastX = e.clientX;
        movedDist = 0;
        dragVel = 0;
      };
      const onMove = (e: PointerEvent) => {
        if (!dragging || !interactiveRef.current) return;
        const delta = (e.clientX - lastX) * 0.0125;
        dragYawRef.current += delta;
        dragVel = delta;
        movedDist += Math.hypot(e.clientX - lastX, e.clientY - startY);
        lastX = e.clientX;
        startY = e.clientY;
      };
      const onUp = (e: PointerEvent) => {
        if (!dragging) return;
        dragging = false;
        const totalDisp = Math.hypot(e.clientX - startX, movedDist);
        if (interactiveRef.current && totalDisp < 8) {
          // Short tap on fighter triggers energetic pose burst + shockwave ring + camera punch
          swapPulseRef.current = 1.0;
          flourishTimerRef.current = 0.68;
          cameraPunchRef.current = -0.45;
          dragVel = 0.065;
          onTapFighterRef.current?.();
        }
      };
      const onWheel = (e: WheelEvent) => {
        if (!interactiveRef.current) return;
        zoomOffsetRef.current = THREE.MathUtils.clamp(
          zoomOffsetRef.current + Math.sign(e.deltaY) * 0.24,
          -0.95,
          1.15
        );
        applyCameraFraming();
      };
      const dom = renderer.domElement;
      if (interactiveRef.current) {
        dom.addEventListener('pointerdown', onDown);
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        dom.addEventListener('wheel', onWheel, { passive: true });
      }

      let frameId = 0;
      let active = true;
      let contextLost = false;
      const startMs = performance.now();
      let prevMs = startMs;

      function afterDraw(cb: () => void) {
        if (!active || contextLost) return;
        const gl = renderer.getContext() as WebGL2RenderingContext;
        if (typeof gl.fenceSync === 'function') {
          const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
          gl.flush();
          let polls = 0;
          const poll = () => {
            if (!active || contextLost) {
              if (sync) gl.deleteSync(sync);
              return;
            }
            polls += 1;
            const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
            if (state === gl.UNSIGNALED && polls < 40) {
              frameId = window.setTimeout(poll, 5);
            } else {
              if (sync) gl.deleteSync(sync);
              frameId = window.setTimeout(cb, 80);
            }
          };
          frameId = window.setTimeout(poll, 5);
        } else {
          frameId = window.setTimeout(cb, 80);
        }
      }

      let frameRunning = false;
      const tick = () => {
        frameRunning = false;
        if (!active || contextLost || document.hidden || pausedRef.current) return;
        const nowMs = performance.now();
        const dt = Math.min((nowMs - prevMs) / 1000, 0.05);
        prevMs = nowMs;
        const t = (nowMs - startMs) / 1000;
        const curId = fighterIdRef.current;
        const curSkin = skinIdRef.current;
        const curEmote = emoteIdRef.current;
        const pal = resolveSkinVfxPalette(curId, curSkin);
        ringMat.color.setHex(pal.additiveHex);
        rim.color.setHex(pal.additiveHex);
        moteMat.color.setHex(pal.additiveHex);

        const rig = ensureActiveRig(curId, curSkin);

        if (swapPulseRef.current > 0.01) {
          swapPulseRef.current = Math.max(0, swapPulseRef.current - dt * 2.6);
          const p = 1 - swapPulseRef.current;
          pulseRing.scale.setScalar(1 + p * 1.25);
          pulseRingMat.color.setHex(pal.additiveHex);
          pulseRingMat.opacity = swapPulseRef.current * 0.9;
          impactSlashRing.scale.setScalar(0.8 + p * 1.45);
          impactSlashRing.rotation.z = 0.32 + p * 0.9;
          impactSlashMat.color.setHex(pal.primaryHex);
          impactSlashMat.opacity = swapPulseRef.current * 0.85;
        } else {
          pulseRingMat.opacity = 0;
          impactSlashMat.opacity = 0;
        }

        if (Math.abs(cameraPunchRef.current) > 0.004) {
          cameraPunchRef.current *= Math.exp(-9.5 * dt);
          applyCameraFraming();
        } else if (cameraPunchRef.current !== 0) {
          cameraPunchRef.current = 0;
          applyCameraFraming();
        }

        if (flourishTimerRef.current > 0) {
          flourishTimerRef.current = Math.max(0, flourishTimerRef.current - dt);
        }

        if (!dragging) {
          dragYawRef.current += dragVel + (curEmote ? 0.2 : 0.44) * dt;
          dragVel *= Math.exp(-6.5 * dt);
        }

        // Orbiting energy motes smoothly react to flourish/swap pulse
        const flareRadius = 1.28 + swapPulseRef.current * 0.42;
        moteMat.opacity = 0.56 + swapPulseRef.current * 0.35;
        for (let i = 0; i < moteCount; i++) {
          const ang = t * (0.9 + (i % 3) * 0.16) + (i * Math.PI * 2) / moteCount;
          const bobY =
            0.35 +
            ((i * 0.27) % 1.45) +
            Math.sin(t * 2.2 + i * 1.4) * 0.18 +
            swapPulseRef.current * 0.32;
          const m = moteMeshes[i];
          m.position.set(Math.cos(ang) * flareRadius, bobY, Math.sin(ang) * flareRadius);
          m.rotation.y = t * 1.8 + i;
          m.rotation.x = t * 1.1 + i * 0.5;
          const s = 0.72 + Math.sin(t * 3 + i) * 0.22 + swapPulseRef.current * 0.35;
          m.scale.setScalar(s);
        }

        const basePose = useSelectionPoseRef.current
          ? getSelectionPose(curId, t)
          : getStancePose(curId, t);
        const pose = curEmote
          ? computeEmotePose(curEmote, Math.max(0, (nowMs - emoteStartMsRef.current) / 1000), basePose)
          : basePose;
        if (!curEmote && flourishTimerRef.current > 0) {
          const fp = Math.sin((flourishTimerRef.current / 0.68) * Math.PI);
          pose.y += fp * 0.18;
          pose.torsoPitch += fp * 0.14;
          pose.armRAngle[0] -= fp * 1.1;
          pose.armLAngle[0] -= fp * 0.65;
          pose.armRAngle[2] += fp * 0.35;
        }
        rig.teacupGroup.visible = curEmote === 'sip_tea';
        rig.broomGroup.visible = curEmote === 'sweep_trash';
        pose.rotY = Math.sin(t * 0.6) * (curEmote ? 0.14 : 0.26) + dragYawRef.current;
        poseFighter(rig, pose, null, t);
        rig.overheadSprite.visible = false;

        renderer.render(scene, camera);
        frameRunning = true;
        if (isSoftwareGl) {
          afterDraw(tick);
        } else {
          frameId = requestAnimationFrame(tick);
        }
      };

      resumeTickRef.current = () => {
        if (active && !contextLost && !document.hidden && !pausedRef.current && !frameRunning) {
          prevMs = performance.now();
          tick();
        }
      };

      const onContextLost = (e: Event) => {
        e.preventDefault();
        contextLost = true;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
      };
      const onContextRestored = () => {
        contextLost = false;
        if (active && !document.hidden) {
          prevMs = performance.now();
          tick();
        }
      };
      dom.addEventListener('webglcontextlost', onContextLost);
      dom.addEventListener('webglcontextrestored', onContextRestored);

      const onVisibilityChange = () => {
        if (!document.hidden && active && !contextLost) {
          cancelAnimationFrame(frameId);
          clearTimeout(frameId);
          prevMs = performance.now();
          tick();
        }
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      tick();

      return () => {
        active = false;
        frameRunning = false;
        resumeTickRef.current = null;
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        dom.removeEventListener('webglcontextlost', onContextLost);
        dom.removeEventListener('webglcontextrestored', onContextRestored);
        ro?.disconnect();
        window.removeEventListener('resize', resize);
        window.removeEventListener('orientationchange', resize);
        dom.removeEventListener('pointerdown', onDown);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        dom.removeEventListener('wheel', onWheel);
        if (activeRig) disposeFighterRig(activeRig, scene);
        pedestalGeom.dispose();
        pedestalMat.dispose();
        ringGeom.dispose();
        ringMat.dispose();
        pulseRingGeom.dispose();
        pulseRingMat.dispose();
        impactSlashGeom.dispose();
        impactSlashMat.dispose();
        moteGeom.dispose();
        moteMat.dispose();
        envTex.dispose();
        renderer.dispose();
      };
    }, [variant]);

    return (
      <div
        ref={mountRef}
        data-testid="stage-preview"
        className={`w-full h-full min-h-[90px] overflow-hidden touch-none-select ${
          interactive ? 'cursor-grab active:cursor-grabbing' : 'pointer-events-none cursor-default'
        }`}
      />
    );
  }
);
