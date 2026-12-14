export interface DockAutoHideState {
  autoHide: boolean;
  hovered: boolean;
  focusWithin: boolean;
  menuOpen: boolean;
  dragging: boolean;
}

/**
 * Determines whether the Dock should stay hidden off-screen in `autoHide` mode.
 * Keyboard focus entering the Dock (`focusWithin`) always reveals it so Tab
 * navigation never lands on invisible off-screen buttons.
 */
export function isDockHiddenByAutoHide(state: DockAutoHideState): boolean {
  return (
    state.autoHide &&
    !state.hovered &&
    !state.focusWithin &&
    !state.menuOpen &&
    !state.dragging
  );
}
