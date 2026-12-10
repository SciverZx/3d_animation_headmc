import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {
  CHARACTER_METRICS,
  INNER_HEAD_FRONT,
  OUTER_HAIR_FRONT,
  OUTER_HAIR_SIDE_BLUE_BY_ROW,
  PALETTE,
  type VoxelCell,
} from '../constants/palette';

export interface AnimatedInstanceRecord {
  mesh: THREE.InstancedMesh;
  index: number;
  restPos: THREE.Vector3;
  restScale: THREE.Vector3;
  restRot: THREE.Euler;
  assembleOffset: THREE.Vector3;
  assembleDelay: number;
  strandGroup?: number;
  isHeadPart: boolean;
}

export interface EyeRig {
  leftSocket: THREE.Group;
  rightSocket: THREE.Group;
  leftBack: THREE.Mesh;
  rightBack: THREE.Mesh;
  leftIris: THREE.Mesh;
  rightIris: THREE.Mesh;
  leftSclera: THREE.Mesh;
  rightSclera: THREE.Mesh;
  irisMaterial: THREE.MeshStandardMaterial;
  baseLeftIrisX: number;
  baseRightIrisX: number;
  baseIrisY: number;
}

export interface BuiltCharacter {
  rootGroup: THREE.Group;
  headGroup: THREE.Group;
  torsoGroup: THREE.Group;
  eyeRig: EyeRig;
  headInstances: AnimatedInstanceRecord[];
  torsoInstances: AnimatedInstanceRecord[];
  blueTipMaterial: THREE.MeshPhysicalMaterial;
  dispose: () => void;
}

interface PendingVoxel {
  pos: THREE.Vector3;
  scale: THREE.Vector3;
  color: string;
  strandGroup?: number;
  isHeadPart: boolean;
}

/**
 * Generates deterministic pseudo-random scatter offsets for the voxel intro assembly.
 */
function seededScatter(seed: number): THREE.Vector3 {
  const s1 = Math.sin(seed * 12.9898) * 43758.5453;
  const s2 = Math.sin(seed * 78.233 + 1.7) * 24634.6345;
  const s3 = Math.sin(seed * 45.164 + 3.1) * 19532.1234;
  const rx = (s1 - Math.floor(s1)) * 2 - 1;
  const ry = (s2 - Math.floor(s2)) * 2 - 1;
  const rz = (s3 - Math.floor(s3)) * 2 - 1;
  return new THREE.Vector3(rx * 11, ry * 9 + 1.5, rz * 8 + 4);
}

/**
 * Builds the 3D voxel character matching the reference image's exact grid,
 * proportions, colors, and silhouette while adding micro-bevels and PBR materials.
 */
