import { useEffect, useMemo, useState } from 'react'
import { Wand2, Check } from 'lucide-react'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Spinner } from '@/components/ui/states'
import { useToast } from '@/components/ui/toast'
import { api, ApiError } from '@/services/api'

/**
 * Lets a user map their file's columns to the fields the analyzer understands,
 * then re-validates. Pre-fills from the server's fuzzy suggestions.
 */
export function ColumnMapper({ datasetId, validation, onApplied }) {
  const [fields, setFields] = useState(null)
  const [mapping, setMapping] = useState({}) // canonicalKey -> sourceColumn
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const { toast } = useToast()

  const columns = validation.columns || []

  useEffect(() => {
    api.datasetSchema().then(setFields).catch(() => setFields([]))
  }, [])

  // Pre-fill selections from the server's suggested mapping (source -> canonical).
  useEffect(() => {
    const seed = {}
    Object.entries(validation.suggested_mapping || {}).forEach(([src, canon]) => {
      seed[canon] = src
    })
    setMapping(seed)
  }, [validation])

  const requiredMissing = new Set(validation.required_missing || [])

  const ordered = useMemo(() => {
    if (!fields) return []
    return [...fields].sort((a, b) => Number(b.required) - Number(a.required))
  }, [fields])

  async function apply() {
    setSaving(true)
    setError('')
    // Invert: canonical -> source  =>  source -> canonical
    const payload = {}
    Object.entries(mapping).forEach(([canon, src]) => {
      if (src) payload[src] = canon
    })
    try {
      const res = await api.updateMapping(datasetId, payload)
      if (res.validation.is_valid) toast('Columns mapped — your file is ready to analyze.')
      else toast('Mapping updated. Some required fields are still unmapped.', { tone: 'info' })
      onApplied(res)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not apply mapping.')
    } finally {
      setSaving(false)
    }
  }

  if (!fields) {
    return (
      <Card>
        <CardContent className="p-6"><Spinner /></CardContent>
      </Card>
    )
  }

  return (
    <Card className="border-amber-soft/60">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wand2 className="size-4 text-amber-deep" /> Match your columns
        </CardTitle>
        <CardDescription>
          Tell us which column in your file is which. We&apos;ve pre-filled our best guesses —
          just fix anything that looks wrong. Required fields are marked.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {ordered.map((f) => {
          const isMissingRequired = requiredMissing.has(f.key)
          return (
            <div
              key={f.key}
              className="flex flex-col gap-2 rounded-xl border border-border bg-card p-3 sm:flex-row sm:items-center"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium text-foreground">{f.label}</span>
                  {f.required ? (
                    <Badge variant={isMissingRequired ? 'critical' : 'success'}>
                      {isMissingRequired ? 'required' : 'mapped'}
                    </Badge>
                  ) : (
                    <Badge variant="outline">optional</Badge>
                  )}
                </div>
                {f.note && <p className="mt-0.5 text-xs text-muted-foreground">{f.note}</p>}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-xs text-muted-foreground">←</span>
                <select
                  value={mapping[f.key] || ''}
                  onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value }))}
                  className="h-9 w-full rounded-lg border border-border bg-card px-2 text-sm focus-visible:border-amber focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:w-56"
                >
                  <option value="">— not in my file —</option>
                  {columns.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>
          )
        })}

        {error && <p className="text-sm text-critical">{error}</p>}
        <Button onClick={apply} disabled={saving} className="gap-2">
          {saving ? <Spinner /> : <Check className="size-4" />} Apply mapping & re-check
        </Button>
      </CardContent>
    </Card>
  )
}
