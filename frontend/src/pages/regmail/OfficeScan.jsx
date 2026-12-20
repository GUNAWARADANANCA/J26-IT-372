// Receive / Dispatch at any office, scanning the one permanent label.
// Lookup changes nothing. Receive records confirmed custody and gives (or reuses) the office handling
// reference. Dispatch: scan, then send it to the suggested next office with one click (or choose another);
// every dispatch also teaches the next-office suggestion. Every request carries an event ID, so a scanner
// retry never records a second event.
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../../api.js'
import { useAuth } from '../../auth.jsx'
import { HandlingSummary } from '../../components/regmail/HandlingPanel.jsx'
import Icon from '../../components/regmail/icons.jsx'
import { NextOfficePicker, OfficeSearch, OfficeTag, newEventId } from '../../components/regmail/postal.jsx'
import { Alert, Badge, Button, Card, EmptyState, ErrorBox, PageHeader, inputClass } from '../../components/regmail/ui.jsx'

const MODES = [
  ['lookup', 'Look up', 'search', 'Shows the letter and its next office. Records nothing.'],
  ['receive', 'Receive', 'inbox', 'Confirms that this office now holds the letter.'],
  ['dispatch', 'Dispatch', 'truck', 'Choose the next office (one click) and record that the letter left.'],
]

const DECISIONS = {
  received: ['green', 'Receipt recorded'],
  bag_received: ['green', 'Bag received'],
  bag_dispatched: ['green', 'Bag closed and dispatched'],
  dispatched: ['green', 'Dispatch recorded'],
  duplicate: ['blue', 'Already recorded (same scan) – nothing new was saved'],
  already_received: ['blue', 'This office already holds the letter – nothing new was saved'],
  already_dispatched: ['blue', 'Already dispatched from this office – nothing new was saved'],
}

