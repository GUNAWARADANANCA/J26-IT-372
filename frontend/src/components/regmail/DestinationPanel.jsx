// Destination delivery office and next office for a draft, in two short steps.
// 1. The resolver proposes an office from the address; the officer confirms it (a reason is needed unless
//    the postcode and town clearly agree). 2. The officer chooses where the letter goes next: usually straight
//    to the delivery office (one click). Each office only decides the next step.
import { useState } from 'react'
import { api } from '../../api.js'
import { Badge, Button, ErrorBox, Field, inputClass } from './ui.jsx'
import Icon from './icons.jsx'
import { DeliveryCapability, IssueList, NextOfficePicker, OfficeSearch, OfficeTag, ResolutionBadge, resolutionHelp } from './postal.jsx'

const OFFICE_REASONS = [
  'Town name on the letter matches this office',
  'Recipient confirmed the delivery office',
  'Checked in the postal directory',
]

function StepTitle({ n, done, children }) {
  return (
    <p className="flex items-center gap-2 text-sm font-semibold text-slate-800">
      <span className={`grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold ${done ? 'bg-emerald-600 text-white' : 'bg-brand-600 text-white'}`}>
        {done ? <Icon name="tick" className="h-3.5 w-3.5" /> : n}
      </span>
      {children}
    </p>
  )
}

