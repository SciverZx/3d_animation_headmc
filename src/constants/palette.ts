/**
 * Color palette and exact pixel grids extracted from the reference PNG.
 * Every hex color was sampled directly from the reference pixels so the 3D
 * character preserves 100% visual likeness while benefiting from PBR shading.
 */

export const PALETTE = {
  // Jet-black hair & brows (with subtle depth variance so rim lights catch edges)
  hairBlackDark: '#030303',
  hairBlackMid: '#040405',
  hairBlackLight: '#060606',
  browBlack: '#020104',
  browBlackSoft: '#030206',

  // Cyan-blue hair & bangs (subtle per-voxel variation matching reference)
  hairBlueBright: '#015f91',
  hairBlueMid: '#01588a',
  hairBlueDeep: '#015183',
  hairBlueShadow: '#014b7d',
  hairBlueInner: '#014472',
  hairBlueInnerDark: '#003e69',

  // Skin tones (warm cream-peach center, rosy outer cheeks, shaded forehead/nose)
  skinCenter: '#b5a398',
  skinCheekMid: '#b19386',
  skinCheekOuter: '#ae8c7d',
  skinForeheadGap: '#917a6c',
  skinForeheadDeep: '#886e61',
  skinNoseLeft: '#8b7266',
  skinNoseRight: '#93796d',

  // Eyes (symmetrical 1-row pixel layout)
  eyeSclera: '#9fa2a3',
  eyeIris: '#015f91',
  eyeIrisEmissive: '#0077b6',

  // Neck, collar & torso
  neckLeft: '#513c33',
  neckRight: '#544841',
  collarGrey: '#4f5455',
  navyTrim: '#002845',
  shoulderBlack: '#050507',
  shoulderTopCatchlight: '#0b0c0e',
} as const;

export type VoxelMaterialKind =
  | 'skin'
  | 'hairBlack'
  | 'hairBlue'
  | 'brow'
  | 'sclera'
  | 'iris'
  | 'neck'
  | 'collar'
  | 'navy'
  | 'shoulder';

export interface VoxelCell {
  color: string;
  kind: VoxelMaterialKind;
  /** Optional subtle strand index for outer blue hair animation */
  strandGroup?: number;
  /** True if voxel is on the upper tips of the blue hair (for faint emissive tip accent) */
  isBlueTip?: boolean;
}

const HB_D: VoxelCell = { color: PALETTE.hairBlackDark, kind: 'hairBlack' };
const HB_M: VoxelCell = { color: PALETTE.hairBlackMid, kind: 'hairBlack' };
const HB_L: VoxelCell = { color: PALETTE.hairBlackLight, kind: 'hairBlack' };

const BR_1: VoxelCell = { color: PALETTE.browBlack, kind: 'brow' };
const BR_2: VoxelCell = { color: PALETTE.browBlackSoft, kind: 'brow' };

const BL_B = (strandGroup?: number, isBlueTip = false): VoxelCell => ({
  color: PALETTE.hairBlueBright,
  kind: 'hairBlue',
  strandGroup,
  isBlueTip,
});
const BL_M = (strandGroup?: number, isBlueTip = false): VoxelCell => ({
  color: PALETTE.hairBlueMid,
  kind: 'hairBlue',
  strandGroup,
  isBlueTip,
});
const BL_D = (strandGroup?: number): VoxelCell => ({
  color: PALETTE.hairBlueDeep,
  kind: 'hairBlue',
  strandGroup,
});
const BL_S = (strandGroup?: number): VoxelCell => ({
  color: PALETTE.hairBlueShadow,
  kind: 'hairBlue',
  strandGroup,
});
const BL_IN: VoxelCell = { color: PALETTE.hairBlueInner, kind: 'hairBlue' };
const BL_IND: VoxelCell = { color: PALETTE.hairBlueInnerDark, kind: 'hairBlue' };

const SK_C: VoxelCell = { color: PALETTE.skinCenter, kind: 'skin' };
const SK_CM: VoxelCell = { color: PALETTE.skinCheekMid, kind: 'skin' };
const SK_CO: VoxelCell = { color: PALETTE.skinCheekOuter, kind: 'skin' };
const SK_FG: VoxelCell = { color: PALETTE.skinForeheadGap, kind: 'skin' };
const SK_NL: VoxelCell = { color: PALETTE.skinNoseLeft, kind: 'skin' };
const SK_NR: VoxelCell = { color: PALETTE.skinNoseRight, kind: 'skin' };

