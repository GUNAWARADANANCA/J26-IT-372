// Live route and custody of a letter (from /api/handling/lookup), plus supervisor actions.
// Printed label information is only a snapshot: the next office shown here is the current instruction.
import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api.js'
import { can, useAuth } from '../../auth.jsx'
import { StatusBadge } from './StatusBadge.jsx'
import { Alert, Badge, Button, Card, DescriptionList, ErrorBox, Field, fmtTime, inputClass } from './ui.jsx'
import OfficeJourney from './Journey.jsx'
import { OfficeSearch, OfficeTag, RouteDetails, RouteStatusBadge, RouteStops, newEventId } from './postal.jsx'

// Plain names for exception codes (the code stays visible as a tooltip).
const EXCEPTION_LABELS = {
  ROUTE_REVIEW_REQUIRED: 'Next office not chosen yet', UNEXPECTED_OFFICE: 'Arrived at an office it was not sent to',
  ROUTE_STOP_SKIPPED: 'A planned office was skipped', MISSING_DISPATCH_SCAN: 'Received without a dispatch scan',
  DESTINATION_NOT_REVIEWED: 'Delivery office was not checked at the counter', RETURN_ADDRESS_UNCONFIRMED: 'Return office not confirmed',
  MISSING_FROM_BAG: 'On the bag list but not in the bag', NOT_ON_BAG_LIST: 'In the bag but not on its list',
  MISSORTED: 'Missorted', OFFICE_CLOSED: 'Office closed', DAMAGED: 'Damaged', ADDRESS_PROBLEM: 'Address problem',
  DELAYED: 'Delayed', OTHER: 'Other problem',
}
// eslint-disable-next-line react-refresh/only-export-components
export const exceptionLabel = (code) => EXCEPTION_LABELS[code] || (code || '').replaceAll('_', ' ').toLowerCase()

export function HandlingSummary({ view }) {
  if (!view) return null
  const custody = view.custody || {}
  const where = custody.state === 'in_transit'
    ? <>In transit from <OfficeTag office={custody.office} muted /> to <OfficeTag office={custody.to_office} muted /></>
    : custody.office ? <>Held at <OfficeTag office={custody.office} muted /></> : '—'
  return (
    <div className="space-y-3">
      <DescriptionList items={[
        ['Tracking ID', <span className="font-mono">{view.tracking_id}</span>],
        ['Status', <StatusBadge status={view.status} />],
        ['Final delivery office', <OfficeTag office={view.final_delivery_office} />],
        view.return_office && ['Returning to', <OfficeTag office={view.return_office} />],
        ['Where it is now', where],
        ['Current handling reference', view.current_handling_ref ? <span className="font-mono">{view.current_handling_ref}</span> : 'none (not held by an office)'],
        ['Last confirmed', view.last_confirmed ? <><OfficeTag office={view.last_confirmed.office} muted /><span className="block text-xs font-normal text-slate-500">{(view.last_confirmed.status || '').replaceAll('_', ' ')} · {fmtTime(view.last_confirmed.at)}</span></> : '—'],
        ['Next office', view.no_transfer_required ? <Badge tone="green">No further transfer – hand over for delivery</Badge>
          : view.next_office && !view.next_office_provisional ? <OfficeTag office={view.next_office} />
            : view.custody?.state === 'at_office' ? <span className="text-slate-600">Chosen when it is dispatched (Receive &amp; dispatch page)</span> : '—'],
        view.reserved_destination_ref && ['Destination reference', <span className="font-mono">{view.reserved_destination_ref}</span>],
      ]} />
      {view.route && (
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <span className="font-semibold text-slate-700">Way so far</span>
            <RouteStatusBadge route={view.route} />
          </div>
          <RouteStops route={view.route} compact />
          <RouteDetails route={view.route} />
        </div>
      )}
      {view.hold && view.status === 'delivery_attempted' && (
        <Alert tone="blue" title={`Waiting for collection until ${fmtTime(view.hold.until)}`}>
          Delivery was attempted {view.hold.attempts} time(s); notice {view.hold.notice_ref} was left at the address. The
          addressee can collect it at the counter. A return before this date needs a reason.
        </Alert>
      )}
      {view.label_snapshot?.route_changed_since_print && (
        <Alert tone="amber" title="The route changed after the label was printed">
          Keep the original label. Follow the next office shown here, not the one printed on the label
          {view.label_snapshot.initial_next_office ? ` (${view.label_snapshot.initial_next_office.name})` : ''}.
        </Alert>
      )}
      {view.exceptions_open?.length > 0 && (
        <Alert tone="amber" title={view.exceptions_open.length === 1 ? '1 problem needs attention' : `${view.exceptions_open.length} problems need attention`}>
          <ul className="mt-1 space-y-1 text-xs">
            {view.exceptions_open.map((e) => <li key={e.exception_id} title={e.code}><b>{exceptionLabel(e.code)}</b>{e.message && e.code !== 'ROUTE_REVIEW_REQUIRED' ? ` – ${e.message}` : ''}</li>)}
          </ul>
        </Alert>
      )}
    </div>
  )
}

