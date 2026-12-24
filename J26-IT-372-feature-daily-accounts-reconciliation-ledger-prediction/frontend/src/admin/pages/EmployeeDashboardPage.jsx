import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowUpRight,
  Award,
  Bell,
  Briefcase,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Home,
  Mail,
  RefreshCw,
  Settings,
  ShieldCheck,
  TrendingUp,
  User,
  UserRound,
  Wallet,
  X,
} from 'lucide-react'
import { useAuth } from '../data/auth'
import { applyLeaveRequest, getEmployeeDashboard } from '../data/repository'

const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const leaveTypes = ['Annual Leave', 'Casual Leave', 'Medical Leave', 'Sick Leave', 'Duty Leave', 'Special Leave']

function isoDate(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

function formatDate(value, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!value) return 'Not recorded'
  const parsed = new Date(`${String(value).slice(0, 10)}T12:00:00`)
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleDateString(undefined, options)
}

function initials(name) {
  return String(name || 'Employee')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase()
}

function percent(value) {
  return value === null || value === undefined || !Number.isFinite(Number(value))
    ? 'Not evaluated'
    : `${Number(value).toFixed(0)}%`
}

function monthCells(year, month) {
  const offset = new Date(year, month - 1, 1).getDay()
  const count = new Date(year, month, 0).getDate()
  return [...Array(offset).fill(null), ...Array.from({ length: count }, (_, index) => index + 1)]
}

