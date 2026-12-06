import { useState } from 'react'
import { ShieldAlert, Users as UsersIcon } from 'lucide-react'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Spinner, EmptyState, ErrorState } from '@/components/ui/states'
import { useAuth } from '@/features/auth/AuthContext'
import { useToast } from '@/components/ui/toast'
import { useApi } from '@/hooks/useApi'
import { api, ApiError } from '@/services/api'

const ROLES = ['admin', 'analyst', 'reviewer', 'viewer']
const ROLE_HELP = {
  admin: 'Full access, incl. user & model management',
  analyst: 'Upload, analyze, investigate, record reviews',
  reviewer: 'Investigate and record review decisions',
  viewer: 'Read-only',
}

export default function Users() {
  const { user: me } = useAuth()

  // Hard gate: only admins get this page. (The API also enforces this.)
  if (me?.role !== 'admin') {
    return (
      <div>
        <PageHeader title="Users" description="Manage who can access VeriTrace-X." />
        <EmptyState
          icon={ShieldAlert}
          title="Admins only"
          description="You need the admin role to manage users. Ask an existing admin to grant it."
        />
      </div>
    )
  }
  return <UsersAdmin meId={me.id} />
}

function UsersAdmin({ meId }) {
  const { data, loading, error, setData } = useApi(() => api.listUsers(), [])
  const { toast } = useToast()
  const [busyId, setBusyId] = useState(null)

  function patchRow(updated) {
    setData((rows) => rows.map((r) => (r.id === updated.id ? updated : r)))
  }

  async function changeRole(u, role) {
    if (role === u.role) return
    setBusyId(u.id)
    try {
      patchRow(await api.updateUserRole(u.id, role))
      toast(`${u.email} is now ${role}. Takes effect on their next login.`)
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not change role.', { tone: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  async function toggleActive(u) {
    setBusyId(u.id)
    try {
      patchRow(await api.updateUserActive(u.id, !u.is_active))
      toast(`${u.email} ${u.is_active ? 'deactivated' : 'reactivated'}.`)
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not update account.', { tone: 'error' })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      <PageHeader
        title="Users"
        description="Manage who can access VeriTrace-X and what each person can do. Role changes take effect on the user's next login."
      />

      {loading && (
        <Card><CardContent className="flex justify-center p-10"><Spinner className="size-6" /></CardContent></Card>
      )}
      {error && !loading && <ErrorState description={error} />}

      {data && !loading && data.length === 0 && (
        <EmptyState icon={UsersIcon} title="No accounts yet" description="Users appear here after they register." />
      )}

      {data && !loading && data.length > 0 && (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-3 font-semibold">User</th>
                    <th className="px-4 py-3 font-semibold">Role</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3 font-semibold">Joined</th>
                    <th className="px-4 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {data.map((u) => {
                    const isMe = u.id === meId
                    const busy = busyId === u.id
                    return (
                      <tr key={u.id} className="border-b border-border last:border-0">
                        <td className="px-4 py-3">
                          <div className="font-medium text-foreground">
                            {u.full_name}
                            {isMe && <span className="ml-2 text-xs text-muted-foreground">(you)</span>}
                          </div>
                          <div className="text-xs text-muted-foreground">{u.email}</div>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={u.role}
                            disabled={busy || isMe}
                            onChange={(e) => changeRole(u, e.target.value)}
                            title={isMe ? 'You cannot change your own role' : ROLE_HELP[u.role]}
                            className="rounded-lg border border-border bg-card px-2.5 py-1.5 text-sm capitalize text-foreground disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            {ROLES.map((r) => (
                              <option key={r} value={r} className="capitalize">{r}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant={u.is_active ? 'success' : 'outline'}>
                            {u.is_active ? 'Active' : 'Disabled'}
                          </Badge>
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {u.created_at ? new Date(u.created_at).toLocaleDateString() : '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={busy || isMe}
                            onClick={() => toggleActive(u)}
                            title={isMe ? 'You cannot deactivate your own account' : ''}
                          >
                            {busy ? <Spinner /> : u.is_active ? 'Deactivate' : 'Reactivate'}
                          </Button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
