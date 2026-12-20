// Shared pieces for the postal directory, address resolution, routes and office handling.
// Wording is plain language for counter and hub staff; codes and technical details sit behind "Details".
import { useEffect, useState } from 'react'
import { api } from '../../api.js'
import Icon from './icons.jsx'
import { Badge, Button, ErrorBox, inputClass } from './ui.jsx'

const sentence = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '')

// Office name with its PostAssist office code (PA-xxxx is an internal code, never an official one).
export function OfficeTag({ office, muted = false }) {
  if (!office) return <span className="text-slate-500">—</span>
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
      <span className={muted ? 'text-slate-700' : 'font-semibold text-slate-900'}>{office.name || office.office_id}</span>
      {office.office_code && <span className="font-mono text-[11px] text-slate-500" title="PostAssist internal office code (not an official Sri Lanka Post code)">{office.office_code}</span>}
      {office.postcode && <span className="text-[11px] text-slate-500">{office.postcode}</span>}
    </span>
  )
}

const RESOLUTION = {
  RESOLVED: ['green', 'Office found', 'The postcode and town on the address point to this office.'],
  NEEDS_CONFIRMATION: ['amber', 'Please check', 'This is the likely office. Check it and confirm it below.'],
  AMBIGUOUS: ['amber', 'Choose an office', 'More than one office matches the address. Choose the right one.'],
  CONFLICT: ['red', 'Address problem', 'The postcode and the town do not match. Check the address with the sender, or choose the office.'],
  UNRESOLVED: ['red', 'No office found', 'Check the town and postcode on the address, or search the postal directory.'],
}

export function ResolutionBadge({ status }) {
  const [tone, label] = RESOLUTION[status] || ['slate', status || 'not checked']
  return <Badge tone={tone} dot>{label}</Badge>
}

// eslint-disable-next-line react-refresh/only-export-components
export const resolutionHelp = (status) => (RESOLUTION[status] || [])[2] || ''

export function RouteStatusBadge({ route }) {
  if (!route?.status) return <Badge tone="slate">No route yet</Badge>
  if (route.status === 'PLANNED' && route.network === 'staff') return <Badge tone="green" dot>Next office chosen</Badge>
  if (route.status === 'PLANNED') {
    return route.network === 'simulation'
      ? <Badge tone="purple" dot title="Demonstration connections, not real postal operations">Demo route (simulation)</Badge>
      : <Badge tone="green" dot>Route ready</Badge>
  }
  return <Badge tone="amber" dot>Next office not chosen yet</Badge>
}

const SEVERITY = { conflict: ['red', 'Problem'], warning: ['amber', 'Check'], info: ['blue', 'Note'] }

export function IssueList({ issues }) {
  if (!issues?.length) return null
  return (
    <ul className="space-y-1.5 text-sm">
      {issues.map((i, n) => {
        const [tone, label] = SEVERITY[i.severity] || ['slate', 'Note']
        return (
          <li key={`${i.code}-${n}`} className="flex items-start gap-2" title={i.code}>
            <Badge tone={tone}>{label}</Badge>
            <span className="text-slate-700">{sentence(i.message)}</span>
          </li>
        )
      })}
    </ul>
  )
}

// Ordered stops of a route; `state` (completed/current/remaining) comes from the handling view.
export function RouteStops({ route, compact = false }) {
  const stops = route?.stops || []
  if (!stops.length) return null
  return (
    <ol className={`flex flex-wrap items-center gap-1.5 ${compact ? 'text-xs' : 'text-sm'}`}>
      {stops.map((s, i) => {
        const look = s.state === 'completed' ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
          : s.state === 'current' ? 'border-brand-500 bg-brand-50 font-semibold text-brand-900 ring-2 ring-brand-100'
            : s.decided_later ? 'border-dashed border-slate-300 bg-white italic text-slate-500'
              : 'border-slate-300 bg-white text-slate-700'
        return (
          <li key={`${s.office_id}-${i}`} className="flex items-center gap-1.5">
            {i > 0 && <Icon name="arrow" className="h-3.5 w-3.5 text-slate-400" />}
            <span className={`rounded-md border px-2 py-1 ${look}`} title={s.decided_later ? 'final office – the next office decides the way there' : s.role}>
              {s.name}
              {s.office_code && <span className="ml-1 font-mono text-[10px] text-slate-500">{s.office_code}</span>}
              {s.role === 'hub' && <span className="ml-1 text-[10px] font-semibold uppercase text-violet-700">hub</span>}
            </span>
          </li>
        )
      })}
    </ol>
  )
}

