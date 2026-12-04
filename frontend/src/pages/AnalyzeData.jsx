import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  UploadCloud,
  FileSpreadsheet,
  Download,
  CheckCircle2,
  ListChecks,
  AlertTriangle,
  XCircle,
  Info,
  ScanSearch,
  ArrowRight,
} from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Spinner, ErrorState } from '@/components/ui/states'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { api, ApiError } from '@/services/api'
import { Progress } from '@/components/ui/progress'
import { ColumnMapper } from '@/components/analyze/ColumnMapper'
import { cn, formatCompact } from '@/lib/utils'

const STEPS = ['Upload', 'Validate', 'Analyze', 'Results']
const MAX_MB = 150
const ALLOWED_EXT = ['.csv', '.tsv', '.txt', '.xlsx', '.xls']

export default function AnalyzeData() {
  const navigate = useNavigate()
  const [file, setFile] = useState(null)
  const [dragging, setDragging] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploadPct, setUploadPct] = useState(0)
  const [result, setResult] = useState(null) // { dataset, validation, preview }
  const [error, setError] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [analysisError, setAnalysisError] = useState('')

  function pick(f) {
    if (!f) return
    const ext = '.' + (f.name.split('.').pop() || '').toLowerCase()
    if (!ALLOWED_EXT.includes(ext)) {
      setError(`That looks like a ${ext || 'unknown'} file. Please choose a CSV or Excel (.xlsx) file.`)
      return
    }
    if (f.size > MAX_MB * 1024 * 1024) {
      setError(`That file is ${(f.size / 1024 / 1024).toFixed(0)} MB — the limit is ${MAX_MB} MB. Try splitting it or removing unused columns.`)
      return
    }
    setFile(f)
    setResult(null)
    setError('')
    setAnalysis(null)
    setAnalysisError('')
  }

  async function runAnalysis() {
    if (!result?.dataset?.id) return
    setAnalyzing(true)
    setAnalysisError('')
    try {
      const job = await api.createAnalysis(result.dataset.id)
      setAnalysis(job)
    } catch (err) {
      setAnalysisError(
        err instanceof ApiError ? err.message : 'Analysis failed. Please try again.',
      )
    } finally {
      setAnalyzing(false)
    }
  }

  async function runUpload() {
    if (!file) return
    setBusy(true)
    setError('')
    setUploadPct(0)
    try {
      const res = await api.uploadDataset(file, setUploadPct)
      setResult(res)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  function reset() {
    setFile(null)
    setResult(null)
    setError('')
    setUploadPct(0)
    setAnalysis(null)
    setAnalysisError('')
  }

  const activeStep = analysis ? 3 : result ? 2 : file ? 1 : 0

  return (
    <div>
      <PageHeader
        title="Analyze Data"
        description="Upload supply-chain order data, validate it, and prepare it for fraud-risk analysis."
        actions={
          <div className="flex gap-2">
            <Button asChild variant="outline" className="gap-2">
              <a href={api.sampleTemplateUrl}>
                <Download className="size-4" /> Template
              </a>
            </Button>
            <Button asChild variant="ghost" className="gap-2">
              <a href={api.sampleExampleUrl}>Example dataset</a>
            </Button>
          </div>
        }
      />

      {/* Step indicator */}
      <div className="mb-6 flex items-center gap-2 overflow-x-auto scroll-amber pb-1">
        {STEPS.map((s, i) => (
          <div key={s} className="flex items-center gap-2">
            <span
              className={cn(
                'flex items-center gap-2 whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium',
                i <= activeStep
                  ? 'border-amber-soft/60 bg-amber-surface text-amber-brown'
                  : 'border-border bg-card text-muted-foreground',
              )}
            >
              <span className="font-mono">{i + 1}</span> {s}
            </span>
            {i < STEPS.length - 1 && <span className="h-px w-4 bg-border" />}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Dropzone */}
          <Card>
            <CardContent className="p-6">
              <div
                onDragOver={(e) => {
                  e.preventDefault()
                  setDragging(true)
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault()
                  setDragging(false)
                  pick(e.dataTransfer.files?.[0])
                }}
                className={cn(
                  'flex flex-col items-center justify-center rounded-card border-2 border-dashed px-6 py-12 text-center transition-colors',
                  dragging ? 'border-amber bg-amber-surface/50' : 'border-border bg-muted/30',
                )}
              >
                <div className="flex size-14 items-center justify-center rounded-2xl bg-amber-surface text-amber-deep">
                  <UploadCloud className="size-7" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-foreground">
                  {file ? 'File ready' : 'Drag & drop your dataset'}
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  CSV or Excel (.xlsx), up to {MAX_MB} MB. Your original file is never changed.
                </p>
                <label className="mt-4">
                  <input
                    type="file"
                    accept=".csv,.tsv,.txt,.xlsx,.xls"
                    className="sr-only"
                    onChange={(e) => pick(e.target.files?.[0])}
                  />
                  <span className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-amber px-4 py-2 text-sm font-semibold text-white hover:bg-amber-deep">
                    <FileSpreadsheet className="size-4" /> Choose file
                  </span>
                </label>

                {file && (
                  <div className="mt-4 flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm">
                    <FileSpreadsheet className="size-4 text-amber-deep" />
                    <span className="font-medium">{file.name}</span>
                    <span className="text-muted-foreground">({fmtSize(file.size)})</span>
                  </div>
                )}
              </div>

              {/* Upload progress (real, from the browser) */}
              {busy && (
                <div className="mt-4">
                  <div className="mb-1 flex items-center justify-between text-xs text-muted-foreground">
                    <span>{uploadPct < 100 ? 'Uploading your file…' : 'Checking your data…'}</span>
                    {uploadPct < 100 && <span>{uploadPct}%</span>}
                  </div>
                  <Progress value={uploadPct < 100 ? uploadPct : 100} />
                  {uploadPct >= 100 && (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Reading rows and checking columns — large files take a few seconds.
                    </p>
                  )}
                </div>
              )}

              <div className="mt-5 flex items-center gap-2">
                <Button onClick={runUpload} disabled={!file || busy} size="lg" className="gap-2">
                  {busy ? (
                    <>
                      <Spinner /> {uploadPct < 100 ? 'Uploading…' : 'Checking…'}
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="size-4" /> Check my file
                    </>
                  )}
                </Button>
                {(file || result) && (
                  <Button variant="ghost" onClick={reset} disabled={busy}>
                    Start over
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {error && (
            <ErrorState
              title="Upload failed"
              description={error}
              action={
                <Button variant="outline" size="sm" onClick={runUpload}>
                  Try again
                </Button>
              }
            />
          )}

          {result && <ValidationResult result={result} />}

          {result &&
            (result.validation.required_missing.length > 0 ||
              Object.keys(result.validation.suggested_mapping || {}).length > 0) && (
              <ColumnMapper
                datasetId={result.dataset.id}
                validation={result.validation}
                onApplied={setResult}
              />
            )}

          {result?.validation?.is_valid && (
            <AnalyzeStep
              analyzing={analyzing}
              analysis={analysis}
              error={analysisError}
              onRun={runAnalysis}
              onView={() =>
                analysis && navigate(`/transactions?analysis=${analysis.id}`)
              }
            />
          )}
        </div>

        {/* Side info */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>Required columns</CardTitle>
              <CardDescription>Minimum fields to analyze an order file</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              {['Order ID', 'Order value'].map((c) => (
                <div key={c} className="flex items-center gap-2 text-foreground">
                  <ListChecks className="size-4 text-amber-deep" /> {c}
                </div>
              ))}
              <p className="pt-1 text-xs text-muted-foreground">
                Recommended: product, category, region, shipping mode, quantity, dates, and{' '}
                <span className="font-medium">Order Status</span> (needed to train/evaluate — it
                carries the suspected-fraud label).
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>How we handle your data</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm text-muted-foreground">
              <p className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> Invalid rows are
                reported, never silently dropped.
              </p>
              <p className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> Column-name
                differences get mapping suggestions.
              </p>
              <p className="flex gap-2">
                <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> Files are
                size-limited and parsed defensively.
              </p>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}

function ValidationResult({ result }) {
  const { validation: v, preview } = result
  const columns = preview.length ? Object.keys(preview[0]) : v.columns

  return (
    <div className="space-y-6">
      {/* Verdict banner */}
      <Card
        className={cn(
          'border-l-4',
          v.is_valid ? 'border-l-success' : 'border-l-critical',
        )}
      >
        <CardContent className="flex items-start gap-3 p-5">
          {v.is_valid ? (
            <CheckCircle2 className="mt-0.5 size-5 text-success" />
          ) : (
            <XCircle className="mt-0.5 size-5 text-critical" />
          )}
          <div>
            <p className="font-semibold text-foreground">
              {v.is_valid
                ? `Your file looks good — ${v.row_count.toLocaleString()} orders ready to analyze`
                : 'Almost there — a couple of things need fixing'}
            </p>
            <p className="text-sm text-muted-foreground">
              {v.row_count.toLocaleString()} rows · {v.column_count} columns
              {v.duplicate_rows > 0 && ` · ${v.duplicate_rows.toLocaleString()} duplicate row(s)`}
            </p>
          </div>
          <div className="ml-auto">
            <Badge variant={v.is_valid ? 'success' : 'critical'}>
              {v.is_valid ? 'Ready' : 'Needs fixes'}
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* Data-fit honesty guard */}
      {v.data_fit && v.data_fit.level !== 'good' && <DataFitBanner fit={v.data_fit} />}

      {/* Blocking issues */}
      {v.required_missing.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-critical">
              <XCircle className="size-4" /> Missing required columns
            </CardTitle>
            <CardDescription>
              Map an existing column to these, or add them to your file, then re-upload.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {v.required_missing.map((m) => (
              <Badge key={m} variant="critical">
                {m}
              </Badge>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Warnings & issues */}
      {(v.warnings.length > 0 || v.issues.length > 0) && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertTriangle className="size-4 text-amber-deep" /> Warnings
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            {v.issues.map((iss, i) => (
              <p key={`iss-${i}`} className="flex gap-2 text-foreground">
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-deep" />
                {iss.detail || `${iss.column}: ${iss.issue}`}
              </p>
            ))}
            {v.warnings.map((w, i) => (
              <p key={`w-${i}`} className="flex gap-2 text-muted-foreground">
                <Info className="mt-0.5 size-4 shrink-0" />
                {w}
              </p>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Preview */}
      <Card>
        <CardHeader>
          <CardTitle>Data preview</CardTitle>
          <CardDescription>First {preview.length} rows</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((c) => (
                  <TableHead key={c} className="whitespace-nowrap">
                    {c}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {preview.map((row, ri) => (
                <TableRow key={ri}>
                  {columns.map((c) => (
                    <TableCell key={c} className="whitespace-nowrap text-muted-foreground">
                      {row[c] == null ? <span className="text-border">—</span> : String(row[c])}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

    </div>
  )
}

function fmtSize(bytes) {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function DataFitBanner({ fit }) {
  const poor = fit.level === 'poor'
  return (
    <div
      className={cn(
        'flex items-start gap-3 rounded-card border px-4 py-3 text-sm',
        poor ? 'border-critical/30 bg-critical/5 text-critical' : 'border-amber-soft/60 bg-amber-surface/50 text-amber-brown',
      )}
    >
      <AlertTriangle className="mt-0.5 size-5 shrink-0" />
      <div>
        <p className="font-semibold">
          {poor
            ? "This doesn't look like supply-chain order data"
            : 'This file is only a partial match for order data'}
        </p>
        <p className="mt-0.5 opacity-90">
          We recognized {fit.recognized} of {fit.expected} expected order fields. VeriTrace-X is a
          supply-chain fraud model — if this isn&apos;t order/transaction data, the risk scores
          won&apos;t be meaningful. Map more columns below if your file has them.
        </p>
      </div>
    </div>
  )
}

const BAND_META = [
  { key: 'low', label: 'Low', color: '#059669' },
  { key: 'medium', label: 'Medium', color: '#F59E0B' },
  { key: 'high', label: 'High', color: '#D97706' },
  { key: 'critical', label: 'Critical', color: '#DC2626' },
]

function AnalyzeStep({ analyzing, analysis, error, onRun, onView }) {
  if (analysis) {
    const s = analysis.summary || {}
    const bands = s.band_counts || {}
    const scored = s.rows_scored || 0
    const flagged = s.flagged || 0
    const pct = scored ? Math.round((flagged / scored) * 100) : 0
    return (
      <Card className="border-l-4 border-l-success">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CheckCircle2 className="size-5 text-success" /> Analysis complete
          </CardTitle>
          <CardDescription>
            We analyzed <strong>{scored.toLocaleString()}</strong> orders and flagged{' '}
            <strong>{flagged.toLocaleString()}</strong> ({pct}%) for review.
            {s.truncated &&
              ` Your file had ${Number(s.total_rows).toLocaleString()} rows — we analyzed the first ${Number(
                s.max_rows,
              ).toLocaleString()} for responsiveness.`}
            {s.is_synthetic && ' (Model trained on synthetic data.)'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {BAND_META.map((b) => (
              <div key={b.key} className="rounded-xl border border-border bg-card p-3">
                <div className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-sm" style={{ background: b.color }} />
                  <span className="text-xs text-muted-foreground">{b.label}</span>
                </div>
                <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                  {formatCompact(bands[b.key] || 0)}
                </p>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button onClick={onView} size="lg" className="gap-2">
              View {formatCompact(flagged)} flagged transactions <ArrowRight className="size-4" />
            </Button>
            <Button variant="outline" onClick={() => onView('all')}>
              See all results
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ScanSearch className="size-5 text-amber-deep" /> Run fraud analysis
        </CardTitle>
        <CardDescription>
          Score every order with the trained model and generate risk bands + explanations.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {error && (
          <div className="mb-3 rounded-xl border border-critical/20 bg-critical/5 px-3 py-2 text-sm text-critical">
            {error}
          </div>
        )}
        <Button onClick={onRun} disabled={analyzing} size="lg" className="gap-2">
          {analyzing ? (
            <>
              <Spinner /> Analyzing your orders…
            </>
          ) : (
            <>
              <ScanSearch className="size-4" /> Run analysis
            </>
          )}
        </Button>
        {analyzing && (
          <p className="mt-2 text-xs text-muted-foreground">
            Scoring each order and preparing explanations — this can take a few seconds for large files.
          </p>
        )}
      </CardContent>
    </Card>
  )
}
