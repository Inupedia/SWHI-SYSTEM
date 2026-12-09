import { TableViewport, WorkspaceSearch } from '@swhi/system-ui/patterns/workspace'
import { useState } from 'react'
import {
  ArrowRight,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  FileText,
  FolderOpen,
  LoaderCircle,
  Mail,
  Search,
  ShieldCheck,
  Users,
} from '@swhi/system-ui/icons'
import { notify } from '@swhi/system-ui/lib/feedback'
import {
  Empty,
  KeyValue,
  Loading,
  MetricCard,
  Notice,
  Pager,
  PageCanvas,
  PageLayout,
  Panel,
  SectionHeading,
  Select,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { Label } from '@swhi/system-ui/ui/label'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { Checkbox } from '@swhi/system-ui/ui/checkbox'
import { RadioGroup } from '@swhi/system-ui/ui/radio-group'
import { Switch } from '@swhi/system-ui/ui/switch'
import { Progress } from '@swhi/system-ui/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@swhi/system-ui/ui/tabs'
import {
  ApprovalTimeline,
  EngineeringAlert,
  GisLegend,
  ObjectStatus,
  ProjectPhase,
  ProjectStatus,
  TaskProgress,
} from '@swhi/system-ui/patterns/domain'
import { Alert, AlertDescription, AlertTitle } from '@swhi/system-ui/ui/alert'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@swhi/system-ui/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@swhi/system-ui/ui/table'
import { Avatar, AvatarFallback } from '@swhi/system-ui/ui/avatar'
import { Separator } from '@swhi/system-ui/ui/separator'
import { Kbd } from '@swhi/system-ui/ui/kbd'
import { MagicCard } from '@swhi/system-ui/magicui/magic-card'
import { BorderBeam } from '@swhi/system-ui/magicui/border-beam'
import { ShineBorder } from '@swhi/system-ui/magicui/shine-border'
import { AnimatedShinyText } from '@swhi/system-ui/magicui/animated-shiny-text'
import { NumberTicker } from '@swhi/system-ui/magicui/number-ticker'
import { Marquee } from '@swhi/system-ui/magicui/marquee'
import { ShimmerButton } from '@swhi/system-ui/magicui/shimmer-button'
import { RippleButton } from '@swhi/system-ui/magicui/ripple-button'
import { AnimatedCircularProgressBar } from '@swhi/system-ui/magicui/animated-circular-progress-bar'
import { BlurFade } from '@swhi/system-ui/magicui/blur-fade'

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
  const [dialogOpen, setDialogOpen] = useState(false)

  return (
    <PageLayout>
      <section className="relative shrink-0 overflow-hidden rounded-2xl border border-border bg-card p-4 shadow-soft sm:p-5">
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h1 className="text-page-title font-semibold">组件规范</h1>
            <p className="mt-1.5 max-w-2xl text-control leading-relaxed text-muted-foreground">
              预览常用控件、业务状态和弹层，核对键盘操作与动态反馈。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" className="h-10" onClick={() => notify.info('这是一条 MagicUI / Sonner 提示')}>
              <Bell size={15} />
              显示提示
            </Button>
            <ShimmerButton
              background="var(--primary)"
              shimmerColor="var(--primary-foreground)"
              borderRadius="10px"
              className="h-10 gap-2 px-4 text-control font-medium"
              onClick={() => notify.success('主操作已提交')}
            >
              主操作
              <ArrowRight size={14} />
            </ShimmerButton>
          </div>
        </div>
        <div className="relative mt-4 grid gap-3 sm:grid-cols-3">
          <MetricCard label="授权项目" value={23} hint="当前演示身份可见" icon={FolderOpen} />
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
              <WorkspaceSearch
                id="showcase-search"
                label="搜索"
                value={query}
                onChange={setQuery}
                placeholder="搜索项目名称、编码"
              />
            </div>
            <Select label="项目阶段" value={stage} onChange={setStage} options={stageOptions} size="standard" />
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
                className="h-10 text-control"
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
              <AlertDescription>当前内容来自浏览器 Mock。</AlertDescription>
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
                <Button variant="outline" size="sm" className="h-8">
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
                    <AvatarFallback className="bg-accent text-supporting text-accent-foreground">{name}</AvatarFallback>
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

      <Panel className="p-4">
        <SectionHeading title="MagicUI 动效" description="动效只用于强调当前项与关键数字，不替代状态反馈。" />
        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <BlurFade delay={0.05} inView>
            <MagicCard
              className="h-full rounded-xl border border-border bg-card p-4 shadow-soft"
              gradientColor="var(--accent)"
              gradientOpacity={0.85}
              gradientFrom="var(--primary)"
              gradientTo="var(--motion-highlight)"
            >
              <MagicCardBody />
            </MagicCard>
          </BlurFade>
          <BlurFade delay={0.1} inView>
            <div className="relative h-full overflow-hidden rounded-xl border border-border bg-card p-4 shadow-soft">
              <div className="absolute inset-0 rounded-[inherit]">
                <ShineBorder
                  borderWidth={1}
                  duration={10}
                  shineColor={['#eaf3ff', '#a8c9f4', '#006be0']}
                />
              </div>
              <div className="relative">
                <p className="text-supporting font-medium text-muted-foreground">高亮提示</p>
                <p className="mt-1 flex items-baseline gap-1 text-metric font-semibold">
                  <NumberTicker value={18} animateOnMount /> <span className="text-supporting font-normal text-muted-foreground">项待核对</span>
                </p>
                <p className="mt-1 text-supporting text-muted-foreground">Shine Border 只用于当前需要关注的分区。</p>
              </div>
            </div>
          </BlurFade>
          <BlurFade delay={0.15} inView>
            <div className="h-full rounded-xl border border-border bg-card p-4 shadow-soft">
              <p className="text-supporting font-medium text-muted-foreground">主操作与次操作</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <RippleButton className="h-9 rounded-md border border-border bg-card px-3 text-control font-medium text-foreground hover:bg-muted">
                  次要操作
                </RippleButton>
                <Button size="sm" className="h-9">
                  主要操作
                </Button>
              </div>
              <Separator className="my-3" />
              <AnimatedShinyText className="text-supporting font-medium">
                正在同步最新批准计划…
              </AnimatedShinyText>
            </div>
          </BlurFade>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-border bg-muted/30 p-3">
          <Marquee pauseOnHover className="[--duration:30s]">
            {['DEMO-2026-001 清源水库除险加固', 'DEMO-2026-002 南溪河综合治理', 'DEMO-2026-003 北岸灌区续建配套', 'DEMO-2026-004 青山水库扩建'].map(
              (item) => (
                <span
                  key={item}
                  className="mx-2 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3 py-1 text-supporting text-muted-foreground"
                >
                  <FolderOpen size={12} />
                  {item}
                </span>
              ),
            )}
          </Marquee>
        </div>
      </Panel>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Panel className="p-4">
          <SectionHeading title="加载与空数据" description="使用骨架屏与共享空状态，不制造虚假加载。" />
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            <Loading />
            <Empty
              title="还没有成果批次"
              detail="提交校审后会生成成果批次并显示在这里。"
              action={<Button size="sm" variant="outline">新建批次</Button>}
            />
          </div>
        </Panel>

        <Panel className="p-4">
          <SectionHeading title="对话框" description="受保护焦点、Escape 关闭与统一表面。" level={3} />
          <div className="mt-4 space-y-3">
            <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
              <DialogTrigger asChild>
                <Button variant="outline" className="w-full">
                  <FileText size={15} />
                  打开确认对话框
                </Button>
              </DialogTrigger>
              <DialogContent className="rounded-3xl sm:max-w-md">
                <DialogHeader>
                  <DialogTitle>提交审查版本</DialogTitle>
                  <DialogDescription>提交后进入校核队列，可在办理完成前撤回。</DialogDescription>
                </DialogHeader>
                <div className="grid gap-1.5">
                  <Label htmlFor="showcase-dialog-note" className="text-control text-foreground">
                    提交说明
                  </Label>
                  <Textarea id="showcase-dialog-note" className="min-h-20 text-control" placeholder="本次修改的主要范围" />
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setDialogOpen(false)}>
                    取消
                  </Button>
                  <Button
                    onClick={() => {
                      setDialogOpen(false)
                      notify.success('已提交审查版本')
                    }}
                  >
                    确认提交
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
            <div className="rounded-lg border border-dashed border-border p-3 text-supporting text-muted-foreground">
              对话框宽度固定，内容区可滚动；动作按钮始终可见。
            </div>
            <div className="flex flex-wrap gap-2">
              <ToneBadge tone="info">
                <Mail size={11} /> 通知已发送
              </ToneBadge>
              <ToneBadge tone="success">
                <Users size={11} /> 3 人在线
              </ToneBadge>
            </div>
          </div>
        </Panel>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-border bg-muted/30 px-4 py-3 text-supporting text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Search size={13} /> 控件高度 40px，桌面紧凑控件 32–36px，移动端触控 44px。
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Check size={13} /> 所有页面由 Tailwind 与 MagicUI 组件组合，无自定义 CSS。
        </span>
      </div>
      </PageCanvas>
    </PageLayout>
  )
}

function MagicCardBody() {
  return (
    <div>
      <div className="flex items-center justify-between">
        <ToneBadge tone="brand">当前项目</ToneBadge>
        <ChevronLeft size={14} className="text-muted-foreground" />
      </div>
      <p className="mt-2 text-control font-semibold">清源水库除险加固工程</p>
      <p className="mt-0.5 text-supporting text-muted-foreground">DEMO-2026-001 · 湖州市 · 太湖流域</p>
      <Progress value={63} className="mt-3 h-1.5" />
      <div className="mt-2 flex justify-between text-supporting text-muted-foreground">
        <span>阶段任务完成率</span>
        <span className="tabular text-foreground">63%</span>
      </div>
    </div>
  )
}
