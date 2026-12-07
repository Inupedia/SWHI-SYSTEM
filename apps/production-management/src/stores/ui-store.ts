import { create } from 'zustand';
import type { ResourceViewMode } from '@swhi/system-ui';

export type ReviewScenario = 'normal' | 'empty' | 'loading' | 'error' | 'forbidden';
export type LibraryCollection = 'all' | 'mine' | 'favorites' | 'recent' | 'attention';

interface S01UiState {
  navigatorOpen: boolean;
  inspectorOpen: boolean;
  libraryViewMode: ResourceViewMode;
  libraryCollection: LibraryCollection;
  librarySearch: string;
  libraryStageFilter: string;
  selectedProjectId: string | null;
  quickLookOpen: boolean;
  scenario: ReviewScenario;
  toggleNavigator: () => void;
  toggleInspector: () => void;
  setInspectorOpen: (open: boolean) => void;
  setLibraryViewMode: (mode: ResourceViewMode) => void;
  setLibraryCollection: (col: LibraryCollection) => void;
  setLibrarySearch: (q: string) => void;
  setLibraryStageFilter: (stage: string) => void;
  setSelectedProjectId: (id: string | null) => void;
  setQuickLookOpen: (open: boolean) => void;
  setScenario: (scenario: ReviewScenario) => void;
}

/**
 * Pure UI state store (layout, collapse state, active selection, filters, review scenario).
 * Strictly contains ZERO business database mutations (all business data goes through ProductionRepository).
 */
export const useS01UiStore = create<S01UiState>((set) => ({
  navigatorOpen: true,
  inspectorOpen: true,
  libraryViewMode: 'table',
  libraryCollection: 'all',
  librarySearch: '',
  libraryStageFilter: '全部阶段',
  selectedProjectId: 'proj-hydropower-01',
  quickLookOpen: false,
  scenario: 'normal',
  toggleNavigator: () => set((s) => ({ navigatorOpen: !s.navigatorOpen })),
  toggleInspector: () => set((s) => ({ inspectorOpen: !s.inspectorOpen })),
  setInspectorOpen: (open) => set({ inspectorOpen: open }),
  setLibraryViewMode: (mode) => set({ libraryViewMode: mode }),
  setLibraryCollection: (col) => set({ libraryCollection: col }),
  setLibrarySearch: (q) => set({ librarySearch: q }),
  setLibraryStageFilter: (stage) => set({ libraryStageFilter: stage }),
  setSelectedProjectId: (id) => set({ selectedProjectId: id }),
  setQuickLookOpen: (open) => set({ quickLookOpen: open }),
  setScenario: (scenario) => set({ scenario }),
}));