export default function EmployeeDashboardPage() {
  const { user } = useAuth()
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date()
    return new Date(now.getFullYear(), now.getMonth(), 1)
  })
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [leaveFormOpen, setLeaveFormOpen] = useState(false)
  const [leaveType, setLeaveType] = useState(leaveTypes[0])
  const [leaveFrom, setLeaveFrom] = useState('')
  const [leaveTo, setLeaveTo] = useState('')
  const [leaveReason, setLeaveReason] = useState('')
  const [leaveSaving, setLeaveSaving] = useState(false)
  const [leaveError, setLeaveError] = useState('')
  const [notice, setNotice] = useState('')

  const year = calendarMonth.getFullYear()
  const month = calendarMonth.getMonth() + 1

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    getEmployeeDashboard({ year, month })
      .then((data) => {
        if (!cancelled) setDashboard(data)
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Your dashboard could not be loaded.')
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
          setRefreshing(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [year, month, refreshKey])

  const employee = dashboard?.employee
  const performance = dashboard?.performance
  const currentKpi = performance?.current
  const attendance = dashboard?.attendance
  const leave = dashboard?.leave
  const tasks = dashboard?.tasks || []
  const reminders = dashboard?.reminders || []
  const score = currentKpi?.kpi_score
  const scoreNumber = score === null || score === undefined ? null : Number(score)
  
  const attendanceDates = useMemo(
    () => new Set(dashboard?.calendar?.attendance_dates || []),
    [dashboard?.calendar?.attendance_dates],
  )
  
  const calendarDays = useMemo(() => monthCells(year, month), [year, month])
  const todayKey = isoDate(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate())
  const attendanceToday = attendance?.today
  const todayStatus = attendanceToday?.attendance_status || attendanceToday?.check_in_type || (attendanceToday ? 'Present' : 'Not recorded')

  function changeMonth(amount) {
    setCalendarMonth((current) => new Date(current.getFullYear(), current.getMonth() + amount, 1))
  }

  function refreshDashboard() {
    setRefreshing(true)
    setRefreshKey((key) => key + 1)
  }

  async function submitLeave(event) {
    event.preventDefault()
    setLeaveError('')
    setNotice('')
    if (!employee?.employee_id) {
      setLeaveError('No linked employee profile is available for this account.')
      return
    }
    if (!leaveFrom || !leaveTo || leaveTo < leaveFrom) {
      setLeaveError('Choose a valid leave date range.')
      return
    }
    setLeaveSaving(true)
    try {
      await applyLeaveRequest({
        employee_id: employee.employee_id,
        leave_type: leaveType,
        from_date: leaveFrom,
        to_date: leaveTo,
        reason: leaveReason.trim(),
      })
      setNotice('Leave request submitted for postmaster review.')
      setLeaveFormOpen(false)
      setLeaveReason('')
      setLeaveFrom('')
      setLeaveTo('')
      setRefreshKey((key) => key + 1)
    } catch (err) {
      setLeaveError(err.message || 'The leave request could not be submitted.')
    } finally {
      setLeaveSaving(false)
    }
  }

  if (loading && !dashboard) {
    return (
      <div className="grid min-h-screen place-items-center bg-gradient-to-br from-blue-50 via-white to-sky-50">
        <div className="flex flex-col items-center gap-4">
          <RefreshCw className="size-8 animate-spin text-blue-600" />
          <p className="text-sm font-medium text-slate-600">Loading your dashboard…</p>
        </div>
      </div>
    )
  }

  if (error && !dashboard) {
    return (
      <div className="grid min-h-screen place-items-center bg-gradient-to-br from-blue-50 via-white to-sky-50 p-4">
        <div className="w-full max-w-md rounded-2xl border border-rose-200 bg-white p-6 shadow-lg">
          <p className="text-lg font-bold text-rose-800">Dashboard Unavailable</p>
          <p className="mt-2 text-sm leading-6 text-slate-600">{error}</p>
          <button
            type="button"
            onClick={refreshDashboard}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-700"
          >
            <RefreshCw className="size-4" /> Try Again
          </button>
        </div>
      </div>
    )
  }

  const monthLabel = calendarMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
  const fullName = employee?.employee_name || user?.full_name || user?.username || 'Employee'
  const allowance = leave?.annual_allowance_days
  const leaveUsed = leave?.used_days
  const leaveRemaining = leave?.remaining_days
  const leaveUsage = allowance > 0 && leaveUsed !== null ? Math.max(0, Math.min(100, (leaveUsed / allowance) * 100)) : null

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-sky-50">
      {/* Top Navigation */}
      <nav className="border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center justify-between">
            <div className="flex items-center gap-8">
              <h1 className="text-xl font-bold text-slate-900">My Dashboard</h1>
              <div className="hidden items-center gap-1 md:flex">
                <a href="#overview" className="rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-sm">Dashboard</a>
                <Link to="/settings" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Profile</Link>
                <a href="#tasks" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Tasks</a>
                <a href="#attendance" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Attendance</a></div>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={refreshDashboard} disabled={refreshing} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100" title="Refresh Dashboard">
                <RefreshCw className={`size-5 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
              <button className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" title="Notifications">
                <Bell className="size-5" />
                {reminders.length > 0 && <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-red-500" />}
              </button>
              <Link to="/settings" className="flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 hover:bg-blue-700 transition-colors">
                {employee?.profile_image || employee?.photo_url ? (
                  <img 
                    src={employee.profile_image || employee.photo_url} 
                    alt={fullName}
                    className="size-7 rounded-full object-cover ring-2 ring-white/20"
                    onError={(e) => {
                      e.target.style.display = 'none'
                      e.target.nextSibling.style.display = 'grid'
                    }}
                  />
                ) : null}
                <div 
                  className="size-7 rounded-full bg-white/20 grid place-items-center text-xs font-bold text-white"
                  style={{ display: employee?.profile_image || employee?.photo_url ? 'none' : 'grid' }}
                >
                  {initials(fullName)}
                </div>
                <span className="hidden text-sm font-semibold text-white sm:block">{fullName.split(' ')[0]}</span>
              </Link>
            </div>
          </div>
        </div>
      </nav>

      {notice && (
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="size-5 flex-shrink-0" />
            <span>{notice}</span>
          </div>
        </div>
      )}

      {/* Main Content */}
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Greeting Header */}
        <div className="mb-6">
          <h2 className="text-2xl font-bold text-slate-900">Hello, {fullName.split(' ')[0]} 👋</h2>
          <p className="mt-1 text-sm text-slate-600">Here's what's happening with your work today</p>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Left Column - Profile and Leave */}
          <div className="space-y-6">
            {/* Profile Card */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide">My Profile</h3>
                <button className="text-blue-600 hover:text-blue-700">
                  <svg className="size-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 5v.01M12 12v.01M12 19v.01M12 6a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2zm0 7a1 1 0 110-2 1 1 0 010 2z" />
                  </svg>
                </button>
              </div>
              <div className="flex items-center gap-4">
                {employee?.profile_image || employee?.photo_url ? (
                  <img 
                    src={employee.profile_image || employee.photo_url} 
                    alt={fullName}
                    className="size-16 flex-shrink-0 rounded-full object-cover shadow-lg ring-2 ring-blue-100"
                    onError={(e) => {
                      e.target.style.display = 'none'
                      e.target.nextSibling.style.display = 'flex'
                    }}
                  />
                ) : null}
                <div 
                  className="size-16 flex-shrink-0 rounded-full bg-gradient-to-br from-blue-500 to-sky-400 flex items-center justify-center text-xl font-bold text-white shadow-lg"
                  style={{ display: employee?.profile_image || employee?.photo_url ? 'none' : 'flex' }}
                >
                  {initials(fullName)}
                </div>
                <div className="min-w-0 flex-1">
                  <h4 className="truncate text-lg font-bold text-slate-900">{fullName}</h4>
                  <p className="text-sm text-slate-500">{employee?.designation || 'Counter Clerk'}</p>
                  <p className="mt-1 text-xs font-semibold text-blue-600">{employee?.employee_id || 'EMP5102'}</p>
                </div>
              </div>
              <div className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                <div>
                  <p className="text-xs text-slate-500">Post Office</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{employee?.post_office || 'Kaduwela'}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Department</p>
                  <p className="mt-1 text-sm font-semibold text-slate-900">{employee?.department || 'Postal Operations'}</p>
                </div>
              </div>
            </div>

            {/* Vacation Allowance */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide">Annual Leave</h3>
                <button onClick={() => setLeaveFormOpen(true)} className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 transition-colors shadow-sm">
                  + Request Leave
                </button>
              </div>
              <div className="rounded-xl bg-gradient-to-br from-blue-50 to-sky-50 p-4">
                <div className="flex items-center gap-4">
                  {/* Circular Progress */}
                  <div className="relative size-20 flex-shrink-0">
                    <svg className="size-20 -rotate-90 transform">
                      <circle cx="40" cy="40" r="36" stroke="#E0F2FE" strokeWidth="8" fill="none" />
                      <circle
                        cx="40"
                        cy="40"
                        r="36"
                        stroke="#3B82F6"
                        strokeWidth="8"
                        fill="none"
                        strokeDasharray={`${((leaveUsage || 0) / 100) * 226} 226`}
                        strokeLinecap="round"
                      />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                      <span className="text-lg font-bold text-slate-900">{leaveUsage ? `${leaveUsage.toFixed(0)}%` : '0%'}</span>
                      <span className="text-[9px] text-slate-500">Used</span>
                    </div>
                  </div>
                  <div className="flex-1 space-y-2">
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-600">Total</span>
                      <span className="font-bold text-slate-900">{allowance ?? 'Not set'} days</span>
                    </div>
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-600">Used</span>
                      <span className="font-semibold text-orange-600">{leaveUsed ?? 0} days</span>
                    </div>
                    <div className="flex justify-between items-center text-sm">
                      <span className="text-slate-600">Available</span>
                      <span className="font-bold text-emerald-600">{leaveRemaining ?? 0} days</span>
                    </div>
                  </div>
                </div>
              </div>
              <Link to="/entitlements/leave" className="mt-3 flex items-center justify-center gap-2 rounded-lg bg-slate-100 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200 transition-colors">
                View Leave History <ArrowUpRight className="size-4" />
              </Link>
            </div>

            {/* Calendar */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900">{monthLabel}</h3>
                <div className="flex items-center gap-1">
                  <button onClick={() => changeMonth(-1)} className="rounded p-1 hover:bg-slate-100">
                    <ChevronLeft className="size-4" />
                  </button>
                  <button onClick={() => changeMonth(1)} className="rounded p-1 hover:bg-slate-100">
                    <ChevronRight className="size-4" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center text-xs">
                {weekDays.map((day) => (
                  <div key={day} className="py-2 font-semibold text-slate-500">{day}</div>
                ))}
                {calendarDays.map((day, index) => {
                  if (day === null) return <div key={`blank-${index}`} />
                  const key = isoDate(year, month, day)
                  const isToday = key === todayKey
                  const hasAttendance = attendanceDates.has(key)
                  return (
                    <div
                      key={key}
                      className={`aspect-square flex items-center justify-center rounded-lg text-sm font-medium ${
                        isToday
                          ? 'bg-blue-600 text-white font-bold'
                          : hasAttendance
                          ? 'bg-sky-100 text-sky-800'
                          : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {day}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>

          {/* Middle Column - Performance and Tasks */}
          <div className="space-y-6 lg:col-span-2">
            {/* Performance Card */}
            <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-blue-50 p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide">My Performance</h3>
                <Link to="/kpi-dashboard" className="rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-blue-700 transition-colors shadow-sm flex items-center gap-1">
                  View Details <ArrowUpRight className="size-3.5" />
                </Link>
              </div>
              <div className="flex items-center gap-6">
                {/* Circular KPI */}
                <div className="relative size-32 flex-shrink-0">
                  <svg className="size-32 -rotate-90 transform">
                    <circle cx="64" cy="64" r="56" stroke="#E0F2FE" strokeWidth="12" fill="none" />
                    <circle
                      cx="64"
                      cy="64"
                      r="56"
                      stroke={scoreNumber >= 80 ? '#10B981' : scoreNumber >= 60 ? '#3B82F6' : scoreNumber >= 40 ? '#F59E0B' : '#EF4444'}
                      strokeWidth="12"
                      fill="none"
                      strokeDasharray={`${((scoreNumber || 0) / 100) * 352} 352`}
                      strokeLinecap="round"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-3xl font-bold text-slate-900">{scoreNumber ? scoreNumber.toFixed(0) : '0'}</span>
                    <span className="text-xs font-semibold text-slate-500 uppercase">
                      {scoreNumber >= 80 ? 'Excellent' : scoreNumber >= 60 ? 'Good' : scoreNumber >= 40 ? 'Fair' : 'Needs Work'}
                    </span>
                  </div>
                </div>
                <div className="flex-1 space-y-3">
                  <div>
                    <p className="text-xs text-slate-500 uppercase tracking-wide">Monthly KPI</p>
                    <p className="mt-1 text-2xl font-bold text-slate-900">{scoreNumber ? scoreNumber.toFixed(0) : 0}%</p>
                  </div>
                  <div className="rounded-lg bg-white/80 p-3">
                    <p className="text-xs text-slate-500">Previous Month</p>
                    <p className="mt-1 text-sm font-bold text-slate-700">{percent(performance?.previous_month)}</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Attendance & Departure Card */}
            <div id="attendance" className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-800 via-slate-700 to-slate-900 p-6 shadow-lg text-white">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-300 uppercase tracking-wide">Attendance & Departure</h3>
                <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold">{formatDate(todayKey, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="rounded-xl bg-white/5 p-4">
                  <div className="flex items-center gap-2 text-slate-400 text-xs uppercase tracking-wide mb-2">
                    <Clock className="size-4" />
                    Checked In
                  </div>
                  <p className="text-2xl font-bold">{attendanceToday?.check_in_time || '—'}</p>
                  <p className="mt-1 text-xs text-emerald-400">{todayStatus}</p>
                </div>
                <div className="rounded-xl bg-white/5 p-4">
                  <div className="flex items-center gap-2 text-slate-400 text-xs uppercase tracking-wide mb-2">
                    <Clock className="size-4" />
                    Checked Out
                  </div>
                  <p className="text-2xl font-bold">{attendanceToday?.check_out_time || '—'}</p>
                  <p className="mt-1 text-xs text-slate-400">{attendanceToday?.working_duration || 'Not recorded'}</p>
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4">
                <div>
                  <p className="text-xs text-slate-400">Monthly Attendance</p>
                  <p className="mt-1 text-xl font-bold">{percent(attendance?.monthly_percentage)}</p>
                </div>
                <Link to="/attendance-qr/token" className="rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-slate-800 hover:bg-blue-50 flex items-center gap-2">
                  Check In / Out <ArrowUpRight className="size-4" />
                </Link>
              </div>
            </div>

            {/* Tasks Card */}
            <div id="tasks" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide">My Tasks</h3>
                <Link to="/work-allocation" className="text-xs font-semibold text-blue-600 hover:text-blue-700 flex items-center gap-1">
                  View All <ArrowUpRight className="size-3.5" />
                </Link>
              </div>
              <div className="grid grid-cols-3 gap-3 mb-5">
                <div className="rounded-xl bg-gradient-to-br from-blue-50 to-sky-50 p-4 text-center">
                  <p className="text-xs font-medium text-slate-600">Assigned</p>
                  <p className="mt-2 text-3xl font-bold text-blue-600">{currentKpi?.assigned_tasks ?? 0}</p>
                </div>
                <div className="rounded-xl bg-gradient-to-br from-emerald-50 to-teal-50 p-4 text-center">
                  <p className="text-xs font-medium text-slate-600">Completed</p>
                  <p className="mt-2 text-3xl font-bold text-emerald-600">{currentKpi?.completed_tasks ?? 0}</p>
                </div>
                <div className="rounded-xl bg-gradient-to-br from-amber-50 to-orange-50 p-4 text-center">
                  <p className="text-xs font-medium text-slate-600">Pending</p>
                  <p className="mt-2 text-3xl font-bold text-amber-600">{currentKpi?.pending_tasks ?? 0}</p>
                </div>
              </div>
              {tasks.length > 0 ? (
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {tasks.slice(0, 5).map((task) => (
                    <div key={task.id} className="group rounded-xl border border-slate-200 bg-slate-50 p-3 hover:border-blue-300 hover:bg-blue-50 transition-all cursor-pointer">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-900 truncate">{task.title}</p>
                          <div className="mt-1 flex items-center gap-3 text-xs text-slate-500">
                            <span className="flex items-center gap-1">
                              <CalendarDays className="size-3" />
                              {formatDate(task.assignment_date, { day: 'numeric', month: 'short' })}
                            </span>
                            {task.deadline && (
                              <span className="flex items-center gap-1">
                                <Clock className="size-3" />
                                {task.deadline}
                              </span>
                            )}
                          </div>
                        </div>
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${
                          task.completed ? 'bg-emerald-100 text-emerald-700' : 
                          task.overdue ? 'bg-red-100 text-red-700' : 
                          'bg-blue-100 text-blue-700'
                        }`}>
                          {task.completed ? '✓ Done' : task.overdue ? '⚠ Overdue' : '⏳ Active'}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl bg-slate-50 p-8 text-center">
                  <Briefcase className="size-8 mx-auto text-slate-300" />
                  <p className="mt-2 text-sm font-medium text-slate-600">No tasks assigned</p>
                  <p className="mt-1 text-xs text-slate-500">You're all caught up!</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Leave Request Modal */}
      {leaveFormOpen && (
        <div className="fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-slate-950/50 p-4" onClick={(e) => {
          if (e.target === e.currentTarget && !leaveSaving) setLeaveFormOpen(false)
        }}>
          <form onSubmit={submitLeave} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-xl font-bold text-slate-900">New Leave Request</h2>
                <p className="mt-1 text-sm text-slate-500">Your request will be sent to the postmaster for review</p>
              </div>
              <button type="button" onClick={() => setLeaveFormOpen(false)} disabled={leaveSaving} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100">
                <X className="size-5" />
              </button>
            </div>
            {leaveError && <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{leaveError}</p>}
            <div className="mt-6 space-y-4">
              <div>
                <label className="block text-sm font-semibold text-slate-700">Leave Type</label>
                <select value={leaveType} onChange={(e) => setLeaveType(e.target.value)} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-100">
                  {leaveTypes.map((type) => <option key={type}>{type}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700">From</label>
                  <input type="date" value={leaveFrom} onChange={(e) => setLeaveFrom(e.target.value)} required className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-100" />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700">To</label>
                  <input type="date" value={leaveTo} onChange={(e) => setLeaveTo(e.target.value)} min={leaveFrom} required className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-100" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-semibold text-slate-700">Reason (Optional)</label>
                <textarea value={leaveReason} onChange={(e) => setLeaveReason(e.target.value)} rows={3} className="mt-1.5 w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm focus:border-blue-500 focus:ring-2 focus:ring-blue-100" placeholder="Add any details..." />
              </div>
            </div>
            <div className="mt-6 flex gap-3">
              <button type="button" onClick={() => setLeaveFormOpen(false)} disabled={leaveSaving} className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                Cancel
              </button>
              <button type="submit" disabled={leaveSaving} className="flex-1 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-60">
                {leaveSaving ? 'Submitting...' : 'Submit Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
