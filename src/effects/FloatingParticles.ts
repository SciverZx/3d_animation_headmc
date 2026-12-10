import * as THREE from 'three';

interface ParticleData {
  basePos: THREE.Vector3;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  scale: number;
  speed: number;
  phase: number;
  rotSpeed: THREE.Vector3;
}

/**
 * Instanced floating cyan-blue voxel particles drifting around the character.
 * Gently attracted toward the cursor when pointer is held down.
 */
export class FloatingParticles {
  public readonly mesh: THREE.InstancedMesh;
  private readonly particles: ParticleData[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly geometry: THREE.BoxGeometry;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly targetAttractor = new THREE.Vector3();
  private enabled = true;

  constructor(count = 56) {
    this.geometry = new THREE.BoxGeometry(1, 1, 1);
    this.material = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#19b5fe'),
      emissive: new THREE.Color('#0090d4'),
      emissiveIntensity: 1.15,
      roughness: 0.3,
      metalness: 0.1,
      transparent: true,
      opacity: 0.85,
    });

    this.mesh = new THREE.InstancedMesh(this.geometry, this.material, count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const color = new THREE.Color();
    const palette = ['#00b4ff', '#0077b6', '#38d2ff', '#015f91'];

    for (let i = 0; i < count; i++) {
      // Distribute around the character silhouette, keeping the front of the face clear
      const side = i % 2 === 0 ? 1 : -1;
      const x = side * (3.6 + Math.random() * 5.8);
      const y = -3.8 + Math.random() * 8.2;
      const z = -4.5 + Math.random() * 9.5;
      // Avoid blocking center face in front of z=3
      const safeX = Math.abs(x) < 4.2 && z > 2 ? side * (4.4 + Math.random() * 3.0) : x;

      const basePos = new THREE.Vector3(safeX, y, z);
      this.particles.push({
        basePos,
        pos: basePos.clone(),
        vel: new THREE.Vector3(),
        scale: 0.065 + Math.random() * 0.11,
        speed: 0.45 + Math.random() * 0.7,
        phase: Math.random() * Math.PI * 2,
        rotSpeed: new THREE.Vector3(
          (Math.random() - 0.5) * 1.1,
          (Math.random() - 0.5) * 1.1,
          (Math.random() - 0.5) * 1.1
        ),
      });

      color.set(palette[i % palette.length]);
      this.mesh.setColorAt(i, color);
    }

    if (this.mesh.instanceColor) {
      this.mesh.instanceColor.needsUpdate = true;
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.mesh.visible = enabled;
  }

  public update(
    dt: number,
    time: number,
    isTracking: boolean,
    ndcX: number,
    ndcY: number
  ): void {
    if (!this.enabled) return;
    const safeDt = Math.min(dt, 0.05);

    this.targetAttractor.set(ndcX * 6.5, ndcY * 4.2 - 0.5, 2.5);

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      const driftX = Math.sin(time * p.speed + p.phase) * 0.45;
      const driftY = Math.cos(time * (p.speed * 0.85) + p.phase * 1.3) * 0.55;
      const driftZ = Math.sin(time * (p.speed * 0.6) + p.phase * 0.7) * 0.35;

      const homeX = p.basePos.x + driftX;
      const homeY = p.basePos.y + driftY;
      const homeZ = p.basePos.z + driftZ;

      // Return spring toward drifting home
      p.vel.x += (homeX - p.pos.x) * 3.2 * safeDt;
      p.vel.y += (homeY - p.pos.y) * 3.2 * safeDt;
      p.vel.z += (homeZ - p.pos.z) * 3.2 * safeDt;

      // Gentle cursor attraction when pointer is held down
      if (isTracking) {
        const dx = this.targetAttractor.x - p.pos.x;
        const dy = this.targetAttractor.y - p.pos.y;
        const dz = this.targetAttractor.z - p.pos.z;
        const distSq = dx * dx + dy * dy + dz * dz + 1.5;
        const pull = Math.min(4.5, 18 / distSq);
        p.vel.x += dx * pull * safeDt;
        p.vel.y += dy * pull * safeDt;
        p.vel.z += dz * pull * safeDt;
      }

      p.vel.multiplyScalar(Math.exp(-3.4 * safeDt));
      p.pos.addScaledVector(p.vel, safeDt);

      // Subtle depth-based scale modulation
      const depthFactor = THREE.MathUtils.clamp((p.pos.z + 6) / 12, 0.55, 1.2);
      this.dummy.position.copy(p.pos);
      this.dummy.scale.setScalar(p.scale * depthFactor);
      this.dummy.rotation.set(
        time * p.rotSpeed.x + p.phase,
        time * p.rotSpeed.y + p.phase,
        time * p.rotSpeed.z
      );
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.mesh.dispose();
  }
}
