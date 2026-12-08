# ReUI sources

Vendored from the ReUI registry (`radix-nova` style) for the project planning editor:

- `gantt/`: Gantt + its headless engine, DnD, recurrence and navigation modules.
- `timeline.tsx`: Radix Timeline for published project milestones with actual completion status.
- `tree.tsx`: Tree primitives built on Headless Tree.
- `icon-placeholder.tsx`: local Lucide-only replacement for ReUI's docs icon switcher.

The Gantt navigation composes the existing shadcn Popover and date input with the ReUI navigation API. The timeline adapts import paths and typography to the project theme. See [ReUI Gantt](https://reui.io/docs/components/radix/gantt), [ReUI Timeline](https://reui.io/docs/components/radix/timeline), and [planning integration](../../../docs/planning-wbs.md).
