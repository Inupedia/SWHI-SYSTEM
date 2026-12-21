// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { FileAttachmentController } from '@swhi/system-sdk'
import { pmFilesBridge, usePmFileAttachmentController } from './pm-files-controller'
import { useSystemHostStatus } from './host-status'

const SNOWFLAKE_OSS_ID = '1890123456789012361'

function mountController(): {
  getController: () => FileAttachmentController
  unmount: () => Promise<void>
} {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root: Root = createRoot(container)
  let controller: FileAttachmentController | null = null

  function Probe() {
    controller = usePmFileAttachmentController({ syncEnterpriseOss: true })
    return null
  }

  act(() => {
    root.render(<Probe />)
  })

  return {
    getController: () => {
      if (!controller) throw new Error('controller not mounted')
      return controller
    },
    unmount: async () => {
      await act(async () => {
        root.unmount()
      })
      container.remove()
    },
  }
}

describe('usePmFileAttachmentController upload ossId binding', () => {
  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    useSystemHostStatus.setState({
      hosted: true,
      connected: true,
      businessAuth: 'authenticated',
      runtimeState: 'active',
      userSummary: null,
    })
  })

  afterEach(() => {
    vi.restoreAllMocks()
    useSystemHostStatus.setState({
      hosted: false,
      connected: false,
      businessAuth: 'idle',
      runtimeState: 'active',
      userSummary: null,
    })
  })

  it('returns the files-bridge enterprise ossId after upload', async () => {
    vi.spyOn(pmFilesBridge, 'upload').mockResolvedValue({
      item: {
        key: `oss:${SNOWFLAKE_OSS_ID}`,
        ossId: SNOWFLAKE_OSS_ID,
        name: '立项批复.pdf',
        status: 'available',
      },
    })

    const mounted = mountController()
    const uploaded = await mounted.getController().uploadFile({
      file: new Blob(['approval'], { type: 'application/pdf' }),
      fileName: '立项批复.pdf',
      syncEnterpriseOss: true,
    })

    expect(pmFilesBridge.upload).toHaveBeenCalledWith(
      expect.objectContaining({
        fileName: '立项批复.pdf',
        syncEnterpriseOss: true,
      }),
    )
    expect(uploaded.ossId).toBe(SNOWFLAKE_OSS_ID)
    await mounted.unmount()
  })

  it('rejects upload results that do not include a decimal enterprise ossId', async () => {
    vi.spyOn(pmFilesBridge, 'upload').mockResolvedValue({
      item: {
        key: 'ref:resource-1:latest',
        ref: { v: 1, resourceId: 'resource-1', revision: { mode: 'latest' } },
        name: '立项批复.pdf',
        status: 'available',
      },
    })

    const mounted = mountController()
    await expect(
      mounted.getController().uploadFile({
        file: new Blob(['approval'], { type: 'application/pdf' }),
        fileName: '立项批复.pdf',
        syncEnterpriseOss: true,
      }),
    ).rejects.toThrow('未返回有效的企业 ossId')
    await mounted.unmount()
  })
})
