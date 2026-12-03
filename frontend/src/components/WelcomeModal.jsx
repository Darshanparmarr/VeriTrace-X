import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Upload, ScanSearch, ClipboardCheck, ShieldCheck, X } from 'lucide-react'
import { Logo } from '@/components/Logo'
import { Button } from '@/components/ui/button'

const KEY = 'vtx_welcomed'

const STEPS = [
  { icon: Upload, title: 'Upload your data', body: 'Drag in a CSV or Excel of orders — up to 150 MB. We check it and map columns for you.' },
  { icon: ScanSearch, title: 'Analyze for fraud risk', body: 'One click scores every order and explains why each one is risky, in plain English.' },
  { icon: ClipboardCheck, title: 'Review & decide', body: 'Investigate flagged orders and record decisions. The model proposes; you decide.' },
  { icon: ShieldCheck, title: 'Verify the trail', body: 'Every decision is anchored in a tamper-evident audit trail you can verify.' },
]

/** One-time welcome shown to new users. Dismissal is remembered in localStorage. */
export function WelcomeModal() {
  const navigate = useNavigate()
  const [open, setOpen] = useState(() => {
    try {
      return !localStorage.getItem(KEY)
    } catch {
      return false
    }
  })

  function close() {
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      /* ignore */
    }
    setOpen(false)
  }

  function start() {
    close()
    navigate('/analyze')
  }

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[90] flex items-center justify-center p-4">
          <motion.div
            className="absolute inset-0 bg-foreground/30 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={close}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            initial={{ opacity: 0, y: 20, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 300, damping: 28 }}
            className="relative z-10 w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-elevated"
          >
            <button
              onClick={close}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-muted-foreground hover:bg-muted"
              aria-label="Close"
            >
              <X className="size-4" />
            </button>

            <Logo className="h-9" />
            <h2 className="mt-4 text-xl font-bold text-foreground">Welcome to VeriTrace-X</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Find risky orders, understand why, and prove it — in four simple steps.
            </p>

            <ol className="mt-5 space-y-3">
              {STEPS.map((s, i) => (
                <li key={s.title} className="flex gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-surface text-amber-deep">
                    <s.icon className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      {i + 1}. {s.title}
                    </p>
                    <p className="text-xs text-muted-foreground">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="mt-6 flex items-center gap-2">
              <Button onClick={start} className="gap-2">
                <Upload className="size-4" /> Upload data
              </Button>
              <Button variant="ghost" onClick={close}>
                Explore on my own
              </Button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
