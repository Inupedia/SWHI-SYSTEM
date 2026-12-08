import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { BookmarkPlus, Trash2, X } from '@swhi/system-ui/icons'
import { Button } from '@swhi/system-ui/ui/button'
import { Input } from '@swhi/system-ui/ui/input'
import { SelectControl } from '@swhi/system-ui/patterns/patterns'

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
  const [viewState, setViewState] = useState<{ key: string; views: SavedView[] }>(() => ({
    key: storageKey,
    views: readViews(storageKey),
  }))
  const views = viewState.key === storageKey ? viewState.views : readViews(storageKey)
  const [editing, setEditing] = useState(false)
  const [name, setName] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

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
      setError('请为这个视图填写名称。')
      return
    }
    if (views.length >= 12) {
      setError('最多保存 12 个视图；删除一个后即可继续保存。')
      return
    }
    if (views.some((view) => view.name.toLocaleLowerCase() === normalized.toLocaleLowerCase())) {
      setError('已有同名视图，请换一个名称。')
      return
    }
    const id = globalThis.crypto?.randomUUID?.() ?? `saved-${Date.now()}`
    updateViews((items) => [...items, { id, name: normalized, params: { ...current } }])
    setName('')
    setEditing(false)
    setError('')
    setMessage(`已保存视图“${normalized}”。`)
  }

  function removeActive() {
    if (!activeView) return
    updateViews((items) => items.filter((item) => item.id !== activeView.id))
    setMessage(`已删除视图“${activeView.name}”。`)
    setError('')
  }

  return (
    <div className="flex flex-wrap items-center gap-2" aria-label={label}>
      <SelectControl
        label={label}
        value={activeView?.id ?? ''}
        onChange={apply}
        options={options}
        size="standard"
      />
      <Button
        variant="outline"
        size="sm"
        type="button"
        className="h-10"
        aria-expanded={editing}
        onClick={() => {
          setEditing((open) => !open)
          setError('')
          setMessage('')
        }}
      >
        {editing ? <X size={14} /> : <BookmarkPlus size={14} />}
        {editing ? '取消' : '保存视图'}
      </Button>
      {activeView ? (
        <Button
          variant="ghost"
          size="icon"
          className="text-muted-foreground"
          type="button"
          onClick={removeActive}
          aria-label={`删除已保存视图：${activeView.name}`}
          title={`删除视图：${activeView.name}`}
        >
          <Trash2 size={14} />
        </Button>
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
            className="h-10 min-w-[180px] flex-1 text-control"
          />
          <Button type="submit" size="sm" className="h-10">
            保存当前条件
          </Button>
        </form>
      ) : null}
      {error ? (
        <p className="w-full text-supporting text-danger" role="alert">
          {error}
        </p>
      ) : null}
      {message ? (
        <p className="w-full text-supporting text-success" role="status">
          {message}
        </p>
      ) : null}
    </div>
  )
}
