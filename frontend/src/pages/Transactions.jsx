import { useEffect, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Search, SlidersHorizontal, ChevronLeft, ChevronRight, Download, Flag } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card } from '@/components/ui/card'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { RiskBadge } from '@/components/ui/risk-badge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { EmptyState, ErrorState, Spinner } from '@/components/ui/states'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/components/ui/toast'
import { formatCurrency } from '@/lib/utils'
import { api, ApiError } from '@/services/api'
import { useApi } from '@/hooks/useApi'

const REVIEW_LABELS = {
  new: { label: 'New', variant: 'outline' },
  under_review: { label: 'Under review', variant: 'amber' },
  legitimate: { label: 'Legitimate', variant: 'success' },
  escalated: { label: 'Escalated', variant: 'warning' },
  confirmed_fraud: { label: 'Confirmed fraud', variant: 'critical' },
}
const RISK_FILTERS = ['all', 'low', 'medium', 'high', 'critical']
const PAGE_SIZE = 25

export default function Transactions() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const [params, setParams] = useSearchParams()
  const [queryInput, setQueryInput] = useState(params.get('q') || '')
  const [page, setPage] = useState(1)
  const [exporting, setExporting] = useState(false)

  const risk = params.get('risk') || 'all'
  const analysisId = params.get('analysis') || undefined
  const q = params.get('q') || ''
  const flagged = params.get('flagged') === '1'

  // Reset to page 1 when filters change.
  useEffect(() => setPage(1), [risk, q, analysisId, flagged])

  const { data, loading, error, reload } = useApi(
    () =>
      api.listTransactions({
        page,
        page_size: PAGE_SIZE,
        risk: risk === 'all' ? undefined : risk,
        q: q || undefined,
        analysis_id: analysisId,
        flagged: flagged || undefined,
      }),
    [page, risk, q, analysisId, flagged],
  )

  async function exportView() {
    setExporting(true)
    try {
      await api.downloadTransactionsCsv(
        {
          risk: risk === 'all' ? undefined : risk,
          q: q || undefined,
          analysis_id: analysisId,
        },
        'veritrace_transactions.csv',
      )
      toast('Export downloaded.')
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Export failed.', { tone: 'error' })
    } finally {
      setExporting(false)
    }
  }

  function toggleFlagged() {
    const next = new URLSearchParams(params)
    if (flagged) next.delete('flagged')
    else {
      next.set('flagged', '1')
      next.delete('risk')
    }
    setParams(next)
  }

  // ── Bulk selection ──
  const [selected, setSelected] = useState(() => new Set())
  const rows = data?.items ?? []
  const allOnPageSelected = rows.length > 0 && rows.every((t) => selected.has(t.id))

  function toggleOne(id) {
    setSelected((s) => {
      const next = new Set(s)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }
  function toggleAllOnPage() {
    setSelected((s) => {
      const next = new Set(s)
      if (allOnPageSelected) rows.forEach((t) => next.delete(t.id))
      else rows.forEach((t) => next.add(t.id))
      return next
    })
  }
  function clearSelection() {
    setSelected(new Set())
  }

  async function applyBulk(decision, reason) {
    try {
      const res = await api.bulkReview({
        transaction_ids: [...selected],
        decision,
        reason: reason || undefined,
      })
      toast(`Updated ${res.updated} transaction${res.updated === 1 ? '' : 's'}.`)
      clearSelection()
      reload()
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Bulk update failed.', { tone: 'error' })
    }
  }

  function setParam(key, value) {
    const next = new URLSearchParams(params)
    if (!value || value === 'all') next.delete(key)
    else next.set(key, value)
    setParams(next)
  }

  function submitSearch(e) {
    e.preventDefault()
    setParam('q', queryInput.trim())
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.page_size)) : 1

  return (
    <div>
      <PageHeader
        title="Transactions"
        description="Search, filter, and investigate scored supply-chain transactions."
        actions={
          <div className="flex items-center gap-2">
            {analysisId && <Badge variant="amber">Analysis #{analysisId}</Badge>}
            <Button
              variant={flagged ? 'primary' : 'outline'}
              size="sm"
              className="gap-1.5"
              onClick={toggleFlagged}
            >
              <Flag className="size-4" /> Flagged only
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5" disabled={exporting} onClick={exportView}>
              {exporting ? <Spinner /> : <Download className="size-4" />} Export
            </Button>
          </div>
        }
      />

      <Card className="mb-4 p-3">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <form onSubmit={submitSearch} className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder="Search order ID, supplier, or product… (Enter)"
              className="h-10 w-full rounded-xl border border-border bg-card pl-9 pr-3 text-sm placeholder:text-muted-foreground focus-visible:border-amber focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Search transactions"
            />
          </form>
          <div className="flex items-center gap-1.5">
            <SlidersHorizontal className="size-4 text-muted-foreground" />
            {RISK_FILTERS.map((r) => (
              <button
                key={r}
                onClick={() => setParam('risk', r)}
                className={
                  'rounded-lg px-2.5 py-1.5 text-xs font-medium capitalize transition-colors ' +
                  (risk === r ? 'bg-amber-surface text-amber-brown' : 'text-muted-foreground hover:bg-muted')
                }
              >
                {r}
              </button>
            ))}
          </div>
        </div>
      </Card>

      <Card>
        {error && !loading ? (
          <div className="p-6">
            <ErrorState title="Couldn't load transactions" description={error}
              action={<Button variant="outline" size="sm" onClick={reload}>Retry</Button>} />
          </div>
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all on page"
                      checked={allOnPageSelected}
                      onChange={toggleAllOnPage}
                      className="size-4 cursor-pointer accent-amber-600"
                    />
                  </TableHead>
                  <TableHead>Order</TableHead>
                  <TableHead>Supplier</TableHead>
                  <TableHead className="hidden md:table-cell">Product</TableHead>
                  <TableHead className="hidden lg:table-cell">Location</TableHead>
                  <TableHead className="text-right">Value</TableHead>
                  <TableHead>Risk</TableHead>
                  <TableHead className="hidden sm:table-cell">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading
                  ? Array.from({ length: 8 }).map((_, i) => (
                      <TableRow key={i}>
                        {Array.from({ length: 8 }).map((__, j) => (
                          <TableCell key={j}><Skeleton className="h-4" /></TableCell>
                        ))}
                      </TableRow>
                    ))
                  : rows.map((t) => {
                      const review = REVIEW_LABELS[t.review_status] ?? REVIEW_LABELS.new
                      return (
                        <TableRow
                          key={t.id}
                          data-state={selected.has(t.id) ? 'selected' : undefined}
                          className="cursor-pointer"
                          onClick={() => navigate(`/transactions/${t.id}`)}
                        >
                          <TableCell onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              aria-label={`Select ${t.order_id}`}
                              checked={selected.has(t.id)}
                              onChange={() => toggleOne(t.id)}
                              className="size-4 cursor-pointer accent-amber-600"
                            />
                          </TableCell>
                          <TableCell className="font-semibold text-foreground">{t.order_id}</TableCell>
                          <TableCell>{t.supplier || '—'}</TableCell>
                          <TableCell className="hidden md:table-cell text-muted-foreground">{t.product || '—'}</TableCell>
                          <TableCell className="hidden lg:table-cell text-muted-foreground">{t.location || '—'}</TableCell>
                          <TableCell className="text-right tabular-nums">{formatCurrency(t.order_value)}</TableCell>
                          <TableCell><RiskBadge score={t.risk_score} showScore /></TableCell>
                          <TableCell className="hidden sm:table-cell"><Badge variant={review.variant}>{review.label}</Badge></TableCell>
                        </TableRow>
                      )
                    })}
              </TableBody>
            </Table>

            {!loading && rows.length === 0 && (
              <div className="p-6">
                <EmptyState icon={Search} title="No transactions match"
                  description="Try clearing the search or risk filter, or run an analysis first." />
              </div>
            )}
          </>
        )}
      </Card>

      {data && data.total > 0 && (
        <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
          <span>
            {loading ? <Spinner className="size-3.5" /> : (
              <>Showing {(page - 1) * data.page_size + 1}–{Math.min(page * data.page_size, data.total)} of {data.total.toLocaleString()}</>
            )}
          </span>
          <div className="flex items-center gap-1">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              <ChevronLeft className="size-4" /> Prev
            </Button>
            <span className="px-2">Page {page} / {totalPages}</span>
            <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}

      {selected.size > 0 && (
        <BulkBar count={selected.size} onApply={applyBulk} onClear={clearSelection} />
      )}
    </div>
  )
}

const BULK_DECISIONS = [
  { key: 'legitimate', label: 'Legitimate', variant: 'success', needsReason: false },
  { key: 'escalated', label: 'Escalate', variant: 'warning', needsReason: true },
  { key: 'confirmed_fraud', label: 'Confirm fraud', variant: 'danger', needsReason: true },
]

function BulkBar({ count, onApply, onClear }) {
  const [pending, setPending] = useState(null)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  async function run(decision, r) {
    setBusy(true)
    await onApply(decision.key, r)
    setBusy(false)
    setPending(null)
    setReason('')
  }

  function choose(d) {
    if (d.needsReason) setPending(d)
    else run(d, '')
  }

  return (
    <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
      <div className="flex w-full max-w-3xl flex-col gap-2 rounded-2xl border border-border bg-card p-3 shadow-elevated sm:flex-row sm:items-center">
        <span className="px-1 text-sm font-semibold text-foreground">{count} selected</span>
        {!pending ? (
          <div className="flex flex-1 flex-wrap items-center gap-2">
            {BULK_DECISIONS.map((d) => (
              <Button key={d.key} size="sm" variant={d.variant} disabled={busy} onClick={() => choose(d)}>
                {d.label}
              </Button>
            ))}
            <Button size="sm" variant="ghost" className="ml-auto" onClick={onClear}>
              Clear
            </Button>
          </div>
        ) : (
          <div className="flex flex-1 flex-wrap items-center gap-2">
            <input
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={`Reason to ${pending.label.toLowerCase()} ${count} order(s)…`}
              className="h-9 min-w-0 flex-1 rounded-lg border border-border bg-card px-3 text-sm focus-visible:border-amber focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <Button size="sm" variant={pending.variant} disabled={busy || !reason.trim()} onClick={() => run(pending, reason)}>
              {busy ? <Spinner /> : `Confirm ${pending.label}`}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setPending(null); setReason('') }}>
              Cancel
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}
