import { createContext, useContext } from 'react'
import { api } from '@/services/api'
import { useApi } from '@/hooks/useApi'

/**
 * Shared "is this still seeded demo data?" flag for the app shell.
 *
 * Backend sets is_demo = (no real analysis has been run yet). We fetch it once
 * for the whole authenticated shell so the Topbar "Demo data" pill and the
 * Sidebar "Demo mode" card show ONLY while the data really is demo — and
 * disappear the moment a real analysis exists. Defaults to false while loading
 * so the labels never flash on for users who already have real data.
 */
const DemoStatusContext = createContext({ isDemo: false })

export function DemoStatusProvider({ children }) {
  const { data } = useApi(() => api.dashboardSummary(), [])
  const isDemo = data?.is_demo ?? false
  return <DemoStatusContext.Provider value={{ isDemo }}>{children}</DemoStatusContext.Provider>
}

export function useDemoStatus() {
  return useContext(DemoStatusContext)
}
