# Engineering entry — read this first

You are working inside a generated SWHI application workspace. This file is the
only mandatory engineering reference. **Do not crawl `node_modules/`, do not
dump directories, and do not read the long platform documents unless this page
sends you there.** The component index and the real source are enough.

## Standard project shape

```
src/App.tsx            main product UI (Design starts here; Build continues here)
src/index.css          theme import + app layout classes only
src/components/        optional product components
src/state.ts           optional pure domain state + reducers
src/hooks/useWorkspaceSession.ts   host handshake + theme binding (keep it)
tests/                 meaningful Vitest tests
app.manifest.json      host-assigned identity; entry stays <origin>/__gw/app/, appearance uses supportedModes
vendor/@swhi/system-ui read-only component source when you need exact props
.factory/              host evidence (plan, criteria, this file); never shipped
```

## One verification command

```bash
node .factory/verify.mjs --design          # Design phase: acceptance + design static checks
node .factory/verify.mjs --static          # Build phase: acceptance + static checks + tsc --noEmit
node .factory/verify.mjs --acceptance-only # acceptance JSON schema only
```

It prints a short JSON summary and writes full logs under
`.factory/verify-logs/`. Read a log only when the summary reports a failure.
Do **not** run `vitest` or `vite` directly inside the Landlock sandbox: the trusted Runner executes isolated Vitest tests and Vite production builds right after Build finishes.

## Non-negotiable rules

- React 19 + TypeScript + Vite, one source tree. Design and Build share it; never
  create a parallel HTML/CSS/JS prototype.
- Import every control, icon, layout primitive, and feedback surface from the
  public `@swhi/system-ui` barrel. Never hand-write `<button>`, `<input>`,
  `<select>`, `<textarea>`, `<dialog>`, `<details>`, `<progress>`, or `<table>` in JSX.
- Never hand-roll `fixed inset-0` custom modal overlays, backdrops, or floating bars.
  Use `@swhi/system-ui`'s `Dialog` / `PreviewModal`, `AlertDialog`, `DropOverlay`,
  `SideInspectorPanel`, `FloatingActionBar`, `AnimatedDisclosure` / `Collapsible`,
  and `StageTransition`.
- Build standard workspace pages with `<AppPage>`, `<PageHeader>`, `<PageToolbar>`,
  `<ContentSurface>`, and `<SearchInput>` from `@swhi/system-ui`. Never import or
  render desktop-shell-only `GlassSearchField` (or legacy removed `SearchField`).
- Control sizing comes from `ControlSizeContext` (provided automatically by
  `<PageToolbar>` and `<PageHeader actions>`) or component `size` props — never
  add manual `h-6..12`, `h-[Npx]`, or `size-7..10` classes on `@swhi/system-ui`
  controls (`Button`, `IconButton`, `Input`, `InputGroup`, `SearchInput`,
  `SelectTrigger`, `SelectControl`, `SegmentedControl`, `TabsList`, `DatePicker`,
  `SplitButton`).
- Let `AppShell`/`AppPage` and `@swhi/system-ui/theme.css` own the unified page
  canvas (`#ffffff` light / `#12151d` dark). Never add `bg-*` canvas overrides on
  `<AppPage>`/`<WorkspaceTransition>` or override `body { background: ... }` in CSS.
- Reuse public shared components wherever an equivalent exists. Include interactive
  controls when required by the product flows and verify those flows in acceptance.
- Use semantic tokens/classes only for all UI chrome (`bg-background`, `bg-card`, `text-foreground`,
  `text-muted-foreground`, `text-page-title`, `text-section-title`, `text-body`,
  `text-control`, `text-supporting`, `border-border`, …). Never hardcode hex/rgb/hsl
  colours in CSS or UI JSX `className`/`style`, never use raw Tailwind palette classes (`bg-blue-500`, `text-gray-600`,
  `bg-white`, `text-black`, etc.), and never redefine global theme variables. For HTML5 Canvas 2D games or charts, place rendering palettes/sprites in pure `.ts` modules (e.g. `src/game/renderer.ts`).
- Keep `<SystemUIProvider>` in `src/main.tsx` and keep the `useWorkspaceSession`
  hook (or an equivalent shared theme binding). The app must react to `data-theme`,
  `data-font-scale`, `data-material`, and `data-high-contrast` changes without reloading.
- Interaction consistency: use `AlertDialog` (with `AlertDialogAction variant="destructive"`)
  for destructive confirmations (delete/clear/reset), `Dialog` for forms, `PreviewModal`
  for full-viewport previews, `AnimatedDisclosure` / `Collapsible` for expandable sections,
  `SideInspectorPanel` for slide-in detail inspectors, `FloatingActionBar` for floating
  multi-select action bars, `StageTransition` for view transitions, `ToneBadge`
  for semantic status pills, `ScrollArea` for scrollable panels, and `notify` from
  `@swhi/system-ui` for toast feedback (never import `sonner` directly).
