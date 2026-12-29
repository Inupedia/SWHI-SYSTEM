import { cn } from '@swhi/system-ui'
import type { StandardFormDefinition } from '@swhi/production-domain/standard-forms'
import { buildStandardFormPrintLayout } from '@/utils/standard-form-layout'

const printTableClass =
  'w-full border-collapse text-supporting [&_td]:border [&_td]:border-border [&_td]:px-2 [&_td]:py-1.5 [&_td]:align-top [&_th]:whitespace-nowrap [&_th]:border [&_th]:border-border [&_th]:bg-muted/50 [&_th]:px-2 [&_th]:py-1.5 [&_th]:text-left [&_th]:align-middle [&_th]:font-medium'
const printNoteClass = 'mt-2 text-supporting leading-relaxed text-muted-foreground'
const printMetaClass = 'mt-3 grid gap-x-4 gap-y-1 text-supporting leading-relaxed text-foreground sm:grid-cols-2'
const printTitleClass = 'text-detail-title font-semibold leading-tight tracking-[-0.01em] text-foreground'

export interface FormPrintPreviewProps {
  definition: StandardFormDefinition
  projectName: string
  projectCode: string
  stageName: string
  values: Record<string, string>
  rows: string[][]
  notApplicableReasons: Record<string, string>
}

