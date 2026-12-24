/** Who somebody is on the outside. `model` names a mesh in assets/cast.glb. */
export interface Look {
  model: string;
  /** See-through, and lit from within. */
  ghost?: boolean;
  /** No face. Skin where one should be. */
  blank?: boolean;
  /** What shows through when it cracks instead of bruising. */
  ooze?: number;
}

export type Expr = 'calm' | 'angry' | 'hurt' | 'ko' | 'happy' | 'talk' | 'wrong' | 'shock';

/** Body part order shared by the mesh, the ragdoll and the animation. */
export const P = { TORSO: 0, HEAD: 1, UAL: 2, LAL: 3, UAR: 4, LAR: 5, THL: 6, SHL: 7, THR: 8, SHR: 9 } as const;
export const PARTS = 10;

/** Proportions in metres, measured off each mesh by tools/rig_cast.py. */
export interface Dims {
  /** Overall size, 1 being an average adult. */
  s: number;
  hip: number;
  torso: number;
  girth: number;
  head: number;
  ua: number;
  la: number;
  th: number;
  sh: number;
  /** How far the arms have to hang out to clear the sides. */
  splay: number;
}
