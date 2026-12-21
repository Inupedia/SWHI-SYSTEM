// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SystemUIProvider } from '@swhi/system-ui'
import { EnterpriseAttachmentField } from './EnterpriseAttachmentField'
import { usePmFileAttachmentController } from '@/integration/pm-files-controller'

vi.mock('@/integration/pm-files-controller', () => ({
  usePmFileAttachmentController: vi.fn(),
}))

const SNOWFLAKE_OSS_ID = '1890123456789012361'

async function flushAsync(ticks = 6): Promise<void> {
  for (let i = 0; i < ticks; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

describe('EnterpriseAttachmentField ossId binding', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    if (typeof window.matchMedia !== 'function') {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        configurable: true,
        value: (query: string) => ({
          matches: false,
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(),
        }),
      })
    }
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      value: () => ({ finished: Promise.resolve(), cancel() {} }),
    })
    if (typeof globalThis.ResizeObserver !== 'function') {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    }
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    vi.restoreAllMocks()
  })

  it('uploads through the files controller and emits the returned enterprise ossId', async () => {
    const onChange = vi.fn()
    vi.mocked(usePmFileAttachmentController).mockReturnValue({
      uploadFile: vi.fn(async ({ fileName }) => ({
        key: `oss:${SNOWFLAKE_OSS_ID}`,
        ossId: SNOWFLAKE_OSS_ID,
        name: fileName,
        status: 'available' as const,
      })),
      resolveItems: vi.fn(async () => []),
    })

    await act(async () => {
      root.render(
        <SystemUIProvider>
          <EnterpriseAttachmentField ossIds={[]} onChange={onChange} />
        </SystemUIProvider>,
      )
    })

    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['approval'], '立项批复.pdf', { type: 'application/pdf' })
    await act(async () => {
      Object.defineProperty(input, 'files', { configurable: true, value: [file] })
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flushAsync()

    expect(onChange).toHaveBeenCalledWith([SNOWFLAKE_OSS_ID])
    expect(onChange.mock.calls.flat().join(',')).not.toContain('swhi-ref:')
  })

  it('does not treat a files-center ref as an enterprise ossId', async () => {
    const onChange = vi.fn()
    vi.mocked(usePmFileAttachmentController).mockReturnValue({
      uploadFile: vi.fn(async ({ fileName }) => ({
        key: 'ref:resource-1:latest',
        ref: { v: 1 as const, resourceId: 'resource-1', revision: { mode: 'latest' as const } },
        name: fileName,
        status: 'available' as const,
      })),
      resolveItems: vi.fn(async () => []),
    })

    await act(async () => {
      root.render(
        <SystemUIProvider>
          <EnterpriseAttachmentField ossIds={[]} onChange={onChange} />
        </SystemUIProvider>,
      )
    })

    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    const file = new File(['approval'], '立项批复.pdf', { type: 'application/pdf' })
    await act(async () => {
      Object.defineProperty(input, 'files', { configurable: true, value: [file] })
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await flushAsync()

    expect(onChange).toHaveBeenCalledWith([])
  })
})