export function FormPrintPreview({
  definition,
  projectName,
  projectCode,
  stageName,
  values,
  rows,
  notApplicableReasons,
}: FormPrintPreviewProps) {
  const field = (code: string) => {
    const id = `FM${definition.code}-${code.padStart(2, '0')}`
    return Object.hasOwn(notApplicableReasons, id)
      ? `不适用：${notApplicableReasons[id]}`
      : (values[id] ?? '')
  }
  const originalRows = definition.tables.flatMap((table) => table.rows)
  const notes = definition.notes.filter((note) => /^(注[:：]|\d+[.．、])/.test(note))

  if (definition.code === '022') {
    return (
      <>
        <h1 className={printTitleClass}>{definition.title}</h1>
        <p className={cn(printNoteClass, 'text-muted-foreground')}>产品分级及签署规则 · 原表分类只读</p>
        <table className={cn(printTableClass, 'mt-3')}>
          <tbody>
            {originalRows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {notes.map((note, index) => (
          <p className={printNoteClass} key={index}>
            {note}
          </p>
        ))}
      </>
    )
  }

  if (definition.code === '020') {
    const fixedRows = originalRows.length > 1 ? originalRows.length - 1 : 20
    return (
      <>
        <h1 className={printTitleClass}>{definition.title}</h1>
        <p className={cn(printNoteClass, 'text-foreground')}>（适用于顾客及协作单位）</p>
        <div className={printMetaClass}>
          <span>项目名称：{field('01') || projectName}</span>
          <span>专业：{field('02')}</span>
          <span>设计阶段：{field('03') || stageName}</span>
          <span>编号：{field('04')}</span>
        </div>
        <table className={cn(printTableClass, 'mt-3')}>
          <thead>
            <tr>
              {(
                originalRows[0] ?? [
                  '序号',
                  '收发日期',
                  '文件及资料名称',
                  '传递方式',
                  '发件人',
                  '收件人',
                  '备注',
                ]
              ).map((cell, index) => (
                <th key={index}>{cell || ' '}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: Math.max(fixedRows, rows.length) }, (_, index) => (
              <tr key={index}>
                <td>{index < rows.length ? index + 1 : ''}</td>
                {Array.from({ length: 6 }, (_, columnIndex) => (
                  <td key={columnIndex}>{rows[index]?.[columnIndex] ?? ''}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {notes.map((note, index) => (
          <p className={printNoteClass} key={index}>
            {note}
          </p>
        ))}
      </>
    )
  }

  if (definition.code === '025') {
    const pages = Array.from({ length: Math.max(1, Math.ceil(rows.length / 12)) }, (_, pageIndex) =>
      rows.slice(pageIndex * 12, pageIndex * 12 + 12),
    )
    const hasQuantity = rows.some((row) => row[1]?.trim())
    const totalQuantity = hasQuantity ? rows.reduce((sum, row) => sum + (Number(row[1]) || 0), 0) : ''
    return (
      <>
        {pages.map((pageRows, pageIndex) => (
          <section className="mt-4 first:mt-0" key={pageIndex}>
            <h1 className={printTitleClass}>{definition.title}</h1>
            <div className={printMetaClass}>
              <span>顾客（收件）单位：{field('01')}</span>
              <span>工程编号：{field('02') || projectCode}</span>
              <span>第 {field('03')} 次发送</span>
              <span>合同编号：{field('04')}</span>
            </div>
            <table className={cn(printTableClass, 'mt-3')}>
              <thead>
                <tr>
                  {(originalRows[0] ?? ['序号', '产品名称', '数量', '单位（张、本）', '电子编码']).map(
                    (cell, index) => (
                      <th key={index}>{cell || ' '}</th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: 12 }, (_, index) => {
                  const row = pageRows[index]
                  return (
                    <tr key={index}>
                      <td>{row ? pageIndex * 12 + index + 1 : ''}</td>
                      {Array.from({ length: 4 }, (_, columnIndex) => (
                        <td key={columnIndex}>{row?.[columnIndex] ?? ''}</td>
                      ))}
                    </tr>
                  )
                })}
              </tbody>
            </table>
            {pageIndex === pages.length - 1 && (
              <>
                <p className="mt-3 text-supporting font-medium text-foreground">
                  以上合计产品共 {totalQuantity} 张（本）
                </p>
                <div className="mt-3 flex flex-wrap gap-x-8 gap-y-1 text-supporting text-foreground">
                  <span>发送部门（章）</span>
                  <span>经办人：{field('05')}</span>
                  <span>日期：{field('06')}</span>
                </div>
                <h2 className="mt-4 text-center text-control font-semibold tracking-[0.3em] text-foreground">
                  发 送 回 执
                </h2>
                <p className="mt-2 text-supporting leading-relaxed text-foreground">
                  四川省水利水电勘测设计研究院有限公司：
                </p>
                <p className="mt-1 text-supporting leading-relaxed text-foreground">
                  你公司 {projectName} 工程合同编号 {field('04')} 的产品共 {totalQuantity} 张（本）已如数收到。
                </p>
                <p className="mt-1 text-supporting leading-relaxed text-foreground">此致</p>
                <div className="mt-2 grid gap-x-4 gap-y-1 text-supporting leading-relaxed text-foreground sm:grid-cols-2">
                  <span>顾客（收件）单位：{field('12') || field('01')}</span>
                  <span>顾客（收件）盖章：{field('13')}</span>
                  <span>收件人：{field('14')}</span>
                  <span>日期：</span>
                </div>
              </>
            )}
            {pageIndex < pages.length - 1 && (
              <small className="mt-2 block text-supporting text-muted-foreground">
                续页 {pageIndex + 1} / {pages.length}
              </small>
            )}
          </section>
        ))}
      </>
    )
  }

  if (definition.code === '023') {
    return (
      <>
        <h1 className={printTitleClass}>{stageName} 工程阶段产品运行卡</h1>
        <div className={printMetaClass}>
          <span>产品级别：{field('01')}</span>
          <span>记录编号：{field('02')}</span>
          <span>项目名称：{projectName}</span>
        </div>
        <table className={cn(printTableClass, 'mt-3')}>
          <tbody>
            <tr>
              <th>产品名称</th>
              <td>{field('03')}</td>
              <th>图号或页数</th>
              <td>{field('04')}</td>
            </tr>
            <tr>
              <th>电子文件档案号</th>
              <td>{field('05')}</td>
              <th>设计（作业）人</th>
              <td>{field('06')}</td>
            </tr>
            <tr>
              <th>产品内容</th>
              <td colSpan={3}>{field('07')}</td>
            </tr>
            <tr>
              <th>校核意见</th>
              <td colSpan={3}>
                已校核：{field('08')}
                <br />
                其它较大意见：{field('09')}
                <br />
                收件时间：________ 第一次收件产品质量等级：________ 签名：________ 出手日期：________
                <br />
                {field('10') || '签署区待核实；请依据有效签署证据填写。'}
              </td>
            </tr>
            <tr>
              <th>审查意见</th>
              <td colSpan={3}>
                {field('11')}
                <br />
                收件时间：________ 质量评定：________ 签名：________ 出手日期：________
              </td>
            </tr>
            <tr>
              <th>审定意见</th>
              <td colSpan={3}>
                {field('12') || '不适用原因待质量归口确认'}
                <br />
                收件时间：________ 质量评定：________ 签名：________ 出手日期：________
              </td>
            </tr>
            <tr>
              <th>批准意见</th>
              <td colSpan={3}>
                {field('13') || '不适用原因待质量归口确认'}
                <br />
                签名：____________________ 出手日期：________
              </td>
            </tr>
          </tbody>
        </table>
        {notes.map((note, index) => (
          <p className={printNoteClass} key={index}>
            {note}
          </p>
        ))}
        <p className={printNoteClass}>签署栏只显示已有业务字段引用，不自动推断岗位、签名或日期。</p>
      </>
    )
  }

  const layout = buildStandardFormPrintLayout(definition, values, notApplicableReasons)
  return (
    <>
      <h1 className={printTitleClass}>{definition.title}</h1>
      <div className={printMetaClass}>
        <span>项目名称：{projectName}</span>
        <span>工程编号：{projectCode}</span>
        <span>设计阶段：{stageName}</span>
        <span>表号：{definition.code}</span>
      </div>
      {layout.tables.map((table, tableIndex) => {
        const columnCount = Math.max(1, ...table.rows.map((row) => row.length))
        return (
          <table className={cn(printTableClass, 'mt-3')} key={table.sourceElement || tableIndex}>
            <tbody>
              {table.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td
                      colSpan={row.length === 1 && columnCount > 1 ? columnCount : undefined}
                      key={cellIndex}
                    >
                      {cell.source}
                      {cell.entries.map((entry) => (
                        <span
                          className={cn(
                            'mt-0.5 block text-supporting',
                            entry.status === 'unsigned'
                              ? 'italic text-muted-foreground'
                              : entry.status === 'not-applicable'
                                ? 'text-warning'
                                : 'text-foreground',
                          )}
                          key={entry.id}
                        >
                          {entry.showLabel && <strong className="font-medium">{entry.label}：</strong>}
                          {entry.text || '未填写'}
                        </span>
                      ))}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )
      })}
      {layout.supplementalFields.length > 0 && (
        <section className="mt-4">
          <h2 className="text-control font-semibold text-foreground">补充语义字段</h2>
          <p className="mt-1 text-supporting leading-relaxed text-muted-foreground">
            原表结构中没有可唯一对应的单元格，字段值集中列示以避免遗漏。
          </p>
          <table className={cn(printTableClass, 'mt-2')}>
            <tbody>
              {layout.supplementalFields.map((entry) => (
                <tr key={entry.id}>
                  <th>{entry.label}</th>
                  <td
                    className={cn(
                      entry.status === 'unsigned'
                        ? 'italic text-muted-foreground'
                        : entry.status === 'not-applicable'
                          ? 'text-warning'
                          : '',
                    )}
                  >
                    {entry.text || '未填写'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {notes.map((note, index) => (
        <p className={printNoteClass} key={index}>
          {note}
        </p>
      ))}
    </>
  )
}