// Technical details of a route plan (objective, network version, rules, missing links), folded away.
export function RouteDetails({ route }) {
  if (!route) return null
  const rows = [
    route.objective_label && ['How it was chosen', route.objective_label],
    route.version && ['Route version', route.version],
    route.network && ['Network', `${route.network}${route.network_version ? ` (${route.network_version})` : ''}`],
  ].filter(Boolean)
  return (
    <details className="group text-xs text-slate-600">
      <summary className="cursor-pointer select-none font-semibold text-slate-500 hover:text-slate-700">Details</summary>
      <dl className="mt-2 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-1">
        {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-slate-500">{k}</dt><dd className="font-mono text-[11px]">{v}</dd></div>)}
      </dl>
      {route.explanation?.length > 0 && <ul className="mt-2 list-disc space-y-0.5 pl-5">{route.explanation.map((e) => <li key={e}>{e}</li>)}</ul>}
      {route.missing?.length > 0 && (
        <ul className="mt-2 list-disc space-y-0.5 pl-5">
          {route.missing.map((m, i) => <li key={i}><span className="font-mono text-[10px] text-slate-500">{m.code}</span> {sentence(m.message)}</li>)}
        </ul>
      )}
    </details>
  )
}

// Route plan result in plain words (route planner on the Postal network page). `children` show when no route exists.
export function RoutePlan({ route, title = 'Route', children }) {
  if (!route) return null
  const planned = route.status === 'PLANNED'
  const stops = route.stops || []
  const from = route.origin_office?.name || stops[0]?.name || 'this office'
  const to = route.destination_office?.name || stops[stops.length - 1]?.name || 'the delivery office'
  return (
    <div className="space-y-3 rounded-md border border-line bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-800">{title}</p>
        <RouteStatusBadge route={route} />
      </div>
      {planned ? (
        <>
          <RouteStops route={route} />
          {stops.length <= 1
            ? <p className="text-sm text-slate-700">This office delivers the letter itself – no transfer is needed.</p>
            : <p className="text-sm text-slate-700">First, send it to <OfficeTag office={stops[1]} />.</p>}
          {route.objective_fallback && (
            <p className="text-xs text-slate-500">Distances between these offices are not recorded yet, so the route with the fewest transfers is used.</p>
          )}
        </>
      ) : (
        <p className="text-sm text-slate-700">
          No route from <b>{from}</b> to <b>{to}</b> has been set up yet.{' '}
          {children
            ? 'Check the suggested route below and confirm it. It is saved, so the next letters on this route are planned automatically.'
            : 'The letter can be registered, but it cannot be dispatched until its route is confirmed.'}
        </p>
      )}
      {!planned && children}
      <RouteDetails route={route} />
    </div>
  )
}

// Where should the letter go next? The first suggestion is the default (learned from earlier dispatches at this
// office, otherwise straight to the delivery office). One click uses it; any other office can be chosen.
export function NextOfficePicker({ fromId, finalId, plannedId = '', onChoose, busy = false, actionText = 'Use this office' }) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [searching, setSearching] = useState(false)

  useEffect(() => {
    if (!fromId || !finalId) return
    let live = true
    const q = `from_office_id=${encodeURIComponent(fromId)}&final_office_id=${encodeURIComponent(finalId)}&planned_next_office_id=${encodeURIComponent(plannedId || '')}`
    api(`/api/postal/next-office?${q}`).then((r) => { if (live) setData(r) }).catch((e) => { if (live) setError(e) })
    return () => { live = false }
  }, [fromId, finalId, plannedId])

  if (error) return <ErrorBox error={error} />
  if (!data) return <p className="text-xs text-slate-500">Finding the next office…</p>
  if (data.deliver_here) return <p className="text-sm text-slate-700">This office delivers the letter – no next office is needed.</p>
  const [first, ...others] = data.suggestions
  const pick = (o) => onChoose({ office_id: o.office_id || o._id, name: o.name, office_code: o.office_code, postcode: o.postcode }, o.source || 'manual')
  return (
    <div className="space-y-2">
      {first && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-brand-200 bg-brand-50/50 p-3">
          <span className="min-w-0">
            <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">Suggested next office</span>
            <span className="flex flex-wrap items-center gap-2"><OfficeTag office={first} />{first.is_final_office && <Badge tone="green">direct to delivery office</Badge>}</span>
            <span className="block text-xs text-slate-600">{sentence(first.reason)}</span>
          </span>
          <Button icon="check" busy={busy} onClick={() => pick(first)}>{actionText}</Button>
        </div>
      )}
      {others.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <span className="text-slate-500">Or send to:</span>
          {others.map((o) => (
            <button key={o.office_id} type="button" disabled={busy} title={sentence(o.reason)} onClick={() => pick(o)}
              className="rounded-full border border-slate-300 bg-white px-2.5 py-1 text-slate-700 hover:border-brand-400 hover:bg-brand-50 disabled:opacity-50">
              {o.name}{o.is_final_office ? ' (direct)' : ''}
            </button>
          ))}
        </div>
      )}
      <button type="button" className="text-xs font-semibold text-brand-700 hover:underline" onClick={() => setSearching((s) => !s)}>
        {searching ? 'Hide office search' : 'Another office…'}
      </button>
      {searching && <OfficeSearch autoFocus placeholder="Search the office to send it to" onPick={(o) => pick({ ...o, source: 'manual' })} />}
    </div>
  )
}