export default function DestinationPanel({ draft, flush, onConfirmed, onNextOffice, disabled }) {
  // A confirmed office shows as confirmed; the resolver's candidates come back only with "Check again".
  const [resolution, setResolution] = useState(draft.destination_office_id ? null : draft.destination_resolution || null)
  const [chosen, setChosen] = useState(null)
  const [reason, setReason] = useState('')
  const [changingNext, setChangingNext] = useState(false)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState(null)
  const [searching, setSearching] = useState(false)
  const conf = draft.destination_confirmation
  const confirmedId = draft.destination_office_id

  const run = async (label, fn) => {
    setBusy(label); setError(null)
    try { return await fn() } catch (e) { setError(e) } finally { setBusy('') }
  }

  const resolve = () => run('resolve', async () => {
    await flush()
    const r = await api(`/api/intake/drafts/${draft._id}/resolve-destination`, { method: 'POST' })
    setResolution(r)
    setChosen(r.status === 'RESOLVED' ? r.suggested : r.candidates?.length === 1 ? r.candidates[0] : null)
    setReason('')
  })

  const confirm = (office, why = reason) => run('confirm', async () => {
    const res = await api(`/api/intake/drafts/${draft._id}/destination`, { method: 'POST', body: { office_id: office.office_id || office._id, reason: why } })
    setReason('')
    setChosen(null)
    setResolution(null)
    onConfirmed(res)
  })

  const chooseNext = (office, source) => run('next', async () => {
    await api(`/api/intake/drafts/${draft._id}/next-office`, { method: 'POST', body: { office_id: office.office_id, source } })
    setChangingNext(false)
    await onNextOffice?.()
  })

  const pick = (o) => { setChosen({ office_id: o._id || o.office_id, name: o.name, office_code: o.office_code, postcode: o.postcode, delivery_capability: o.delivery_capability }); setSearching(false) }
  const isQuick = (c) => resolution?.status === 'RESOLVED' && c && resolution.suggested?.office_id === c.office_id && c.delivery_capability !== 'non_delivery'
  const needsReason = chosen && !isQuick(chosen)
  const noPostcode = resolution?.issues?.some((i) => i.code === 'POSTCODE_MISSING')
  const reasons = noPostcode ? ['No postcode on the letter – town name matches this office', ...OFFICE_REASONS.slice(1)] : OFFICE_REASONS
  const stale = confirmedId && !draft.destination_resolution && !resolution

  return (
    <div className="space-y-4 rounded-md border border-line p-4">
      {/* Step 1: delivery office */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <StepTitle n={1} done={!!confirmedId}>Delivery office</StepTitle>
          <Button size="sm" tone={confirmedId ? 'secondary' : 'primary'} icon="search" busy={busy === 'resolve'} disabled={disabled} onClick={resolve}>
            {confirmedId ? 'Check again' : 'Find delivery office'}
          </Button>
        </div>
        {confirmedId && !resolution && (
          <div className="flex flex-wrap items-center gap-2 rounded-md bg-emerald-50 px-3 py-2 text-sm ring-1 ring-emerald-200">
            <Icon name="check" className="h-4 w-4 text-emerald-700" />
            <OfficeTag office={conf?.office || { office_id: confirmedId, name: confirmedId }} />
            {conf?.reason && conf.method !== 'resolver' && <span className="w-full text-xs text-slate-600">Reason: {conf.reason}</span>}
          </div>
        )}
        {!confirmedId && !resolution && <p className="text-sm text-slate-600">Press “Find delivery office” after the recipient’s address is filled in.</p>}
        {draft.suggestions?.external_city && (
          <p className="text-xs text-slate-600" title="Sent through the integration contract; it is only a suggestion">
            <Badge tone="purple">Component 4</Badge> read the city as <b>{draft.suggestions.external_city.city}</b>
            {draft.suggestions.external_city.confidence != null && <> ({Math.round(draft.suggestions.external_city.confidence * 100)}% sure)</>} – a suggestion only; check the address.
          </p>
        )}
        {stale && <p className="text-xs text-amber-800">The recipient’s address changed after the delivery office was confirmed – press “Check again”.</p>}
        <ErrorBox error={error} />

        {resolution && (
          <div className="space-y-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2"><ResolutionBadge status={resolution.status} />
                <span className="text-sm text-slate-700">{resolutionHelp(resolution.status)}</span></div>
              {resolution.named_postal_office && resolution.named_differs_from_delivery && (
                <p className="text-xs text-slate-600">The town on the letter is <OfficeTag office={resolution.named_postal_office} muted />, but another office delivers there. <Badge tone="amber">different delivery office</Badge></p>
              )}
            </div>
            <IssueList issues={resolution.issues} />
            {resolution.candidates?.length > 0 && (
              <ul className="divide-y divide-slate-100 rounded-md border border-line text-sm">
                {resolution.candidates.map((c) => {
                  const selected = chosen?.office_id === c.office_id
                  return (
                    <li key={c.office_id} className={`flex items-center justify-between gap-3 px-3 py-2.5 ${selected ? 'bg-brand-50' : ''}`}>
                      <span className="min-w-0">
                        <OfficeTag office={c} />
                        <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-500"><DeliveryCapability value={c.delivery_capability} /> {(c.reasons || []).join('; ')}</span>
                      </span>
                      {isQuick(c)
                        ? <Button size="sm" icon="check" busy={busy === 'confirm'} disabled={disabled} onClick={() => confirm(c, '')}>Use this office</Button>
                        : <Button size="sm" tone={selected ? 'primary' : 'secondary'} disabled={disabled} onClick={() => setChosen(c)}>{selected ? 'Selected' : 'Select'}</Button>}
                    </li>
                  )
                })}
              </ul>
            )}
            <button type="button" className="text-xs font-semibold text-brand-700 hover:underline" onClick={() => setSearching((s) => !s)}>
              {searching ? 'Hide directory search' : 'Office not listed? Search the postal directory'}
            </button>
            {searching && <OfficeSearch onPick={pick} autoFocus />}
            {needsReason && (
              <div className="space-y-2 rounded-md bg-slate-50 p-3 ring-1 ring-slate-200">
                <p className="text-sm">Use <OfficeTag office={chosen} /> as the delivery office?</p>
                <Field label="Why is this the right office?" required>
                  <div className="mb-1.5 flex flex-wrap gap-1.5">
                    {reasons.map((r) => (
                      <button key={r} type="button" onClick={() => setReason(r)}
                        className={`rounded-full border px-2.5 py-1 text-xs ${reason === r ? 'border-brand-500 bg-brand-50 font-semibold text-brand-800' : 'border-slate-300 bg-white text-slate-700 hover:border-brand-300'}`}>
                        {r}
                      </button>
                    ))}
                  </div>
                  <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Or type the reason" />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button icon="check" busy={busy === 'confirm'} disabled={disabled || reason.trim().length < 5} onClick={() => confirm(chosen)}>Confirm delivery office</Button>
                  <Button tone="ghost" onClick={() => { setChosen(null); setReason('') }}>Cancel</Button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Step 2: next office */}
      {confirmedId && (
        <section className="space-y-2 border-t border-slate-100 pt-4">
          <StepTitle n={2} done={!!draft.next_office_id || confirmedId === draft.office_id}>Next office</StepTitle>
          {confirmedId === draft.office_id ? (
            <p className="text-sm text-slate-700">This office delivers the letter itself – no next office is needed.</p>
          ) : draft.next_office_choice && !changingNext ? (
            <div className="flex flex-wrap items-center gap-2 rounded-md bg-emerald-50 px-3 py-2 text-sm ring-1 ring-emerald-200">
              <Icon name="truck" className="h-4 w-4 text-emerald-700" />
              <span>Send to</span><OfficeTag office={draft.next_office_choice} />
              {draft.next_office_choice.direct && <Badge tone="green">direct to delivery office</Badge>}
              <button type="button" className="ml-auto text-xs font-semibold text-brand-700 hover:underline" disabled={disabled}
                onClick={() => setChangingNext(true)}>Change</button>
            </div>
          ) : (
            <NextOfficePicker fromId={draft.office_id} finalId={confirmedId} busy={busy === 'next'}
              onChoose={(o, source) => !disabled && chooseNext(o, source)} />
          )}
          <p className="text-xs text-slate-500">Each office only decides the next step. The next office chooses again when the letter arrives.</p>
        </section>
      )}
    </div>
  )
}
