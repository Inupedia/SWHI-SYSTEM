export { cn } from './lib/cn';
export {
  MOTION_DURATIONS,
  MOTION_EASINGS,
  MOTION_SPRINGS,
  EASE_APPLE,
  EASE_LAUNCHPAD,
  EASE_GENIE,
  EASE_DISMISS,
  SPRING_PRESS,
  SPRING_WINDOW,
  SPRING_POPOVER,
  SPRING_DRAWER,
  SPRING_REFLOW,
  SPRING_DOCK_MAGNIFY,
  INSTANT_TRANSITION,
  REDUCED_OPACITY_TRANSITION,
  motionTransitions,
  pickTransition,
} from './lib/motion';
export { notify, messageOf, type FeedbackOptions } from './lib/feedback';
export {
  applySystemAppearance,
  type SystemAppearanceState,
  type SystemFontScale,
} from './lib/appearance';
export {
  SystemUIProvider,
  useEffectiveReduceMotion,
  type SystemUIProviderProps,
} from './provider';
export {
  AppShell,
  AppShellBrand,
  AppShellCollapsibleSection,
  AppShellIdentityFooter,
  AppShellNavGroup,
  AppShellNavItem,
  type AppShellBrandProps,
  type AppShellCollapsibleSectionProps,
  type AppShellNavGroupProps,
  type AppShellNavItemProps,
  type AppShellProps,
  type AppShellUserInfo,
} from './patterns/app-shell';
export {
  ControlSizeContext,
  ControlSizeProvider,
  useControlSize,
  type ControlSize,
  type ControlSizeProviderProps,
} from './ui/control-size';
export {
  AppPage,
  PageHeader,
  PageToolbar,
  PageToolbarContext,
  usePageToolbarContext,
  ToolbarGroup,
  ToolbarButtonGroup,
  ToolbarSeparator,
  ToolbarFilterPopover,
  ToolbarOverflowMenu,
  ContentSurface,
  PageBody,
  PAGE_TOOLBAR_DENSITY_TO_CONTROL_SIZE,
  type AppPageLayout,
  type AppPageWidth,
  type AppPageProps,
  type PageHeaderProps,
  type PageToolbarVariant,
  type PageToolbarDensity,
  type PageToolbarContextValue,
  type PageToolbarSlot,
  type PageToolbarProps,
  type ToolbarGroupProps,
  type ToolbarFilterPopoverProps,
  type ToolbarOverflowMenuProps,
  type ContentSurfaceVariant,
  type ContentSurfaceProps,
  type PageBodyProps,
} from './patterns/page';
export {
  Empty,
  Failure,
  PageLayout,
  Panel,
  SelectControl,
  type ServiceError,
  type SelectSize,
  type SelectWidth,
} from './patterns/patterns';
export { ConfirmProvider } from './patterns/confirm-dialog';
export { useConfirm, type ConfirmFn, type ConfirmOptions } from './patterns/confirm-context';
export {
  FeedbackDialogProvider,
  FeedbackModal,
  useFeedbackDialog,
  type FeedbackDialogController,
  type FeedbackDialogOptions,
  type FeedbackDialogTone,
  type FeedbackModalProps,
} from './patterns/feedback-dialog';
export {
  LogDialog,
  type LogDialogEntry,
  type LogDialogProps,
} from './patterns/log-dialog';
export {
  BUSINESS_RESOURCE_TYPE_LABELS,
  ResourceMentionChip,
  ResourcePickerDialog,
  type ResourceMentionChipProps,
  type ResourcePickerDialogProps,
} from './patterns/resource-picker';
export { WorkspaceToolbar, WorkspaceSearch } from './patterns/workspace';

