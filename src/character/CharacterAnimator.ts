import * as THREE from 'three';
import type { AnimatedInstanceRecord, BuiltCharacter } from './VoxelBuilder';

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBackSubtle(t: number): number {
  const c1 = 0.85;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export interface AnimatorInput {
  isTracking: boolean;
  lookTargetX: number; // -1..1
  lookTargetY: number; // -1..1
}

export class CharacterAnimator {
  private readonly character: BuiltCharacter;
  private readonly dummy = new THREE.Object3D();
  private readonly updatedMeshes = new Set<THREE.InstancedMesh>();

  // Intro assembly state (~2.0s)
  private elapsed = 0;
  private readonly introDuration = 2.05;
  private introFinished = false;

  // Eye tracking damped state
  private irisOffsetX = 0;
  private irisOffsetY = 0;
  private headTrackYaw = 0;
  private headTrackPitch = 0;
  private irisGlow = 0.22;

  // Blink state
  private nextBlinkTimer = 2.6;
  private blinkElapsed = -1;
  private blinkDuration = 0.16;
  private doubleBlinkPending = false;
  private doubleBlinkGapTimer = -1;
  private onBlink?: () => void;

  constructor(character: BuiltCharacter, onBlink?: () => void) {
    this.character = character;
    this.onBlink = onBlink;
    // Start eye sockets and eyelid backs scaled to 0 during initial fly-in
    this.character.eyeRig.leftSocket.scale.set(0.001, 0.001, 0.001);
    this.character.eyeRig.rightSocket.scale.set(0.001, 0.001, 0.001);
    this.character.eyeRig.leftBack.scale.set(0.001, 0.001, 0.001);
    this.character.eyeRig.rightBack.scale.set(0.001, 0.001, 0.001);
    document.body.dataset.introDone = 'false';
  }

  public get introProgress(): number {
    return Math.min(1, this.elapsed / this.introDuration);
  }

  public get isIntroComplete(): boolean {
    return this.introFinished;
  }

  public resetIntro(): void {
    this.elapsed = 0;
    this.introFinished = false;
    document.body.dataset.introDone = 'false';
  }

  public update(dt: number, input: AnimatorInput): void {
    const safeDt = Math.min(dt, 0.05);
    this.elapsed += safeDt;

    this.updateInstances(safeDt);
    this.updateHeadAndBreathing(safeDt, input);
    this.updateEyes(safeDt, input);
    this.updateBlink(safeDt);
    this.updateGlowPulse(safeDt, input.isTracking);
  }

  private updateInstances(_dt: number): void {
    this.updatedMeshes.clear();
    const t = this.elapsed;
    const allRecords: AnimatedInstanceRecord[] = [
      ...this.character.headInstances,
      ...this.character.torsoInstances,
    ];

    const justFinished = !this.introFinished && t >= this.introDuration + 0.1;

    for (let i = 0; i < allRecords.length; i++) {
      const rec = allRecords[i];
      const hasStrand = rec.strandGroup !== undefined;

      // Skip static non-strand voxels once intro has snapped and settled
      if (this.introFinished && !hasStrand) {
        continue;
      }

      if (!this.introFinished && !justFinished) {
        const localStart = rec.assembleDelay;
        const localSpan = Math.max(0.55, this.introDuration - 0.65);
        const rawP = THREE.MathUtils.clamp((t - localStart) / localSpan, 0, 1);
        const easedPos = easeOutBackSubtle(rawP);
        const easedScale = easeOutCubic(Math.min(1, rawP * 1.35));

        this.dummy.position.lerpVectors(
          rec.restPos.clone().add(rec.assembleOffset),
          rec.restPos,
          easedPos
        );
        this.dummy.scale.copy(rec.restScale).multiplyScalar(Math.max(0.001, easedScale));
        const spin = (1 - easedPos) * 1.4;
        this.dummy.rotation.set(spin * 0.7, spin, spin * 0.4);
      } else if (justFinished) {
        // Exact final snap to rest transform on intro completion
        this.dummy.position.copy(rec.restPos);
        this.dummy.scale.copy(rec.restScale);
        this.dummy.rotation.set(0, 0, 0);
      } else {
        // Idle micro-sway on outer blue hair strands (gentle physics-like wave)
        const sg = rec.strandGroup ?? 0;
        const phase = sg * 0.95 + rec.restPos.x * 0.28 + rec.restPos.y * 0.22;
        const swayZ = Math.sin(t * 2.1 + phase) * 0.018;
        const swayY = Math.cos(t * 1.65 + phase * 1.2) * 0.012;
        const rotX = Math.sin(t * 2.1 + phase) * 0.016;

        this.dummy.position.set(
          rec.restPos.x,
          rec.restPos.y + swayY,
          rec.restPos.z + swayZ
        );
        this.dummy.scale.copy(rec.restScale);
        this.dummy.rotation.set(rotX, 0, 0);
      }

      this.dummy.updateMatrix();
      rec.mesh.setMatrixAt(rec.index, this.dummy.matrix);
      this.updatedMeshes.add(rec.mesh);
    }

    this.updatedMeshes.forEach((m) => {
      m.instanceMatrix.needsUpdate = true;
    });

    if (justFinished) {
      this.introFinished = true;
      document.body.dataset.introDone = 'true';
    }
  }

  private updateHeadAndBreathing(dt: number, input: AnimatorInput): void {
    const t = this.elapsed;

    // Gentle idle breathing
    const breathTorso = Math.sin(t * 1.7) * 0.032;
    const breathHead = Math.sin(t * 1.7 - 0.35) * 0.045;
    this.character.torsoGroup.position.y = breathTorso;

    // Subtle idle sway
    const idleYaw = Math.sin(t * 0.72) * 0.022;
    const idlePitch = Math.cos(t * 0.58) * 0.014;
    const idleRoll = Math.sin(t * 0.48) * 0.012;

    // Optional natural head turn toward cursor during tracking (capped at ~6.5 deg)
    const maxYaw = THREE.MathUtils.degToRad(6.5);
    const maxPitch = THREE.MathUtils.degToRad(4.5);
    const targetYaw = input.isTracking ? input.lookTargetX * maxYaw : 0;
    const targetPitch = input.isTracking ? -input.lookTargetY * maxPitch : 0;

    this.headTrackYaw = damp(this.headTrackYaw, targetYaw, input.isTracking ? 8.5 : 5.0, dt);
    this.headTrackPitch = damp(this.headTrackPitch, targetPitch, input.isTracking ? 8.5 : 5.0, dt);

    this.character.headGroup.position.y = breathHead;
    this.character.headGroup.rotation.set(
      idlePitch + this.headTrackPitch,
      idleYaw + this.headTrackYaw,
      idleRoll
    );
  }

  private updateEyes(dt: number, input: AnimatorInput): void {
    const { eyeRig } = this.character;

    // Pop in eye sockets smoothly near end of intro assembly
    const eyeReveal = this.introFinished
      ? 1
      : easeOutCubic(THREE.MathUtils.clamp((this.elapsed - 0.85) / 0.8, 0, 1));
    eyeRig.leftSocket.scale.x = eyeReveal;
    eyeRig.leftSocket.scale.z = eyeReveal;
    eyeRig.rightSocket.scale.x = eyeReveal;
    eyeRig.rightSocket.scale.z = eyeReveal;
    eyeRig.leftBack.scale.setScalar(eyeReveal);
    eyeRig.rightBack.scale.setScalar(eyeReveal);

    // Eye tracking ONLY while primary pointer is held down; smoothly returns to center on release
    const maxOffsetX = 0.38;
    const maxOffsetY = 0.17;
    const targetX = input.isTracking
      ? THREE.MathUtils.clamp(input.lookTargetX * maxOffsetX, -maxOffsetX, maxOffsetX)
      : 0;
    const targetY = input.isTracking
      ? THREE.MathUtils.clamp(input.lookTargetY * maxOffsetY, -maxOffsetY, maxOffsetY)
      : 0;

    const lambda = input.isTracking ? 15 : 8.5;
    this.irisOffsetX = damp(this.irisOffsetX, targetX, lambda, dt);
    this.irisOffsetY = damp(this.irisOffsetY, targetY, lambda, dt);

    eyeRig.leftIris.position.x = eyeRig.baseLeftIrisX + this.irisOffsetX;
    eyeRig.leftIris.position.y = eyeRig.baseIrisY + this.irisOffsetY;

    eyeRig.rightIris.position.x = eyeRig.baseRightIrisX + this.irisOffsetX;
    eyeRig.rightIris.position.y = eyeRig.baseIrisY + this.irisOffsetY;
  }

  private updateBlink(dt: number): void {
    if (!this.introFinished) {
      const reveal = easeOutCubic(THREE.MathUtils.clamp((this.elapsed - 0.85) / 0.8, 0, 1));
      this.character.eyeRig.leftSocket.scale.y = reveal;
      this.character.eyeRig.rightSocket.scale.y = reveal;
      return;
    }

    // Handle gap between double-blink pulses
    if (this.doubleBlinkGapTimer >= 0) {
      this.doubleBlinkGapTimer -= dt;
      if (this.doubleBlinkGapTimer <= 0) {
        this.doubleBlinkGapTimer = -1;
        this.startSingleBlink(false);
      }
    }

    // Countdown to next automatic blink (random 2..5 seconds)
    if (this.blinkElapsed < 0 && this.doubleBlinkGapTimer < 0) {
      this.nextBlinkTimer -= dt;
      if (this.nextBlinkTimer <= 0) {
        const triggerDouble = Math.random() < 0.13; // ~13% double blink chance
        this.startSingleBlink(triggerDouble);
        this.nextBlinkTimer = 2.0 + Math.random() * 3.0;
      }
    }

    let scaleY = 1;
    if (this.blinkElapsed >= 0) {
      this.blinkElapsed += dt;
      const p = this.blinkElapsed / this.blinkDuration;
      if (p >= 1) {
        this.blinkElapsed = -1;
        scaleY = 1;
        if (this.doubleBlinkPending) {
          this.doubleBlinkPending = false;
          this.doubleBlinkGapTimer = 0.085;
        }
      } else {
        // Fast close (0..0.38), slightly slower open (0.38..1.0)
        const closeRatio = 0.38;
        if (p < closeRatio) {
          const cp = p / closeRatio;
          const eased = cp * cp; // easeInQuad
          scaleY = THREE.MathUtils.lerp(1, 0.04, eased);
        } else {
          const op = (p - closeRatio) / (1 - closeRatio);
          const eased = 1 - Math.pow(1 - op, 2); // easeOutQuad
          scaleY = THREE.MathUtils.lerp(0.04, 1, eased);
        }
      }
    }

    this.character.eyeRig.leftSocket.scale.y = scaleY;
    this.character.eyeRig.rightSocket.scale.y = scaleY;
  }

  private startSingleBlink(scheduleSecond: boolean): void {
    this.blinkElapsed = 0;
    this.blinkDuration = 0.13 + Math.random() * 0.045; // 130-175 ms
    this.doubleBlinkPending = scheduleSecond;
    this.onBlink?.();
  }

  private updateGlowPulse(dt: number, isTracking: boolean): void {
    const t = this.elapsed;
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.8);
    // Subtle pulse at rest to preserve exact reference iris tone; strong glow while tracking
    const targetGlow = isTracking ? 0.74 + pulse * 0.22 : 0.07 + pulse * 0.07;
    this.irisGlow = damp(this.irisGlow, targetGlow, 10, dt);
    this.character.eyeRig.irisMaterial.emissiveIntensity = this.irisGlow;

    // Faint pulse on upper blue hair tips
    this.character.blueTipMaterial.emissiveIntensity = 0.06 + pulse * 0.06;
  }
}
