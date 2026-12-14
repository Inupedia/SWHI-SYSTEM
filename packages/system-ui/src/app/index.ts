/**
 * @deprecated Legacy 3-pane/studio app layout kit retained for App Factory templates,
 * `services/app-factory/runner/src/engineering-pack.ts`, and design-gate compatibility.
 * New first-party apps should use `AppShell`, `AppShellNavGroup`, `AppShellNavItem`,
 * `ScrollArea`, `EmptyState`, and `Dialog` from `@swhi/system-ui`.
 */
export { AppLayout, type AppLayoutProps } from './layout/AppLayout.js';
export { StudioLayout, type StudioLayoutProps } from './layout/StudioLayout.js';
export { ActionBar, type ActionBarProps } from './layout/ActionBar.js';
export { StatePanel, type StatePanelProps, type AppViewState } from './layout/StatePanel.js';
export { AppToolbar, type AppToolbarProps } from './toolbar/AppToolbar.js';
export {
  Navigator,
  NavigatorSection,
  NavigatorItem,
  type NavigatorProps,
  type NavigatorSectionProps,
  type NavigatorItemProps,
} from './navigator/Navigator.js';
export {
  Inspector,
  InspectorSection,
  InspectorField,
  type InspectorProps,
  type InspectorSectionProps,
  type InspectorFieldProps,
} from './inspector/Inspector.js';
export {
  ResourceBrowserHeader,
  type ResourceBrowserHeaderProps,
  type ResourceViewMode,
} from './resource-browser/ResourceBrowser.js';
export { QuickLook, type QuickLookProps } from './quick-look/QuickLook.js';
