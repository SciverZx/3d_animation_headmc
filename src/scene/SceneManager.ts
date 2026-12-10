import * as THREE from 'three';
import { buildVoxelCharacter, type BuiltCharacter } from '../character/VoxelBuilder';
import { CharacterAnimator } from '../character/CharacterAnimator';
import { PostProcessingPipeline } from '../effects/PostProcessing';
import { FloatingParticles } from '../effects/FloatingParticles';
import { ClickRipple } from '../effects/ClickRipple';
import { SoundManager } from '../effects/SoundManager';
import { InputController } from '../interaction/InputController';

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export class SceneManager {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly character: BuiltCharacter;
  private readonly animator: CharacterAnimator;
  private readonly postProcessing: PostProcessingPipeline;
  private readonly particles: FloatingParticles;
  private readonly clickRipple: ClickRipple;
  private readonly sound: SoundManager;
  private readonly input: InputController;

  private readonly envRT: THREE.WebGLRenderTarget;
  private readonly backdropMesh: THREE.Mesh;
  private readonly floorGrid: THREE.GridHelper;
  private readonly floorPlane: THREE.Mesh;

  private baseCameraPos = new THREE.Vector3(0, -0.58, 15.8);
  private readonly baseLookAt = new THREE.Vector3(0, -0.78, 0);
  private parallaxCamX = 0;
  private parallaxCamY = 0;
  private parallaxCharRotY = 0;
  private parallaxCharRotX = 0;

  private rafId = 0;
  private lastTime = performance.now();
  private elapsed = 0;

  constructor(canvas: HTMLCanvasElement) {
    const width = window.innerWidth;
    const height = window.innerHeight;

    // 1. Renderer with ACES tone mapping, sRGB output, PCFSoft shadows, adaptive DPR <= 2
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.06;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    // 2. Scene & close-up camera matching reference framing
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#06101f');
    this.scene.fog = new THREE.FogExp2('#061121', 0.036);

    this.camera = new THREE.PerspectiveCamera(43, width / height, 0.1, 80);
    this.updateResponsiveCameraBase(width / height);
    this.camera.position.copy(this.baseCameraPos);
    this.camera.lookAt(this.baseLookAt);

    // 3. Procedural studio HDRI environment map for crisp bevel reflections
    this.envRT = this.createStudioEnvironment();
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.45;

    // 4. 3-Point Studio Lighting + Rim Separation
    this.setupLighting();

    // 5. Atmospheric backdrop & subtle reflective floor grid
    const envExtras = this.createBackdropAndFloor();
    this.backdropMesh = envExtras.backdropMesh;
    this.floorGrid = envExtras.floorGrid;
    this.floorPlane = envExtras.floorPlane;

    // 6. Voxel Character & Animator
    this.sound = new SoundManager();
    this.character = buildVoxelCharacter();
    this.scene.add(this.character.rootGroup);
    this.animator = new CharacterAnimator(this.character, () => this.sound.playBlink());

    // 7. Particles & Click Ripple
    this.particles = new FloatingParticles(58);
    this.scene.add(this.particles.mesh);

    this.clickRipple = new ClickRipple();
    this.scene.add(this.clickRipple.mesh);

    // 8. Postprocessing (GTAO + subtle Bloom + Vignette/Grain/CA + OutputPass)
    this.postProcessing = new PostProcessingPipeline(
      this.renderer,
      this.scene,
      this.camera,
      width,
      height
    );

    // 9. Pointer / Touch Interaction
    const indicatorEl = document.getElementById('tracking-indicator');
    const hintTextEl = document.getElementById('hint-text');
    this.input = new InputController(canvas, indicatorEl, hintTextEl, (active) => {
      this.sound.playClick(active);
    });

    window.addEventListener('resize', this.handleResize);
    this.animate();
  }

  private updateResponsiveCameraBase(aspect: number): void {
    // Keep full crown + neck/collar/shoulders framed cleanly on landscape, pull back on portrait mobile
    const mobilePullback = aspect < 1.15 ? Math.pow(1.15 / Math.max(0.5, aspect), 0.62) : 1;
    this.baseCameraPos.set(0, -0.58, 15.8 * mobilePullback);
  }

  private createStudioEnvironment(): THREE.WebGLRenderTarget {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#09182c');

    // Warm key softbox (upper-left-front)
    const keyPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.25, 2.05) })
    );
    keyPanel.position.set(-9, 8, 9);
    keyPanel.lookAt(0, 0, 0);
    envScene.add(keyPanel);

    // Cool blue fill softbox (right)
    const fillPanel = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 10),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.55, 1.05, 1.85) })
    );
    fillPanel.position.set(11, 2, 7);
    fillPanel.lookAt(0, 0, 0);
    envScene.add(fillPanel);

    // Cyan rim light strip (behind-top) to lift dark hair bevels
    const rimStrip = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 5),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.15, 1.85, 2.65) })
    );
    rimStrip.position.set(0, 9, -10);
    rimStrip.lookAt(0, 0, 0);
    envScene.add(rimStrip);

    const rt = pmrem.fromScene(envScene, 0.04);
    pmrem.dispose();
    keyPanel.geometry.dispose();
    (keyPanel.material as THREE.Material).dispose();
    fillPanel.geometry.dispose();
    (fillPanel.material as THREE.Material).dispose();
    rimStrip.geometry.dispose();
    (rimStrip.material as THREE.Material).dispose();
    return rt;
  }

  private setupLighting(): void {
    // Soft sky/ground hemisphere
    const hemi = new THREE.HemisphereLight('#b8dcff', '#070f1d', 0.42);
    this.scene.add(hemi);

    // Key Light: warm upper-left-front casting soft voxel shadows
    const keyLight = new THREE.DirectionalLight('#fff2e5', 2.0);
    keyLight.position.set(-5.8, 7.6, 10.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 28;
    keyLight.shadow.camera.left = -8.5;
    keyLight.shadow.camera.right = 8.5;
    keyLight.shadow.camera.top = 7.5;
    keyLight.shadow.camera.bottom = -7.5;
    keyLight.shadow.bias = -0.0006;
    keyLight.shadow.normalBias = 0.025;
    keyLight.shadow.radius = 2.6;
    this.scene.add(keyLight);

    // Fill Light: soft cool blue from right
    const fillLight = new THREE.DirectionalLight('#6ebaff', 0.92);
    fillLight.position.set(8.0, 1.5, 7.5);
    this.scene.add(fillLight);

    // Rim Light Left & Right: cyan back-edge separation for black hair & shoulders
    const rimLeft = new THREE.DirectionalLight('#18c8ff', 2.35);
    rimLeft.position.set(-6.2, 6.0, -7.8);
    this.scene.add(rimLeft);

    const rimRight = new THREE.DirectionalLight('#0098e6', 2.0);
    rimRight.position.set(6.5, 5.2, -7.5);
    this.scene.add(rimRight);

    // Subtle front bounce so lower face/chin keep reference warmth without harsh shadows
    const bounceLight = new THREE.PointLight('#ffe8d6', 0.65, 16, 1.5);
    bounceLight.position.set(0, -3.5, 7.5);
    this.scene.add(bounceLight);
  }

  private createBackdropAndFloor() {
    // Gradient studio backdrop behind character
    const backdropGeo = new THREE.PlaneGeometry(52, 34);
    const backdropMat = new THREE.ShaderMaterial({
      depthWrite: false,
      uniforms: {},
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vec2 c = vUv - vec2(0.5, 0.56);
          float d = length(c * vec2(1.35, 1.05));
          vec3 inner = vec3(0.055, 0.145, 0.26);
          vec3 outer = vec3(0.014, 0.032, 0.068);
          vec3 col = mix(inner, outer, smoothstep(0.04, 0.78, d));
          // Fade smoothly into fog color near lower horizon so floor blends seamlessly
          float horizonFade = smoothstep(0.28, 0.52, vUv.y);
          vec3 fogCol = vec3(0.014, 0.032, 0.068);
          col = mix(fogCol, col, horizonFade);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const backdropMesh = new THREE.Mesh(backdropGeo, backdropMat);
    backdropMesh.position.set(0, -0.5, -8.5);
    this.scene.add(backdropMesh);

    // Subtle dark reflective floor + faint cyan grid below torso (fades cleanly into fog)
    const floorGeo = new THREE.PlaneGeometry(140, 140);
    const floorMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color('#061120'),
      roughness: 0.38,
      metalness: 0.4,
    });
    const floorPlane = new THREE.Mesh(floorGeo, floorMat);
    floorPlane.rotation.x = -Math.PI / 2;
    floorPlane.position.y = -4.92;
    floorPlane.receiveShadow = true;
    this.scene.add(floorPlane);

    const floorGrid = new THREE.GridHelper(64, 64, '#0b4a75', '#082742');
    floorGrid.position.y = -4.9;
    const gridMats = Array.isArray(floorGrid.material)
      ? floorGrid.material
      : [floorGrid.material];
    gridMats.forEach((m) => {
      m.transparent = true;
      m.opacity = 0.24;
    });
    this.scene.add(floorGrid);

    return { backdropMesh, floorGrid, floorPlane };
  }

  public setParticlesEnabled(enabled: boolean): void {
    this.particles.setEnabled(enabled);
  }

  public setBloomEnabled(enabled: boolean): void {
    this.postProcessing.setBloomEnabled(enabled);
  }

  public setParallaxEnabled(enabled: boolean): void {
    this.input.setParallaxEnabled(enabled);
  }

  public setSoundEnabled(enabled: boolean): void {
    this.sound.setEnabled(enabled);
  }

  public resetCamera(): void {
    this.input.resetPointer();
    this.parallaxCamX = 0;
    this.parallaxCamY = 0;
    this.parallaxCharRotX = 0;
    this.parallaxCharRotY = 0;
    this.camera.position.copy(this.baseCameraPos);
    this.camera.lookAt(this.baseLookAt);
  }

  private handleResize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (width === 0 || height === 0) return;

    const aspect = width / height;
    this.camera.aspect = aspect;
    this.updateResponsiveCameraBase(aspect);
    this.camera.updateProjectionMatrix();

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.postProcessing.resize(width, height);
  };

  private animate = (): void => {
    this.rafId = requestAnimationFrame(this.animate);
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.elapsed += dt;

    const inputState = this.input.getState();

    // Update character assembly, breathing, hair sway, blink, and eye tracking
    this.animator.update(dt, {
      isTracking: inputState.isTracking,
      lookTargetX: inputState.pointerNdcX,
      lookTargetY: inputState.pointerNdcY,
    });

    // Parallax when NOT holding pointer down (gentle camera + character shift)
    const useParallax = inputState.parallaxEnabled && !inputState.isTracking;
    const targetCamX = useParallax ? inputState.pointerNdcX * 0.65 : 0;
    const targetCamY = useParallax ? inputState.pointerNdcY * 0.42 : 0;
    const targetRotY = useParallax ? inputState.pointerNdcX * 0.065 : 0;
    const targetRotX = useParallax ? -inputState.pointerNdcY * 0.04 : 0;

    this.parallaxCamX = damp(this.parallaxCamX, targetCamX, 5.5, dt);
    this.parallaxCamY = damp(this.parallaxCamY, targetCamY, 5.5, dt);
    this.parallaxCharRotY = damp(this.parallaxCharRotY, targetRotY, 5.5, dt);
    this.parallaxCharRotX = damp(this.parallaxCharRotX, targetRotX, 5.5, dt);

    this.camera.position.set(
      this.baseCameraPos.x + this.parallaxCamX,
      this.baseCameraPos.y + this.parallaxCamY,
      this.baseCameraPos.z
    );
    this.camera.lookAt(this.baseLookAt);

    this.character.rootGroup.rotation.y = this.parallaxCharRotY;
    this.character.rootGroup.rotation.x = this.parallaxCharRotX;

    // Update particles & backdrop click shockwave
    this.particles.update(
      dt,
      this.elapsed,
      inputState.isTracking,
      inputState.pointerNdcX,
      inputState.pointerNdcY
    );
    this.clickRipple.update(
      dt,
      this.camera.aspect,
      inputState.isTracking,
      inputState.pointerNdcX,
      inputState.pointerNdcY
    );

    // Update postprocessing & render
    this.postProcessing.update(
      this.elapsed,
      this.animator.introProgress,
      inputState.isTracking
    );
    this.postProcessing.composer.render();
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.handleResize);
    this.input.dispose();
    this.character.dispose();
    this.particles.dispose();
    this.clickRipple.dispose();
    this.postProcessing.dispose();
    this.envRT.dispose();
    this.backdropMesh.geometry.dispose();
    (this.backdropMesh.material as THREE.Material).dispose();
    this.floorPlane.geometry.dispose();
    (this.floorPlane.material as THREE.Material).dispose();
    this.floorGrid.dispose();
    this.renderer.dispose();
  }
}
