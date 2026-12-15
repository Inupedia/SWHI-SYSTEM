import { cn } from '../lib/cn'
import {
  arkeChromeIconUrl,
  arkeFileArtUrl,
  type ArkeFileArtId,
} from '../lib/arke-fs-assets'

export type FileGlyphKind = 'file' | 'folder'

/** Logical variants (resolve → Arke file art id). */
export type FileGlyphVariant =
  | 'folder'
  | 'pdf'
  | 'doc'
  | 'sheet'
  | 'slides'
  | 'image'
  | 'raw'
  | 'video'
  | 'audio'
  | 'archive'
  | 'installer'
  | 'code'
  | 'markdown'
  | 'json'
  | 'text'
  | 'cad'
  | 'bim'
  | 'mesh'
  | 'gis'
  | 'mail'
  | 'font'
  | 'file'

export interface FileGlyphProps {
  kind?: FileGlyphKind
  name?: string
  extension?: string
  mimeType?: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
  'aria-hidden'?: boolean | 'true' | 'false'
}

const WELL_SIZE = {
  sm: 'size-5',
  md: 'size-8',
  lg: 'size-11',
} as const

const IMG_SIZE = {
  sm: 'size-4',
  md: 'size-6',
  lg: 'size-9',
} as const

const ART_SIZE = {
  sm: 's' as const,
  md: 'l' as const,
  lg: 'l' as const,
}

const VARIANT_TO_ART: Record<Exclude<FileGlyphVariant, 'folder'>, ArkeFileArtId> = {
  pdf: 'pdf',
  doc: 'doc',
  sheet: 'sheet',
  slides: 'slides',
  image: 'photo',
  raw: 'raw',
  video: 'video',
  audio: 'audio',
  archive: 'archive',
  installer: 'installer',
  code: 'code',
  markdown: 'markdown',
  json: 'data',
  text: 'text',
  cad: 'cad',
  bim: 'model',
  mesh: 'model',
  gis: 'layers',
  mail: 'mail',
  font: 'font',
  file: 'blank',
}

function extensionOf(name?: string, extension?: string): string {
  if (extension) return extension.replace(/^\./, '').toLowerCase()
  if (!name) return ''
  const i = name.lastIndexOf('.')
  if (i <= 0 || i === name.length - 1) return ''
  return name.slice(i + 1).toLowerCase()
}

