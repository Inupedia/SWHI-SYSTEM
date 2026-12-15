import * as React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { Folder, Scissors } from 'lucide-react'
import { SplitPane } from '../ui/split-pane'
import { StatusStrip } from './status-strip'
import { EditablePathBar } from './editable-path-bar'
import { TokenSearchField } from './token-search-field'
import { StagingShelf } from './staging-shelf'
import { SidebarTabList } from './sidebar-tab-list'
import { ContextMenuActionRow } from './context-menu-action-row'
import { ResourceRefCard, ResourceAttachmentList, ResourcePickerTrigger } from './resource-ref'
import { FavoriteTileGrid } from './favorite-tile-grid'
import { FsSidebarNav } from './fs-sidebar-nav'
import { FsPaneToolbar } from './fs-pane-toolbar'
import { FsEntryTable } from './fs-entry-table'
import { MasonryPhotoWall } from './masonry-photo-wall'
import { ColumnMillerView } from './column-miller-view'
import { FileGlyph, resolveFileGlyphVariant } from './file-glyph'
import type { ResourceRef } from '@swhi/system-contracts'

const sampleRef: ResourceRef = {
  resourceId: 'res-1',
  kind: 'file',
  appId: 'files.workspace',
  locationId: 'personal',
  name: '示意.pdf',
  mimeType: 'application/pdf',
  sizeBytes: 2048,
  version: 1,
}

describe('FS-S1 system-ui primitives smoke', () => {
  it('renders layout and pattern shells', () => {
    const html = renderToStaticMarkup(
      <div>
        <SplitPane left={<div>左</div>} right={<div>右</div>} defaultRatio={0.4} />
        <StatusStrip left="已选 2" center="就绪" right="UTF-8" />
        <EditablePathBar segments={[{ id: 'root', label: '根', onActivate: () => undefined }]} />
        <TokenSearchField
          tokens={[{ id: 't1', label: 'ext:pdf' }]}
          onTokensChange={() => undefined}
          draft=""
          onDraftChange={() => undefined}
        />
        <StagingShelf items={[{ id: '1', label: '草案.docx' }]} onClear={() => undefined} />
        <SidebarTabList
          tabs={[{ id: 'a', label: '工作区 A', pinned: true }]}
          activeId="a"
          onSelect={() => undefined}
        />
        <ContextMenuActionRow
          actions={[
            { id: 'cut', label: '剪切', icon: Scissors, onSelect: () => undefined },
            { id: 'folder', label: '打开', icon: Folder, onSelect: () => undefined },
          ]}
        />
        <ResourceRefCard resource={sampleRef} onOpen={vi.fn()} />
        <ResourceAttachmentList resources={[sampleRef]} onOpen={vi.fn()} />
        <ResourcePickerTrigger label="添加附件" onClick={() => undefined} />
        <FavoriteTileGrid items={[{ id: 'f1', label: '图纸', icon: Folder }]} onActivate={() => undefined} />
        <FsSidebarNav
          quickTiles={[{ id: 'f1', label: '我的文件', icon: Folder }]}
          placesLinks={[
            { id: 'personal', label: '我的文件', icon: Folder },
            { id: 'nas', label: '企业 NAS' },
            { id: 'trash', label: '回收站' },
          ]}
          activePlaceId="personal"
          localMounts={[{ id: 'm1', label: '项目资料', badge: '已授权' }]}
          tabs={[{ id: 't1', label: '工作区', pinned: true }]}
          activeTabId="t1"
        />
        <FsPaneToolbar viewMode="details" onViewModeChange={() => undefined} />
        <FsEntryTable
          rows={[
            {
              id: 'n1',
              name: '示意.pdf',
              kind: 'file',
              modifiedLabel: '昨天',
              sizeLabel: '2 KB',
              typeLabel: 'PDF',
            },
            {
              id: 'n2',
              name: '枢纽.dwg',
              kind: 'file',
              typeLabel: 'CAD',
            },
          ]}
          selectedIds={new Set(['n1', 'n2'])}
          paneFocused
        />
        <MasonryPhotoWall
          items={[{ id: 'p1', name: '现场.jpg', groupLabel: '2024年3月', aspectRatio: 1.2 }]}
          selectedId="p1"
        />
        <FileGlyph kind="file" name="枢纽总图.dwg" size="md" />
        <FileGlyph kind="folder" name="设计资料" />
        <ColumnMillerView
          columns={[
            {
              id: 'c1',
              title: '根',
              items: [{ id: 'f1', name: '设计', kind: 'folder', selected: true }],
            },
          ]}
        />
      </div>
    )

    expect(html).toContain('data-slot="split-pane"')
    expect(html).toContain('data-slot="column-miller-view"')
    expect(html).toContain('data-slot="status-strip"')
    expect(html).toContain('data-slot="editable-path-bar"')
    expect(html).toContain('data-slot="token-search-field"')
    expect(html).toContain('data-slot="staging-shelf"')
    expect(html).toContain('data-slot="sidebar-tab-list"')
    expect(html).toContain('data-slot="context-menu-action-row"')
    expect(html).toContain('data-slot="resource-ref-card"')
    expect(html).toContain('data-slot="resource-attachment-list"')
    expect(html).toContain('data-slot="favorite-tile-grid"')
    expect(html).toContain('data-slot="fs-sidebar-nav"')
    expect(html).toContain('data-slot="fs-pane-toolbar"')
    expect(html).toContain('data-slot="fs-entry-table"')
    expect(html).toContain('data-slot="masonry-photo-wall"')
    expect(html).toContain('data-slot="file-glyph"')
    expect(html).toContain('data-variant="cad"')
    expect(html).toContain('data-arke-art="cad"')
    expect(html).toContain('data-variant="folder"')
  })

  it('resolves engineering file variants without Arke assets', () => {
    expect(resolveFileGlyphVariant({ kind: 'folder' })).toBe('folder')
    expect(resolveFileGlyphVariant({ name: 'a.pdf' })).toBe('pdf')
    expect(resolveFileGlyphVariant({ name: 'plan.dwg' })).toBe('cad')
    expect(resolveFileGlyphVariant({ name: 'model.ifc' })).toBe('bim')
    expect(resolveFileGlyphVariant({ name: 'mesh.glb' })).toBe('mesh')
    expect(resolveFileGlyphVariant({ name: 'boundary.geojson' })).toBe('gis')
    expect(resolveFileGlyphVariant({ mimeType: 'image/png', name: 'x.bin' })).toBe('image')
    expect(resolveFileGlyphVariant({ name: 'shot.cr2' })).toBe('raw')
    expect(resolveFileGlyphVariant({ name: 'note.md' })).toBe('markdown')
    expect(resolveFileGlyphVariant({ name: 'data.json' })).toBe('json')
    expect(resolveFileGlyphVariant({ name: 'readme.txt' })).toBe('text')
    expect(resolveFileGlyphVariant({ name: 'mail.eml' })).toBe('mail')
    expect(resolveFileGlyphVariant({ name: 'setup.msi' })).toBe('installer')
    expect(resolveFileGlyphVariant({ name: 'Brand.ttf' })).toBe('font')
    expect(resolveFileGlyphVariant({ name: 'app.ts' })).toBe('code')
  })
})