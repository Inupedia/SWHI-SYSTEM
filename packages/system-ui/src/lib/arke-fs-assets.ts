/**
 * Vendored Arke FS SVG URLs (AGPL — see assets/arke-fs/NOTICE.md).
 *
 * Served from the host app public dir: `apps/file-system/public/arke-fs/`
 * (mirrored from `packages/system-ui/src/assets/arke-fs/`).
 * Absolute `/arke-fs/...` paths so Vite/SSR and CSS never drop the URL.
 */

const PUBLIC_BASE = '/arke-fs'

/** Arke `files/{type}-s|l.svg` basenames used by FileGlyph. */
export type ArkeFileArtId =
  | 'android'
  | 'app'
  | 'archive'
  | 'audio'
  | 'blank'
  | 'cad'
  | 'calendar'
  | 'code'
  | 'config'
  | 'contact'
  | 'csv'
  | 'data'
  | 'database'
  | 'disk'
  | 'doc'
  | 'ebook'
  | 'font'
  | 'installer'
  | 'key'
  | 'layers'
  | 'library'
  | 'link'
  | 'log'
  | 'mail'
  | 'markdown'
  | 'model'
  | 'partial'
  | 'pdf'
  | 'photo'
  | 'playlist'
  | 'raw'
  | 'registry'
  | 'script'
  | 'sheet'
  | 'slides'
  | 'subtitle'
  | 'text'
  | 'torrent'
  | 'unknown'
  | 'vector'
  | 'video'

export function arkeFileArtUrl(id: ArkeFileArtId, size: 's' | 'l'): string {
  return `${PUBLIC_BASE}/files/${id}-${size}.svg`
}

export type ArkeChromeIconId =
  | 'arrow-left'
  | 'arrow-right'
  | 'arrow-up'
  | 'refresh'
  | 'search'
  | 'more'
  | 'menu'
  | 'view-list'
  | 'view-grid'
  | 'view-columns'
  | 'view-photos'
  | 'split'
  | 'sidebar'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'folder'
  | 'history'
  | 'plus'
  | 'kf-home'
  | 'kf-documents'
  | 'kf-desktop'
  | 'kf-user'
  | 'kf-pictures'
  | 'trash'
  | 'cloud'
  | 'drive'
  | 'net-drive'

export function arkeChromeIconUrl(id: ArkeChromeIconId): string {
  return `${PUBLIC_BASE}/icons/${id}.svg`
}
