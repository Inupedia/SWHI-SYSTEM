export const maxBimFileBytes = 128 * 1024 * 1024;

export interface BimGeometry {
  id: number;
  vertices: Float32Array;
  indices: Uint32Array;
}

export interface BimPlacement {
  geometry: number;
  expressId: number;
  transform: number[];
  color: [number, number, number, number];
}

export interface BimObject {
  id: number;
  type: string;
  name?: string;
  globalId?: string;
  description?: string;
}

export type BimRequest = { kind: 'load'; url: string; size: number } | { kind: 'inspect'; id: number };

export type BimResponse =
  | { kind: 'progress'; stage: 'download' | 'geometry'; current: number; total: number }
  | { kind: 'scene'; schema: string; geometries: BimGeometry[]; placements: BimPlacement[]; truncated: boolean }
  | { kind: 'object'; object: BimObject }
  | { kind: 'error'; message: string };