// Search the postal directory by name, office code or postcode.
export function OfficeSearch({ onPick, placeholder = 'Search office name, code (PA-…) or postcode', autoFocus }) {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState([])
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    const text = q.trim()
    if (text.length < 2) return undefined
    const t = setTimeout(() => {
      setBusy(true)
      const param = /^\d{5}$/.test(text) ? `postcode=${text}` : `q=${encodeURIComponent(text)}`
      api(`/api/postal/offices?${param}&limit=12`).then((r) => setRows(r.rows)).catch(() => setRows([])).finally(() => setBusy(false))
    }, 300)
    return () => clearTimeout(t)
  }, [q])

  const shown = q.trim().length < 2 ? [] : rows
  return (
    <div className="space-y-2">
      <div className="relative">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"><Icon name="search" /></span>
        <input className={`${inputClass} pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder}
          aria-label="Search the postal directory" autoFocus={autoFocus} />
      </div>
      {busy && <p className="text-xs text-slate-500">Searching…</p>}
      {shown.length > 0 && (
        <ul className="max-h-64 divide-y divide-slate-100 overflow-y-auto rounded-md border border-line bg-white text-sm">
          {shown.map((o) => (
            <li key={o._id} className="flex items-center justify-between gap-2 px-3 py-2">
              <span className="min-w-0">
                <OfficeTag office={o} />
                <span className="block text-xs text-slate-500">{o.district || ''} · {(o.office_class || '').replaceAll('_', ' ')} · <DeliveryCapability value={o.delivery_capability} /></span>
              </span>
              <Button size="sm" tone="secondary" onClick={() => onPick(o)}>Select</Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function DeliveryCapability({ value }) {
  const map = { delivery: ['green', 'delivers'], non_delivery: ['amber', 'does not deliver'], conflict: ['red', 'sources disagree'], unknown: ['slate', 'delivery not stated'] }
  const [tone, label] = map[value] || ['slate', value || 'unknown']
  return <Badge tone={tone}>{label}</Badge>
}

// eslint-disable-next-line react-refresh/only-export-components
export const newEventId = () => (globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`).replaceAll('-', '')
