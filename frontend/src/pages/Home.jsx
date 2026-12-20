// PostAssist LK home: the first page of the system, before any sign-in. One card per PostAssist component;
// choosing a card opens that component's own sign-in page, and after signing in its own menu.
// Two sign-ins exist: the staff sign-in (registered mail, bearer token) and the KPI desk's own sign-in (session
// cookie). The page recognises both, so a signed-in person goes straight into the service.
// The pictures in src/assets/home are original illustrations; replace them with photos of the same name to change them.
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  ArrowRight, Building, CalendarDays, ChartColumnBig, ChevronDown, CircleCheck, Clock, KeyRound, Landmark, Lock, LogOut,
  Mail, MailCheck, Route, ScanText, ShieldCheck, SquareArrowOutUpRight, UserCog,
} from 'lucide-react'
import { can, roleLabel, useAuth } from '../auth.jsx'
import heroImage from '../assets/home/hero-postal.svg'
import mailImage from '../assets/home/card-registered-mail.svg'
import deliveryImage from '../assets/home/card-delivery.svg'
import deskImage from '../assets/home/card-kpi-desk.svg'
import cityImage from '../assets/home/card-city-extraction.svg'
import pageImage from '../assets/home/page-postal-light.svg'

const BASE = import.meta.env.VITE_API_URL || ''

async function deskSession() {
  // no bearer token: the shared /api/auth/me answers with the KPI desk's session (cookie), or 401
  const res = await fetch(`${BASE}/api/auth/me`, { credentials: 'include' })
  return res.ok ? res.json() : null
}

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Colombo' }).format(new Date()))
  return h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : 'Good Evening'
}

const today = () => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Colombo' }).format(new Date())

// The four PostAssist components. open(user, desk) -> { to, state, status, statusIcon } to open it (a sign-in page
// first when needed), or { reason } when it cannot be opened here. soon: the component has no screens here yet.
const staffSignIn = (to) => ({ to: '/login', state: { from: to }, status: 'Staff sign-in', statusIcon: KeyRound })

const COMPONENTS = [
  {
    n: 1, title: 'Smart Registered Mail Intake & Tracking', icon: MailCheck, image: mailImage,
    text: 'Register letters at the counter, generate labels and track each letter through the postal network until delivery.',
    open: (user) => (user
      ? { to: '/dashboard', status: user.role === 'counter_officer' ? 'Counter intake ready' : 'Tracking ready', statusIcon: CircleCheck }
      : staffSignIn('/dashboard')),
  },
  {
    n: 2, title: 'Postal Delivery Operations & Relief Assignment', icon: Route, image: deliveryImage, soon: true,
    text: 'Manage delivery areas, postman assignments, routes and delivery progress.',
    open: () => ({ reason: 'Under development' }),
  },
  {
    n: 3, title: 'Daily Accounts, Ledger Prediction & Postal KPI Desk', icon: ChartColumnBig, image: deskImage,
    text: 'Manage staff records, daily KPIs, attendance, payroll, entitlements and financial forecasts.',
    open: (user, desk) => (desk || !user || can(user, 'postmaster', 'counter_officer')
      ? { to: '/employee', status: desk ? 'KPI desk ready' : 'KPI desk sign-in', statusIcon: desk ? CircleCheck : Landmark }
      : { reason: 'For postmasters and counter staff' }),
  },
  {
    n: 4, title: 'Postal Address City Extraction', icon: ScanText, image: cityImage,
    text: 'Extract city information from envelope images and assist with accurate delivery office selection during registration.',
    open: (user) => (!user ? staffSignIn('/counter')
      : can(user, 'postmaster', 'counter_officer') ? { to: '/counter', status: 'Opens letter registration', statusIcon: SquareArrowOutUpRight }
        : { reason: 'Used at the counter' }),
  },
]

