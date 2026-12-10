import * as THREE from 'three';

/**
 * Renders a subtle cyan light shockwave/ripple on the backdrop plane when clicking/holding.
 */
export class ClickRipple {
  public readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;
  private readonly geometry: THREE.PlaneGeometry;
  private pulseTime = 10;
  private wasTracking = false;
  private holdEmitCooldown = 0;

  constructor() {
    this.geometry = new THREE.PlaneGeometry(42, 26);
    this.material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uCenter: { value: new THREE.Vector2(0.5, 0.5) },
        uAge: { value: 10 },
        uActive: { value: 0 },
        uAspect: { value: 16 / 9 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec2 uCenter;
        uniform float uAge;
        uniform float uActive;
        uniform float uAspect;
        varying vec2 vUv;

        void main() {
          vec2 d = vUv - uCenter;
          d.x *= uAspect;
          float dist = length(d);

          // Expanding shockwave ring
          float radius = uAge * 0.58;
          float ring = exp(-pow((dist - radius) * 26.0, 2.0)) * exp(-uAge * 2.2);

          // Soft trailing glow around cursor while holding
          float aura = exp(-dist * 7.5) * uActive * 0.24;

          float alpha = clamp(ring * 0.42 + aura, 0.0, 0.65);
          vec3 col = mix(vec3(0.0, 0.46, 0.78), vec3(0.18, 0.82, 1.0), ring);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.position.set(0, 0, -5.5);
  }

  public trigger(ndcX: number, ndcY: number): void {
    this.material.uniforms.uCenter.value.set(ndcX * 0.5 + 0.5, ndcY * 0.5 + 0.5);
    this.pulseTime = 0;
  }

  public update(
    dt: number,
    aspect: number,
    isTracking: boolean,
    ndcX: number,
    ndcY: number
  ): void {
    this.material.uniforms.uAspect.value = aspect;

    if (isTracking && !this.wasTracking) {
      this.trigger(ndcX, ndcY);
      this.holdEmitCooldown = 0.75;
    } else if (isTracking) {
      this.holdEmitCooldown -= dt;
      // Gently follow cursor with aura and emit subtle periodic rings while holding
      if (this.holdEmitCooldown <= 0) {
        this.trigger(ndcX, ndcY);
        this.holdEmitCooldown = 0.85;
      } else {
        this.material.uniforms.uCenter.value.lerp(
          new THREE.Vector2(ndcX * 0.5 + 0.5, ndcY * 0.5 + 0.5),
          0.18
        );
      }
    }

    this.wasTracking = isTracking;
    this.pulseTime += dt;
    this.material.uniforms.uAge.value = this.pulseTime;

    const targetActive = isTracking ? 1 : 0;
    this.material.uniforms.uActive.value = THREE.MathUtils.lerp(
      this.material.uniforms.uActive.value,
      targetActive,
      1 - Math.exp(-8 * dt)
    );
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
