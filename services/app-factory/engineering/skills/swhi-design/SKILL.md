---
name: swhi-design
description: Use in the Design phase of the SWHI App Factory pipeline after plan.md and acceptance-criteria.json exist, when the interface must be grounded in the real @swhi/system-ui inventory, window/keyboard/accessibility constraints must be decided, and a runnable prototype under prototype/ must demonstrate layout and core interaction before Build. Use when an app needs design decisions, theme-token usage, focus order, and a prototype that does not import third-party UI.
---

# swhi-design — ground the design in the real platform, then prototype it

This skill is the second Design-phase skill. It reads the frozen plan and inspects the **actual**
template and component inventory. It produces design decisions and a runnable prototype. It does not
implement the final app: `swhi-build` owns `src/` and `tests/`.

## Inputs and read-only inspection

Read, in this order:

1. The frozen requirement and feedback (never rewrite them).
2. `.factory/plan.md` and `.factory/acceptance-criteria.json`.
3. The real workspace template: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`,
   `src/main.tsx`, `src/App.tsx`, `src/index.css`, `src/hooks/useWorkspaceSession.ts`,
   `app.manifest.json`.
4. The public surface of `@swhi/system-ui`: `packages/system-ui/src/index.ts` (or the vendored copy
   at `vendor/@swhi/system-ui/src/index.ts`), `src/styles/theme.css`, and the concrete component
   files you intend to use. Also inspect `DESIGN.md` when available.
5. SDK/theme usage in `apps/files/src/features/auth/useFilesSession.ts` and the SDK sample
   `examples/sdk-test-app/src/App.tsx` when a read-only platform snapshot is mounted.

Do not assume a component exists because it is common elsewhere. Grep the barrel and the file. If a
needed primitive is missing from the public entries, record a platform-contribution dependency and
design a compliant composition from existing controls — do not import another UI library.

## Decisions to make (and write down)

Record these in `.factory/design-decisions.md` (short) and fold the normative parts into
`.factory/plan.md` if the plan omitted them.

- **Window layout.** Minimum supported width/height (concrete px, ≥ 320 wide; state the exact value
  the manifest will use), default window size, standard vs scientific geometry, history placement,
  and what collapses/scrolls at minimum width. No clipped controls, no horizontal page scroll, no
  overlapping focus targets.
- **Keyboard path.** Digit keys, `+ - * / ( ) . % ^`, Enter/`=`, Backspace, Escape/C, and scientific
  keys (sin, cos, tan, log, ln, sqrt, π, e) if the plan includes them. Define what happens when a
  modifier is held, when focus is on a button vs the display, and how mode switching works from the
  keyboard. Keys must not be intercepted by the host for normal typing; no global preventDefault
  outside the app surface.
- **Focus.** Initial focus target on open and after reset, visible `focus-visible` ring using the
  semantic `--ring` token, focus order that follows visual order, no focus trap, no `tabIndex > 0`,
  and a reachable "skip" path to history/clear if the grid is large. After an error, focus stays on
  the display or the error action, never disappears.
- **Accessible names.** Every control has a stable role + accessible name: digits by their symbol,
  `加`, `减`, `乘`, `除`, `左括号`, `右括号`, `小数点`, `百分号`, `幂`, `等于`, `退格`, `清除`,
  `正弦`, `余弦`, `正切`, `常用对数`, `自然对数`, `平方根`, `圆周率`, `自然常数`, `角度制`,
  `弧度制`, `复制结果`, `清除历史`. Display is a labelled `status`/output region with an
  `aria-label`; errors use `role="alert"` and plain text. Do not rely on an icon alone.
- **Theme tokens.** Use semantic classes/tokens (`bg-background`, `text-foreground`, `text-muted-
  foreground`, `border-border`, `bg-card`, `bg-primary`, `text-primary-foreground`, `ring-ring`,
  `danger`, `success`, `--font-app`, spacing/radius tokens). No hard-coded hex colors, no redefining
  global theme variables, no local shadcn copies. Theme changes must restyle without reloading the
  iframe and must preserve expression/history state.
- **Light / dark / accent / font / material.** Verify `theme.css` behavior for `.dark`, custom accent
  (`--primary` and related tokens), compact/default/large font scale, liquid-glass/solid/other
  material, reduced motion, reduced transparency, and high contrast. State which are full-token
  supported and which gracefully degrade. Prefer density from layout tokens over inline pixel
  styles.
- **Component inventory.** Table: need | chosen public component | import | reason | fallback. Use
  `Button`, `SegmentedControl`, `ScrollArea`, `EmptyState`, `Kbd`, `Tooltip`, `Separator`,
  `Badge`, `Field`/`Label` where they fit. Buttons in the keypad should be real `<button>` or
  `Button`; do not build div click targets.

## Prototype contract

Write a runnable prototype under `.factory/prototype/`:

- `.factory/prototype/index.html` is the entry; local CSS/JS/assets are allowed and must be relative.
  A single self-contained HTML file is acceptable if it stays readable.
- It must run by opening the file (or a static server) with **no build step and no package
  installation**. Plain HTML/CSS/JS is acceptable and preferred over a framework.
- It must **not** import third-party UI libraries, the SDK, or the vendored packages. Use plain
  elements + CSS custom properties with fallbacks (`var(--primary, #2563eb)`) to emulate platform
  tokens; this is a prototype, not the shipping implementation.
- It must demonstrate the real layout at minimum and default widths and the primary interaction:
  digit/operator entry, evaluate, error state, standard/scientific switch, history list, clear, and
  at least one theme state (light and dark via a toggle or `prefers-color-scheme`). Buttons may use
  a simplified evaluator only to show states; keep it clearly marked as prototype-only and never
  copy it into `src/`.
- No fake screenshots, no stubbed "it looks right" claims. If a state cannot be demonstrated, list
  it as open for Build.
- Add `.factory/prototype/README.md` with run instructions and known gaps.

## Checklist before finishing

- [ ] Every chosen component/import exists in the real inventory and is a public entry.
- [ ] Minimum width/height, default size, and overflow behavior are concrete.
- [ ] Keyboard map, focus order, initial focus, and accessible names are written down.
- [ ] Token usage is semantic; no hard-coded brand colors or local UI copies.
- [ ] Light/dark, accent, font scale, material, reduced motion, and high contrast are addressed.
- [ ] Prototype opens without install/build and demonstrates layout + core interaction.
- [ ] Design decisions recorded; open risks handed to Build/QA.
- [ ] No `src/`, `tests/`, manifest, dependency, or `.factory/hidden` change was made.
- [ ] Finish with a concise summary: prototype path, decisions, gaps.

## References

- `packages/system-ui/src/index.ts` — canonical public component surface.
- `packages/system-ui/src/styles/theme.css` — semantic tokens, dark variant, fonts, radius.
- `apps/files/src/features/auth/useFilesSession.ts` — real SDK/theme bootstrap pattern.
- `docs/app-factory/engineering.md` §1, §3 — design-phase outputs and template responsibilities.
- `docs/app-factory/acceptance.md` §3 — UI-01..UI-14 evidence expectations.
- Method lineage (concepts only): BMAD UX designer artifact discipline; gstack design-review
  evidence framing. See `engineering/upstream.lock.json`.