export default function Home() {
  const { user, loading, logout } = useAuth()
  const [desk, setDesk] = useState(undefined)   // undefined = checking, null = not signed in to the desk
  const [menu, setMenu] = useState(false)
  const location = useLocation()
  const navigate = useNavigate()
  const signOutRequested = Boolean(location.state?.signOut)   // "Sign out" in the staff menu brings you here

  useEffect(() => {
    if (!signOutRequested) return
    logout()
    navigate('/', { replace: true, state: null })
  }, [signOutRequested, logout, navigate])

  useEffect(() => {
    deskSession().then(setDesk).catch(() => setDesk(null))
  }, [])

  useEffect(() => {
    if (!menu) return undefined
    const onKey = (e) => { if (e.key === 'Escape') setMenu(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menu])

  if (loading || desk === undefined) {
    return (
      <div className="grid min-h-screen place-items-center bg-[#F3F6FB]">
        <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-brand-600 border-t-transparent" aria-label="Loading" />
      </div>
    )
  }
  const signedIn = Boolean(user || desk)
  const name = user?.full_name || desk?.username || ''
  const office = user ? (user.office_name || user.office_id) : null
  const cards = COMPONENTS.map((c) => ({ c, target: c.open(user, desk) }))
  const active = cards.filter((x) => x.target.to).length
  const signOut = async () => {
    if (desk) {
      await fetch(`${BASE}/api/auth/logout`, {
        method: 'POST', credentials: 'include', body: '{}',
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': desk.csrf_token || '' },
      }).catch(() => {})
    }
    if (user) logout()
    setDesk(null)
    setMenu(false)   // stay on the home page, now signed out
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#F3F6FB] text-ink">
      <a href="#components" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">Skip to the services</a>

      {/* Official strip */}
      <div className="bg-brand-950 text-[11px] font-semibold text-brand-100">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-0.5 px-4 py-1.5 lg:px-8">
          <span className="flex items-center gap-1.5"><Lock className="h-3.5 w-3.5" aria-hidden /> Official Use – Authorised Postal Staff Only</span>
          <span>Sri Lanka Post · PostAssist LK</span>
        </div>
      </div>

      {/* Header */}
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 lg:px-8">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-gradient-to-br from-brand-600 to-brand-900 text-white shadow-md"><Mail className="h-5 w-5" aria-hidden /></span>
          <span className="leading-tight">
            <span className="block text-lg font-bold text-brand-900">PostAssist LK</span>
            <span className="block text-xs text-slate-500">Intelligent Backbone for Local Postal Services</span>
          </span>
          {signedIn && <div className="relative ml-auto">
            <button type="button" onClick={() => setMenu((m) => !m)} aria-haspopup="menu" aria-expanded={menu}
              className="flex items-center gap-2.5 rounded-2xl border border-line bg-white py-1.5 pl-1.5 pr-3 text-left shadow-sm hover:bg-brand-50 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/30">
              <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-900 text-sm font-bold text-white">{name.slice(0, 1).toUpperCase()}</span>
              <span className="hidden text-xs leading-tight sm:block">
                <span className="block max-w-48 truncate text-sm font-semibold text-brand-900">{name.split(' (')[0]}</span>
                <span className="block text-slate-500">{user ? `${office} · ${roleLabel(user.role)}` : 'KPI desk'}</span>
              </span>
              <ChevronDown className="h-4 w-4 text-slate-500" aria-hidden />
            </button>
            {menu && <button type="button" aria-label="Close menu" tabIndex={-1} className="fixed inset-0 z-0 cursor-default" onClick={() => setMenu(false)} />}
            {menu && (
              <div role="menu" className="absolute right-0 z-10 mt-2 w-72 rounded-2xl border border-line bg-white p-3 text-sm shadow-xl">
                <SessionLine label="Staff sign-in" value={user ? `${user.username} · ${roleLabel(user.role)}` : null}
                  action={!user && <Link to="/login" className="font-semibold text-brand-700 hover:underline">Sign in</Link>} />
                <SessionLine label="KPI desk" value={desk ? `${desk.username} · ${desk.role}` : null} />
                <button role="menuitem" type="button" onClick={signOut}
                  className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl border border-brand-300 px-3 py-2 font-semibold text-brand-800 hover:bg-brand-50">
                  <LogOut className="h-4 w-4" aria-hidden /> Sign out
                </button>
              </div>
            )}
          </div>}
        </div>
      </header>

      <main className="flex flex-1 flex-col">
        {/* Welcome, over a blurred post office street */}
        <section className="relative isolate overflow-hidden bg-brand-950 text-white" aria-labelledby="welcome">
          <img src={heroImage} alt="" aria-hidden className="absolute inset-0 -z-20 h-full w-full scale-110 object-cover opacity-60 blur-[3px]" />
          <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-r from-brand-950/95 via-brand-900/80 to-brand-900/45" />
          <HeroOrbit />
          <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 lg:flex-row lg:items-end lg:justify-between lg:px-8 lg:py-12">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-brand-100 ring-1 ring-white/15 backdrop-blur">
                <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden /> ආයුබෝවන් · வணக்கம் · Welcome
              </span>
              <h1 id="welcome" className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">
                {signedIn ? `${greeting()}, ${name.split(' (')[0]}` : 'Welcome to PostAssist LK'}
              </h1>
              <p className="mt-2 text-sm font-medium text-brand-100 sm:text-base">
                {signedIn ? 'Your intelligent workspace for efficient postal operations.' : 'Digital services for Sri Lanka Post staff. Choose a service below and sign in to it.'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2.5">
              {office && <HeroPill icon={Building}>{office}</HeroPill>}
              <HeroPill icon={CalendarDays}>{today()}</HeroPill>
            </div>
          </div>
        </section>

        {/* The four components, over a light, softly blurred map of mail routes */}
        <div className="relative isolate flex-1">
        <img src={pageImage} alt="" aria-hidden className="absolute inset-0 -z-20 h-full w-full object-cover opacity-90 blur-[2px]" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-gradient-to-b from-[#F3F6FB]/70 via-[#F3F6FB]/30 to-[#F3F6FB]/60" />
        <section id="components" aria-labelledby="choose" className="mx-auto max-w-6xl px-4 py-8 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 id="choose" className="text-2xl font-bold text-brand-900">Choose a service</h2>
              <p className="text-sm text-slate-600">
                {signedIn ? 'Each PostAssist component opens with its own dedicated counter or administrative menu.' : 'You will be asked to sign in to the service you choose.'}
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-800 ring-1 ring-brand-100">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden /> {active} of {cards.length} modules {signedIn ? 'active' : 'available'}
            </span>
          </div>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            {cards.map(({ c, target }) => <ComponentCard key={c.n} c={c} target={target} />)}
          </div>
        </section>
        </div>
      </main>

      <footer className="border-t border-line bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-slate-500 lg:px-8">
          <span>PostAssist LK – Intelligent Backbone for Local Postal Services</span>
          <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-brand-600" aria-hidden /> Sign-ins and changes to records are logged for audit.</span>
        </div>
      </footer>
    </div>
  )
}

function HeroPill({ icon, children }) {
  const Icon = icon
  return (
    <span className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-3.5 py-2 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur">
      <Icon className="h-4 w-4 text-brand-200" aria-hidden />{children}
    </span>
  )
}

// Decorative orbit lines on the right of the welcome banner.
function HeroOrbit() {
  return (
    <svg aria-hidden viewBox="0 0 600 300" className="pointer-events-none absolute -right-24 top-0 -z-10 hidden h-full w-[640px] md:block" fill="none">
      <circle cx="330" cy="150" r="70" stroke="rgba(255,255,255,0.10)" />
      <circle cx="330" cy="150" r="130" stroke="rgba(255,255,255,0.08)" />
      <circle cx="330" cy="150" r="200" stroke="rgba(255,255,255,0.06)" strokeDasharray="4 8" />
      <path d="M0 250 C 160 150, 330 260, 600 120" stroke="rgba(141,189,234,0.25)" strokeDasharray="6 8" />
      <circle cx="330" cy="150" r="16" fill="rgba(22,119,210,0.35)" />
      <circle cx="330" cy="150" r="7" fill="#4e9be0" />
      <circle cx="200" cy="94" r="3" fill="rgba(255,255,255,0.5)" />
      <circle cx="460" cy="232" r="3" fill="rgba(255,255,255,0.4)" />
    </svg>
  )
}

function SessionLine({ label, value, action }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 py-2 last:border-0">
      <span>
        <span className="block text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</span>
        <span className="block text-sm text-brand-900">{value || 'Not signed in'}</span>
      </span>
      {action}
    </div>
  )
}

function ComponentCard({ c, target }) {
  const Icon = c.icon
  const enabled = Boolean(target.to)
  const StatusIcon = target.statusIcon
  const body = (
    <>
      {/* the service's picture, blurred behind a white veil so the text stays easy to read */}
      <img src={c.image} alt="" aria-hidden
        className={`absolute inset-0 -z-20 h-full w-full scale-110 object-cover ${enabled ? 'opacity-70 blur-[2px]' : 'opacity-60 blur-[6px] grayscale'}`} />
      <div aria-hidden className={`absolute inset-0 -z-10 ${enabled
        ? 'bg-gradient-to-br from-white/[0.97] via-white/[0.88] to-white/[0.45]'
        : 'bg-gradient-to-br from-slate-100/90 via-slate-100/80 to-slate-200/60 backdrop-blur-[2px]'}`} />

      <div className="flex items-start justify-between gap-3">
        <span className={`grid h-12 w-12 place-items-center rounded-xl bg-white shadow-sm ring-1 transition-colors ${enabled
          ? 'text-brand-700 ring-brand-100 group-hover:bg-brand-600 group-hover:text-white'
          : 'text-slate-500 ring-slate-200'}`}>
          <Icon className="h-6 w-6" aria-hidden />
        </span>
        <span className={`rounded-full px-3 py-1 font-mono text-[11px] font-semibold tracking-wider ring-1 ${enabled
          ? 'bg-brand-50/90 text-brand-800 ring-brand-100' : 'bg-white/80 text-slate-600 ring-slate-200'}`}>COMPONENT {c.n}</span>
      </div>
      <h3 className={`mt-5 text-lg font-bold leading-snug ${enabled ? 'text-brand-900' : 'text-slate-700'}`}>{c.title}</h3>
      <p className="mt-1.5 flex-1 text-sm leading-relaxed text-slate-600">{c.text}</p>
      <div className={`mt-5 flex items-center justify-between gap-3 border-t pt-4 ${enabled ? 'border-slate-200/80' : 'border-slate-300/70'}`}>
        {enabled ? (
          <>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
              {StatusIcon && <StatusIcon className="h-3.5 w-3.5 text-brand-600" aria-hidden />}{target.status}
            </span>
            <span className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-5 py-2 text-sm font-semibold text-white shadow-sm transition-colors group-hover:bg-brand-800">
              Open <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
              {c.soon ? <UserCog className="h-3.5 w-3.5" aria-hidden /> : <Lock className="h-3.5 w-3.5" aria-hidden />}{target.reason}
            </span>
            {c.soon && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/80 px-3 py-1 text-xs font-semibold text-slate-600 ring-1 ring-slate-200">
                <Clock className="h-3.5 w-3.5" aria-hidden /> Coming soon
              </span>
            )}
          </>
        )}
      </div>
    </>
  )
  const cls = 'group relative isolate flex h-full flex-col overflow-hidden rounded-2xl border p-6 transition'
  if (!enabled) {
    return <div className={`${cls} border-slate-200 bg-slate-100 shadow-sm`} aria-disabled="true">{body}</div>
  }
  return (
    <Link to={target.to} state={target.state} aria-label={`Open ${c.title}`}
      className={`${cls} border-white bg-white shadow-[0_10px_30px_-18px_rgba(11,31,58,0.45)] hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-[0_22px_40px_-20px_rgba(11,31,58,0.5)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-brand-500/30`}>
      {body}
    </Link>
  )
}