/** Resolve a glyph variant from kind / extension / mime (maps onto Arke file art). */
export function resolveFileGlyphVariant(input: {
  kind?: FileGlyphKind
  name?: string
  extension?: string
  mimeType?: string
}): FileGlyphVariant {
  if (input.kind === 'folder') return 'folder'
  const mime = (input.mimeType ?? '').toLowerCase()
  const ext = extensionOf(input.name, input.extension)

  if (mime === 'application/pdf' || ext === 'pdf') return 'pdf'
  if (
    mime.includes('word') ||
    mime === 'application/msword' ||
    ['doc', 'docx', 'rtf', 'odt', 'wps'].includes(ext)
  ) {
    return 'doc'
  }
  if (
    mime.includes('sheet') ||
    mime.includes('excel') ||
    ['xls', 'xlsx', 'csv', 'tsv', 'ods', 'numbers'].includes(ext)
  ) {
    return 'sheet'
  }
  if (
    mime.includes('presentation') ||
    mime.includes('powerpoint') ||
    ['ppt', 'pptx', 'odp', 'key'].includes(ext)
  ) {
    return 'slides'
  }
  if (['raw', 'cr2', 'nef', 'arw', 'dng', 'orf', 'rw2'].includes(ext)) return 'raw'
  if (
    mime.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'heic', 'heif', 'svg', 'tif', 'tiff', 'ico', 'avif'].includes(
      ext
    )
  ) {
    return 'image'
  }
  if (mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'mkv', 'avi', 'm4v', 'wmv'].includes(ext)) {
    return 'video'
  }
  if (mime.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'wma'].includes(ext)) {
    return 'audio'
  }
  if (['exe', 'msi', 'dmg', 'pkg', 'appimage', 'apk', 'deb', 'rpm'].includes(ext)) return 'installer'
  if (
    mime.includes('zip') ||
    mime.includes('compressed') ||
    ['zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz'].includes(ext)
  ) {
    return 'archive'
  }
  if (['dwg', 'dxf', 'dgn', 'dwf'].includes(ext) || mime.includes('acad') || mime.includes('dxf')) {
    return 'cad'
  }
  if (['ifc', 'bim', 'rvt', 'rfa', 'nwd', 'nwc', 'rte'].includes(ext)) return 'bim'
  if (['obj', 'fbx', 'gltf', 'glb', 'stl', '3ds', 'ply', 'usd', 'usdz'].includes(ext)) return 'mesh'
  if (
    ['geojson', 'kml', 'kmz', 'shp', 'gpkg', 'gml', 'topojson'].includes(ext) ||
    mime.includes('geo+json')
  ) {
    return 'gis'
  }
  if (['eml', 'msg', 'oft', 'emlx'].includes(ext) || mime.includes('message') || mime === 'message/rfc822') {
    return 'mail'
  }
  if (['woff', 'woff2', 'ttf', 'otf', 'eot'].includes(ext) || mime.includes('font')) return 'font'
  if (['md', 'markdown', 'mdx'].includes(ext)) return 'markdown'
  if (['json', 'jsonc', 'json5'].includes(ext) || mime === 'application/json') return 'json'
  if (
    ['txt', 'log', 'ini', 'cfg', 'conf', 'env', 'gitignore', 'editorconfig'].includes(ext) ||
    mime === 'text/plain'
  ) {
    return 'text'
  }
  if (
    mime.startsWith('text/') ||
    mime.includes('javascript') ||
    mime.includes('typescript') ||
    [
      'ts',
      'tsx',
      'js',
      'jsx',
      'mjs',
      'cjs',
      'py',
      'rs',
      'go',
      'java',
      'c',
      'cpp',
      'cc',
      'h',
      'hpp',
      'cs',
      'kt',
      'swift',
      'sql',
      'xml',
      'yaml',
      'yml',
      'toml',
      'html',
      'htm',
      'css',
      'scss',
      'less',
      'vue',
      'svelte',
      'sh',
      'bash',
      'zsh',
      'ps1',
      'bat',
      'cmd',
      'rb',
      'php',
      'lua',
      'r',
      'm',
      'mm',
    ].includes(ext)
  ) {
    return 'code'
  }
  return 'file'
}

/**
 * File/folder glyph using vendored Arke SVG art (public /arke-fs/…).
 */
export function FileGlyph({
  kind = 'file',
  name,
  extension,
  mimeType,
  size = 'sm',
  className,
  'aria-hidden': ariaHidden = true,
}: FileGlyphProps) {
  const variant = resolveFileGlyphVariant({ kind, name, extension, mimeType })

  if (variant === 'folder') {
    const src = arkeChromeIconUrl('folder')
    return (
      <span
        data-slot="file-glyph"
        data-variant="folder"
        className={cn(
          'inline-flex shrink-0 items-center justify-center rounded-[2px]',
          WELL_SIZE[size],
          className
        )}
        aria-hidden={ariaHidden}
      >
        <img src={src} alt="" className={cn('object-contain', IMG_SIZE[size])} draggable={false} />
      </span>
    )
  }

  const artId = VARIANT_TO_ART[variant]
  const src = arkeFileArtUrl(artId, ART_SIZE[size])

  return (
    <span
      data-slot="file-glyph"
      data-variant={variant}
      data-arke-art={artId}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[2px]',
        WELL_SIZE[size],
        className
      )}
      aria-hidden={ariaHidden}
    >
      <img src={src} alt="" className={cn('object-contain', IMG_SIZE[size])} draggable={false} />
    </span>
  )
}
