// The letter's journey at post-office level: every office that received it (with its handling reference and the
// times it arrived and left), where it is now, where it goes next, and delivery. Built from the live record.
import Icon from './icons.jsx'
import { fmtTime } from './ui.jsx'

function Step({ state, title, code, lines = [], last }) {
  const dot = {
    done: 'bg-emerald-600 text-white',
    here: 'bg-brand-600 text-white ring-4 ring-brand-100',
    moving: 'bg-white text-brand-700 ring-2 ring-brand-500',
    next: 'border-2 border-dashed border-slate-300 bg-white text-slate-400',
    warn: 'bg-amber-500 text-white ring-4 ring-amber-100',
  }[state]
  const icon = { done: 'tick', here: 'building', moving: 'truck', next: 'pin', warn: 'alert' }[state]
  return (
    <li className="relative flex gap-3 pb-5 last:pb-0">
      {!last && <span aria-hidden className={`absolute left-[15px] top-8 h-[calc(100%-1.5rem)] w-0.5 ${state === 'done' ? 'bg-emerald-300' : 'bg-slate-200'}`} />}
      <span className={`relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full ${dot}`}><Icon name={icon} className="h-4 w-4" /></span>
      <div className="min-w-0 pt-1">
        <p className={`text-sm ${state === 'next' ? 'text-slate-500' : 'font-semibold text-slate-900'}`}>
          {title}{code && <span className="ml-1.5 font-mono text-[11px] font-normal text-slate-500">{code}</span>}
        </p>
        {lines.filter(Boolean).map((l, i) => <p key={i} className="text-xs text-slate-600">{l}</p>)}
      </div>
    </li>
  )
}

export default function OfficeJourney({ view, deliveredAt }) {
  if (!view) return null
  const custody = view.custody || {}
  const final = view.direction === 'return' ? view.return_office : view.final_delivery_office
  const visits = (view.visits || []).filter((v) => ['ACTIVE', 'DISPATCHED', 'CLOSED'].includes(v.status))
  const steps = visits.map((v) => {
    const here = v.status === 'ACTIVE' && custody.state === 'at_office'
    const waiting = here && view.hold && view.status === 'delivery_attempted'
    return {
      key: v._id,
      state: waiting ? 'warn' : here ? 'here' : 'done',
      title: v.office_name,
      code: v.office_code,
      lines: [
        v.received_at && `Received ${fmtTime(v.received_at)} · ${v._id}`,
        v.dispatched_at && `Left ${fmtTime(v.dispatched_at)}`,
        here && !waiting && (view.no_transfer_required ? 'Here now – waiting for delivery' : 'Here now'),
        waiting && `Waiting for collection until ${fmtTime(view.hold.until)} (notice ${view.hold.notice_ref})`,
      ],
    }
  })
  if (custody.state === 'in_transit' && custody.to_office) {
    steps.push({ key: 'moving', state: 'moving', title: custody.to_office.name, code: custody.to_office.office_code,
      lines: [`On the way since ${fmtTime(custody.since)}`] })
  } else if (custody.state === 'at_office' && view.next_office && !view.next_office_provisional) {
    steps.push({ key: 'next', state: 'next', title: view.next_office.name, code: view.next_office.office_code, lines: ['Next office'] })
  }
  const finalShown = final && steps.some((s) => s.title === final.name)
  if (final && !finalShown && view.status !== 'delivered') {
    steps.push({ key: 'final', state: 'next', title: final.name, code: final.office_code,
      lines: [view.direction === 'return' ? 'Returning to this office' : 'Delivery office'] })
  }
  if (view.status === 'out_for_delivery') {
    steps.push({ key: 'out', state: 'moving', title: 'Out for delivery', lines: ['With the postman'] })
  } else if (view.status === 'delivered') {
    steps.push({ key: 'delivered', state: 'done', title: 'Delivered to the recipient', lines: [deliveredAt && fmtTime(deliveredAt)] })
  } else if (view.status === 'returned_to_sender') {
    steps.push({ key: 'returned', state: 'done', title: 'Returned to the sender', lines: [] })
  } else if (view.direction !== 'return') {
    steps.push({ key: 'deliver', state: 'next', title: 'Delivery to the recipient', lines: ['Needs the receiver’s signature'] })
  }
  return (
    <ol aria-label="Journey through the post offices">
      {steps.map((s, i) => <Step key={s.key} {...s} last={i === steps.length - 1} />)}
    </ol>
  )
}
