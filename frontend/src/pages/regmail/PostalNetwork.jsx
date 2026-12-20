// Postal directory and routing network administration.
// Directory rows come from the Sri Lanka Post sources (see the import report). Transfer connections and
// routing rules are entered only with evidence; simulation data is kept apart from the operational network.
import { useCallback, useEffect, useState } from 'react'
import { api } from '../../api.js'
import { can, useAuth } from '../../auth.jsx'
import { Alert, Badge, Button, Card, DescriptionList, EmptyState, ErrorBox, Field, Loading, PageHeader, fmtTime, inputClass } from '../../components/regmail/ui.jsx'
import { DeliveryCapability, OfficeSearch, OfficeTag, RoutePlan } from '../../components/regmail/postal.jsx'

const TABS = [['overview', 'Overview'], ['offices', 'Offices'], ['localities', 'Locality mappings'], ['connections', 'Connections'], ['rules', 'Routing rules'], ['planner', 'Route planner']]

export default function PostalNetwork() {
  const [tab, setTab] = useState('overview')
  return (
    <div className="space-y-5">
      <PageHeader title="Postal network"
        subtitle="Sourced office directory, locality-to-delivery-office mappings, verified transfer connections and routing rules. PA- office codes are PostAssist internal codes, not Sri Lanka Post identifiers." />
      <div role="tablist" aria-label="Postal network sections" className="flex flex-wrap gap-1 border-b border-line">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`-mb-px rounded-t-md border-b-2 px-3 py-2 text-sm font-semibold ${tab === k ? 'border-brand-600 text-brand-800' : 'border-transparent text-slate-600 hover:text-brand-700'}`}>
            {label}
          </button>
        ))}
      </div>
      {tab === 'overview' && <Overview />}
      {tab === 'offices' && <Offices />}
      {tab === 'localities' && <Localities />}
      {tab === 'connections' && <Connections />}
      {tab === 'rules' && <Rules />}
      {tab === 'planner' && <Planner />}
    </div>
  )
}

function useLoad(path) {
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const load = useCallback(() => api(path).then(setData).catch(setError), [path])
  useEffect(() => { load() }, [load])
  return [data, error, load]
}

function Overview() {
  const [s, error] = useLoad('/api/postal/summary')
  if (!s) return error ? <ErrorBox error={error} /> : <Loading />
  const c = s.import || {}
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Directory import" description={`Dataset ${s.dataset_version}`}>
        <DescriptionList items={[
          ['Offices imported', c.offices_total],
          ['Offices in the database', s.offices_in_database],
          ['Delivery / non-delivery / unknown', c.by_delivery_capability && `${c.by_delivery_capability.delivery} / ${c.by_delivery_capability.non_delivery} / ${c.by_delivery_capability.unknown}`],
          ['Offices with a postcode', c.with_postcode],
          ['Temporarily closed', c.temporarily_closed],
          ['Conflicts between sources', c.conflicts && Object.entries(c.conflicts).map(([k, v]) => `${k.replaceAll('_', ' ')}: ${v}`).join(', ')],
        ]} />
        <p className="mt-3 text-xs text-slate-500">Completeness is not established: the sources list offices, not every locality or transfer link. See app/reference/postal/IMPORT_REPORT.md.</p>
      </Card>
      <Card title="Routing">
        <DescriptionList items={[
          ['Network used for new letters', <Badge tone={s.routing.network === 'simulation' ? 'purple' : 'green'}>{s.routing.network}</Badge>],
          ['Objective', s.routing.objectives[s.routing.objective]],
          ['Verified operational connections', s.connections.operational.verified_active],
          ['Simulation connections', s.connections.simulation.total],
          ['Routing rules', s.rules],
          ['Locality mappings', Object.entries(s.locality_mappings).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(', ')],
        ]} />
        {s.connections.operational.verified_active === 0 && (
          <div className="mt-3"><Alert tone="amber" title="No verified transfer connections yet">
            Letters between different offices get “route review required” until verified connections are entered with evidence.
            The Kaduwela → Central Mail Exchange → Hokandara links are simulation data only.
          </Alert></div>
        )}
      </Card>
      <Card title="Sources" className="lg:col-span-2">
        <ul className="space-y-2 text-sm">
          {Object.entries(s.sources).map(([id, src]) => (
            <li key={id}><b>{src.title}</b> – {src.publisher}, {src.edition}<br />
              <a className="link break-all text-xs" href={src.url} target="_blank" rel="noreferrer">{src.url}</a></li>
          ))}
        </ul>
      </Card>
    </div>
  )
}