function VisitTable({ visits }) {
  if (!visits?.length) return null
  const tone = { ACTIVE: 'blue', DISPATCHED: 'green', EXPECTED: 'amber', CLOSED: 'slate', CANCELLED: 'slate' }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead><tr><th>Handling reference</th><th>Office</th><th>Status</th><th>Received</th><th>Dispatched</th></tr></thead>
        <tbody>
          {visits.map((v) => (
            <tr key={v._id} className="border-t border-slate-100">
              <td className="font-mono text-xs">{v._id}</td>
              <td><OfficeTag office={{ name: v.office_name, office_code: v.office_code }} muted /></td>
              <td><Badge tone={tone[v.status] || 'slate'}>{v.status === 'EXPECTED' ? 'expected (reserved)' : v.status.toLowerCase()}</Badge></td>
              <td className="text-xs">{v.received_at ? fmtTime(v.received_at) : '—'}</td>
              <td className="text-xs">{v.dispatched_at ? fmtTime(v.dispatched_at) : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-slate-500">HR- handling references and PA- office codes are PostAssist prototype references, not Sri Lanka Post identifiers.</p>
    </div>
  )
}

const EXCEPTION_CODES = ['MISSORTED', 'OFFICE_CLOSED', 'DAMAGED', 'ADDRESS_PROBLEM', 'DELAYED', 'OTHER']

// "Now" box: one plain sentence about where the letter is and what happens next.
function NowBox({ view }) {
  const c = view.custody || {}
  const final = view.direction === 'return' ? view.return_office : view.final_delivery_office
  let where, next
  if (view.status === 'delivered') { where = 'Delivered to the recipient'; next = null }
  else if (view.status === 'returned_to_sender') { where = 'Returned to the sender'; next = null }
  else if (view.status === 'out_for_delivery') { where = `Out for delivery from ${final?.name || 'the delivery office'}`; next = 'The postman records the delivery with the receiver’s signature in the phone app.' }
  else if (c.state === 'in_transit') { where = `On the way to ${c.to_office?.name || 'the next office'}`; next = `Left ${c.office?.name || 'the last office'} ${fmtTime(c.since)}.` }
  else if (c.state === 'at_office') {
    where = `At ${c.office?.name || 'an office'}`
    next = view.no_transfer_required
      ? (view.status === 'delivery_attempted' ? 'Waiting for the addressee to collect it, or for another delivery attempt.' : 'Ready for delivery – hand it to the postman.')
      : view.next_office && !view.next_office_provisional ? `Next: send it to ${view.next_office.name}.` : 'Next: choose the next office when it is dispatched.'
  } else { where = 'Registered at the counter'; next = null }
  return (
    <div className="space-y-2 rounded-lg bg-brand-50 p-4 ring-1 ring-brand-100">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-brand-700">Now</p>
      <p className="text-base font-semibold text-brand-950">{where}</p>
      {next && <p className="text-sm text-slate-700">{next}</p>}
      <div className="flex flex-wrap gap-1.5 pt-1">
        <StatusBadge status={view.status} />
        {view.current_handling_ref && <Badge tone="slate" title="Handling reference at the office that holds it">{view.current_handling_ref}</Badge>}
        {view.exceptions_open?.length > 0 && <Badge tone="amber">{view.exceptions_open.length} problem(s) to check</Badge>}
      </div>
      {final && <p className="pt-1 text-xs text-slate-600">{view.direction === 'return' ? 'Returning to' : 'Delivery office'}: <OfficeTag office={final} muted /></p>}
    </div>
  )
}

export default function HandlingPanel({ trackingId, onChanged, deliveredAt }) {
  const { user } = useAuth()
  const [view, setView] = useState(null)
  const [error, setError] = useState(null)
  const [action, setAction] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({})

  const load = useCallback(() => api(`/api/handling/lookup/${trackingId}`).then(setView).catch(setError), [trackingId])
  useEffect(() => { load() }, [load])

  const run = async (fn) => {
    setBusy(true); setError(null)
    try { await fn(); setAction(''); setForm({}); await load(); onChanged?.() } catch (e) { setError(e) } finally { setBusy(false) }
  }
  const post = (path, body) => api(`/api/handling/${trackingId}/${path}`, { method: 'POST', body })
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const supervisor = can(user, 'postmaster')
  const staff = can(user, 'counter_officer', 'hub_officer', 'postmaster')

  return (
    <Card title="Where is this letter?" description="Tracked office by office from the live record – every office scans the same label">
      <ErrorBox error={error} />
      {view && (
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="lg:col-span-3"><OfficeJourney view={view} deliveredAt={deliveredAt} /></div>
          <div className="lg:col-span-2"><NowBox view={view} /></div>
        </div>
      )}
      {view && (
        <details className="mt-5 border-t border-slate-100 pt-3">
          <summary className="cursor-pointer select-none text-sm font-semibold text-brand-700 hover:underline">Full record: references, route and office visits</summary>
          <div className="mt-3 space-y-4">
            <HandlingSummary view={view} />
            {view.visits && <VisitTable visits={view.visits} />}
          </div>
        </details>
      )}
      {view?.exceptions_open?.length > 0 && supervisor && (
        <ul className="mt-3 space-y-2">
          {view.exceptions_open.map((e) => (
            <li key={e.exception_id} className="flex flex-wrap items-end gap-2 text-sm">
              <span className="text-xs font-semibold" title={e.code}>{exceptionLabel(e.code)}</span>
              <input className={`${inputClass} max-w-xs py-1`} placeholder="How it was resolved" value={form[`res-${e.exception_id}`] || ''} onChange={set(`res-${e.exception_id}`)} />
              <Button size="sm" tone="secondary" busy={busy} disabled={(form[`res-${e.exception_id}`] || '').trim().length < 3}
                onClick={() => run(() => post(`exceptions/${e.exception_id}/resolve`, { resolution: form[`res-${e.exception_id}`] }))}>Resolve</Button>
            </li>
          ))}
        </ul>
      )}
      {staff && view && (
        <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
          <div className="flex flex-wrap gap-2">
            <Button size="sm" tone="secondary" icon="alert" onClick={() => setAction(action === 'exception' ? '' : 'exception')}>Report a problem</Button>
            {can(user, 'counter_officer', 'postmaster') && view.for_your_office?.is_final_office && view.for_your_office?.holds_letter
              && ['at_destination_office', 'delivery_attempted'].includes(view.status) && (
              <Button size="sm" tone="secondary" icon="check" onClick={() => setAction(action === 'collect' ? '' : 'collect')}>Collected at the counter</Button>
            )}
            {supervisor && <>
              <Button size="sm" tone="secondary" icon="refresh" onClick={() => setAction(action === 'reroute' ? '' : 'reroute')}>Recalculate route</Button>
              <Button size="sm" tone="secondary" icon="edit" onClick={() => setAction(action === 'correct' ? '' : 'correct')}>Correct address</Button>
              <Button size="sm" tone="danger-outline" icon="back" onClick={() => setAction(action === 'return' ? '' : 'return')}>Return to sender</Button>
            </>}
          </div>
          {action === 'exception' && (
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Problem"><select className={inputClass} value={form.code || 'MISSORTED'} onChange={set('code')}>{EXCEPTION_CODES.map((c) => <option key={c} value={c}>{exceptionLabel(c)}</option>)}</select></Field>
              <Field label="What happened" className="min-w-64 flex-1"><input className={inputClass} value={form.message || ''} onChange={set('message')} /></Field>
              <Button busy={busy} disabled={(form.message || '').trim().length < 3} onClick={() => run(() => post('exceptions', { code: form.code || 'MISSORTED', message: form.message }))}>Record problem</Button>
            </div>
          )}
          {action === 'reroute' && (
            <div className="flex flex-wrap items-end gap-2">
              <Field label="Reason" className="min-w-64 flex-1" required><input className={inputClass} value={form.reason || ''} onChange={set('reason')} placeholder="e.g. next office closed today" /></Field>
              <Field label="Objective"><select className={inputClass} value={form.objective || ''} onChange={set('objective')}>
                <option value="">Configured default</option><option value="shortest_distance">Shortest verified distance</option><option value="fewest_transfers">Fewest verified transfers</option>
              </select></Field>
              <Button busy={busy} disabled={(form.reason || '').trim().length < 5} onClick={() => run(() => post('reroute', { reason: form.reason, objective: form.objective || null }))}>Recalculate</Button>
            </div>
          )}
          {action === 'correct' && <CorrectAddress busy={busy} onSubmit={(body) => run(() => post('address-correction', body))} />}
          {action === 'collect' && (
            <div className="space-y-2">
              <p className="text-xs text-slate-600">Registered letters are handed over only against a signed receipt. Write the collector’s name and check an identity document.</p>
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Collected by" required className="min-w-56 flex-1"><input className={inputClass} value={form.collector || ''} onChange={set('collector')} /></Field>
                <Field label="Relationship" optional><input className={inputClass} value={form.relationship || ''} onChange={set('relationship')} placeholder="addressee, agent…" /></Field>
                <Field label="ID – last 4 characters" required><input className={`${inputClass} w-28 font-mono`} maxLength={4} value={form.id4 || ''} onChange={set('id4')} /></Field>
                <Button busy={busy} disabled={(form.collector || '').trim().length < 3 || (form.id4 || '').trim().length < 2}
                  onClick={() => run(() => post('collected', { event_id: newEventId(), acknowledgement: { type: 'recipient_name', recipient_name: form.collector, relationship: form.relationship || '', id_checked: true, id_last4: form.id4 } }))}>
                  Record collection
                </Button>
              </div>
            </div>
          )}
          {action === 'return' && (
            <div className="space-y-2">
              <p className="text-xs text-slate-600">The return goes to the delivery office of the sender’s address. If that address does not resolve to one office, choose the office and say why.</p>
              <div className="flex flex-wrap items-end gap-2">
                <Field label="Reason" className="min-w-64 flex-1" required><input className={inputClass} value={form.reason || ''} onChange={set('reason')} placeholder="e.g. addressee not known" /></Field>
                {view.hold && new Date(view.hold.until) > new Date() && (
                  <label className="flex items-center gap-2 text-xs text-slate-700">
                    <input type="checkbox" checked={!!form.early} onChange={(e) => setForm((f) => ({ ...f, early: e.target.checked }))} />
                    Return before the collection date ({fmtTime(view.hold.until)})
                  </label>
                )}
                <Button tone="danger" busy={busy} disabled={(form.reason || '').trim().length < 3}
                  onClick={() => run(() => post('return', { event_id: newEventId(), reason: form.reason, return_office_id: form.return_office?.office_id || null, selection_reason: form.selection_reason || '', early_return: !!form.early }))}>
                  Start return
                </Button>
              </div>
              {form.return_office ? (
                <div className="flex flex-wrap items-end gap-2 text-sm">
                  <span>Return office: <OfficeTag office={form.return_office} /></span>
                  <Field label="Why this office" className="min-w-64 flex-1"><input className={inputClass} value={form.selection_reason || ''} onChange={set('selection_reason')} /></Field>
                </div>
              ) : <OfficeSearch placeholder="Optional: choose the return office" onPick={(o) => setForm((f) => ({ ...f, return_office: { office_id: o._id, name: o.name, office_code: o.office_code } }))} />}
            </div>
          )}
        </div>
      )}
    </Card>
  )
}

function CorrectAddress({ busy, onSubmit }) {
  const [r, setR] = useState({ name: '', house_number: '', street: '', locality: '', city: '', postcode: '' })
  const [office, setOffice] = useState(null)
  const [reason, setReason] = useState('')
  const field = (k, label) => <Field label={label}><input className={inputClass} value={r[k]} onChange={(e) => setR({ ...r, [k]: e.target.value })} /></Field>
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-600">Only the fields you fill change. The previous address is kept in the history; the tracking ID and label stay the same.</p>
      <div className="grid gap-2 sm:grid-cols-3">
        {field('name', 'Name')}{field('house_number', 'House no.')}{field('street', 'Street')}
        {field('locality', 'Locality')}{field('city', 'Postal town')}{field('postcode', 'Postcode')}
      </div>
      {office ? <p className="text-sm">New delivery office: <OfficeTag office={office} /> <button type="button" className="text-xs text-brand-700 underline" onClick={() => setOffice(null)}>change</button></p>
        : <OfficeSearch placeholder="Choose the new final delivery office" onPick={(o) => setOffice({ office_id: o._id, name: o.name, office_code: o.office_code, postcode: o.postcode })} />}
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Reason" className="min-w-64 flex-1" required><input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <Button busy={busy} disabled={!office || reason.trim().length < 5}
          onClick={() => onSubmit({ recipient: Object.fromEntries(Object.entries(r).filter(([, v]) => v.trim())), destination_office_id: office.office_id, reason })}>
          Save correction
        </Button>
      </div>
    </div>
  )
}