/* Canonical Production Management shadcn / Animate UI / Radix primitives */
export {
  Accordion, AccordionItem, AccordionTrigger, AccordionContent,
} from './ui/accordion';
export { Alert, AlertTitle, AlertDescription } from './ui/alert';
export {
  AlertDialog, AlertDialogPortal, AlertDialogOverlay, AlertDialogTrigger, AlertDialogContent,
  AlertDialogHeader, AlertDialogFooter, AlertDialogTitle, AlertDialogDescription,
  AlertDialogAction, AlertDialogCancel,
} from './ui/alert-dialog';
export { Avatar, AvatarImage, AvatarFallback } from './ui/avatar';
export {
  UserAvatar, AvatarGroup, getAvatarMonogram, getAvatarToneClass,
  type UserAvatarProps, type UserAvatarSize, type UserAvatarPresence,
  type AvatarGroupProps, type AvatarGroupItem,
} from './ui/user-avatar';
export {
  getPineconeAvatarDataUrl,
  generateRandomPineconeAvatar,
  PINECONE_BACKGROUND_OPTIONS,
  PINECONE_TSHIRT_OPTIONS,
  PINECONE_EXPRESSION_OPTIONS,
  PINECONE_HAIR_OPTIONS,
  PINECONE_CURATED_PRESETS,
  type PineconeOptionMeta,
  type PineconeAvatarPreset,
} from './lib/pinecone-avatar';
export { Badge, badgeVariants, type BadgeProps } from './ui/badge';
export { ToneBadge, type Tone } from './ui/tone-badge';
export {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbPage,
  BreadcrumbSeparator,
  BreadcrumbEllipsis,
} from './ui/breadcrumb';
export {
  Button,
  IconButton,
  buttonVariants,
  type ButtonProps,
  type IconButtonProps,
} from './ui/button';
export { Calendar } from './ui/calendar';
export { Card, CardHeader, CardFooter, CardTitle, CardDescription, CardContent } from './ui/card';
export { Checkbox } from './ui/checkbox';
export { Collapsible, CollapsibleTrigger, CollapsibleContent } from './ui/collapsible';
export {
  ContextMenu,
  ContextMenuTrigger,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuCheckboxItem,
  ContextMenuRadioItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuGroup,
  ContextMenuPortal,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuRadioGroup,
} from './ui/context-menu';
export { DatePicker, type DatePickerProps } from './ui/date-picker';
export { RadioGroup, nextRadioIndex, type RadioOption } from './ui/radio-group';
export {
  Dialog,
  DialogPortal,
  DialogOverlay,
  DialogTrigger,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
} from './ui/dialog';
export {
  Drawer,
  DrawerPortal,
  DrawerOverlay,
  DrawerTrigger,
  DrawerClose,
  DrawerHandle,
  DrawerContent,
  DrawerHeader,
  DrawerFooter,
  DrawerTitle,
  DrawerDescription,
} from './ui/drawer';
export {
  Menubar,
  MenubarMenu,
  MenubarTrigger,
  MenubarContent,
  MenubarItem,
  MenubarSeparator,
  MenubarLabel,
  MenubarCheckboxItem,
  MenubarRadioGroup,
  MenubarRadioItem,
  MenubarPortal,
  MenubarSubContent,
  MenubarSubTrigger,
  MenubarGroup,
  MenubarSub,
  MenubarShortcut,
} from './ui/menubar';
export {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuCheckboxItem,
  DropdownMenuRadioItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuGroup,
  DropdownMenuPortal,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuRadioGroup,
} from './ui/dropdown-menu';
export {
  Empty as EmptyState,
  EmptyHeader,
  EmptyTitle,
  EmptyDescription,
  EmptyContent,
  EmptyMedia,
} from './ui/empty';
export {
  Field,
  FieldLabel,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLegend,
  FieldSeparator,
  FieldSet,
  FieldContent,
  FieldTitle,
} from './ui/field';
export { FileInput } from './ui/file-input';
export { Input, inputVariants, type InputProps, type InputVariantOptions } from './ui/input';
export {
  InputGroup,
  inputGroupVariants,
  InputGroupAddon,
  InputGroupButton,
  InputGroupText,
  InputGroupInput,
  InputGroupTextarea,
} from './ui/input-group';
export { SearchInput, type SearchInputProps } from './ui/search-input';
export { SplitButton, splitButtonVariants, type SplitButtonProps } from './ui/split-button';
export {
  Item,
  ItemMedia,
  ItemContent,
  ItemActions,
  ItemGroup,
  ItemSeparator,
  ItemTitle,
  ItemDescription,
  ItemHeader,
  ItemFooter,
} from './ui/item';
export { Kbd, KbdGroup } from './ui/kbd';
export { Label } from './ui/label';
export {
  Pagination,
  PaginationContent,
  PaginationLink,
  PaginationItem,
  PaginationPrevious,
  PaginationNext,
  PaginationEllipsis,
} from './ui/pagination';
export { HoverCard, HoverCardTrigger, HoverCardContent, HoverCardPortal } from './ui/hover-card';
export { Popover, PopoverTrigger, PopoverContent, PopoverAnchor } from './ui/popover';
export { Progress, type ProgressProps } from './ui/progress';
export { RecordDrawer } from './ui/record-drawer';
export { ScrollArea, ScrollBar } from './ui/scroll-area';
export {
  Select,
  SelectGroup,
  SelectValue,
  SelectTrigger,
  selectTriggerVariants,
  SelectContent,
  SelectLabel,
  SelectItem,
  SelectSeparator,
  SelectScrollUpButton,
  SelectScrollDownButton,
} from './ui/select';
export { Separator } from './ui/separator';
export {
  Sheet,
  SheetPortal,
  SheetOverlay,
  SheetTrigger,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetFooter,
  SheetTitle,
  SheetDescription,
} from './ui/sheet';
export { Sidebar, SidebarContent } from './ui/sidebar';
export { ProgressiveBlur, type ProgressiveBlurProps } from './magicui/progressive-blur';
export { Skeleton } from './ui/skeleton';
export { Slider } from './ui/slider';
export { Toaster } from './ui/sonner';
export { Spinner } from './ui/spinner';
export { Switch } from './ui/switch';
export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
} from './ui/table';
export {
  Tabs,
  TabsList,
  tabsListVariants,
  TabsTrigger,
  TabsContent,
  ScrollableTabsContent,
} from './ui/tabs';
export { Textarea } from './ui/textarea';
export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider } from './ui/tooltip';

