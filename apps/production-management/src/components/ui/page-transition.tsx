/**
 * Adapted from Animate UI's React Router Page Transition registry component.
 * https://animate-ui.com/docs/primitives/animate-ui/page-transition
 *
 * MIT + Commons Clause License Condition
 * Copyright (c) 2025 Elliot Sutton
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, and distribute the Software as part of an
 * application, website, or product, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * You may use this Software, including for any commercial purpose, so long as
 * you do not sell or redistribute the components themselves in their original
 * form—whether alone or in a bundle.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
 * THE SOFTWARE.
 */

import { ViewTransition, type ComponentProps, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { useShouldReduceMotion } from '@animate-ui/react/utils/motion'

let pageChange = 0

// Keep the new shell visible while the workspace snapshots crossfade.
function markPageTransition() {
  const root = document.documentElement
  const change = ++pageChange
  root.setAttribute('data-page-transition', '')

  const transition = (document as Document & { activeViewTransition?: ViewTransition | null }).activeViewTransition
  const finished = transition?.finished ?? new Promise<void>((resolve) => {
    requestAnimationFrame(() => {
      const animations = root.getAnimations({ subtree: true }).filter((animation) =>
        (animation.effect as KeyframeEffect | null)?.pseudoElement?.startsWith('::view-transition'),
      )
      void Promise.allSettled(animations.map((animation) => animation.finished)).then(() => resolve())
    })
  })

  void finished.catch(() => {}).finally(() => {
    if (change === pageChange) root.removeAttribute('data-page-transition')
  })
}

const isEmbeddedInIframe = () => typeof window !== 'undefined' && window.parent !== window

export function PageTransition({ children, ...props }: ComponentProps<'div'>) {
  const { pathname } = useLocation()

  // Chromium crashes out-of-process cross-origin iframes (OOPIF) on document.startViewTransition
  // when nested inside a composited host shell; fall back cleanly to WorkspaceTransition's WAAPI fade.
  if (isEmbeddedInIframe()) {
    return <div {...props} data-slot="page-transition">{children}</div>
  }

  return (
    <ViewTransition
      key={pathname}
      default="none"
      enter="page-transition-enter"
      exit="page-transition-exit"
      onEnter={markPageTransition}
      onExit={markPageTransition}
    >
      <div {...props} data-slot="page-transition">{children}</div>
    </ViewTransition>
  )
}

export function PageTransitionShared({ name, children }: { name: string; children: ReactNode }) {
  const reduced = useShouldReduceMotion()
  if (reduced || isEmbeddedInIframe()) return children

  return (
    <ViewTransition name={name} default="none" share="page-transition-shared">
      <span data-slot="page-transition-shared" className="inline-block max-w-full">{children}</span>
    </ViewTransition>
  )
}
