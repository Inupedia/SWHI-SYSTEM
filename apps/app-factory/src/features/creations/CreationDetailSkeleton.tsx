import { Card, CardContent, CardHeader, Skeleton } from '@swhi/system-ui';

/**
 * Layout-stable loading skeleton matching CreationDetail's header,
 * 3-stage timeline + requirement column, and right-hand delivery/versions panel.
 */
export function CreationDetailSkeleton() {
  return (
    <article
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label="正在加载应用详情"
      data-testid="creation-detail-skeleton"
      className="@container mx-auto w-full max-w-6xl space-y-5 p-4 sm:p-8"
    >
      <span className="sr-only">正在加载应用详情…</span>

      {/* Header Card Skeleton */}
      <Card className="border-border shadow-soft">
        <CardContent className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 items-start gap-3.5">
              <Skeleton className="size-11 shrink-0 rounded-2xl" />
              <div className="min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Skeleton className="h-7 w-52 rounded-lg" />
                  <Skeleton className="h-6 w-16 rounded-full" />
                </div>
                <Skeleton className="h-4 w-72 max-w-full rounded-md" />
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-9 w-18 rounded-lg" />
              <Skeleton className="h-9 w-20 rounded-lg" />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* 2-Column Workspace Skeleton */}
      <div className="grid min-w-0 gap-5 @4xl:grid-cols-[minmax(0,1.35fr)_minmax(20rem,25rem)]">
        {/* Left Column: Timeline + Requirement Studio */}
        <div className="min-w-0 space-y-5">
          <Card className="overflow-hidden border-border shadow-soft">
            <CardHeader className="border-b border-border/70 bg-surface-secondary/40 px-5 py-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <Skeleton className="h-6 w-36 rounded-md" />
                  <Skeleton className="h-6 w-20 rounded-full" />
                </div>
                <Skeleton className="h-9 w-22 rounded-lg" />
              </div>
            </CardHeader>
            <CardContent className="space-y-5 p-5">
              <div className="grid gap-2.5 sm:grid-cols-3">
                <Skeleton className="h-20 rounded-xl" />
                <Skeleton className="h-20 rounded-xl" />
                <Skeleton className="h-20 rounded-xl" />
              </div>
              <Skeleton className="h-28 w-full rounded-xl" />
              <Skeleton className="h-8 w-40 rounded-lg" />
            </CardContent>
          </Card>

          <Card className="border-border shadow-soft">
            <CardHeader className="border-b border-border/70 bg-surface-secondary/40 px-5 py-4">
              <Skeleton className="h-6 w-36 rounded-md" />
            </CardHeader>
            <CardContent className="space-y-4 p-5">
              <Skeleton className="h-20 w-full rounded-xl" />
              <Skeleton className="h-28 w-full rounded-xl" />
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Preview / Releases + Version History */}
        <div className="min-w-0 space-y-4">
          <Card className="overflow-hidden border-border shadow-soft">
            <CardHeader className="border-b border-border/70 bg-surface-secondary/40 px-4 py-3.5">
              <div className="flex items-center justify-between gap-2">
                <Skeleton className="h-6 w-32 rounded-md" />
                <Skeleton className="h-6 w-18 rounded-full" />
              </div>
            </CardHeader>
            <CardContent className="space-y-4 p-4">
              <Skeleton className="h-24 w-full rounded-xl" />
              <Skeleton className="h-10 w-full rounded-xl" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </CardContent>
          </Card>

          <Card className="overflow-hidden border-border shadow-soft">
            <CardHeader className="border-b border-border/70 px-4 py-3">
              <Skeleton className="h-5 w-28 rounded-md" />
            </CardHeader>
            <CardContent className="space-y-2.5 p-4">
              <Skeleton className="h-22 w-full rounded-xl" />
              <Skeleton className="h-22 w-full rounded-xl" />
            </CardContent>
          </Card>
        </div>
      </div>
    </article>
  );
}