export function buildVoxelCharacter(): BuiltCharacter {
  const rootGroup = new THREE.Group();
  const headGroup = new THREE.Group();
  const torsoGroup = new THREE.Group();
  rootGroup.add(torsoGroup);
  rootGroup.add(headGroup);

  const unitGeom = new RoundedBoxGeometry(
    1,
    1,
    1,
    CHARACTER_METRICS.bevelSegments,
    CHARACTER_METRICS.bevelRadius
  );

  // Materials tuned per surface type for rich PBR shading while keeping exact base colors
  const skinMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.0,
    sheen: 0.25,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color('#ffd8c4'),
  });

  const hairBlackMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.72,
    metalness: 0.02,
    clearcoat: 0.08,
    clearcoatRoughness: 0.65,
    sheen: 0.12,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color('#193347'),
    envMapIntensity: 0.28,
  });

  const hairBlueMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.46,
    metalness: 0.04,
    clearcoat: 0.24,
    clearcoatRoughness: 0.4,
    sheen: 0.3,
    sheenRoughness: 0.5,
    sheenColor: new THREE.Color('#38b0f0'),
    envMapIntensity: 0.52,
  });

  const blueTipMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.44,
    metalness: 0.04,
    clearcoat: 0.28,
    clearcoatRoughness: 0.38,
    emissive: new THREE.Color('#004973'),
    emissiveIntensity: 0.1,
    envMapIntensity: 0.52,
  });

  const browMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.22,
  });

  const torsoClothMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.76,
    metalness: 0.02,
    sheen: 0.15,
    sheenRoughness: 0.75,
    sheenColor: new THREE.Color('#244057'),
    envMapIntensity: 0.35,
  });

  const shoulderMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.74,
    metalness: 0.02,
    clearcoat: 0.06,
    clearcoatRoughness: 0.7,
    envMapIntensity: 0.28,
  });

  const buckets: Record<
    'skin' | 'hairBlack' | 'hairBlue' | 'blueTip' | 'brow' | 'cloth' | 'shoulder',
    PendingVoxel[]
  > = {
    skin: [],
    hairBlack: [],
    hairBlue: [],
    blueTip: [],
    brow: [],
    cloth: [],
    shoulder: [],
  };

  const pushCell = (
    cell: VoxelCell,
    pos: THREE.Vector3,
    scale: THREE.Vector3,
    isHeadPart: boolean
  ) => {
    const item: PendingVoxel = {
      pos,
      scale,
      color: cell.color,
      strandGroup: cell.strandGroup,
      isHeadPart,
    };
    if (cell.isBlueTip) {
      buckets.blueTip.push(item);
      return;
    }
    switch (cell.kind) {
      case 'skin':
        buckets.skin.push(item);
        break;
      case 'hairBlack':
        buckets.hairBlack.push(item);
        break;
      case 'hairBlue':
        buckets.hairBlue.push(item);
        break;
      case 'brow':
        buckets.brow.push(item);
        break;
      case 'neck':
      case 'collar':
      case 'navy':
        buckets.cloth.push(item);
        break;
      case 'shoulder':
        buckets.shoulder.push(item);
        break;
      default:
        break;
    }
  };

  // =========================================================
  // 1. INNER HEAD (8 cols x 7 rows x 8 depth)
  // =========================================================
  // Y centers for the 7 rows (top -> bottom):
  // Row 0 (crown, height 0.90): y = +3.45 (spans +3.00 .. +3.90)
  // Row 1..6 (standard 1.0 height): y = +2.5, +1.5, +0.5, -0.5, -1.5, -2.5
  const innerRowY = [3.45, 2.5, 1.5, 0.5, -0.5, -1.5, -2.5];
  const innerRowH = [0.9, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0];

  for (let r = 0; r < 7; r++) {
    const y = innerRowY[r];
    const h = innerRowH[r];
    for (let c = 0; c < 8; c++) {
      const x = c - 3.5;
      for (let d = 0; d < 8; d++) {
        const z = 3.5 - d; // d=0 is front (+3.5, front face at +4.0)
        const isShell =
          r === 0 || r === 6 || c === 0 || c === 7 || d === 0 || d === 7;
        if (!isShell) continue;

        if (d === 0) {
          const cell = INNER_HEAD_FRONT[r][c];
          // Skip interactive eye voxels (row 5, cols 1,2,5,6); mounted separately in EyeRig
          if (r === 5 && (c === 1 || c === 2 || c === 5 || c === 6)) {
            continue;
          }
          // Slightly proud front face (+0.03) on eye-frame voxels (nose bridge, brows, cheeks, side-hair)
          // so moving irises cleanly tuck behind the frame without ever clipping onto skin
          const isEyeFrame =
            (r === 5 && (c === 0 || c === 3 || c === 4 || c === 7)) ||
            (r === 4 && c >= 1 && c <= 6) ||
            (r === 6 && c >= 1 && c <= 6);
          const zFront = isEyeFrame ? z + 0.04 : z;
          pushCell(
            cell,
            new THREE.Vector3(x, y, zFront),
            new THREE.Vector3(1.0, h, 1.0),
            true
          );
        } else {
          // Side, back, top, bottom inner head shell
          let color: string = PALETTE.hairBlackMid;
          let kind: VoxelCell['kind'] = 'hairBlack';
          if (r === 6) {
            color = d <= 2 ? PALETTE.skinCheekOuter : PALETTE.skinForeheadDeep;
            kind = 'skin';
          } else if (r === 5 && d <= 2) {
            color = PALETTE.hairBlueInner;
            kind = 'hairBlue';
          } else if (r === 4 && d <= 2) {
            color = PALETTE.hairBlueInnerDark;
            kind = 'hairBlue';
          } else if (r === 3 && d <= 1) {
            color = PALETTE.hairBlueShadow;
            kind = 'hairBlue';
          } else if (r <= 1) {
            color = (c + d) % 2 === 0 ? PALETTE.hairBlackLight : PALETTE.hairBlackDark;
            kind = 'hairBlack';
          } else {
            color = PALETTE.hairBlackDark;
            kind = 'hairBlack';
          }
          pushCell(
            { color, kind },
            new THREE.Vector3(x, y, z),
            new THREE.Vector3(1.0, h, 1.0),
            true
          );
        }
      }
    }
  }

  // =========================================================
  // 2. OUTER HAIR LAYER (8 cols x 4 front rows + sides/back/top-sides)
  // =========================================================
  const os = CHARACTER_METRICS.outerScale; // 1.135
  const outerRowY = [2.725, 1.59, 0.455, -0.68];
  const outerFrontZ = CHARACTER_METRICS.outerFrontZ; // 4.02 -> front face at +4.5875

  for (let r = 0; r < OUTER_HAIR_FRONT.length; r++) {
    const y = outerRowY[r];
    for (let c = 0; c < 8; c++) {
      const cell = OUTER_HAIR_FRONT[r][c];
      if (!cell) continue;

      const x = (c - 3.5) * os;
      // Subtle micro-depth offset on blue hair strands for volumetric relief without altering silhouette
      let zOffset = 0;
      if (cell.kind === 'hairBlue') {
        const strandParity = ((c * 3 + r * 5) % 3) - 1;
        zOffset = strandParity * 0.025;
      }

      pushCell(
        cell,
        new THREE.Vector3(x, y, outerFrontZ + zOffset),
        new THREE.Vector3(os, os, os),
        true
      );
    }
  }

  // Wrap outer hair along the left/right sides, top-sides, and back so rotating head looks full 3D
  for (let r = 0; r < 4; r++) {
    const y = outerRowY[r];
    const isBlueSide = OUTER_HAIR_SIDE_BLUE_BY_ROW[r];
    for (let d = 1; d < 8; d++) {
      const z = outerFrontZ - d * os;
      // Left & right side hair locks (stop side blue locks slightly earlier in back like a hairstyle)
      for (const sideCol of [0, 7]) {
        if (r === 3 && d > 3) continue; // front side-burn locks only cover front-side
        const x = (sideCol - 3.5) * os;
        const sideColor = isBlueSide
          ? d <= 2
            ? PALETTE.hairBlueMid
            : PALETTE.hairBlueShadow
          : PALETTE.hairBlackMid;
        const sideCell: VoxelCell = {
          color: sideColor,
          kind: isBlueSide ? 'hairBlue' : 'hairBlack',
          strandGroup: sideCol === 0 ? 0 : 3,
        };
        pushCell(
          sideCell,
          new THREE.Vector3(x, y, z),
          new THREE.Vector3(os, os, os),
          true
        );
      }

      // Back hair (cols 1..6 on d=7)
      if (d === 7) {
        for (let c = 1; c < 7; c++) {
          if (r === 3) continue;
          const x = (c - 3.5) * os;
          const backCell: VoxelCell = {
            color: r === 2 && (c === 2 || c === 5) ? PALETTE.hairBlueShadow : PALETTE.hairBlackDark,
            kind: r === 2 && (c === 2 || c === 5) ? 'hairBlue' : 'hairBlack',
          };
          pushCell(
            backCell,
            new THREE.Vector3(x, y, z),
            new THREE.Vector3(os, os, os),
            true
          );
        }
      }
    }
  }

  // =========================================================
  // 3. INTERACTIVE EYE RIG (Left & Right sockets at Row 5, y = -1.5)
  // =========================================================
  const eyeY = -1.5;
  const eyeSocketLeft = new THREE.Group();
  const eyeSocketRight = new THREE.Group();
  eyeSocketLeft.position.set(-2.0, eyeY, 0);
  eyeSocketRight.position.set(2.0, eyeY, 0);
  headGroup.add(eyeSocketLeft);
  headGroup.add(eyeSocketRight);

  // Dark recessed inner eyelid backing (seen briefly during blink squash)
  const eyelidBackMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6f584d'),
    roughness: 0.85,
  });
  const eyelidBackGeom = new THREE.BoxGeometry(1.98, 0.98, 0.9);
  const leftBack = new THREE.Mesh(eyelidBackGeom, eyelidBackMat);
  leftBack.position.set(-2.0, eyeY, 3.35);
  const rightBack = new THREE.Mesh(eyelidBackGeom, eyelidBackMat);
  rightBack.position.set(2.0, eyeY, 3.35);
  headGroup.add(leftBack, rightBack);

  const scleraGeom = new RoundedBoxGeometry(2.0, 1.0, 0.92, 2, 0.04);
  const scleraMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(PALETTE.eyeSclera),
    roughness: 0.24,
    metalness: 0.0,
    clearcoat: 0.45,
    clearcoatRoughness: 0.2,
  });

  const leftSclera = new THREE.Mesh(scleraGeom, scleraMat);
  leftSclera.position.set(0, 0, 3.46); // front face at +3.92
  leftSclera.castShadow = true;
  leftSclera.receiveShadow = true;

  const rightSclera = new THREE.Mesh(scleraGeom, scleraMat);
  rightSclera.position.set(0, 0, 3.46);
  rightSclera.castShadow = true;
  rightSclera.receiveShadow = true;

  const irisGeom = new RoundedBoxGeometry(1.0, 1.0, 0.96, 2, 0.045);
  const irisMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(PALETTE.eyeIris),
    roughness: 0.26,
    metalness: 0.05,
    emissive: new THREE.Color(PALETTE.eyeIrisEmissive),
    emissiveIntensity: 0.1,
  });

  // At rest, left iris sits at +0.5 inside leftSocket (world x = -1.5, col 2)
  // and right iris sits at -0.5 inside rightSocket (world x = +1.5, col 5)
  const baseLeftIrisX = 0.5;
  const baseRightIrisX = -0.5;

  const leftIris = new THREE.Mesh(irisGeom, irisMat);
  leftIris.position.set(baseLeftIrisX, 0, 3.51); // front face at +3.99 (just behind +4.04 eye-frame)
  leftIris.castShadow = true;
  leftIris.receiveShadow = true;

  const rightIris = new THREE.Mesh(irisGeom, irisMat);
  rightIris.position.set(baseRightIrisX, 0, 3.51);
  rightIris.castShadow = true;
  rightIris.receiveShadow = true;

  eyeSocketLeft.add(leftSclera, leftIris);
  eyeSocketRight.add(rightSclera, rightIris);

  // =========================================================
  // 4. NECK, COLLAR, NAVY TRIM & SHOULDERS (Torso)
  // =========================================================
  // Neck (recessed at z = +1.55 so it sits cleanly under the chin overhang)
  pushCell(
    { color: PALETTE.neckLeft, kind: 'neck' },
    new THREE.Vector3(-0.46, -3.22, 1.55),
    new THREE.Vector3(0.92, 0.65, 2.6),
    false
  );
  pushCell(
    { color: PALETTE.neckRight, kind: 'neck' },
    new THREE.Vector3(0.46, -3.22, 1.55),
    new THREE.Vector3(0.92, 0.65, 2.6),
    false
  );

  // Dark grey collar below neck
  pushCell(
    { color: PALETTE.collarGrey, kind: 'collar' },
    new THREE.Vector3(-0.46, -4.15, 1.65),
    new THREE.Vector3(0.92, 1.2, 2.8),
    false
  );
  pushCell(
    { color: PALETTE.collarGrey, kind: 'collar' },
    new THREE.Vector3(0.46, -4.15, 1.65),
    new THREE.Vector3(0.92, 1.2, 2.8),
    false
  );

  // Navy trim flanking neck & collar
  pushCell(
    { color: PALETTE.navyTrim, kind: 'navy' },
    new THREE.Vector3(-1.42, -3.9, 1.62),
    new THREE.Vector3(1.0, 2.0, 2.9),
    false
  );
  pushCell(
    { color: PALETTE.navyTrim, kind: 'navy' },
    new THREE.Vector3(1.42, -3.9, 1.62),
    new THREE.Vector3(1.0, 2.0, 2.9),
    false
  );

  // Black shoulders (wide blocky arms/torso flanking left & right, angled top visible below eyes)
  for (let side of [-1, 1]) {
    for (let sx = 0; sx < 6; sx++) {
      const bx = side * (2.42 + sx * 1.02);
      pushCell(
        { color: PALETTE.shoulderBlack, kind: 'shoulder' },
        new THREE.Vector3(bx, -3.72, 0.55),
        new THREE.Vector3(1.02, 2.35, 3.6),
        false
      );
    }
  }
  // Upper back torso fill behind neck
  pushCell(
    { color: PALETTE.shoulderBlack, kind: 'shoulder' },
    new THREE.Vector3(0, -3.95, -0.7),
    new THREE.Vector3(4.0, 2.0, 2.0),
    false
  );

  // =========================================================
  // 5. CREATE INSTANCED MESHES & ANIMATION METADATA
  // =========================================================
  const headInstances: AnimatedInstanceRecord[] = [];
  const torsoInstances: AnimatedInstanceRecord[] = [];
  const dummy = new THREE.Object3D();
  const colorObj = new THREE.Color();

  const buildInstancedBucket = (
    items: PendingVoxel[],
    material: THREE.Material,
    parentGroup: THREE.Group
  ): THREE.InstancedMesh | null => {
    if (items.length === 0) return null;
    const im = new THREE.InstancedMesh(unitGeom, material, items.length);
    im.castShadow = true;
    im.receiveShadow = true;

    items.forEach((item, idx) => {
      dummy.position.copy(item.pos);
      dummy.scale.copy(item.scale);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      im.setMatrixAt(idx, dummy.matrix);

      colorObj.set(item.color);
      im.setColorAt(idx, colorObj);

      // Delay slightly staggered top-to-bottom / center-out for crisp voxel assemble wave
      const seed = idx * 1.37 + item.pos.x * 3.1 + item.pos.y * 5.7 + item.pos.z * 2.3;
      const distNorm = Math.min(1, item.pos.length() / 7);
      const record: AnimatedInstanceRecord = {
        mesh: im,
        index: idx,
        restPos: item.pos.clone(),
        restScale: item.scale.clone(),
        restRot: new THREE.Euler(0, 0, 0),
        assembleOffset: seededScatter(seed),
        assembleDelay: distNorm * 0.45 + ((idx % 11) / 11) * 0.2,
        strandGroup: item.strandGroup,
        isHeadPart: item.isHeadPart,
      };
      if (item.isHeadPart) {
        headInstances.push(record);
      } else {
        torsoInstances.push(record);
      }
    });

    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    parentGroup.add(im);
    return im;
  };

  const createdMeshes: THREE.InstancedMesh[] = [];
  const addIf = (m: THREE.InstancedMesh | null) => {
    if (m) createdMeshes.push(m);
  };

  addIf(buildInstancedBucket(buckets.skin, skinMat, headGroup));
  addIf(buildInstancedBucket(buckets.hairBlack, hairBlackMat, headGroup));
  addIf(buildInstancedBucket(buckets.hairBlue, hairBlueMat, headGroup));
  addIf(buildInstancedBucket(buckets.blueTip, blueTipMat, headGroup));
  addIf(buildInstancedBucket(buckets.brow, browMat, headGroup));
  addIf(buildInstancedBucket(buckets.cloth, torsoClothMat, torsoGroup));
  addIf(buildInstancedBucket(buckets.shoulder, shoulderMat, torsoGroup));

  const dispose = () => {
    unitGeom.dispose();
    scleraGeom.dispose();
    irisGeom.dispose();
    eyelidBackGeom.dispose();
    skinMat.dispose();
    hairBlackMat.dispose();
    hairBlueMat.dispose();
    blueTipMat.dispose();
    browMat.dispose();
    torsoClothMat.dispose();
    shoulderMat.dispose();
    scleraMat.dispose();
    irisMat.dispose();
    eyelidBackMat.dispose();
    createdMeshes.forEach((m) => m.dispose());
  };

  return {
    rootGroup,
    headGroup,
    torsoGroup,
    eyeRig: {
      leftSocket: eyeSocketLeft,
      rightSocket: eyeSocketRight,
      leftBack,
      rightBack,
      leftIris,
      rightIris,
      leftSclera,
      rightSclera,
      irisMaterial: irisMat,
      baseLeftIrisX,
      baseRightIrisX,
      baseIrisY: 0,
    },
    headInstances,
    torsoInstances,
    blueTipMaterial: blueTipMat,
    dispose,
  };
}
