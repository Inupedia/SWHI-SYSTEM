import { useState } from 'react'
import {
  ArrowRight,
  Bell,
  Check,
  ChevronRight,
  CircleAlert,
  FolderOpen,
  LoaderCircle,
  ShieldCheck,
} from '@swhi/system-ui/icons'
import {
  Alert,
  AlertDescription,
  AlertTitle,
  AppPage,
  Avatar,
  AvatarFallback,
  Button,
  Checkbox,
  DatePicker,
  Input,
  Kbd,
  Label,
  Panel,
  Progress,
  RadioGroup,
  ScrollArea,
  SearchInput,
  Separator,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  ToneBadge,
  notify,
} from '@swhi/system-ui'
import {
  ApprovalTimeline,
  Empty,
  EngineeringAlert,
  GisLegend,
  KeyValue,
  MetricCard,
  Notice,
  ObjectStatus,
  PageCanvas,
  Pager,
  ProjectPhase,
  ProjectStatus,
  SectionHeading,
  Select,
  Status,
  TableViewport,
  TaskProgress,
} from '@swhi/system-ui/patterns'
import { AnimatedCircularProgressBar } from '@swhi/system-ui/magicui/animated-circular-progress-bar'
import { BorderBeam } from '@swhi/system-ui/magicui/border-beam'
import { ShimmerButton } from '@swhi/system-ui/magicui/shimmer-button'
import { ShowcaseMotionAndOverlays } from './showcase/ShowcaseMotionAndOverlays'

const stageOptions = [
  { value: 'preliminary', label: '初步设计' },
  { value: 'feasibility', label: '可行性研究' },
  { value: 'construction', label: '施工图设计' },
]

const rows = [
  { id: 'T-042', name: '溢洪道结构计算书', owner: '赵启航', state: '校核中', days: 3 },
  { id: 'T-043', name: '坝体稳定分析报告', owner: '李明', state: '审查中', days: 5 },
  { id: 'T-044', name: '基础处理设计图纸', owner: '陈文远', state: '已完成', days: 8 },
]

