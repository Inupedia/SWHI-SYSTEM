import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { BookmarkPlus, Trash2, X } from '@swhi/system-ui/icons'
import { Button, IconButton, Input, SelectControl, notify, useConfirm, useFeedbackDialog } from '@swhi/system-ui'

interface SavedView {
  id: string
  name: string
  params: Record<string, string>
}

function signature(params: Record<string, string>) {
  return JSON.stringify(
    Object.entries(params)
      .filter(([, value]) => value !== '')
      .sort(([a], [b]) => a.localeCompare(b)),
  )
}

function readViews(key: string): SavedView[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(key) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (item): item is SavedView =>
          !!item &&
          typeof item === 'object' &&
          typeof item.id === 'string' &&
          typeof item.name === 'string' &&
          !!item.params &&
          typeof item.params === 'object' &&
          !Array.isArray(item.params),
      )
      .slice(0, 12)
  } catch {
    return []
  }
}

export function SavedViews({
  storageKey,
  current,
  onApply,
  label,
}: {
  storageKey: string
  current: Record<string, string>
  onApply: (params: Record<string, string>) => void
  label: string
}) {
  const confirm = useConfirm()
  const feedback = useFeedbackDialog()
  const [viewState, setViewState] = useState<{ key: string; views: SavedView[] }>(() => ({
    key: storageKey,
    views: readViews(storageKey),
  }))
  const views = viewState.key === storageKey ? viewState.views : readViews(storageKey)
  const [draftState, setDraftState] = useState<{
    key: string
    editing: boolean
    name: string
  }>({ key: storageKey, editing: false, name: '' })
  const activeDraft =
    draftState.key === storageKey
      ? draftState
      : { key: storageKey, editing: false, name: '' }
  const { editing, name } = activeDraft
  const updateDraftState = (
    patch: Partial<Omit<typeof activeDraft, 'key'>> | ((current: typeof activeDraft) => Partial<Omit<typeof activeDraft, 'key'>>),
  ) => {
    setDraftState((current) => {
      const base =
        current.key === storageKey
          ? current
          : { key: storageKey, editing: false, name: '' }
      const next = typeof patch === 'function' ? patch(base) : patch
      return { ...base, ...next, key: storageKey }
    })
  }
  const setEditing = (next: boolean | ((open: boolean) => boolean)) =>
    updateDraftState((base) => ({ editing: typeof next === 'function' ? next(base.editing) : next }))
  const setName = (next: string) => updateDraftState({ name: next })

  useEffect(() => {
    if (viewState.key !== storageKey) return
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(viewState.views))
    } catch {
      return
    }
  }, [storageKey, viewState])

  function updateViews(update: (current: SavedView[]) => SavedView[]) {
    setViewState((current) => ({
      key: storageKey,
      views: update(current.key === storageKey ? current.views : readViews(storageKey)),
    }))
  }

  const currentSignature = useMemo(() => signature(current), [current])
  const activeView = views.find((view) => signature(view.params) === currentSignature)
  const options = [
    { value: '', label: '选择已保存视图' },
    ...views.map((view) => ({ value: view.id, label: view.name })),
  ]

  function apply(id: string) {
    const view = views.find((item) => item.id === id)
    if (view) onApply(view.params)
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const normalized = name.trim().replace(/\s+/g, ' ')
    if (!normalized) {
      feedback.warning({ title: '无法保存视图', message: '请为这个视图填写名称。' })
      return
    }
    if (views.length >= 12) {
      feedback.warning({ title: '视图数量已达上限', message: '最多保存 12 个视图；删除一个后即可继续保存。' })
      return
    }
    if (views.some((view) => view.name.toLocaleLowerCase() === normalized.toLocaleLowerCase())) {
      feedback.warning({ title: '视图名称重复', message: '已有同名视图，请换一个名称。' })
      return
    }
    const id = globalThis.crypto?.randomUUID?.() ?? `saved-${Date.now()}`
    updateViews((items) => [...items, { id, name: normalized, params: { ...current } }])
    setName('')
    setEditing(false)
    notify.success(`已保存视图“${normalized}”。`)
  }

  async function removeActive() {
    if (!activeView) return
    const ok = await confirm({
      title: `删除已保存视图「${activeView.name}」？`,
      description: '删除后该筛选组合将不再保留在快捷列表中。',
      confirmLabel: '确认删除',
      tone: 'danger',
    })
    if (!ok) return
    updateViews((items) => items.filter((item) => item.id !== activeView.id))
    notify.success(`已删除视图“${activeView.name}”。`)
  }

  return (
    <div className="flex flex-wrap items-center gap-2" aria-label={label}>
      <SelectControl
        label={label}
        value={activeView?.id ?? ''}
        onChange={apply}
        options={options}
        width="standard"
      />
      <Button
        variant="outline"
        type="button"
        aria-expanded={editing}
        onClick={() => setEditing((open) => !open)}
      >
        {editing ? <X size={14} /> : <BookmarkPlus size={14} />}
        {editing ? '取消' : '保存视图'}
      </Button>
      {activeView ? (
        <IconButton
          variant="ghost"
          className="text-muted-foreground"
          type="button"
          onClick={() => void removeActive()}
          aria-label={`删除已保存视图：${activeView.name}`}
          tooltip={`删除视图：${activeView.name}`}
        >
          <Trash2 size={14} />
        </IconButton>
      ) : null}
      {editing ? (
        <form className="flex flex-1 flex-wrap items-center gap-2" onSubmit={save}>
          <Input
            autoFocus
            maxLength={36}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="例如：湖州进行中项目"
            aria-label="视图名称"
            className="min-w-[180px] flex-1"
          />
          <Button type="submit">
            保存当前条件
          </Button>
        </form>
      ) : null}
    </div>
  )
}
