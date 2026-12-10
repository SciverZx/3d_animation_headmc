import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const FinishingShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.28 },
    uGrain: { value: 0.011 },
    uChromatic: { value: 0.0005 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uChromatic;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float dist = length(centered);

      // Subtle radial chromatic aberration strongest near corners, zero at center face
      vec2 shift = centered * (dist * dist * uChromatic * 4.0);
      float r = texture2D(tDiffuse, vUv + shift).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, vUv - shift).b;
      vec3 col = vec3(r, g, b);

      // Soft cinematic vignette
      float vig = smoothstep(0.92, 0.25, dist);
      col *= mix(1.0 - uVignette, 1.0, vig);

      // Subtle animated film grain
      float n = hash12(vUv * 1024.0 + fract(uTime * 17.3)) - 0.5;
      col += n * uGrain;

      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export class PostProcessingPipeline {
  public readonly composer: EffectComposer;
  private readonly gtaoPass: GTAOPass;
  private readonly bloomPass: UnrealBloomPass;
  private readonly finishingPass: ShaderPass;
  private bloomEnabled = true;
  private baseBloomStrength = 0.26;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    width: number,
    height: number
  ) {
    this.composer = new EffectComposer(renderer);

    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    // Ambient occlusion in voxel crevices (bangs-to-forehead, neck-to-collar, nose)
    this.gtaoPass = new GTAOPass(scene, camera, width, height);
    this.gtaoPass.output = GTAOPass.OUTPUT.Default;
    this.gtaoPass.blendIntensity = 0.65;
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.72,
      distanceExponent: 1.8,
      thickness: 1.2,
      scale: 1.15,
      samples: 8,
      distanceFallOff: 0.85,
    });
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 8,
      depthPhi: 2,
      normalPhi: 3,
      radius: 4,
      rings: 2,
      samples: 8,
    });
    this.composer.addPass(this.gtaoPass);

    // Subtle bloom targeting iris, cyan hair tips, floating particles, and click ripple
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      this.baseBloomStrength,
      0.42,
      0.76
    );
    this.composer.addPass(this.bloomPass);

    // Vignette + subtle film grain + ultra-thin chromatic aberration
    this.finishingPass = new ShaderPass(FinishingShader);
    this.composer.addPass(this.finishingPass);

    // ACES Filmic tone mapping + linear -> sRGB output
    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);
  }

  public setBloomEnabled(enabled: boolean): void {
    this.bloomEnabled = enabled;
    this.bloomPass.enabled = enabled;
  }

  public update(time: number, introProgress: number, isTracking: boolean): void {
    this.finishingPass.uniforms.uTime.value = time;

    if (this.bloomEnabled) {
      // Ramp bloom softly during intro assemble, and slightly boost during active eye tracking
      const introFactor = 0.35 + 0.65 * introProgress;
      const trackBoost = isTracking ? 0.06 : 0;
      this.bloomPass.strength = this.baseBloomStrength * introFactor + trackBoost;
    }
  }

  public resize(width: number, height: number): void {
    this.composer.setSize(width, height);
    this.gtaoPass.setSize(width, height);
    this.bloomPass.resolution.set(width, height);
  }

  public dispose(): void {
    this.gtaoPass.dispose();
    this.bloomPass.dispose();
    this.composer.dispose();
  }
}