export default function OfficeScan() {
  const { user } = useAuth()
  const [mode, setMode] = useState('receive')
  const [code, setCode] = useState('')
  const [result, setResult] = useState(null)
  const [view, setView] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [queue, setQueue] = useState(null)
  const [sending, setSending] = useState(null)   // dispatch mode: the letter waiting for its next office
  const [bagging, setBagging] = useState(false)  // dispatch mode: building a bag of several letters
  const input = useRef(null)
  const pending = useRef(null)   // event ID reused if the same scan is retried after a network error

  const loadQueue = useCallback(() => api('/api/handling/queue').then(setQueue).catch(() => setQueue(null)), [])
  useEffect(() => { loadQueue() }, [loadQueue])

  const submit = async (e) => {
    e?.preventDefault()
    const tid = code.trim().toUpperCase()
    if (!tid) return
    setBusy(true); setError(null); setResult(null); setSending(null)
    try {
      if (mode === 'lookup') {
        setView(await api(`/api/handling/lookup/${encodeURIComponent(tid)}`))
      } else if (mode === 'receive' && tid.startsWith('BAG-')) {
        // a bag label: receive every letter on its list at once
        const res = await api(`/api/handling/bags/${encodeURIComponent(tid)}/receive`, { method: 'POST', body: { event_id: newEventId() } })
        setResult(res); setView(null)
        loadQueue()
      } else if (mode === 'dispatch') {
        const v = await api(`/api/handling/lookup/${encodeURIComponent(tid)}`)   // read-only; nothing recorded yet
        setView(v)
        setSending(v)
      } else {
        if (!pending.current || pending.current.tid !== tid || pending.current.mode !== mode) pending.current = { tid, mode, id: newEventId() }
        const res = await api(`/api/handling/${mode}`, { method: 'POST', body: { event_id: pending.current.id, tracking_id: tid } })
        pending.current = null
        setResult(res)
        setView(res.item)
        loadQueue()
      }
      setCode('')
    } catch (err) {
      setError(err)
      if (err.status && err.status < 500) pending.current = null   // refused: a new attempt is a new scan
    } finally {
      setBusy(false)
      input.current?.focus()
    }
  }

  const dispatchTo = async (office) => {
    const tid = sending.tracking_id
    setBusy(true); setError(null)
    try {
      if (!pending.current || pending.current.tid !== tid || pending.current.mode !== 'dispatch') pending.current = { tid, mode: 'dispatch', id: newEventId() }
      const res = await api('/api/handling/dispatch', { method: 'POST', body: { event_id: pending.current.id, tracking_id: tid, to_office_id: office.office_id } })
      pending.current = null
      setResult(res); setView(res.item); setSending(null)
      loadQueue()
    } catch (err) {
      setError(err)
      if (err.status && err.status < 500) pending.current = null
    } finally {
      setBusy(false)
      input.current?.focus()
    }
  }

  // The delivery office takes the letter in for delivery (a Receive scan) - e.g. a letter registered at this office.
  const handOver = async (trackingId) => {
    const tid = typeof trackingId === 'string' ? trackingId : sending.tracking_id
    setBusy(true); setError(null)
    try {
      const res = await api('/api/handling/receive', { method: 'POST', body: { event_id: newEventId(), tracking_id: tid } })
      setResult(res); setView(res.item); setSending(null)
      loadQueue()
    } catch (err) { setError(err) } finally { setBusy(false); input.current?.focus() }
  }

  const decision = result && DECISIONS[result.decision]
  return (
    <div className="space-y-5">
      <PageHeader title="Receive and dispatch"
        subtitle={<>Scan the letter’s label at <b>{user.office_name || user.office_id}</b>. The same label is used at every office; the next office always comes from the live record.</>} />

      <Card>
        <div role="tablist" aria-label="Scan mode" className="mb-4 grid gap-2 sm:grid-cols-3">
          {MODES.map(([key, label, icon, hint]) => (
            <button key={key} role="tab" type="button" aria-selected={mode === key} onClick={() => { setMode(key); setResult(null); setError(null); input.current?.focus() }}
              className={`flex items-start gap-3 rounded-md border px-3 py-2.5 text-left ${mode === key ? 'border-brand-600 bg-brand-50 ring-2 ring-brand-100' : 'border-line bg-white hover:bg-slate-50'}`}>
              <span className={`grid h-8 w-8 shrink-0 place-items-center rounded ${mode === key ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-600'}`}><Icon name={icon} /></span>
              <span><span className="block text-sm font-semibold text-slate-900">{label}</span><span className="block text-xs text-slate-600">{hint}</span></span>
            </button>
          ))}
        </div>
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
          <input ref={input} autoFocus className={`${inputClass} max-w-md font-mono text-base`} value={code} onChange={(e) => setCode(e.target.value)}
            placeholder="Scan the QR / barcode or type the tracking ID" aria-label="Tracking ID" />
          <Button type="submit" busy={busy} disabled={!code.trim()} icon={MODES.find((m) => m[0] === mode)[2]}>
            {mode === 'lookup' ? 'Look up' : mode === 'receive' ? 'Record receipt' : 'Find letter'}
          </Button>
        </form>
      </Card>

      <ErrorBox error={error} />
      {decision && (
        <Alert tone={decision[0]} title={decision[1]}>
          {result.handling_ref && <p>Handling reference at this office: <b className="font-mono">{result.handling_ref}</b></p>}
          {result.to_office && <p>Sent to <OfficeTag office={result.to_office} /></p>}
          {result.exceptions?.length > 0 && <p className="mt-1">Flagged for attention: {result.exceptions.map((x) => <Badge key={x} tone="red">{x}</Badge>)}</p>}
          {result.bag && <BagSummary bag={result.bag} result={result} />}
        </Alert>
      )}

      {mode === 'dispatch' && !sending && (
        bagging ? <BagBuilder user={user} onDone={(res) => { setResult(res); setBagging(false); loadQueue() }} onCancel={() => setBagging(false)} />
          : <div className="flex items-center gap-2 text-sm text-slate-600">
              <span>Sending several letters to the same office?</span>
              <Button size="sm" tone="secondary" icon="inbox" onClick={() => setBagging(true)}>Make a bag with a list</Button>
            </div>
      )}

      {sending && <SendTo view={sending} user={user} busy={busy} onSend={dispatchTo} onHandOver={handOver} onCancel={() => setSending(null)} />}

      {view && !sending && <DeliveryOfficeStep view={view} busy={busy} onHandOver={() => handOver(view.tracking_id)} />}

      {view && (
        <Card title={<span className="font-mono">{view.tracking_id}</span>} description="Current record (live)"
          actions={<Link className="link text-sm" to={`/items/${view.tracking_id}`}>Open item</Link>}>
          <HandlingSummary view={view} />
          {view.for_your_office && (
            <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3 text-xs">
              {view.for_your_office.expected_here && <Badge tone="blue">On its way to your office</Badge>}
              {view.for_your_office.holds_letter && <Badge tone="green">Your office holds it</Badge>}
              {view.for_your_office.can_dispatch && <Badge tone="green">Ready to dispatch</Badge>}
              {view.for_your_office.is_final_office && <Badge tone="purple">Your office is the final delivery office</Badge>}
            </div>
          )}
        </Card>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <QueueCard title="Held at this office" rows={queue?.held} empty="No letters held here." onPick={(t) => { setMode('dispatch'); setCode(t) }} />
        <QueueCard title="On the way here" rows={queue?.expected} empty="Nothing dispatched to this office." onPick={(t) => { setMode('receive'); setCode(t) }} />
        <QueueCard title="Needs attention" rows={queue?.attention} empty="No open exceptions." onPick={(t) => { setMode('lookup'); setCode(t) }} />
      </div>
    </div>
  )
}

// At the delivery office: say plainly that the letter goes no further, and offer the one step that is left.
function DeliveryOfficeStep({ view, busy, onHandOver }) {
  const me = view.for_your_office || {}
  if (!me.is_final_office || view.direction === 'return') return null
  if (me.can_receive && ['accepted', 'dispatched', 'in_transit'].includes(view.status)) {
    return (
      <Alert tone="green" title="Your office delivers this letter">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <span>It does not go to another office. Take it in for delivery, then the postman scans it “Out for delivery”.</span>
          <Button icon="check" busy={busy} onClick={onHandOver}>Hand over for delivery</Button>
        </div>
      </Alert>
    )
  }
  if (['at_destination_office', 'delivery_attempted'].includes(view.status) && me.holds_letter) {
    return (
      <Alert tone="green" title="Ready for delivery">
        Your office holds it and it goes no further. Next: any postman of your office scans it “Out for delivery” in the
        phone app, and the receiver signs on the phone when it is delivered.
      </Alert>
    )
  }
  return null
}

// Dispatch step 2: where does it go next? Blocks with a plain reason when this office cannot dispatch it.
function SendTo({ view, user, busy, onSend, onHandOver, onCancel }) {
  const me = view.for_your_office || {}
  const final = view.direction === 'return' ? view.return_office : view.final_delivery_office
  const deliverHere = me.is_final_office || view.no_transfer_required
  if (deliverHere && me.can_receive && ['accepted', 'dispatched', 'in_transit'].includes(view.status)) {
    return (
      <Card title={<>Deliver <span className="font-mono">{view.tracking_id}</span> from this office</>}
        description="Your office is the delivery office, so it does not go to another office."
        actions={<Button size="sm" tone="ghost" onClick={onCancel}>Cancel</Button>}>
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-emerald-200 bg-emerald-50 p-3">
          <span className="text-sm text-slate-700">Take it in for delivery. After this the postman can scan it “Out for delivery”.</span>
          <Button icon="check" busy={busy} onClick={onHandOver}>Hand over for delivery</Button>
        </div>
      </Card>
    )
  }
  let blocked = null
  if (deliverHere) blocked = 'Your office is the delivery office and already has it for delivery. The postman scans it “Out for delivery”.'
  else if (me.expected_here) blocked = 'This letter is on its way to your office. Receive it first.'
  else if (!me.holds_letter) blocked = 'Your office has not received this letter. Use Receive first.'
  else if (['delivered', 'returned_to_sender', 'out_for_delivery'].includes(view.status)) blocked = `The letter is ${view.status_label || view.status} – it cannot be dispatched.`
  return (
    <Card title={<>Send <span className="font-mono">{view.tracking_id}</span> to the next office</>}
      description={<>Final delivery office: <OfficeTag office={final} muted /></>}
      actions={<Button size="sm" tone="ghost" onClick={onCancel}>Cancel</Button>}>
      {blocked ? <Alert tone="amber" title={blocked} /> : (
        <NextOfficePicker fromId={user.office_id} finalId={final?.office_id} busy={busy} actionText="Dispatch to this office"
          plannedId={view.next_office && !view.next_office_provisional ? view.next_office.office_id : ''}
          onChoose={(office) => onSend(office)} />
      )}
    </Card>
  )
}

// A bag: scan the letters into a list, choose the office, close and dispatch them together.
function BagBuilder({ user, onDone, onCancel }) {
  const [ids, setIds] = useState([])
  const [code, setCode] = useState('')
  const [to, setTo] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const add = (e) => {
    e.preventDefault()
    const tid = code.trim().toUpperCase()
    if (tid && !ids.includes(tid)) setIds((x) => [...x, tid])
    setCode('')
  }
  const close = async () => {
    setBusy(true); setError(null)
    try { onDone(await api('/api/handling/bags', { method: 'POST', body: { event_id: newEventId(), to_office_id: to.office_id, tracking_ids: ids } })) }
    catch (err) { setError(err) } finally { setBusy(false) }
  }
  return (
    <Card title="Make a bag" description={`Letters leaving ${user.office_name || user.office_id} together, with one dispatch list`}
      actions={<Button size="sm" tone="ghost" onClick={onCancel}>Cancel</Button>}>
      <div className="space-y-3">
        <form onSubmit={add} className="flex flex-wrap gap-2">
          <input className={`${inputClass} max-w-md font-mono`} value={code} onChange={(e) => setCode(e.target.value)} autoFocus
            placeholder="Scan each letter's label" aria-label="Letter to add to the bag" />
          <Button type="submit" tone="secondary" icon="plus" disabled={!code.trim()}>Add</Button>
        </form>
        {ids.length > 0 && (
          <ol className="list-decimal space-y-0.5 pl-6 font-mono text-sm">
            {ids.map((t) => <li key={t}>{t} <button type="button" className="ml-2 text-xs text-red-700 hover:underline" onClick={() => setIds((x) => x.filter((y) => y !== t))}>remove</button></li>)}
          </ol>
        )}
        <div className="text-sm">
          <p className="mb-1 font-semibold text-slate-700">Bag goes to</p>
          {to ? <p><OfficeTag office={to} /> <button type="button" className="ml-2 text-xs text-brand-700 hover:underline" onClick={() => setTo(null)}>change</button></p>
            : <OfficeSearch placeholder="Office the bag goes to (usually your sorting office)" onPick={(o) => setTo({ office_id: o._id, name: o.name, office_code: o.office_code })} />}
        </div>
        <ErrorBox error={error} />
        <Button icon="truck" busy={busy} disabled={!ids.length || !to} onClick={close}>Close bag and dispatch {ids.length || ''} letter{ids.length === 1 ? '' : 's'}</Button>
      </div>
    </Card>
  )
}

// The bag list opens in its own small window so only the list is printed.
const escapeHtml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

function BagSummary({ bag, result }) {
  const [error, setError] = useState(null)
  const print = async () => {
    try {
      const l = await api(`/api/handling/bags/${bag._id}/list`)
      const rows = l.letters.map((x, i) => `<tr><td>${i + 1}</td><td>${escapeHtml(x.tracking_id)}</td><td></td></tr>`).join('')
      const w = window.open('', '_blank', 'width=720,height=900')
      w.document.write(`<!doctype html><title>${escapeHtml(l._id)}</title><body style="font-family:sans-serif;padding:24px">
        <h2 style="margin:0">Registered articles - bag list</h2>
        <div style="margin:12px 0">${l.barcode_svg}</div><p style="font:600 16px monospace">${escapeHtml(l._id)}</p>
        <p>From <b>${escapeHtml(l.from_office_name)}</b> to <b>${escapeHtml(l.to_office_name)}</b> - ${l.count} letter(s) - closed by ${escapeHtml(l.created_by)}</p>
        <table border="1" cellpadding="6" style="border-collapse:collapse;width:100%;font-family:monospace">
        <tr><th>#</th><th>Tracking ID</th><th>Checked on arrival</th></tr>${rows}</table>
        <p style="margin-top:32px">Received by: ____________________ Date: __________</p></body>`)
      w.document.close()
      w.focus()
      w.print()
    } catch (e) { setError(e) }
  }
  return (
    <div className="mt-2 space-y-1 text-sm">
      <p>Bag <b className="font-mono">{bag._id}</b>: {bag.count} letter(s), {bag.from_office_name} → {bag.to_office_name}</p>
      {bag.failed?.length > 0 && <p className="text-amber-800">Not in the bag: {bag.failed.map((f) => `${f.tracking_id} (${f.message || f.code})`).join('; ')}</p>}
      {result?.missing?.length > 0 && <p className="text-red-800">Missing from the bag: {result.missing.join(', ')}</p>}
      {result?.extra?.length > 0 && <p className="text-amber-800">Found but not on the list: {result.extra.join(', ')}</p>}
      {result?.decision === 'bag_dispatched' && <Button size="sm" tone="secondary" icon="printer" onClick={print}>Print the bag list</Button>}
      <ErrorBox error={error} />
    </div>
  )
}

function QueueCard({ title, rows, empty, onPick }) {
  return (
    <Card title={title} padded={false}>
      {!rows?.length ? <EmptyState icon="inbox" title={empty} /> : (
        <ul className="divide-y divide-slate-100 text-sm">
          {rows.map((r) => (
            <li key={r.tracking_id} className="flex items-center justify-between gap-2 px-4 py-2">
              <span className="min-w-0">
                <button type="button" className="link font-mono" onClick={() => onPick(r.tracking_id)}>{r.tracking_id}</button>
                <span className="block text-xs text-slate-500">
                  {r.town || '—'} {r.postcode || ''} · {r.next_office ? `next: ${r.next_office.name}` : r.route_status === 'PLANNED' ? 'final office' : 'next office not chosen'}
                </span>
              </span>
              {r.open_exceptions > 0 && <Badge tone="red">{r.open_exceptions}</Badge>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}