function Offices() {
  const { user } = useAuth()
  const [office, setOffice] = useState(null)
  const [error, setError] = useState(null)
  const [edit, setEdit] = useState({})
  const open = (o) => api(`/api/postal/offices/${o._id || o.office_id}`).then(setOffice).catch(setError)
  const save = async () => {
    try {
      const body = Object.fromEntries(Object.entries(edit).filter(([, v]) => v !== ''))
      setOffice({ ...office, ...(await api(`/api/postal/offices/${office._id}`, { method: 'PATCH', body })) })
      setEdit({})
      open(office)
    } catch (e) { setError(e) }
  }
  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <Card title="Find an office" className="lg:col-span-2"><OfficeSearch onPick={open} autoFocus /></Card>
      <div className="space-y-5 lg:col-span-3">
        <ErrorBox error={error} />
        {!office ? <Card><EmptyState icon="building" title="Choose an office to see its record" /></Card> : (
          <Card title={<OfficeTag office={office} />} description={`${office._id} · ${(office.office_class || '').replaceAll('_', ' ')}`}>
            <DescriptionList items={[
              ['Names', [office.name, office.name_si, office.name_ta].filter(Boolean).join(' · ')],
              office.names_si_ta_source && ['Sinhala/Tamil source', office.names_si_ta_source],
              ['Delivery', <><DeliveryCapability value={office.delivery_capability} /><span className="block text-xs font-normal text-slate-500">{office.delivery_basis}</span></>],
              ['Status', office.operational_status],
              ['Postcode', office.postcode ? `${office.postcode} (${office.postcode_source || 'source'})` : 'not in the postcode book'],
              ['Controlling office', office.controlling_office ? <OfficeTag office={office.controlling_office} muted /> : '—'],
              ['Postal division / district', [office.mail_closing_division, office.district].filter(Boolean).join(' / ')],
              ['Verification', office.verification_status],
              ['Controls', office.controlled_offices?.length ? `${office.controlled_offices.length} sub office(s)` : '—'],
              ['Connections', `${office.connections_out?.length || 0} out · ${office.connections_in?.length || 0} in`],
              ['Usual dispatch office', office.default_dispatch_office ? <OfficeTag office={office.default_dispatch_office} muted /> : 'not set'],
            ]} />
            {(can(user, 'admin') || user.office_id === office._id) && <DispatchOffice office={office} onSaved={() => open(office)} />}
            {office.sources?.length > 0 && <p className="mt-3 text-xs text-slate-500">Sources: {office.sources.map((s) => `${s.source_id} p.${s.page}`).join('; ')}</p>}
            {can(user, 'admin') && (
              <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3">
                <Field label="Status"><select className={inputClass} value={edit.operational_status || ''} onChange={(e) => setEdit({ ...edit, operational_status: e.target.value })}>
                  <option value="">unchanged</option><option value="open">open</option><option value="temporarily_closed">temporarily closed</option><option value="closed">closed</option></select></Field>
                <Field label="Delivery"><select className={inputClass} value={edit.delivery_capability || ''} onChange={(e) => setEdit({ ...edit, delivery_capability: e.target.value })}>
                  <option value="">unchanged</option><option value="delivery">delivers</option><option value="non_delivery">non-delivery</option><option value="unknown">unknown</option></select></Field>
                <Field label="Evidence" className="min-w-56 flex-1" required><input className={inputClass} value={edit.evidence || ''} onChange={(e) => setEdit({ ...edit, evidence: e.target.value })} /></Field>
                <Button tone="secondary" disabled={(edit.evidence || '').length < 5 || !(edit.operational_status || edit.delivery_capability)} onClick={save}>Save</Button>
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  )
}

// Where this office normally sends outgoing mail (its sorting office). The next-office suggestion uses it for
// letters to other divisions until the office's own dispatch history says otherwise.
function DispatchOffice({ office, onSaved }) {
  const [pick, setPick] = useState(null)
  const [evidence, setEvidence] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const save = async (officeId) => {
    setBusy(true); setError(null)
    try {
      await api(`/api/postal/offices/${office._id}/dispatch-office`, { method: 'PUT', body: { office_id: officeId, evidence } })
      setPick(null); setEvidence(''); onSaved()
    } catch (e) { setError(e) } finally { setBusy(false) }
  }
  return (
    <div className="mt-4 space-y-2 border-t border-slate-100 pt-3">
      <p className="text-sm font-semibold text-slate-700">Usual dispatch office</p>
      <p className="text-xs text-slate-500">Where this office normally sends its outgoing registered mail, for example its sorting office. Staff still see “send direct” and can choose any office.</p>
      {pick ? <p className="text-sm"><OfficeTag office={pick} /> <button type="button" className="ml-2 text-xs text-brand-700 hover:underline" onClick={() => setPick(null)}>change</button></p>
        : <OfficeSearch placeholder="Search the dispatch office" onPick={(o) => setPick({ office_id: o._id, name: o.name, office_code: o.office_code })} />}
      <div className="flex flex-wrap items-end gap-2">
        <Field label="How do you know?" required className="min-w-56 flex-1"><input className={inputClass} value={evidence} onChange={(e) => setEvidence(e.target.value)} placeholder="e.g. daily bag goes to the CMX" /></Field>
        <Button tone="secondary" busy={busy} disabled={!pick || evidence.trim().length < 5} onClick={() => save(pick.office_id)}>Save</Button>
        {office.default_dispatch_office && <Button tone="ghost" busy={busy} disabled={evidence.trim().length < 5} onClick={() => save(null)}>Clear</Button>}
      </div>
      <ErrorBox error={error} />
    </div>
  )
}

const MAP_TONE = { verified: 'green', source_derived: 'green', inferred: 'amber', unresolved: 'red', rejected: 'slate' }

function Localities() {
  const { user } = useAuth()
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('unresolved')
  const [data, error, load] = useLoad(`/api/postal/localities?q=${encodeURIComponent(q)}&status=${status}&limit=50`)
  const [editing, setEditing] = useState(null)
  const [adding, setAdding] = useState(false)
  const supervisor = can(user, 'postmaster')
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Locality name" className="min-w-56 flex-1"><input className={inputClass} value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Vidyala Junction" /></Field>
          <Field label="Status"><select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">all</option><option value="unresolved">unresolved</option><option value="inferred">inferred (needs confirmation)</option><option value="verified">verified</option><option value="rejected">rejected</option></select></Field>
          {supervisor && <Button tone="secondary" icon="plus" onClick={() => setAdding(!adding)}>Add mapping</Button>}
        </div>
        <p className="mt-2 text-xs text-slate-500">A locality, junction or landmark is never treated as a post office. Only verified mappings are used without staff confirmation.</p>
      </Card>
      {adding && <MappingForm onDone={() => { setAdding(false); load() }} />}
      <ErrorBox error={error} />
      {!data ? <Loading /> : (
        <Card padded={false} title={`${data.total} mapping(s)`}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr><th>Locality</th><th>Kind</th><th>Named office</th><th>Delivery office</th><th>Status</th><th /></tr></thead>
              <tbody>
                {data.rows.map((m) => (
                  <tr key={m._id} className="border-t border-slate-100">
                    <td><b>{m.name_en}</b>{m.postcode && <span className="text-xs text-slate-500"> {m.postcode}</span>}<span className="block max-w-sm text-xs text-slate-500">{m.basis}</span></td>
                    <td className="text-xs">{m.kind?.replaceAll('_', ' ')}</td>
                    <td><OfficeTag office={m.named_office} muted /></td>
                    <td>{m.delivery_office ? <OfficeTag office={m.delivery_office} /> : <span className="text-xs text-red-700">not established</span>}</td>
                    <td><Badge tone={MAP_TONE[m.status]}>{m.status}</Badge></td>
                    <td>{supervisor && <Button size="sm" tone="ghost" onClick={() => setEditing(editing === m._id ? null : m._id)}>Edit</Button>}</td>
                  </tr>
                )).flatMap((row, i) => [row, editing === data.rows[i]._id && (
                  <tr key={`${data.rows[i]._id}-edit`}><td colSpan={6} className="bg-slate-50"><MappingEdit mapping={data.rows[i]} onDone={() => { setEditing(null); load() }} /></td></tr>
                )])}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}

function MappingEdit({ mapping, onDone }) {
  const [office, setOffice] = useState(mapping.delivery_office ? { office_id: mapping.delivery_office_id, ...mapping.delivery_office } : null)
  const [status, setStatus] = useState(mapping.status)
  const [evidence, setEvidence] = useState('')
  const [error, setError] = useState(null)
  const save = async () => {
    try {
      await api(`/api/postal/localities/${mapping._id}`, { method: 'PATCH', body: { delivery_office_id: office?.office_id || null, status, evidence } })
      onDone()
    } catch (e) { setError(e) }
  }
  return (
    <div className="space-y-2 py-2">
      <ErrorBox error={error} />
      {office ? <p className="text-sm">Delivery office: <OfficeTag office={office} /> <button type="button" className="text-xs text-brand-700 underline" onClick={() => setOffice(null)}>change</button></p>
        : <OfficeSearch placeholder="Choose the delivery office" onPick={(o) => setOffice({ office_id: o._id, name: o.name, office_code: o.office_code })} />}
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Status"><select className={inputClass} value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="verified">verified</option><option value="inferred">inferred</option><option value="unresolved">unresolved</option><option value="rejected">rejected</option></select></Field>
        <Field label="Evidence" className="min-w-64 flex-1" required hint="Who confirmed it and how (e.g. “Hokandara postmaster, phone, 2026-12-19”)">
          <input className={inputClass} value={evidence} onChange={(e) => setEvidence(e.target.value)} /></Field>
        <Button disabled={evidence.trim().length < 5 || (status === 'verified' && !office)} onClick={save}>Save</Button>
      </div>
    </div>
  )
}

function MappingForm({ onDone }) {
  const [f, setF] = useState({ name_en: '', name_si: '', name_ta: '', kind: 'locality', postcode: '', status: 'unresolved', evidence: '' })
  const [office, setOffice] = useState(null)
  const [error, setError] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const save = async () => {
    try { await api('/api/postal/localities', { method: 'POST', body: { ...f, delivery_office_id: office?.office_id || null } }); onDone() } catch (e) { setError(e) }
  }
  return (
    <Card title="New locality mapping">
      <ErrorBox error={error} />
      <div className="grid gap-2 sm:grid-cols-3">
        <Field label="Name (English)" required><input className={inputClass} value={f.name_en} onChange={set('name_en')} /></Field>
        <Field label="Name (Sinhala)" optional><input className={inputClass} value={f.name_si} onChange={set('name_si')} /></Field>
        <Field label="Name (Tamil)" optional><input className={inputClass} value={f.name_ta} onChange={set('name_ta')} /></Field>
        <Field label="Kind"><select className={inputClass} value={f.kind} onChange={set('kind')}>
          {['locality', 'junction', 'landmark', 'village', 'estate'].map((k) => <option key={k}>{k}</option>)}</select></Field>
        <Field label="Postcode" optional><input className={inputClass} value={f.postcode} onChange={set('postcode')} /></Field>
        <Field label="Status"><select className={inputClass} value={f.status} onChange={set('status')}>
          <option value="unresolved">unresolved</option><option value="inferred">inferred</option><option value="verified">verified</option></select></Field>
      </div>
      <div className="mt-2">{office ? <p className="text-sm">Delivery office: <OfficeTag office={office} /></p>
        : <OfficeSearch placeholder="Delivery office (leave empty if not established)" onPick={(o) => setOffice({ office_id: o._id, name: o.name, office_code: o.office_code })} />}</div>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <Field label="Evidence" className="min-w-64 flex-1" required><input className={inputClass} value={f.evidence} onChange={set('evidence')} /></Field>
        <Button disabled={f.name_en.length < 2 || f.evidence.length < 5 || (f.status === 'verified' && !office)} onClick={save}>Add</Button>
      </div>
    </Card>
  )
}

const VERIFY_TONE = { verified: 'green', unverified: 'amber', simulation: 'purple' }

function Connections() {
  const { user } = useAuth()
  const [dataset, setDataset] = useState('')
  const [rows, error, load] = useLoad(`/api/postal/connections?dataset=${dataset}`)
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState(null)
  const admin = can(user, 'admin')
  const patch = async (c, body) => {
    const evidence = window.prompt('Evidence for this change (who confirmed it, how)')
    if (!evidence || evidence.trim().length < 5) return
    try { await api(`/api/postal/connections/${c._id}`, { method: 'PATCH', body: { ...body, evidence } }); load() } catch (e) { setErr(e) }
  }
  return (
    <div className="space-y-4">
      <Card>
        <div className="flex flex-wrap items-end gap-2">
          <Field label="Dataset"><select className={inputClass} value={dataset} onChange={(e) => setDataset(e.target.value)}>
            <option value="">all</option><option value="operational">operational</option><option value="simulation">simulation</option></select></Field>
          {admin && <Button tone="secondary" icon="plus" onClick={() => setAdding(!adding)}>Add connection</Button>}
        </div>
        <p className="mt-2 text-xs text-slate-500">A connection is a permitted transfer of mail from one office to another. Controlling-office relationships and map distances are not connections. Only verified operational connections are used for real routing.</p>
      </Card>
      {adding && <ConnectionForm onDone={() => { setAdding(false); load() }} />}
      <ErrorBox error={error || err} />
      {!rows ? <Loading /> : rows.length === 0 ? <Card><EmptyState icon="truck" title="No connections in this dataset" /></Card> : (
        <Card padded={false}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr><th>From</th><th>To</th><th>Distance</th><th>Dataset</th><th>Status</th><th>Evidence</th><th /></tr></thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c._id} className={`border-t border-slate-100 ${c.active ? '' : 'opacity-60'}`}>
                    <td><OfficeTag office={c.from_office || { name: c.from_office_id }} muted /></td>
                    <td><OfficeTag office={c.to_office || { name: c.to_office_id }} muted /></td>
                    <td className="text-xs">{c.distance_km != null ? `${c.distance_km} km` : 'unknown'}</td>
                    <td><Badge tone={c.dataset === 'simulation' ? 'purple' : 'blue'}>{c.dataset}</Badge></td>
                    <td><Badge tone={VERIFY_TONE[c.verification_status] || 'slate'}>{c.verification_status}</Badge>{!c.active && <Badge>inactive</Badge>}</td>
                    <td className="max-w-xs text-xs text-slate-500">{c.evidence?.text}</td>
                    <td className="whitespace-nowrap">{admin && <>
                      <Button size="sm" tone="ghost" onClick={() => patch(c, { active: !c.active })}>{c.active ? 'Deactivate' : 'Activate'}</Button>
                      {c.dataset === 'operational' && c.verification_status !== 'verified' && <Button size="sm" tone="ghost" onClick={() => patch(c, { verification_status: 'verified' })}>Mark verified</Button>}
                    </>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}

function ConnectionForm({ onDone }) {
  const [from, setFrom] = useState(null)
  const [to, setTo] = useState(null)
  const [f, setF] = useState({ distance_km: '', distance_basis: '', travel_minutes: '', dataset: 'operational', verification_status: 'unverified', evidence: '', both: false })
  const [error, setError] = useState(null)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const save = async () => {
    const body = (a, b) => ({ from_office_id: a.office_id, to_office_id: b.office_id, dataset: f.dataset, verification_status: f.verification_status,
      distance_km: f.distance_km ? Number(f.distance_km) : null, distance_basis: f.distance_basis, travel_minutes: f.travel_minutes ? Number(f.travel_minutes) : null, evidence: f.evidence })
    try {
      await api('/api/postal/connections', { method: 'POST', body: body(from, to) })
      if (f.both) await api('/api/postal/connections', { method: 'POST', body: body(to, from) })
      onDone()
    } catch (e) { setError(e) }
  }
  const pick = (setter) => (o) => setter({ office_id: o._id, name: o.name, office_code: o.office_code })
  return (
    <Card title="New transfer connection">
      <ErrorBox error={error} />
      <div className="grid gap-3 md:grid-cols-2">
        <div><p className="mb-1 text-xs font-semibold text-slate-700">From office</p>{from ? <OfficeTag office={from} /> : <OfficeSearch onPick={pick(setFrom)} />}</div>
        <div><p className="mb-1 text-xs font-semibold text-slate-700">To office</p>{to ? <OfficeTag office={to} /> : <OfficeSearch onPick={pick(setTo)} />}</div>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <Field label="Verified distance (km)" optional><input type="number" min="0" className={inputClass} value={f.distance_km} onChange={set('distance_km')} /></Field>
        <Field label="How the distance was verified" optional><input className={inputClass} value={f.distance_basis} onChange={set('distance_basis')} /></Field>
        <Field label="Travel minutes" optional><input type="number" min="1" className={inputClass} value={f.travel_minutes} onChange={set('travel_minutes')} /></Field>
        <Field label="Dataset"><select className={inputClass} value={f.dataset} onChange={set('dataset')}><option value="operational">operational</option><option value="simulation">simulation (demo only)</option></select></Field>
        <Field label="Verification"><select className={inputClass} value={f.verification_status} onChange={set('verification_status')} disabled={f.dataset === 'simulation'}>
          <option value="unverified">unverified</option><option value="verified">verified</option></select></Field>
        <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" checked={f.both} onChange={set('both')} /> Also add the reverse direction</label>
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        <Field label="Evidence" className="min-w-64 flex-1" required hint="e.g. dispatch schedule sheet, postmaster confirmation"><input className={inputClass} value={f.evidence} onChange={set('evidence')} /></Field>
        <Button disabled={!from || !to || f.evidence.length < 5 || (f.distance_km && f.distance_basis.trim().length < 3)} onClick={save}>Add</Button>
      </div>
    </Card>
  )
}

function Rules() {
  const { user } = useAuth()
  const [rows, error, load] = useLoad('/api/postal/rules')
  const [f, setF] = useState({ type: 'mandatory_hub', dataset: 'operational', verification_status: 'unverified', evidence: '' })
  const [office, setOffice] = useState(null)
  const [err, setErr] = useState(null)
  const admin = can(user, 'admin')
  const field = { mandatory_hub: 'hub_office_id', office_closed: 'office_id', service_restriction: 'office_id' }[f.type]
  const save = async () => {
    try {
      await api('/api/postal/rules', { method: 'POST', body: { ...f, [field]: office.office_id, sequence: 1 } })
      setOffice(null); setF({ ...f, evidence: '' }); load()
    } catch (e) { setErr(e) }
  }
  const toggle = async (r) => {
    const evidence = window.prompt('Evidence for this change')
    if (!evidence || evidence.trim().length < 5) return
    try { await api(`/api/postal/rules/${r._id}`, { method: 'PATCH', body: { active: !r.active, evidence } }); load() } catch (e) { setErr(e) }
  }
  return (
    <div className="space-y-4">
      <ErrorBox error={error || err} />
      <Card title="Routing rules" description="Applied before the shortest-path search: required hubs, closed offices, service and direction restrictions.">
        {!rows ? <Loading /> : rows.length === 0 ? <EmptyState icon="shield" title="No routing rules">No rule forces mail through a hub; letters are not sent through Colombo unless a verified rule says so.</EmptyState> : (
          <ul className="divide-y divide-slate-100 text-sm">
            {rows.map((r) => (
              <li key={r._id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><b>{r.type.replaceAll('_', ' ')}</b> {r.hub_office_id || r.office_id || `${r.from_office_id} → ${r.to_office_id}`}
                  <Badge tone={VERIFY_TONE[r.verification_status] || 'slate'}>{r.verification_status}</Badge>{!r.active && <Badge>inactive</Badge>}
                  <span className="block text-xs text-slate-500">{r.evidence?.text} · {fmtTime(r.created_at)}</span></span>
                {admin && <Button size="sm" tone="ghost" onClick={() => toggle(r)}>{r.active ? 'Deactivate' : 'Activate'}</Button>}
              </li>
            ))}
          </ul>
        )}
      </Card>
      {admin && (
        <Card title="New rule">
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Type"><select className={inputClass} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              <option value="mandatory_hub">mandatory hub (all mail)</option><option value="office_closed">office closed</option><option value="service_restriction">no registered mail at office</option></select></Field>
            <Field label="Dataset"><select className={inputClass} value={f.dataset} onChange={(e) => setF({ ...f, dataset: e.target.value })}><option value="operational">operational</option><option value="simulation">simulation</option></select></Field>
            <Field label="Verification"><select className={inputClass} value={f.verification_status} onChange={(e) => setF({ ...f, verification_status: e.target.value })}><option value="unverified">unverified</option><option value="verified">verified</option></select></Field>
          </div>
          <div className="mt-2">{office ? <p className="text-sm">Office: <OfficeTag office={office} /></p> : <OfficeSearch onPick={(o) => setOffice({ office_id: o._id, name: o.name, office_code: o.office_code })} />}</div>
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <Field label="Evidence" className="min-w-64 flex-1" required><input className={inputClass} value={f.evidence} onChange={(e) => setF({ ...f, evidence: e.target.value })} /></Field>
            <Button disabled={!office || f.evidence.length < 5} onClick={save}>Add rule</Button>
          </div>
          <p className="mt-2 text-xs text-slate-500">Rules limited to some origins or destinations can be added through the API (origin / destination selectors).</p>
        </Card>
      )}
    </div>
  )
}

function Planner() {
  const [from, setFrom] = useState(null)
  const [to, setTo] = useState(null)
  const [objective, setObjective] = useState('')
  const [network, setNetwork] = useState('')
  const [route, setRoute] = useState(null)
  const [error, setError] = useState(null)
  const plan = async () => {
    setError(null)
    try { setRoute(await api('/api/postal/route', { method: 'POST', body: { origin_office_id: from.office_id, destination_office_id: to.office_id, objective: objective || null, network: network || null } })) } catch (e) { setError(e) }
  }
  const pick = (setter) => (o) => { setter({ office_id: o._id, name: o.name, office_code: o.office_code }); setRoute(null) }
  return (
    <Card title="Plan a route" description="Read-only: nothing is saved. Uses the same rules and data as registration.">
      <div className="grid gap-3 md:grid-cols-2">
        <div><p className="mb-1 text-xs font-semibold text-slate-700">Origin</p>{from ? <p><OfficeTag office={from} /> <button type="button" className="text-xs text-brand-700 underline" onClick={() => setFrom(null)}>change</button></p> : <OfficeSearch onPick={pick(setFrom)} />}</div>
        <div><p className="mb-1 text-xs font-semibold text-slate-700">Final delivery office</p>{to ? <p><OfficeTag office={to} /> <button type="button" className="text-xs text-brand-700 underline" onClick={() => setTo(null)}>change</button></p> : <OfficeSearch onPick={pick(setTo)} />}</div>
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <Field label="Objective"><select className={inputClass} value={objective} onChange={(e) => setObjective(e.target.value)}>
          <option value="">configured default</option><option value="shortest_distance">shortest verified distance</option><option value="fewest_transfers">fewest verified transfers</option></select></Field>
        <Field label="Network"><select className={inputClass} value={network} onChange={(e) => setNetwork(e.target.value)}>
          <option value="">configured default</option><option value="operational">operational (verified only)</option><option value="simulation">simulation (demo data)</option></select></Field>
        <Button icon="truck" disabled={!from || !to} onClick={plan}>Plan route</Button>
      </div>
      <div className="mt-3"><ErrorBox error={error} />{route && <RoutePlan route={route} />}</div>
    </Card>
  )
}
