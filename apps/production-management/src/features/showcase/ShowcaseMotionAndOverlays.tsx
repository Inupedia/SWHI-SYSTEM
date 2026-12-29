import { useState } from 'react'
import {
  Check,
  ChevronLeft,
  FileText,
  FolderOpen,
  Mail,
  Search,
  Users,
} from '@swhi/system-ui/icons'
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Label,
  Panel,
  Progress,
  Separator,
  Textarea,
  ToneBadge,
  notify,
} from '@swhi/system-ui'
import { Empty, Loading, SectionHeading } from '@swhi/system-ui/patterns'
import { AnimatedShinyText } from '@swhi/system-ui/magicui/animated-shiny-text'
import { BlurFade } from '@swhi/system-ui/magicui/blur-fade'
import { MagicCard } from '@swhi/system-ui/magicui/magic-card'
import { Marquee } from '@swhi/system-ui/magicui/marquee'
import { NumberTicker } from '@swhi/system-ui/magicui/number-ticker'
import { RippleButton } from '@swhi/system-ui/magicui/ripple-button'
import { ShineBorder } from '@swhi/system-ui/magicui/shine-border'

export function ShowcaseMotionAndOverlays() {
  const [dialogOpen, setDialogOpen] = useState(false)

  return (
    <>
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
            </MagicCard>
          </BlurFade>
          <BlurFade delay={0.1} inView>
            <div className="relative h-full overflow-hidden rounded-xl border border-border bg-card p-4 shadow-soft">
              <div className="absolute inset-0 rounded-[inherit]">
                <ShineBorder borderWidth={1} duration={10} shineColor={['#eaf3ff', '#a8c9f4', '#006be0']} />
              </div>
              <div className="relative">
                <p className="text-supporting font-medium text-muted-foreground">高亮提示</p>
                <p className="mt-1 flex items-baseline gap-1 text-metric font-semibold">
                  <NumberTicker value={18} animateOnMount />{' '}
                  <span className="text-supporting font-normal text-muted-foreground">项待核对</span>
                </p>
                <p className="mt-1 text-supporting text-muted-foreground">Shine Border 只用于当前需要关注的分区。</p>
              </div>
            </div>
          </BlurFade>
          <BlurFade delay={0.15} inView>
            <div className="h-full rounded-xl border border-border bg-card p-4 shadow-soft">
              <p className="text-supporting font-medium text-muted-foreground">主操作与次操作</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <RippleButton className="rounded-md border border-border bg-card px-3 py-1.5 text-control font-medium text-foreground hover:bg-muted">
                  次要操作
                </RippleButton>
                <Button size="sm">主要操作</Button>
              </div>
              <Separator className="my-3" />
              <AnimatedShinyText className="text-supporting font-medium">正在同步最新批准计划…</AnimatedShinyText>
            </div>
          </BlurFade>
        </div>

        <div className="mt-4 overflow-hidden rounded-xl border border-border bg-muted/30 p-3">
          <Marquee pauseOnHover className="[--duration:30s]">
            {[
              'DEMO-2026-001 清源水库除险加固',
              'DEMO-2026-002 南溪河综合治理',
              'DEMO-2026-003 北岸灌区续建配套',
              'DEMO-2026-004 青山水库扩建',
            ].map((item) => (
              <span
                key={item}
                className="mx-2 inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-3 py-1 text-supporting text-muted-foreground"
              >
                <FolderOpen size={12} />
                {item}
              </span>
            ))}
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
              action={
                <Button size="sm" variant="outline">
                  新建批次
                </Button>
              }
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
              <DialogContent
                className="sm:max-w-md"
                footer={
                  <DialogFooter>
                    <Button
                      onClick={() => {
                        setDialogOpen(false)
                        notify.success('已提交审查版本')
                      }}
                    >
                      确认提交
                    </Button>
                  </DialogFooter>
                }
              >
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
    </>
  )
}
