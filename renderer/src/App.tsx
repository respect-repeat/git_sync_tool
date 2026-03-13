import React, { useMemo, useEffect, useRef, useState } from 'react'

type Commit = { id: string; msg: string }

type StatusTone = 'info' | 'ok' | 'warn' | 'error'

type Status = { text: string; tone: StatusTone }

const statusToneClass: Record<StatusTone, string> = {
  info: 'border-slate-200 bg-white/80 text-ink',
  ok: 'border-emerald-300 bg-emerald-50 text-emerald-700',
  warn: 'border-amber-300 bg-amber-50 text-amber-700',
  error: 'border-rose-300 bg-rose-50 text-rose-700',
}

const getIpcRenderer = () => {
  const anyWindow = window as typeof window & { require?: (name: string) => any }
  return anyWindow.require?.('electron')?.ipcRenderer
}

const App: React.FC = () => {
  const [repoPath, setRepoPath] = useState('')
  const [destPath, setDestPath] = useState('')
  const [branch, setBranch] = useState('未选择')
  const [commits, setCommits] = useState<Commit[]>([])
  const [search, setSearch] = useState('')
  const [selectedCommitId, setSelectedCommitId] = useState('')
  const [selectedCommitLabel, setSelectedCommitLabel] = useState('')
  const [diff, setDiff] = useState('')
  const [logs, setLogs] = useState('')
  const [history, setHistory] = useState('')
  const [status, setStatus] = useState<Status>({ text: '就绪', tone: 'info' })
  const [open, setOpen] = useState(false)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [conflicts, setConflicts] = useState<Array<{ path: string; type: string }> | null>(null)

  const listRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  const filteredCommits = useMemo(() => {
    const keyword = search.trim().toLowerCase()
    if (!keyword) return commits
    return commits.filter((c) => `${c.id} ${c.msg}`.toLowerCase().includes(keyword))
  }, [commits, search])

  // 点击外部时关闭下拉框
  useEffect(() => {
    const handler = (event: MouseEvent) => {
      const target = event.target as Node
      if (!listRef.current?.contains(target) && !inputRef.current?.contains(target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const [apiBase, setApiBase] = useState('http://localhost:3210')

  // 带错误透传的请求封装
  const safeFetch = async (path: string, options?: RequestInit) => {
    const res = await fetch(`${apiBase}${path}`, options)
    if (!res.ok) {
      let message = `请求失败（${res.status}）`
      let payload: any = null
      try {
        payload = await res.json()
        if (payload?.error) message = payload.error
      } catch (_) {}
      const err: any = new Error(message)
      err.payload = payload
      err.status = res.status
      throw err
    }
    return res.json()
  }

  const selectRepo = async () => {
    // 打开仓库选择器，默认使用上次目录
    const ipcRenderer = getIpcRenderer()
    if (!ipcRenderer) {
      setStatus({ text: 'IPC 不可用', tone: 'error' })
      return
    }
    const r = await ipcRenderer.invoke('select-repo', repoPath || localStorage.getItem('git_sync_repo') || '')
    if (r.canceled || !r.filePaths[0]) {
      setStatus({ text: '已取消选择仓库', tone: 'warn' })
      return
    }
    setRepoPath(r.filePaths[0])
    setStatus({ text: '仓库已选择', tone: 'ok' })
    setSelectedCommitId('')
    setSelectedCommitLabel('')
    setSearch('')
    await loadBranch(r.filePaths[0])
    await loadCommits(r.filePaths[0])
  }

  const selectDest = async () => {
    // 打开目标选择器，默认使用上次目录
    const ipcRenderer = getIpcRenderer()
    if (!ipcRenderer) {
      setStatus({ text: 'IPC 不可用', tone: 'error' })
      return
    }
    const r = await ipcRenderer.invoke('select-dest', destPath || localStorage.getItem('git_sync_dest') || '')
    if (r.canceled || !r.filePaths[0]) {
      setStatus({ text: '已取消选择目标', tone: 'warn' })
      return
    }
    setDestPath(r.filePaths[0])
    setStatus({ text: '目标目录已选择', tone: 'ok' })
  }

  const loadBranch = async (repo?: string) => {
    // 读取当前仓库的分支
    const targetRepo = repo || repoPath
    if (!targetRepo) {
      setBranch('未选择')
      return
    }
    try {
      const data = await safeFetch('/branch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo: targetRepo }),
      })
      setBranch(data.branch || '')
    } catch (err: any) {
      setBranch('获取失败')
      setStatus({ text: err.message, tone: 'error' })
    }
  }

  const loadCommits = async (repo?: string) => {
    // 加载完整提交列表（前端搜索）
    const targetRepo = repo || repoPath
    if (!targetRepo) {
      setStatus({ text: '请先选择仓库', tone: 'warn' })
      return
    }
    try {
      setStatus({ text: '正在加载提交...', tone: 'info' })
      const data = await safeFetch('/commits', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo: targetRepo }),
      })
      setCommits(data)
      if (data.length === 0) {
        setStatus({ text: '未找到提交记录', tone: 'warn' })
      } else {
        setStatus({ text: '提交记录已加载', tone: 'ok' })
      }
    } catch (err: any) {
      setStatus({ text: err.message, tone: 'error' })
    }
  }

  const selectCommit = (commit: Commit) => {
    // 保存选中的提交
    setSelectedCommitId(commit.id)
    setSelectedCommitLabel(`${commit.id} ${commit.msg}`)
    setSearch(`${commit.id} ${commit.msg}`)
    setOpen(false)
  }

  const preview = async () => {
    // 在弹窗中显示差异与提交记录
    if (!repoPath) {
      setStatus({ text: '请先选择仓库', tone: 'warn' })
      return
    }
    try {
      setStatus({ text: '正在生成预览...', tone: 'info' })
      const data = await safeFetch('/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repo: repoPath, base: selectedCommitId }),
      })
      setDiff(JSON.stringify(data.diff, null, 2))
      setLogs(data.commits || '')
      setPreviewOpen(true)
      setStatus({ text: '预览完成', tone: 'ok' })
    } catch (err: any) {
      setStatus({ text: err.message, tone: 'error' })
    }
  }

  const sync = async (allowDelete = false) => {
    // 同步文件；可选允许删除冲突项
    if (!repoPath) {
      setStatus({ text: '请先选择仓库', tone: 'warn' })
      return
    }
    if (!selectedCommitId) {
      setStatus({ text: '请先选择基准提交', tone: 'warn' })
      setNotice('请先选择基准提交')
      return
    }
    if (!destPath) {
      setStatus({ text: '请先选择目标目录', tone: 'warn' })
      setNotice('请先选择目标目录')
      return
    }
    try {
      setStatus({ text: '正在同步文件...', tone: 'info' })
      const data = await safeFetch('/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repo: repoPath,
          base: selectedCommitId,
          dest: destPath,
          allowDelete,
        }),
      })
      setDiff(JSON.stringify(data.diff, null, 2))
      setStatus({ text: '同步完成', tone: 'ok' })
      // 只更新历史记录，不触发其他刷新
      await loadHistory()
    } catch (err: any) {
      if (err.status === 409 && err.payload?.conflicts) {
        setConflicts(err.payload.conflicts)
        setStatus({ text: '存在冲突，请确认后继续', tone: 'warn' })
      } else {
        setStatus({ text: err.message, tone: 'error' })
      }
    }
  }

  const loadHistory = async () => {
    // 仅更新历史记录面板
    try {
      const data = await safeFetch('/history')
      setHistory(JSON.stringify(data, null, 2))
    } catch (err: any) {
      setHistory('')
      setStatus({ text: err.message, tone: 'error' })
    }
  }

  useEffect(() => {
    // 从主进程获取 API 地址
    const ipcRenderer = getIpcRenderer()
    if (ipcRenderer?.invoke) {
      ipcRenderer
        .invoke('get-api-base')
        .then((base: string) => {
          if (base) setApiBase(base)
        })
        .catch(() => {})
    }
  }, [])

  useEffect(() => {
    // API 地址就绪后加载历史
    loadHistory()
  }, [apiBase])

  useEffect(() => {
    // 恢复上次使用的仓库/目标并刷新分支和提交
    const savedRepo = localStorage.getItem('git_sync_repo')
    const savedDest = localStorage.getItem('git_sync_dest')
    if (savedRepo) setRepoPath(savedRepo)
    if (savedDest) setDestPath(savedDest)
    if (savedRepo) {
      loadBranch(savedRepo)
      loadCommits(savedRepo)
    }
  }, [])

  useEffect(() => {
    // 持久化上次使用的仓库路径
    if (repoPath) localStorage.setItem('git_sync_repo', repoPath)
  }, [repoPath])

  useEffect(() => {
    // 持久化上次使用的目标路径
    if (destPath) localStorage.setItem('git_sync_dest', destPath)
  }, [destPath])

  const hasRepo = !!repoPath
  const hasBase = !!selectedCommitId

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#e6f4ff] via-[#d7ecff] to-[#cfe9ff] text-ink">
      <div className="pointer-events-none fixed inset-0 opacity-20" style={{
        backgroundImage: 'radial-gradient(rgba(11,43,92,0.12) 1px, transparent 1px)',
        backgroundSize: '24px 24px',
      }} />
      <div className="relative mx-auto flex max-w-6xl flex-col gap-6 px-6 pb-16 pt-10">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-semibold tracking-wide">Git 同步工具</h1>
            <p className="mt-2 text-sm text-ink/70">选择仓库、选择基准提交，预览差异后同步并打包。</p>
          </div>
          <div className={`rounded-full border px-4 py-2 text-xs uppercase tracking-widest ${statusToneClass[status.tone]}`}>
            {status.text}
          </div>
        </header>

        <section className="rounded-3xl border border-white/70 bg-white/90 p-6 shadow-soft">
          <div className="text-xs uppercase tracking-[0.2em] text-blue-600">路径设置</div>
          <div className="mt-5 flex flex-wrap items-end gap-4">
            <div className="flex-1 min-w-[240px]">
              <div className="text-xs uppercase tracking-[0.2em] text-blue-500">仓库</div>
              <div className="mt-2 rounded-2xl border border-blue-100 bg-mist px-4 py-3 text-sm text-ink/80">
                {repoPath || '未选择'}
              </div>
            </div>
            <div className="w-60">
              <div className="text-xs uppercase tracking-[0.2em] text-blue-500">当前分支</div>
              <div className="mt-2 rounded-2xl border border-blue-100 bg-mist px-4 py-3 text-sm text-ink/80">
                {branch}
              </div>
            </div>
            <div className="flex gap-3">
              <button
                className="h-11 rounded-2xl bg-blue-100 px-5 text-sm font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-soft"
                onClick={selectRepo}
              >
                选择仓库
              </button>
              <button
                className="h-11 rounded-2xl bg-blue-200 px-5 text-sm font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-soft disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none"
                onClick={() => {
                  if (repoPath) {
                    loadBranch(repoPath)
                    loadCommits(repoPath)
                  }
                }}
                disabled={!repoPath}
              >
                刷新
              </button>
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-end gap-4">
            <div className="flex-1 min-w-[240px]">
              <div className="text-xs uppercase tracking-[0.2em] text-blue-500">目标目录</div>
              <div className="mt-2 rounded-2xl border border-blue-100 bg-mist px-4 py-3 text-sm text-ink/80">
                {destPath || '未选择'}
              </div>
            </div>
            <div className="flex gap-3">
              <button
                className="h-11 rounded-2xl bg-blue-100 px-5 text-sm font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-soft"
                onClick={selectDest}
              >
                选择目标
              </button>
            </div>
          </div>
        </section>

        <section className="rounded-3xl border border-white/70 bg-white/90 p-6 shadow-soft">
          <div className="text-xs uppercase tracking-[0.2em] text-blue-600">同步操作</div>
          <div className="mt-5 flex flex-wrap items-end gap-4">
            <div className="flex-1 min-w-[320px]">
              <div className="text-xs uppercase tracking-[0.2em] text-blue-500">基准提交</div>
              <div className="relative mt-2">
                <input
                  ref={inputRef}
                  className="h-11 w-full rounded-2xl border border-blue-100 bg-white px-4 pr-12 text-sm outline-none focus:border-blue-300"
                  placeholder="搜索或选择提交（哈希/信息）"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setSelectedCommitId('')
                    setSelectedCommitLabel('')
                    setOpen(true)
                  }}
                  onFocus={() => setOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setOpen(false)
                    if (e.key === 'Enter' && filteredCommits[0]) {
                      selectCommit(filteredCommits[0])
                    }
                  }}
                />
                {search && (
                  <button
                    type="button"
                    className="absolute right-12 top-1/2 -translate-y-1/2 text-xs text-ink/50 hover:text-ink/80"
                    onClick={() => {
                      setSearch('')
                      setSelectedCommitId('')
                      setSelectedCommitLabel('')
                      setOpen(true)
                    }}
                  >
                    清除
                  </button>
                )}
                <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2">
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    className="transition-transform duration-200 ease-out"
                    style={{ transform: open ? 'rotate(180deg)' : 'rotate(0deg)' }}
                  >
                    <path
                      d="M6 9l6 6 6-6"
                      stroke="rgba(11,43,92,0.7)"
                      strokeWidth="2.4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
                {open && (
                  <div
                    ref={listRef}
                    className="absolute z-20 mt-2 max-h-60 w-full overflow-auto rounded-2xl border border-blue-100 bg-white shadow-soft"
                  >
                    {filteredCommits.length === 0 && (
                      <div className="px-4 py-3 text-sm text-ink/60">无匹配结果</div>
                    )}
                    {filteredCommits.map((commit) => (
                      <div
                        key={commit.id}
                        className={`cursor-pointer px-4 py-3 text-sm transition hover:bg-blue-50 ${
                          selectedCommitId === commit.id ? 'bg-blue-100' : ''
                        }`}
                        onClick={() => selectCommit(commit)}
                      >
                        {commit.id} {commit.msg}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-3">
              <button
                className="h-11 rounded-2xl bg-blue-100 px-5 text-sm font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-soft disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none"
                onClick={() => loadCommits()}
                disabled={!hasRepo}
              >
                加载提交
              </button>
              <button
                className="h-11 rounded-2xl bg-blue-200 px-5 text-sm font-semibold text-ink transition hover:-translate-y-0.5 hover:shadow-soft disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none"
                onClick={preview}
                disabled={!hasRepo || !hasBase}
              >
                预览
              </button>
              <button
                className="h-11 rounded-2xl bg-gradient-to-r from-blue-500 to-sky-400 px-5 text-sm font-semibold text-white shadow-soft transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:translate-y-0 disabled:hover:shadow-none"
                onClick={() => sync(false)}
                disabled={!hasRepo || !hasBase}
              >
                同步
              </button>
            </div>
          </div>
          {selectedCommitLabel && (
            <p className="mt-3 text-xs text-ink/60">已选择：{selectedCommitLabel}</p>
          )}
        </section>

        <section className="rounded-3xl border border-white/70 bg-white/90 p-6 shadow-soft">
          <div className="text-xs uppercase tracking-[0.2em] text-blue-600">历史记录</div>
          <pre className="mt-4 max-h-72 overflow-auto rounded-2xl bg-[#0b2b5c] p-4 text-xs text-blue-50">
            {history || '暂无历史'}
          </pre>
        </section>
      </div>

      {previewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b2b5c]/40 p-6">
          <div className="w-full max-w-5xl rounded-3xl border border-white/70 bg-white/95 p-6 shadow-soft">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs uppercase tracking-[0.2em] text-blue-600">预览结果</div>
                <div className="mt-2 text-sm text-ink/70">显示差异与提交记录</div>
              </div>
              <button
                className="h-10 rounded-2xl bg-blue-100 px-4 text-sm font-semibold text-ink"
                onClick={() => setPreviewOpen(false)}
              >
                关闭
              </button>
            </div>

            <div className="mt-6 grid gap-5 md:grid-cols-2">
              <div className="rounded-2xl border border-white/70 bg-white p-4">
                <div className="text-xs uppercase tracking-[0.2em] text-blue-600">差异</div>
                <pre className="pretty-scroll mt-3 max-h-72 overflow-auto rounded-2xl bg-[#0b2b5c] p-4 text-xs text-blue-50">
                  {diff || '暂无差异'}
                </pre>
              </div>
              <div className="rounded-2xl border border-white/70 bg-white p-4">
                <div className="text-xs uppercase tracking-[0.2em] text-blue-600">提交记录</div>
                <pre className="pretty-scroll mt-3 max-h-72 overflow-auto rounded-2xl bg-[#0b2b5c] p-4 text-xs text-blue-50">
                  {logs || '暂无记录'}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0b2b5c]/35 p-6">
          <div className="w-full max-w-md rounded-3xl border border-white/70 bg-white/95 p-6 shadow-soft">
            <div className="text-xs uppercase tracking-[0.2em] text-blue-600">提示</div>
            <div className="mt-3 text-sm text-ink/80">{notice}</div>
            <div className="mt-6 flex justify-end">
              <button
                className="h-10 rounded-2xl bg-gradient-to-r from-blue-500 to-sky-400 px-5 text-sm font-semibold text-white shadow-soft"
                onClick={() => setNotice(null)}
              >
                确定
              </button>
            </div>
          </div>
        </div>
      )}

      {conflicts && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[#0b2b5c]/40 p-6">
          <div className="w-full max-w-2xl rounded-3xl border border-white/70 bg-white/95 p-6 shadow-soft">
            <div className="text-xs uppercase tracking-[0.2em] text-blue-600">发现冲突</div>
            <div className="mt-3 text-sm text-ink/80">
              目标目录存在同名文件/目录冲突。继续将删除冲突项并覆盖。
            </div>
            <div className="mt-4 max-h-60 overflow-auto rounded-2xl border border-blue-100 bg-white/90 p-3 text-xs text-ink/70">
              {conflicts.map((c, idx) => (
                <div key={`${c.path}-${idx}`} className="py-1">
                  {c.path}
                </div>
              ))}
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                className="h-10 rounded-2xl bg-blue-100 px-4 text-sm font-semibold text-ink"
                onClick={() => setConflicts(null)}
              >
                取消
              </button>
              <button
                className="h-10 rounded-2xl bg-gradient-to-r from-blue-500 to-sky-400 px-5 text-sm font-semibold text-white shadow-soft"
                onClick={() => {
                  setConflicts(null)
                  sync(true)
                }}
              >
                继续并覆盖
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default App
