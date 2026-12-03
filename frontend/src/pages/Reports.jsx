import { useState } from 'react'
import { FileBarChart, Download, FileDown, ShieldAlert, CheckCircle2, FlaskConical, Building2, MapPin, Package } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Logo } from '@/components/Logo'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { EmptyState, ErrorState, Spinner } from '@/components/ui/states'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { useToast } from '@/components/ui/toast'
import { formatCompact, formatCurrency, formatCurrencyCompact, formatPercent } from '@/lib/utils'
import { api, ApiError } from '@/services/api'
import { useApi } from '@/hooks/useApi'

export default function Reports() {
  const { data, loading, error, reload } = useApi(() => api.reportSummary(), [])
  const { data: insights } = useApi(() => api.reportInsights(), [])
  const { toast } = useToast()
  const [downloading, setDownloading] = useState(null)

  async function download(kind, filename) {
    setDownloading(kind)
    try {
      await api.downloadReport(kind, filename)
      toast('Export downloaded.')
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Download failed', { tone: 'error' })
    } finally {
      setDownloading(null)
    }
  }

  return (
    <div>
      <PageHeader
        title="Reports"
        description="Summaries and exports generated from real stored results."
        actions={
          <Button variant="outline" onClick={() => window.print()} className="gap-2 no-print">
            <FileDown className="size-4" /> Download PDF
          </Button>
        }
      />

      {/* Executive header — only shows when printing / saving as PDF. */}
      <div className="print-only mb-6 border-b border-border pb-4">
        <div className="flex items-center justify-between">
          <Logo className="h-10" />
          <p className="text-sm text-muted-foreground">
            Generated {new Date().toLocaleDateString()}
          </p>
        </div>
        <h2 className="mt-3 text-2xl font-bold text-foreground">Fraud-Risk Executive Summary</h2>
        <p className="text-sm text-muted-foreground">
          Explainable-AI supply-chain fraud detection · VeriTrace-X
        </p>
      </div>

      {loading && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-24 rounded-card" />)}
        </div>
      )}

      {error && !loading && (
        <ErrorState title="Couldn't load reports" description={error}
          action={<Button variant="outline" size="sm" onClick={reload}>Retry</Button>} />
      )}

      {data && !loading && data.total_transactions === 0 && (
        <EmptyState icon={FileBarChart} title="Nothing to report yet"
          description="Run an analysis to generate fraud-risk and review reports." />
      )}

      {data && !loading && data.total_transactions > 0 && (
        <div className="space-y-6">
          {/* Fraud-risk summary */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Transactions" value={formatCompact(data.total_transactions)} icon={FileBarChart} />
            <Stat label="Flagged (High+Critical)" value={formatCompact(data.flagged)} icon={ShieldAlert} tone="critical" />
            <Stat label="Reviewed" value={formatCompact(sumReviewed(data.review_outcomes))} icon={CheckCircle2} tone="success" />
            <Stat label="Avg risk score"
              value={data.average_risk_score == null ? '—' : formatPercent(data.average_risk_score, 0)}
              icon={FileBarChart} />
          </div>

          {insights && <RiskInsights insights={insights} />}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Fraud-risk distribution</CardTitle>
                <CardDescription>Transactions by risk band</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {Object.entries(data.risk_distribution).map(([band, count]) => (
                  <DistRow key={band} label={cap(band)} value={count} total={data.total_transactions} />
                ))}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Review outcomes</CardTitle>
                <CardDescription>Decisions recorded by reviewers</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {Object.entries(data.review_outcomes).map(([status, count]) => (
                  <DistRow key={status} label={labelStatus(status)} value={count} total={data.total_transactions} />
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Model performance */}
          <Card>
            <CardHeader className="flex-row items-center justify-between">
              <div>
                <CardTitle>Model performance</CardTitle>
                <CardDescription>
                  {data.model.algorithm || '—'} · {data.model.version || 'not trained'}
                </CardDescription>
              </div>
              {data.model.is_synthetic && (
                <Badge variant="warning" className="gap-1"><FlaskConical className="size-3" /> Synthetic</Badge>
              )}
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              {data.model.test_metrics ? (
                <>
                  <Metric label="ROC-AUC" value={data.model.test_metrics.roc_auc} />
                  <Metric label="PR-AUC" value={data.model.test_metrics.pr_auc} />
                  <Metric label="Precision" value={data.model.test_metrics.precision} />
                  <Metric label="Recall" value={data.model.test_metrics.recall} />
                  <Metric label="F1" value={data.model.test_metrics.f1} />
                </>
              ) : (
                <p className="col-span-full text-sm text-muted-foreground">No trained model metrics available.</p>
              )}
            </CardContent>
          </Card>

          {/* Exports */}
          <Card className="no-print">
            <CardHeader>
              <CardTitle>Export</CardTitle>
              <CardDescription>CSV downloads are protected against spreadsheet formula injection.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={downloading === 'transactions'}
                onClick={() => download('transactions', 'veritrace_transactions.csv')} className="gap-2">
                {downloading === 'transactions' ? <Spinner /> : <Download className="size-4" />} Transactions CSV
              </Button>
              <Button variant="outline" disabled={downloading === 'reviews'}
                onClick={() => download('reviews', 'veritrace_reviews.csv')} className="gap-2">
                {downloading === 'reviews' ? <Spinner /> : <Download className="size-4" />} Review outcomes CSV
              </Button>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}

const TOP_TABS = [
  { key: 'top_suppliers', label: 'Suppliers', icon: Building2 },
  { key: 'top_regions', label: 'Regions', icon: MapPin },
  { key: 'top_products', label: 'Products', icon: Package },
]

function RiskInsights({ insights }) {
  const maxByTab = (key) => Math.max(1, ...(insights[key] || []).map((r) => r.flagged))

  return (
    <Card className="border-amber-soft/50">
      <CardHeader className="flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle>Where the risk is concentrated</CardTitle>
          <CardDescription>Flagged orders grouped by supplier, region, and product</CardDescription>
        </div>
        <div className="rounded-xl bg-amber-surface px-4 py-2 text-right">
          <p className="text-xs font-medium text-amber-brown">Value at risk</p>
          <p className="text-2xl font-bold text-foreground">{formatCurrency(insights.value_at_risk)}</p>
          <p className="text-xs text-amber-brown/80">
            {formatPercent(insights.value_at_risk_pct, 0)} of {formatCurrencyCompact(insights.total_value)} total
          </p>
        </div>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="top_suppliers">
          <TabsList>
            {TOP_TABS.map((t) => (
              <TabsTrigger key={t.key} value={t.key}>
                <t.icon className="mr-1.5 size-3.5" /> {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {TOP_TABS.map((t) => {
            const rows = insights[t.key] || []
            const max = maxByTab(t.key)
            return (
              <TabsContent key={t.key} value={t.key}>
                {rows.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    No flagged {t.label.toLowerCase()} yet.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {rows.map((r, i) => (
                      <div key={i}>
                        <div className="flex items-center justify-between gap-3 text-sm">
                          <span className="min-w-0 flex-1 truncate font-medium text-foreground">
                            {r.name || '—'}
                          </span>
                          <span className="shrink-0 text-muted-foreground">
                            {r.flagged.toLocaleString()} flagged · {formatCurrency(r.value)}
                          </span>
                        </div>
                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-border">
                          <div className="h-full rounded-full bg-amber-deep"
                            style={{ width: `${(r.flagged / max) * 100}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>
            )
          })}
        </Tabs>
      </CardContent>
    </Card>
  )
}

function Stat({ label, value, icon: Icon, tone = 'amber' }) {
  const tones = { amber: 'bg-amber-surface text-amber-deep', critical: 'bg-critical/10 text-critical', success: 'bg-success/10 text-success' }
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-2 text-2xl font-bold text-foreground">{value}</p>
        </div>
        <div className={`flex size-9 items-center justify-center rounded-xl ${tones[tone]}`}>
          <Icon className="size-4" />
        </div>
      </div>
    </Card>
  )
}

function DistRow({ label, value, total }) {
  const pct = total ? (value / total) * 100 : 0
  return (
    <div>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-medium text-foreground">{formatCompact(value)}</span>
      </div>
      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-border">
        <div className="h-full rounded-full bg-amber" style={{ width: `${pct}%` }} />
      </div>
    </div>
  )
}

function Metric({ label, value }) {
  return (
    <div className="rounded-lg border border-border bg-card p-2.5">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-mono text-lg font-bold text-foreground">{value == null ? '—' : Number(value).toFixed(3)}</p>
    </div>
  )
}

function sumReviewed(outcomes) {
  return ['legitimate', 'escalated', 'confirmed_fraud'].reduce((a, k) => a + (outcomes[k] || 0), 0)
}
function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1) }
function labelStatus(s) {
  return { new: 'New', under_review: 'Under review', legitimate: 'Legitimate', escalated: 'Escalated', confirmed_fraud: 'Confirmed fraud' }[s] || s
}