export function ComponentShowcase() {
  const [stage, setStage] = useState('preliminary')
  const [query, setQuery] = useState('')
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [reminders, setReminders] = useState(true)
  const [checked, setChecked] = useState(false)
  const [persistence, setPersistence] = useState('persistent')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(20)
  const [tab, setTab] = useState('overview')

  return (
    <ScrollArea className="h-full" contentClassName="min-h-full">
      <AppPage layout="scroll">
        <section className="relative shrink-0 overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-soft sm:p-5">
          <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h1 className="text-page-title font-semibold">组件规范</h1>
              <p className="mt-1.5 max-w-2xl text-control leading-relaxed text-muted-foreground">
                预览常用控件、业务状态和弹层，核对键盘操作与动态反馈。
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => notify.info('这是一条 MagicUI / Sonner 提示')}>
                <Bell size={15} />
                显示提示
              </Button>
              <ShimmerButton
                background="var(--primary)"
                shimmerColor="var(--primary-foreground)"
                borderRadius="10px"
                className="gap-2 px-4 py-2 text-control font-medium"
                onClick={() => notify.success('主操作已提交')}
              >
                主操作
                <ArrowRight size={14} />
              </ShimmerButton>
            </div>
          </div>
          <div className="relative mt-4 grid gap-3 sm:grid-cols-3">
            <MetricCard label="授权项目" value={23} hint="当前授权范围可见" icon={FolderOpen} />
            <MetricCard label="待办事项" value={9} hint="按截止时间排序" icon={FolderOpen} tone="info" />
            <MetricCard label="阶段任务完成率" value={27} hint="所有项目的叶任务均值" icon={Check} tone="success" />
          </div>
        </section>

        <PageCanvas className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel className="p-4">
              <SectionHeading title="按钮与输入" description="40px 标准控件；图标与文字间距 6px。" level={2} />
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Button>主要按钮</Button>
                <Button variant="outline">次要按钮</Button>
                <Button variant="secondary">弱强调</Button>
                <Button variant="ghost">文字按钮</Button>
                <Button variant="destructive">危险操作</Button>
                <Button variant="link">链接按钮</Button>
                <Button disabled>
                  <LoaderCircle size={14} className="animate-spin" />
                  处理中
                </Button>
                <Button size="icon" variant="outline" aria-label="更多操作">
                  <ChevronRight size={15} />
                </Button>
              </div>

              <Separator className="my-5" />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="showcase-search" className="text-control text-foreground">
                    搜索
                  </Label>
                  <SearchInput
                    id="showcase-search"
                    aria-label="搜索"
                    value={query}
                    onValueChange={setQuery}
                    placeholder="搜索项目名称、编码"
                  />
                </div>
                <Select label="项目阶段" value={stage} onChange={setStage} options={stageOptions} width="standard" />
                <div className="grid gap-1.5">
                  <Label htmlFor="showcase-date" className="text-control text-foreground">
                    计划日期
                  </Label>
                  <DatePicker id="showcase-date" defaultValue="2026-11-20" />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="showcase-email" className="text-control text-foreground">
                    邮箱（错误态）
                  </Label>
                  <Input
                    id="showcase-email"
                    type="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    aria-invalid
                    aria-describedby="showcase-email-error"
                    placeholder="name@example.com"
                  />
                  <p id="showcase-email-error" className="text-supporting text-danger">
                    请输入有效的邮箱地址。
                  </p>
                </div>
                <div className="grid gap-1.5 sm:col-span-2">
                  <Label htmlFor="showcase-note" className="text-control text-foreground">
                    备注
                  </Label>
                  <Textarea
                    id="showcase-note"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder="补充说明（最多 200 字）"
                    className="min-h-20 text-control"
                    maxLength={200}
                  />
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-5">
                <label className="flex items-center gap-2 text-control">
                  <Checkbox checked={checked} onCheckedChange={(value) => setChecked(value === true)} />
                  已核对批准计划
                </label>
                <label className="flex items-center gap-2 text-control">
                  <Switch checked={reminders} onCheckedChange={setReminders} />
                  到期提醒
                </label>
                <span className="text-supporting text-muted-foreground">
                  快捷键 <Kbd>⌘</Kbd> <Kbd>K</Kbd>
                </span>
              </div>
              <RadioGroup
                label="凭据保存方式"
                className="mt-4 max-w-xl"
                value={persistence}
                onValueChange={setPersistence}
                options={[
                  { value: 'persistent', title: '加密保存凭据', description: '方向键可以切换选项。' },
                  { value: 'session', title: '仅本次会话记住', description: 'Home 和 End 跳到两端。' },
                ]}
              />
            </Panel>

            <Panel className="p-4">
              <SectionHeading title="状态与反馈" description="状态同时用文字和颜色表达；反馈不阻塞输入。" level={2} />
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <ToneBadge>草稿</ToneBadge>
                <ToneBadge tone="info">进行中</ToneBadge>
                <ToneBadge tone="success">已完成</ToneBadge>
                <ToneBadge tone="warning">待核对</ToneBadge>
                <ToneBadge tone="danger">已逾期</ToneBadge>
                <ToneBadge tone="brand">当前阶段</ToneBadge>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Status value="进行中" />
                <Status value="已完成" />
                <Status value="待核对" />
                <Status value="有争议" />
                <Status value="在任" />
                <Status value="拒绝发布" />
                <Status value="校审中" />
                <ProjectStatus value="进行中" />
                <ProjectPhase name="初步设计" current />
                <ObjectStatus label="建筑物" swatch="hydro" />
              </div>
              <div className="mt-4 grid gap-3 lg:grid-cols-2">
                <TaskProgress value={64} label="任务办理进度" />
                <GisLegend
                  items={[
                    { id: 'water', label: '水域', swatch: 'water' },
                    { id: 'watch', label: '关注', swatch: 'watch' },
                    { id: 'warning', label: '预警', swatch: 'warning' },
                    { id: 'emergency', label: '险情', swatch: 'emergency' },
                  ]}
                />
                <ApprovalTimeline
                  steps={[
                    { id: 'draft', title: '专业负责人', detail: '已提交', state: 'done' },
                    { id: 'review', title: '设总', detail: '待审批', state: 'current' },
                  ]}
                />
                <EngineeringAlert level="warning">河道水位接近预警线，现场测量仍以归口数据为准。</EngineeringAlert>
              </div>

              <div className="mt-4 grid gap-2">
                <Alert className="rounded-xl">
                  <ShieldCheck size={16} />
                  <AlertTitle>仅显示授权范围内的数据</AlertTitle>
                  <AlertDescription>正式系统由服务端独立鉴权。</AlertDescription>
                </Alert>
                <Alert variant="destructive" className="rounded-xl">
                  <CircleAlert size={16} />
                  <AlertTitle>数据暂时无法加载</AlertTitle>
                  <AlertDescription>请检查网络后重试。</AlertDescription>
                </Alert>
                <Alert variant="success" className="rounded-xl">
                  <Check size={16} />
                  <AlertTitle>草稿已保存</AlertTitle>
                  <AlertDescription>下一步可提交审批。</AlertDescription>
                </Alert>
                <Alert variant="warning" className="rounded-xl">
                  <CircleAlert size={16} />
                  <AlertTitle>部分数据待补充</AlertTitle>
                  <AlertDescription>补齐依据后才能完成登记。</AlertDescription>
                </Alert>
                <Alert variant="info" className="rounded-xl">
                  <Bell size={16} />
                  <AlertTitle>演示数据</AlertTitle>
                  <AlertDescription>当前内容来自浏览器对照环境。</AlertDescription>
                </Alert>
                <Notice tone="warning" icon={CircleAlert} title="页面内持续提示">
                  长说明、权限限制或操作前必须知道的条件使用 Notice，一次性结果使用 Toast。
                </Notice>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border p-3">
                  <p className="text-supporting font-medium text-muted-foreground">阶段进度</p>
                  <Progress value={64} className="mt-2 h-1.5" />
                  <p className="mt-1.5 text-supporting text-muted-foreground">64% · 按有效叶任务统计</p>
                </div>
                <div className="flex items-center justify-center rounded-xl border border-border p-3">
                  <AnimatedCircularProgressBar
                    max={100}
                    min={0}
                    value={64}
                    gaugePrimaryColor="#006be0"
                    gaugeSecondaryColor="#e8eef6"
                    className="size-24 text-section-title"
                  />
                </div>
              </div>

              <div className="mt-4">
                <Empty title="当前筛选下没有记录" detail="换一个项目、岗位或期限查看。" className="min-h-[180px]" />
              </div>
            </Panel>
          </div>

          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
            <Panel className="overflow-hidden">
              <div className="border-b border-border p-4">
                <SectionHeading
                  title="数据表格"
                  description="密集信息使用表格；列名、键盘滚动与横向提示保留。"
                  actions={
                    <Button variant="outline" size="xs">
                      导出
                    </Button>
                  }
                />
              </div>
              <TableViewport>
                <Table containerProps={null} className="min-w-[560px]">
                  <TableHeader>
                    <TableRow>
                      <TableHead>任务编号</TableHead>
                      <TableHead>任务名称</TableHead>
                      <TableHead>主办</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead className="text-right">计划工日</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell className="font-mono text-supporting text-muted-foreground">{row.id}</TableCell>
                        <TableCell className="font-medium">{row.name}</TableCell>
                        <TableCell>{row.owner}</TableCell>
                        <TableCell>
                          <Status value={row.state} />
                        </TableCell>
                        <TableCell className="tabular text-right">{row.days}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableViewport>
              <Pager page={page} size={pageSize} total={57} onPage={setPage} onSize={setPageSize} />
            </Panel>

            <div className="space-y-4">
              <Panel className="p-4">
                <SectionHeading title="视图切换" level={3} />
                <Tabs value={tab} onValueChange={setTab} className="mt-3">
                  <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="overview" className="text-control">
                      概览
                    </TabsTrigger>
                    <TabsTrigger value="activity" className="text-control">
                      动态
                    </TabsTrigger>
                    <TabsTrigger value="files" className="text-control">
                      资料
                    </TabsTrigger>
                  </TabsList>
                  <TabsContent value="overview" className="pt-3 text-control text-muted-foreground">
                    项目概况展示当前阶段、参与团队与批准计划节点。
                  </TabsContent>
                  <TabsContent value="activity" className="pt-3 text-control text-muted-foreground">
                    最近办理记录按时间倒序排列。
                  </TabsContent>
                  <TabsContent value="files" className="pt-3 text-control text-muted-foreground">
                    资料按来源材料、成果批次与标准表单分组。
                  </TabsContent>
                </Tabs>
                <Separator className="my-4" />
                <div className="flex items-center justify-between">
                  <span className="text-supporting text-muted-foreground">办理人</span>
                  <div className="flex -space-x-2">
                    {['陈', '李', '赵', '王'].map((name) => (
                      <Avatar key={name} className="size-8 border-2 border-card">
                        <AvatarFallback className="bg-accent text-supporting text-accent-foreground">
                          {name}
                        </AvatarFallback>
                      </Avatar>
                    ))}
                    <span className="grid size-8 place-items-center rounded-full border-2 border-card bg-muted text-supporting text-muted-foreground">
                      +5
                    </span>
                  </div>
                </div>
                <Separator className="my-4" />
                <dl className="grid gap-3">
                  <KeyValue label="基线版本">PLAN-2026-011</KeyValue>
                  <KeyValue label="当前阶段">初步设计 · 2026-09-01 — 2026-12-25</KeyValue>
                </dl>
              </Panel>

              <Panel className="relative overflow-hidden">
                <div className="relative overflow-hidden rounded-xl">
                  <div className="p-4">
                    <span className="text-supporting font-medium text-muted-foreground">借阅申请</span>
                    <p className="mt-1 text-control font-semibold">待设总审批</p>
                    <p className="mt-1 text-supporting text-muted-foreground">申请人：赵启航 · 2026-11-18</p>
                  </div>
                  <BorderBeam size={60} colorFrom="var(--primary)" colorTo="var(--motion-highlight)" />
                </div>
              </Panel>
            </div>
          </div>

          <ShowcaseMotionAndOverlays />
        </PageCanvas>
      </AppPage>
    </ScrollArea>
  )
}
