import type { BorescopePortKey } from './constants';

export type ViewMode = 'cutaway' | 'bare' | 'cowls' | 'nacelle' | 'xray';
export type QualityTier = 'ULTRA' | 'HIGH' | 'PERF';
export type StudioTheme = 'obsidian' | 'imax' | 'pearl';
export type PlotTab = 'ts' | 'map' | 'thrust' | 'fft';

export interface EngineAppState {
  viewMode: ViewMode;
  stage: string;
  qualityTier: QualityTier;
  studioTheme: StudioTheme;
  plotTab: PlotTab;
  fireModeAugmented: boolean;
  afterburnerMode: boolean;
  fuelSprayDetail: boolean;
  fuelXray: boolean;
  cutawayWidthDeg: number;
  cutawayOffsetDeg: number;
  explodeTarget: number;
  explodeCurrent: number;
  dofEnabled: boolean;
  dofFocusDist: number;
  dofAperture: number;
  flirEnabled: boolean;
  borescopeActive: boolean;
  borescopePort: BorescopePortKey;
  vectorsEnabled: boolean;
  inspectorEnabled: boolean;
  exportActive: boolean;
  exportCancelled: boolean;
}

export const appState: EngineAppState = {
  viewMode: 'cutaway',
  stage: 'all',
  qualityTier: 'ULTRA',
  studioTheme: 'obsidian',
  plotTab: 'ts',
  fireModeAugmented: true,
  afterburnerMode: false,
  fuelSprayDetail: true,
  fuelXray: false,
  cutawayWidthDeg: 115,
  cutawayOffsetDeg: 0,
  explodeTarget: 0.0,
  explodeCurrent: 0.0,
  dofEnabled: false,
  dofFocusDist: 5.4,
  dofAperture: 2.8,
  flirEnabled: false,
  borescopeActive: false,
  borescopePort: 'hpc',
  vectorsEnabled: false,
  inspectorEnabled: true,
  exportActive: false,
  exportCancelled: false,
};