- Keep all user text plain text. No `eval`, `new Function`,
  `dangerouslySetInnerHTML`, `innerHTML`, `document.write`, remote scripts, or
  network calls at runtime.
- Every interactive control needs an accessible name. Keep keyboard focus
  visible and the layout usable at 400×320.
- Persist only product data required by the frozen requirement. Use a namespaced
  `localStorage` key with `try/catch`. Never store credentials, sessions, or
  platform identity.
- Do not change the frozen acceptance criteria, the manifest identity, or the
  host-owned fields of `app.manifest.json`.

## Acceptance contract (schemaVersion 2)

Each criterion needs at least one **assertion** step. A criterion made only of
`click`/`fill`/`press` steps is invalid and will be rejected before QA.

| Action | Fields | Meaning |
| --- | --- | --- |
| `click` | `target` | click an element |
| `fill` | `target`, `value` | replace an input value |
| `press` | `target`, `value` (key) | press a key, e.g. `Enter`, `Space`, `ArrowRight` |
| `holdKey` | `value` (key), optional `target`, `durationMs` (50–1500) | hold a key for game movement/jumping |
| `wait` | `durationMs` (50–2000) | bounded wait for physics/animation frame |
| `select` | `target`, `value` | select an option by value/label |
| `check` | `target`, `checked` (default true) | check/uncheck |
| `reload` | — | reload the host + app (use for persistence) |
| `expectVisible` | `target` | element becomes visible |
| `expectHidden` | `target` | element becomes hidden/removed |
| `expectText` | `target`, `value`, `match` (`contains`\|`exact`\|`regex`) | visible text assertion |
| `expectValue` | `target`, `value`, `match` | input value assertion |
| `expectCount` | `target`, `value` (0–200) | number of matches |
| `expectEqual` | `target`, `value`, `field` (`text`\|`value`) | exact comparison |
| `expectNumber` | `target`, `value`, `tolerance`, `field` | numeric comparison |
| `expectAttribute` | `target`, `attribute`, `value`, `match` | assert `data-*`/`aria-*` attribute |

Targets: `{ "by": "role", "role": "button", "name": "Save" }`, or `label`,
`text`, `testId`, `placeholder`. Add `data-testid` to stable controls and use
`testId` for actions; use `role` + accessible name for business assertions.
`expectText` uses `contains` by default; use `expectEqual`/`expectNumber` when
the exact result matters (never accept `114` for `14`).

A valid criterion shape:

```json
{
  "id": "AC-02",
  "statement": "Adding an item shows it in the list after reload",
  "requirementRefs": ["REQ-01"],
  "severity": "blocker",
  "verification": {
    "kind": "browser",
    "steps": [
      { "action": "fill", "target": { "by": "testId", "value": "item-name" }, "value": "Milk" },
      { "action": "click", "target": { "by": "role", "role": "button", "name": "Add" } },
      { "action": "reload" },
      { "action": "expectText", "target": { "by": "testId", "value": "item-list" }, "value": "Milk", "match": "contains" }
    ]
  }
}
```

`.factory/acceptance-example.json` is a job-bound, schema-valid example. Copy the
structure, replace statements/refs/steps with the real requirement, and keep the
host-filled `jobId`/`requirementSha256`.

## Component API cheatsheet

These are standard shadcn/Radix APIs. Use them directly; **do not open vendor
source or `theme.css` to rediscover them**. Typecheck (`node .factory/verify.mjs
--quick`) will catch a wrong prop.