const SCL: VoxelCell = { color: PALETTE.eyeSclera, kind: 'sclera' };
const IRS: VoxelCell = { color: PALETTE.eyeIris, kind: 'iris' };

/**
 * INNER HEAD FRONT GRID (8 columns x 7 rows, top -> bottom)
 * Row 0: Top black crown (sticks out slightly above outer hair layer, matching y=7..43)
 * Row 1..2: Upper head behind outer hair
 * Row 3: Forehead (col 2 exposed through the bangs gap!)
 * Row 4: Brows & nose bridge
 * Row 5: Eyes (sclera + iris + nose + inner side-hair)
 * Row 6: Lower face / cheeks & chin (no mouth)
 */
export const INNER_HEAD_FRONT: VoxelCell[][] = [
  // Row 0 (top black crown)
  [HB_L, HB_L, HB_D, HB_L, HB_M, HB_M, HB_L, HB_L],
  // Row 1 (behind outer row 0)
  [HB_M, HB_M, BL_M(), HB_M, HB_D, BL_B(), HB_M, HB_D],
  // Row 2 (behind outer row 1)
  [BL_IN, HB_D, BL_M(), HB_D, BL_B(), BL_M(), HB_M, BL_IN],
  // Row 3 (forehead - col 2 is the exposed skin gap)
  [BL_IN, SK_FG, SK_FG, SK_FG, SK_FG, SK_FG, SK_FG, BL_IN],
  // Row 4 (brows & nose bridge)
  [BL_IND, BR_1, BR_2, SK_NL, SK_NR, BR_1, BR_1, BL_IND],
  // Row 5 (eyes - animated sclera & iris are mounted separately at cols 1,2 and 5,6)
  [BL_IN, SCL, IRS, SK_C, SK_C, IRS, SCL, BL_IND],
  // Row 6 (cheeks & chin)
  [SK_CO, SK_CM, SK_C, SK_C, SK_C, SK_C, SK_CM, SK_CO],
];

/**
 * OUTER HAIR LAYER FRONT GRID (8 columns x 4 rows, top -> bottom)
 * Sits slightly proud of the inner head (z_front = +4.55, voxel scale ~1.13x)
 * Row 0: Black hair with 2 blue spikes (col 2 & col 5)
 * Row 1: Alternating black & blue locks (cols 0,2,4,5,7 blue)
 * Row 2: Horizontal blue bangs with ONE gap at col 2 exposing forehead skin!
 * Row 3: Side hair locks hanging down on cols 0 & 7 to upper-eye level
 */
export const OUTER_HAIR_FRONT: (VoxelCell | null)[][] = [
  // Row 0 (top spikes)
  [HB_M, HB_M, BL_M(1, true), HB_M, HB_D, BL_B(2, true), HB_M, HB_D],
  // Row 1 (upper hair)
  [BL_M(0, true), HB_D, BL_M(1), HB_D, BL_B(2, true), BL_M(2), HB_M, BL_M(3, true)],
  // Row 2 (bangs with col 2 gap!)
  [BL_D(0), BL_B(4), null, BL_B(5), BL_M(5), BL_D(6), BL_S(6), BL_D(3)],
  // Row 3 (side locks framing brows/upper eyes)
  [BL_S(0), null, null, null, null, null, null, BL_S(3)],
];

/**
 * Side and back pattern helpers for 3D completeness when rotating/parallaxing.
 * Rows 0..3 correspond to Outer Hair Rows 0..3.
 */
export const OUTER_HAIR_SIDE_BLUE_BY_ROW = [false, true, true, true] as const;

/**
 * Character structural dimensions (in inner-head voxel units)
 */
export const CHARACTER_METRICS = {
  innerCols: 8,
  innerRows: 7,
  innerDepth: 8,
  outerScale: 1.135,
  outerFrontZ: 4.02, // front face center of outer layer blocks
  bevelRadius: 0.045,
  bevelSegments: 2,
} as const;
