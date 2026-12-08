import { format, getQuarter, subMilliseconds } from '@swhi/system-ui/date-fns'
import type { GanttI18nOverrides } from '@swhi/system-ui/reui/gantt/gantt-i18n'

export const ganttZhCN: GanttI18nOverrides = {
  labels: {
    today: '今天',
    previous: '上一周期',
    next: '下一周期',
    addTask: '新增目录',
    resources: '计划目录',
    goToDate: '跳转日期',
    reorder: '调整顺序',
    selectView: '选择时间粒度',
    zoomIn: '放大',
    zoomOut: '缩小',
    resizePanel: '调整目录栏宽度',
    progress: (percent) => `${percent}% 完成`,
    durationDays: (days) => `${days} 天`,
    milestone: '里程碑',
    planned: (range) => `基线 ${range}`,
    scales: { day: '日', week: '周', month: '月', quarter: '季', year: '年' },
  },
  formats: {
    monthTitle: 'yyyy年M月',
    dayTitle: 'yyyy年M月d日 EEEE',
    eventTime: 'HH:mm',
  },
  functions: {
    formatTitle: (scale, { date, activeRange, locale }) => {
      if (scale === 'day') return format(date, 'yyyy年M月d日 EEEE', { locale })
      if (scale === 'month') return format(date, 'yyyy年M月', { locale })
      if (scale === 'quarter') return `${format(date, 'yyyy', { locale })}年第${getQuarter(date)}季度`
      if (scale === 'year') return `${format(date, 'yyyy', { locale })}年`
      const end = subMilliseconds(activeRange.end, 1)
      const sameYear = format(activeRange.start, 'yyyy') === format(end, 'yyyy')
      return sameYear
        ? `${format(activeRange.start, 'M月d日', { locale })} – ${format(end, 'M月d日', { locale })}`
        : `${format(activeRange.start, 'yyyy年M月d日', { locale })} – ${format(end, 'yyyy年M月d日', { locale })}`
    },
  },
}
