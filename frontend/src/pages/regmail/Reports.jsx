import { useEffect, useState } from 'react'
import { api, downloadFile } from '../../api.js'
import { useAuth } from '../../auth.jsx'
import { Badge, Button, Card, ErrorBox, PageHeader } from '../../components/regmail/ui.jsx'

export default function Reports() {
  const { user } = useAuth()
  const [rules, setRules] = useState(null)
  const [tariffs, setTariffs] = useState([])
  const [error, setError] = useState(null)

  useEffect(() => {
    api('/api/admin/policy').then(setRules).catch(setError)
    api('/api/admin/tariffs').then(setTariffs).catch(() => {})
  }, [])

  async function approve(version) {
    const note = window.prompt('Approval note (who verified it against the counter price chart?)')
    if (!note) return
    try { await api(`/api/admin/tariffs/${version}/approve`, { method: 'POST', body: { reason: note } }); setTariffs(await api('/api/admin/tariffs')) } catch (e) { setError(e) }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Reports & settings" breadcrumbs={[{ label: 'Home', to: '/' }, { label: 'Reports & settings' }]}
        subtitle="Download evaluation data and manage the tariff versions." />
      <ErrorBox error={error} />
      <Card title="Evaluation exports" description="CSV files for analysis. They contain no names or addresses.">
        <div className="grid gap-3 md:grid-cols-3">
          {[
            ['Intake tasks', 'Time taken, corrections and capture mode per registration', '/api/reports/intake.csv', 'intake_tasks.csv'],
            ['Scan events', 'Decisions, offices and office checks for every scan', '/api/reports/events.csv', 'scan_events.csv'],
            ['Sender messages', 'Outcomes and delivery latency of notifications', '/api/reports/notifications.csv', 'notifications.csv'],
          ].map(([title, text, url, file]) => (
            <div key={file} className="flex flex-col justify-between gap-3 rounded-md border border-slate-200 p-4">
              <div>
                <p className="font-semibold text-slate-900">{title}</p>
                <p className="text-xs text-slate-600">{text}</p>
              </div>
              <Button size="sm" tone="secondary" icon="download" className="self-start" onClick={() => downloadFile(url, file)}>Download CSV</Button>
            </div>
          ))}
        </div>
      </Card>
      {rules && (
        <Card title="How scans are checked" description="Tracking is at post-office level: no phone location is used.">
          <ul className="list-disc space-y-1 pl-5 text-sm text-slate-700">
            <li>Each scan is recorded for the office of the signed-in account; a scan from an office the letter was not sent to waits for a postmaster’s review.</li>
            <li>Delivery needs the receiver’s signature on the postman’s phone, with the name of the person who signed{rules.delivered_requires_acknowledgement ? '' : ' – currently switched off'}.</li>
            <li>Any postman of the delivery office can take a letter out; the one who takes it out records the delivery. Nobody assigns letters.</li>
            <li>A capture time more than {Math.round((rules.future_tolerance_s || 300) / 60)} minutes in the future (wrong phone clock) is held for review.</li>
          </ul>
          <p className="mt-2 text-xs text-slate-500">Rules version {rules.rules_version}</p>
        </Card>
      )}
      <Card title="Tariff versions" description="Postage bands and registration fee used to calculate the counter charge.">
        <ul className="divide-y divide-slate-100 text-sm">
          {tariffs.map((t) => (
            <li key={t.tariff_version} className="flex flex-wrap items-center gap-2 py-2 first:pt-0 last:pb-0">
              <b>{t.tariff_version}</b> effective {String(t.effective_from).slice(0, 10)}
              <Badge tone={t.approval_status === 'approved' ? 'green' : 'amber'}>{t.approval_status}</Badge>
              <span className="text-xs text-slate-500">registration Rs. {t.registration_fee_lkr} · {t.letter_postage_bands.length} bands</span>
              {user.role === 'admin' && t.approval_status !== 'approved' && <Button tone="ghost" onClick={() => approve(t.tariff_version)}>Mark approved</Button>}
            </li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