/* Additional InupediaOS Desktop & Shared Controls */
export {
  WindowControls,
  WindowResizeHandles,
  WindowTitlebar,
  windowSurfaceClassName,
  windowSurfaceStyle,
  type WindowControlsProps,
  type WindowResizeDirection,
  type WindowSurfaceStyleOptions,
  type WindowTitlebarProps,
} from './windows/window-chrome';
export {
  OPEN_MODAL_OVERLAY_SELECTOR,
  OPEN_OVERLAY_SELECTOR,
  containTabKey,
  isOverlayOpen,
  resolveSurfaceOpener,
} from './lib/focus-trap';
export {
  MiddleTruncate,
  splitMiddleTruncate,
  type MiddleTruncateProps,
} from './primitives/MiddleTruncate';
export { CloseButton, type CloseButtonProps } from './primitives/CloseButton';
export {
  SegmentedControl,
  segmentedControlVariants,
  type SegmentedControlProps,
  type SegmentedOption,
} from './primitives/SegmentedControl';
export { StageTransition, type StageTransitionProps } from './primitives/StageTransition';
export {
  SideInspectorPanel,
  type SideInspectorPanelProps,
} from './primitives/SideInspectorPanel';
export {
  FloatingActionBar,
  type FloatingActionBarProps,
} from './primitives/FloatingActionBar';
export { PreviewModal, type PreviewModalProps } from './primitives/PreviewModal';
export { DropOverlay, type DropOverlayProps } from './primitives/DropOverlay';
export {
  AnimatedDisclosure,
  type AnimatedDisclosureProps,
} from './primitives/AnimatedDisclosure';
export {
  SortableList,
  SortableItem,
  arrayMove,
  type SortableOrientation,
  type SortableListProps,
  type SortableItemProps,
  type SortableItemRenderState,
} from './dnd/index';
export { GlassPanel, type GlassPanelProps } from './components/GlassPanel';
export { BrandLogo, type BrandLogoProps } from './components/BrandLogo';
export { AppIcon, type AppIconProps } from './components/AppIcon';
export {
  GlassSearchField,
  type GlassSearchFieldProps,
} from './components/SearchField';
export {
  SettingsGroup,
  SettingsRow,
  type SettingsGroupProps,
  type SettingsRowProps,
} from './components/SettingsGroup';
export {
  WallpaperLayer,
  getWallpaperTopTone,
  type WallpaperLayerProps,
} from './components/WallpaperLayer';
export {
  FileAttachmentField,
  type FileAttachmentFieldProps,
} from './components/FileAttachmentField';
export {
  ThemeAuthMascot, ThemeClickParticleGlyph, ThemeDockChrome, ThemeMascotActor,
  ThemeMenubarEmblemBadge, ThemeSpotlightChrome, ThemeWidgetFrameOverlay, ThemeWindowChrome,
  type ThemeAuthMascotProps, type ThemeDockChromeProps, type ThemeMascotActorProps,
  type ThemeMenubarEmblemBadgeProps, type ThemeSpotlightChromeProps,
  type ThemeWidgetFrameOverlayProps, type ThemeWindowChromeProps,
} from './components/ThemeShellChrome';
export { ThemedEmoji, renderTextWithThemedEmojis, type ThemedEmojiProps } from './components/ThemedEmoji';
export { useActiveThemeMeta, type ActiveThemeDomState } from './hooks/useActiveThemeMeta';
export { THEME_VISUAL_PACKS, getThemeSceneAnchors, getThemeVisualPack } from './themes/registry';
export {
  THEME_CORE_EMOJIS, THEME_CORE_EMOJI_SET, type MascotActionState, type SceneAnchorDefinition,
  type ThemeAuthPeekProps, type ThemeCoreEmoji, type ThemeEmojiGlyphProps, type ThemeMascotRigProps,
  type ThemeSceneWallpaperProps, type ThemeSpotlightPeekProps, type ThemeVisualPack,
} from './themes/types';
export {
  AppLayout, StudioLayout, ActionBar, StatePanel, AppToolbar,
  Navigator, NavigatorSection, NavigatorItem, Inspector, InspectorSection, InspectorField, QuickLook,
  type AppLayoutProps, type StudioLayoutProps, type ActionBarProps, type StatePanelProps,
  type AppViewState, type AppToolbarProps, type NavigatorProps, type NavigatorSectionProps,
  type NavigatorItemProps, type InspectorProps, type InspectorSectionProps,
  type InspectorFieldProps, type QuickLookProps,
} from './app/index';
export {
  WIDGET_SIZE_META, WIDGET_SIZE_ORDER, formatWidgetSizeLabel,
  CalendarWidgetRenderer, ClockWidgetRenderer, StandardWidgetRenderer,
  WidgetHeaderAction, WidgetInvalidFallback,
  type WidgetSizeMeta, type CalendarWidgetRendererProps, type ClockWidgetRendererProps,
  type StandardWidgetRendererProps, type WidgetHeaderActionProps,
} from './widgets/index';
