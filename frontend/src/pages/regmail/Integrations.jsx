// Component links: what this component owns, what the other PostAssist LK components own, and the
// versioned contract they use to exchange data (/api/integration/v1). Administrators issue the client keys.
import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api.js'
import { can, useAuth } from '../../auth.jsx'
import { Alert, Badge, Button, Card, ErrorBox, Loading, PageHeader, fmtTime } from '../../components/regmail/ui.jsx'

const SCOPE_WORDS = {
  'delivery:read': 'read letters waiting for delivery',
  'delivery:write': 'assign postmen',
  'accounts:read': 'read counter takings',
  'kpi:read': 'read staff activity counts',
  'intake:hint': 'suggest a city for a draft',
}

export default function Integrations() {
  const { user } = useAuth()
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [issued, setIssued] = useState(null)
  const [busy, setBusy] = useState('')

  const load = useCallback(() => api('/api/integration/v1/contracts').then(setData).catch(setError), [])
  useEffect(() => { load() }, [load])

  const rotate = async (id) => {
    setBusy(id); setError(null)
    try { setIssued(await api(`/api/integration/v1/clients/${id}/rotate-key`, { method: 'POST' })); await load() }
    catch (e) { setError(e) } finally { setBusy('') }
  }

  if (!data && !error) return <Loading />
  const me = data?.this_component
  return (
    <div className="space-y-5">
      <PageHeader title="Component links"
        subtitle={<>How this component works with the other PostAssist LK components. They never share code or read each other’s data;
          they call a versioned contract (v{data?.version}) with their own key, and this component works the same without them.</>} />
      <ErrorBox error={error} />
      {issued && (
        <Alert tone="amber" title={`New key for ${issued.client} – copy it now, it is not shown again`}>
          <code className="mt-1 block break-all rounded bg-white px-2 py-1 font-mono text-xs">{issued.key}</code>
          <p className="mt-1 text-xs">Give it to that component’s team. They send it as <code>X-Integration-Key</code> with <code>X-Integration-Client: {issued.client}</code>.</p>
        </Alert>
      )}
      {me && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card title="This component owns" description={me.name}>
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{me.owns.map((x) => <li key={x}>{x}</li>)}</ul>
          </Card>
          <Card title="Owned by the other components" description="This component only exchanges data with them">
            <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">{me.does_not_own.map((x) => <li key={x}>{x}</li>)}</ul>
          </Card>
        </div>
      )}
      {data && (
        <Card title="Contracts" description="Every call is checked against the client’s scope and written to the audit log" padded={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr><th>Component</th><th>Direction</th><th>Endpoint</th><th>Purpose</th></tr></thead>
              <tbody>
                {data.contracts.map((c) => (
                  <tr key={c.endpoint} className="border-t border-slate-100">
                    <td className="font-semibold">{c.client.replace('component', 'Component ')}</td>
                    <td><Badge tone={c.direction === 'reads' ? 'blue' : 'purple'}>{c.direction}</Badge></td>
                    <td className="font-mono text-xs">{c.endpoint}</td>
                    <td className="text-slate-700">{c.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
      {data && (
        <Card title="Clients" description="One per component. A client without a key cannot call anything." padded={false}>
          <ul className="divide-y divide-slate-100">
            {data.clients.map((c) => (
              <li key={c._id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <span className="min-w-0">
                  <span className="font-semibold text-slate-900">{c._id.replace('component', 'Component ')}</span>
                  <span className="ml-2 text-slate-600">{c.name}</span>
                  <span className="mt-1 flex flex-wrap gap-1">{c.scopes.map((s) => <Badge key={s} tone="slate" title={s}>{SCOPE_WORDS[s] || s}</Badge>)}</span>
                  <span className="mt-1 block text-xs text-slate-500">
                    {c.has_key ? 'Key issued' : 'No key yet'} · {c.active ? 'active' : 'disabled'} · last call {c.last_used_at ? fmtTime(c.last_used_at) : 'never'}
                  </span>
                </span>
                {can(user, 'admin') && (
                  <Button size="sm" tone="secondary" icon="refresh" busy={busy === c._id} onClick={() => rotate(c._id)}>
                    {c.has_key ? 'Issue a new key' : 'Issue key'}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  )
}
