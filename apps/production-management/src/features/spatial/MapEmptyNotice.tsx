import { useState } from 'react'
import { Button } from '@swhi/system-ui'
import { X } from '@swhi/system-ui/icons'
import { Status } from '@swhi/system-ui/patterns'
import type { Project } from '@/types/domain'

export function MapEmptyNotice({ project }: { project?: Project }) {
  const [closed, setClosed] = useState(false)
  if (closed) return null
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <div className="relative rounded-xl border border-border bg-card/90 px-9 py-3 text-center shadow-soft backdrop-blur-sm">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="pointer-events-auto absolute right-1.5 top-1.5"
          aria-label="关闭待定位提示"
          onClick={() => setClosed(true)}
        >
          <X size={14} />
        </Button>
        <p className="text-control font-medium text-foreground">
          {project ? `「${project.name}」当前待定位` : '当前筛选下无已定位空间对象'}
        </p>
        <p className="mt-0.5 text-supporting text-muted-foreground">
          无坐标项目不显示虚构点位，可导入 WGS84 GeoJSON 图层或配置底图服务。
        </p>
        {project && <Status value={project.status} />}
      </div>
    </div>
  )
}
