import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import api from '@/api/client'
import { LoadingState, ErrorState, EmptyState } from '@/components/shared/LoadingState'

// Logs page (admin): tails whitelisted server logs and pages through the
// trade + paper-decision JSONL logs. Backed by web/api/logs.py.

type Tab = 'server' | 'trades' | 'decisions'

const TABS: { id: Tab; label: string }[] = [
  { id: 'server',    label: 'Server Logs' },
  { id: 'trades',    label: 'Trades' },
  { id: 'decisions', label: 'Paper Decisions' },
]

interface LogSource { source: string; exists: boolean; size_bytes: number }
interface SystemLog {
  ok: boolean
  source?: string
  error?: string
  exists?: boolean
  total_lines?: number
  lines?: number
  entries: string[]
}
interface Paged { entries: Record<string, unknown>[]; total: number; page: number; pages: number }

const preStyle: React.CSSProperties = {
  background: 'var(--surface)', border: '1px solid var(--surface-rule)', padding: 12,
  fontSize: 11, lineHeight: 1.5, color: 'var(--ink-muted)', overflow: 'auto',
  maxHeight: '65vh', whiteSpace: 'pre-wrap', wordBreak: 'break-word', margin: 0,
}
const tabBtn = (active: boolean): React.CSSProperties => ({
  padding: '6px 12px', fontSize: 12, cursor: 'pointer', background: 'transparent',
  border: 'none', borderBottom: active ? '2px solid var(--accent, #22d3ee)' : '2px solid transparent',
  color: active ? 'var(--ink)' : 'var(--ink-faint)',
})
const LINE_OPTIONS = [100, 300, 1000, 2000]

function formatBytes(n: number) {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

function ServerLogs() {
  const [source, setSource] = useState('web')
  const [lines, setLines] = useState(300)

  const sources = useQuery({
    queryKey: ['logs', 'sources'],
    queryFn: () => api.get<{ sources: LogSource[] }>('/logs/sources').then(r => r.data.sources),
  })
  const log = useQuery({
    queryKey: ['logs', 'system', source, lines],
    queryFn: () => api.get<SystemLog>('/logs/system', { params: { source, lines } }).then(r => r.data),
    refetchInterval: 10_000,
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {(sources.data ?? []).map(s => (
          <button
            key={s.source}
            className={s.source === source ? 'btn-primary' : 'btn-secondary'}
            style={{ width: 'fit-content', opacity: s.exists ? 1 : 0.5 }}
            onClick={() => setSource(s.source)}
            title={s.exists ? formatBytes(s.size_bytes) : 'No log file yet'}
          >
            {s.source}
          </button>
        ))}
        <select
          value={lines}
          onChange={e => setLines(Number(e.target.value))}
          style={{ marginLeft: 'auto', fontSize: 12 }}
          aria-label="Lines to show"
        >
          {LINE_OPTIONS.map(n => <option key={n} value={n}>Last {n} lines</option>)}
        </select>
        <button className="btn-secondary" style={{ width: 'fit-content' }} onClick={() => log.refetch()}>
          Refresh
        </button>
      </div>
      {log.isLoading && <LoadingState />}
      {log.isError && <ErrorState message="Could not load log." />}
      {log.data && !log.data.ok && <ErrorState message={log.data.error ?? 'Could not read log.'} />}
      {log.data?.ok && log.data.exists === false && <EmptyState message={`No ${source} log file yet.`} />}
      {log.data?.ok && log.data.entries.length > 0 && (
        <>
          <div style={{ fontSize: 11, color: 'var(--ink-faint)' }}>
            Showing {log.data.lines} of {log.data.total_lines} lines · refreshes every 10s
          </div>
          <pre style={preStyle}>{log.data.entries.join('\n')}</pre>
        </>
      )}
    </div>
  )
}

function JsonlLog({ path, empty }: { path: string; empty: string }) {
  const [page, setPage] = useState(1)
  const q = useQuery({
    queryKey: ['logs', path, page],
    queryFn: () => api.get<Paged>(path, { params: { page, page_size: 50 } }).then(r => r.data),
  })
  if (q.isLoading) return <LoadingState />
  if (q.isError || !q.data) return <ErrorState />
  if (q.data.total === 0) return <EmptyState message={empty} />
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', fontSize: 12, color: 'var(--ink-faint)' }}>
        <button className="btn-secondary" style={{ width: 'fit-content' }} disabled={page <= 1} onClick={() => setPage(p => p - 1)}>
          Newer
        </button>
        <span>Page {q.data.page} of {q.data.pages} · {q.data.total} entries</span>
        <button className="btn-secondary" style={{ width: 'fit-content' }} disabled={page >= q.data.pages} onClick={() => setPage(p => p + 1)}>
          Older
        </button>
      </div>
      <pre style={preStyle}>{q.data.entries.map(e => JSON.stringify(e)).join('\n')}</pre>
    </div>
  )
}

export default function LogsPage() {
  const [tab, setTab] = useState<Tab>('server')
  return (
    <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <h1 style={{ fontSize: 20, fontWeight: 700, color: 'var(--ink)', margin: 0 }}>Logs</h1>
      <div style={{ display: 'flex', gap: 4, borderBottom: '1px solid var(--surface-rule)' }}>
        {TABS.map(t => (
          <button key={t.id} style={tabBtn(tab === t.id)} onClick={() => setTab(t.id)}>{t.label}</button>
        ))}
      </div>
      {tab === 'server'    && <ServerLogs />}
      {tab === 'trades'    && <JsonlLog path="/logs/trades" empty="No trades logged yet." />}
      {tab === 'decisions' && <JsonlLog path="/logs/paper-decisions" empty="No paper decisions logged yet." />}
    </div>
  )
}