```tsx
<Button variant="default|secondary|outline|ghost|destructive" size="sm|default|lg" disabled>
<Input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="..." />
<Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} />
<Label htmlFor="name">任务名称</Label>
<Checkbox id="done-1" checked={done} onCheckedChange={(value) => setDone(value === true)} />
<Switch checked={on} onCheckedChange={setOn} />

<Select value={priority} onValueChange={setPriority}>
  <SelectTrigger id="priority" aria-label="优先级"><SelectValue /></SelectTrigger>
  <SelectContent>
    <SelectItem value="high" aria-label="high">高</SelectItem>
    <SelectItem value="medium" aria-label="medium">中</SelectItem>
    <SelectItem value="low" aria-label="low">低</SelectItem>
  </SelectContent>
</Select>

<Card><CardHeader><CardTitle>...</CardTitle><CardDescription>...</CardDescription></CardHeader>
  <CardContent>...</CardContent><CardFooter>...</CardFooter></Card>

<Tabs value={filter} onValueChange={setFilter}>
  <TabsList><TabsTrigger value="all">全部</TabsTrigger></TabsList>
  <TabsContent value="all">...</TabsContent>
</Tabs>

<Badge variant="default|secondary|outline|destructive">高</Badge>
<ToneBadge tone="neutral|success|warning|danger|info|brand">进行中</ToneBadge>
<Progress value={40} />
<ScrollArea className="h-64">...</ScrollArea>
<EmptyState><EmptyHeader><EmptyTitle>暂无任务</EmptyTitle>
  <EmptyDescription>添加第一条任务开始。</EmptyDescription></EmptyHeader></EmptyState>

<AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
  <AlertDialogContent>
    <AlertDialogHeader>
      <AlertDialogTitle>确认删除？</AlertDialogTitle>
      <AlertDialogDescription>删除后无法恢复。</AlertDialogDescription>
    </AlertDialogHeader>
    <AlertDialogFooter>
      <AlertDialogCancel>取消</AlertDialogCancel>
      <AlertDialogAction variant="destructive" onClick={handleDelete}>删除</AlertDialogAction>
    </AlertDialogFooter>
  </AlertDialogContent>
</AlertDialog>

// Unified SDK page skeleton (preferred for workspace, list, and dashboard apps):
// <AppPage>
//   <PageHeader title="..." description="..." actions={<Button>新建</Button>} />
//   <PageToolbar
//     variant="standalone"
//     search={<SearchInput value={query} onChange={setQuery} placeholder="搜索…" />}
//     filters={<SelectControl value={status} onValueChange={setStatus} options={...} />}
//     end={<SegmentedControl value={view} onValueChange={setView} options={...} />}
//   />
//   <ContentSurface>...</ContentSurface>
// </AppPage>
// Motion & overlay primitives from @swhi/system-ui (never hand-roll <details> or fixed inset-0):
// <AnimatedDisclosure title="详情">...</AnimatedDisclosure>
// <SideInspectorPanel open={open} width={360}>...</SideInspectorPanel>
// <FloatingActionBar visible={selectedCount > 0} ariaLabel="批量操作">...</FloatingActionBar>
// <PreviewModal open={previewOpen} onClose={close} ariaLabel="预览">...</PreviewModal>
// <StageTransition viewKey={activeView}>...</StageTransition>
// <StatePanel state="empty|loading|error" title="..." description="..." />
// Toast feedback (requires <SystemUIProvider> in src/main.tsx): notify.success('已保存')
```

- `Field`/`FieldLabel`/`FieldDescription`/`FieldError` wrap form rows when you want
  consistent spacing; plain `Label` + `Input` is also fine.
- Use `data-testid` on the input, list container, count, and buttons. Example:
  `<Input data-testid="task-name" ... />`, `<ul data-testid="task-list">`.
- Accessible names: give icon-only buttons `aria-label`; give selects an
  `aria-label` or a `<Label htmlFor>`; wrap checkboxes in a label or use
  `aria-label="完成 任务名"`.
- For a compact filter, `SegmentedControl` or `Tabs` are both acceptable.

## Acceptance coverage rules

- Every enumerated option (priority 高/中/低, filter 全部/进行中/已完成, status values) needs at least
  one criterion that selects and asserts it.
- Persistence: after `reload`, assert every persisted field the requirement names (name, priority,
  completed state, order, count), not just presence.
- Delete: remove one item while another remains; assert the survivor, the new count, and the empty
  state only when the last item is removed.
- Use unique per-row `data-testid` values or text-scoped targets when multiple rows can match.
- Platform presentation (theme, font scale, high contrast, 400×320), Launchpad installation, and
  manifest identity are covered by the fixed QA matrix/system integration, not product criteria.

## Engineering recipe

1. Read `.factory/job-context.json`, this file, `.factory/component-index.md`,
   the frozen criteria, and `src/App.tsx`. Nothing else is required.
2. Put domain rules or game engines in pure Node-compatible TypeScript modules (`src/state.ts` or `src/game/engine.ts`), unit-test them in `tests/` (Node Vitest environment — no DOM/Canvas required), and keep React components thin. For multi-level games, store level definitions as compact ASCII/blueprint data split across small modules in `src/game/levels/`.
3. Use `localStorage` for persistence; hydrate on mount; write after every
   mutation. Handle malformed stored JSON. Add a `reload` acceptance step when
   the requirement mentions persistence.
4. Use `data-testid` on inputs, lists, totals, HUD metrics, and key actions. Keep labels and
   button names stable and human-readable.
5. Verify once before finishing: run `node .factory/verify.mjs --design` in Design, or `node .factory/verify.mjs --static` in Build.

## Finish

Run `node .factory/verify.mjs --static` (Build) or `node .factory/verify.mjs --design` (Design) once. Do not paste long command logs into your
reply. Report a short factual summary: changed files, commands, remaining risks.
