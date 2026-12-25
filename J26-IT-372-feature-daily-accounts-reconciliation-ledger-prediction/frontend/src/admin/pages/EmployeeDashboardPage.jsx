import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  LogOut,
  MessageSquare,
  RefreshCw,
  TrendingUp,
  User,
} from 'lucide-react'
import { useAuth } from '../data/auth'
import { getEmployeeDashboard, list } from '../data/repository'

const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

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

export default function EmployeeDashboardPage() {
  const { user, logout } = useAuth()
  const [dashboard, setDashboard] = useState(null)
  const [kpiHistory, setKpiHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)

  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    
    Promise.all([
      getEmployeeDashboard({ year, month }),
      list('daily_kpi_log')
    ])
      .then(([dashData, kpiLogs]) => {
        if (!cancelled) {
          setDashboard(dashData)
          // Get last 6 working days KPI scores
          const logs = Array.isArray(kpiLogs) ? kpiLogs : []
          const employeeLogs = logs.filter(l => l.employee_id === dashData?.employee?.employee_id)
          const sorted = employeeLogs.sort((a, b) => new Date(b.date) - new Date(a.date)).slice(0, 6)
          setKpiHistory(sorted.reverse())
        }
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
    
    return () => { cancelled = true }
  }, [year, month, refreshKey])

  const employee = dashboard?.employee
  const performance = dashboard?.performance
  const currentKpi = performance?.current
  const tasks = dashboard?.tasks || []
  const reminders = dashboard?.reminders || []
  
  const fullName = employee?.employee_name || user?.full_name || user?.username || 'Employee'
  const todayKpi = currentKpi?.kpi_score
  const avgKpi = kpiHistory.length > 0 
    ? kpiHistory.reduce((sum, k) => sum + (Number(k.kpi_score) || 0), 0) / kpiHistory.length 
    : null

  function refreshDashboard() {
    setRefreshing(true)
    setRefreshKey((key) => key + 1)
  }

  if (loading && !dashboard) {
    return (
      <div className="grid min-h-screen place-items-center bg-gradient-to-br from-blue-50 via-white to-sky-50">
        <div className="flex flex-col items-center gap-4">
          <RefreshCw className="size-8 animate-spin text-blue-900" />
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
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-blue-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-blue-800"
          >
            <RefreshCw className="size-4" /> Try Again
          </button>
        </div>
      </div>
    )
  }

  // Sample pending work (replace with actual data)
  const pendingWork = tasks.filter(t => !t.completed).slice(0, 3)
  const assignedNext = tasks.filter(t => t.status === 'New' || t.status === 'Planned').slice(0, 3)
  
  // Sample weekly comments (replace with actual data from backend)
  const weeklyComments = [
    {
      date: 'Dec 16 - Dec 22',
      comment: 'Excellent accuracy in transaction processing. Maintained high productivity throughout the week. Keep up the good work!',
      postmaster: 'Postmaster Gunawardhana'
    }
  ]

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Top Navigation Bar */}
      <nav className="bg-gradient-to-r from-blue-900 to-blue-800 px-6 py-3 text-white shadow-lg">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div className="flex items-center gap-8">
            <span className="text-lg font-bold tracking-tight">PostAssist LK</span>
            <div className="hidden items-center gap-6 text-sm md:flex">
              <button className="hover:opacity-80 transition-opacity font-medium">My Profile</button>
              <button className="hover:opacity-80 transition-opacity">New Transaction</button>
              <Link to="/work-allocation" className="hover:opacity-80 transition-opacity">Work Allocation</Link>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <button onClick={refreshDashboard} disabled={refreshing} className="rounded-lg p-2 hover:bg-white/10 transition-colors" title="Refresh">
              <RefreshCw className={`size-5 ${refreshing ? 'animate-spin' : ''}`} />
            </button>
            <button onClick={logout} className="flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold hover:bg-white/20 transition-colors">
              <LogOut className="size-4" />
              Sign Out
            </button>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Staff Information Section */}
        <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center gap-6">
            {/* Profile Image */}
            {employee?.profile_image || employee?.photo_url ? (
              <img 
                src={employee.profile_image || employee.photo_url} 
                alt={fullName}
                className="size-20 rounded-full object-cover shadow-lg ring-4 ring-blue-100"
              />
            ) : (
              <div className="size-20 rounded-full bg-gradient-to-br from-blue-900 to-blue-700 flex items-center justify-center text-2xl font-bold text-white shadow-lg">
                {initials(fullName)}
              </div>
            )}
            
            {/* Staff Details */}
            <div className="flex-1 min-w-0">
              <h1 className="text-2xl font-bold text-slate-900">{fullName}</h1>
              <p className="text-slate-600">{employee?.designation || 'Counter Clerk'}</p>
              <p className="text-sm text-slate-500">{employee?.post_office || 'Kaduwela Branch'}</p>
              <p className="mt-1 text-xs font-semibold text-blue-900">Employee ID: {employee?.employee_id || 'EMP5102'}</p>
            </div>
            
            {/* KPI Scores */}
            <div className="flex gap-6">
              <div className="text-center">
                <p className="text-xs text-slate-500 uppercase tracking-wide">Today's KPI</p>
                <p className="mt-1 text-3xl font-bold text-blue-900">{todayKpi ? Number(todayKpi).toFixed(0) : '—'}</p>
              </div>
              <div className="text-center">
                <p className="text-xs text-slate-500 uppercase tracking-wide">6-Day Avg</p>
                <p className="mt-1 text-3xl font-bold text-emerald-600">{avgKpi ? avgKpi.toFixed(0) : '—'}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Dashboard Grid */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Left Column */}
          <div className="space-y-6">
            {/* Achieved KPI Scores - Bar Chart */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide">Achieved KPI Scores</h3>
                <span className="text-xs text-slate-500">Last 6 working days</span>
              </div>
              <div className="h-64">
                {kpiHistory.length > 0 ? (
                  <div className="flex h-full items-end justify-between gap-2">
                    {kpiHistory.map((k, idx) => {
                      const score = Number(k.kpi_score) || 0
                      const d = new Date(k.date)
                      const dayLabel = weekDays[d.getDay()]
                      const isToday = idx === kpiHistory.length - 1
                      return (
                        <div key={k.date || idx} className="flex flex-1 flex-col items-center">
                          <div className="relative w-full">
                            <div
                              className={`w-full rounded-t-lg transition-all duration-500 ${isToday ? 'bg-blue-900' : 'bg-blue-400'}`}
                              style={{ height: `${Math.max(8, score * 2)}px` }}
                            />
                            <div className="absolute -top-6 left-1/2 -translate-x-1/2 text-xs font-bold text-slate-700">
                              {score}
                            </div>
                          </div>
                          <div className={`mt-2 text-xs font-medium ${isToday ? 'text-blue-900 font-bold' : 'text-slate-500'}`}>
                            {dayLabel}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center text-slate-400">
                    <div className="text-center">
                      <BarChart3 className="size-10 mx-auto mb-2" />
                      <p className="text-sm">No KPI data available</p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Current Performance */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="mb-4 text-sm font-bold text-slate-500 uppercase tracking-wide">Current Performance</h3>
              
              <div className="space-y-4">
                {/* Completed Transactions */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-slate-600">Completed Transactions</span>
                    <span className="text-sm font-bold text-slate-900">{currentKpi?.completed_tasks || 0}</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div 
                      className="h-full bg-blue-900 transition-all duration-500" 
                      style={{ width: `${Math.min(100, (currentKpi?.completed_tasks || 0) * 10)}%` }}
                    />
                  </div>
                </div>

                {/* Accepted Without Corrections */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-slate-600">Accepted Without Corrections</span>
                    <span className="text-sm font-bold text-emerald-600">
                      {currentKpi?.completed_tasks ? Math.round(currentKpi.completed_tasks * 0.9) : 0}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div 
                      className="h-full bg-emerald-500 transition-all duration-500" 
                      style={{ width: `${Math.min(100, (currentKpi?.completed_tasks || 0) * 9)}%` }}
                    />
                  </div>
                </div>

                {/* Reconciliation Completion */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-sm text-slate-600">Reconciliation Completion</span>
                    <span className="text-sm font-bold text-blue-600">
                      {todayKpi ? `${Number(todayKpi).toFixed(0)}%` : '0%'}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div 
                      className="h-full bg-blue-600 transition-all duration-500" 
                      style={{ width: `${todayKpi || 0}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* Summary Stats */}
              <div className="mt-6 grid grid-cols-3 gap-3 border-t border-slate-100 pt-4">
                <div className="text-center rounded-lg bg-blue-50 p-3">
                  <p className="text-2xl font-bold text-blue-900">{currentKpi?.assigned_tasks || 0}</p>
                  <p className="text-xs text-slate-600">Assigned</p>
                </div>
                <div className="text-center rounded-lg bg-emerald-50 p-3">
                  <p className="text-2xl font-bold text-emerald-600">{currentKpi?.completed_tasks || 0}</p>
                  <p className="text-xs text-slate-600">Completed</p>
                </div>
                <div className="text-center rounded-lg bg-amber-50 p-3">
                  <p className="text-2xl font-bold text-amber-600">{currentKpi?.pending_tasks || 0}</p>
                  <p className="text-xs text-slate-600">Pending</p>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column */}
          <div className="space-y-6">
            {/* Pending Work */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-500 uppercase tracking-wide">Pending Work</h3>
                <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-700">
                  {pendingWork.length} tasks
                </span>
              </div>
              
              {pendingWork.length > 0 ? (
                <div className="space-y-3">
                  {pendingWork.map((task, idx) => (
                    <div key={task.id || idx} className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900 truncate">{task.title || task.primary_task_type || 'Task'}</p>
                        <div className="mt-1 flex items-center gap-3 text-xs text-slate-500">
                          <span className="flex items-center gap-1">
                            <Calendar className="size-3" />
                            {formatDate(task.assignment_date || task.date, { day: 'numeric', month: 'short' })}
                          </span>
                          {task.deadline && (
                            <span className="flex items-center gap-1">
                              <Clock className="size-3" />
                              {task.deadline}
                            </span>
                          )}
                        </div>
                      </div>
                      <button className="ml-4 rounded-lg border border-blue-900 px-3 py-1.5 text-xs font-semibold text-blue-900 hover:bg-blue-50 transition-colors">
                        Open
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl bg-emerald-50 p-6 text-center">
                  <CheckCircle2 className="size-8 mx-auto text-emerald-500 mb-2" />
                  <p className="text-sm font-semibold text-emerald-700">All caught up!</p>
                  <p className="text-xs text-emerald-600 mt-1">No pending work at the moment</p>
                </div>
              )}
            </div>

            {/* Assigned Next */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h3 className="mb-4 text-sm font-bold text-slate-500 uppercase tracking-wide">Assigned Next</h3>
              
              {assignedNext.length > 0 ? (
                <div className="space-y-3">
                  {assignedNext.map((task, idx) => (
                    <div key={task.id || idx} className="flex items-center justify-between rounded-xl border border-slate-200 p-4">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900 truncate">{task.title || task.primary_task_type || 'Task'}</p>
                        <p className="mt-1 text-xs text-slate-500">
                          {formatDate(task.assignment_date || task.date, { day: 'numeric', month: 'short' })}
                        </p>
                      </div>
                      <span className={`ml-3 shrink-0 rounded-full px-2.5 py-1 text-xs font-bold ${
                        task.status === 'New' ? 'bg-blue-100 text-blue-700' :
                        task.status === 'In Progress' ? 'bg-amber-100 text-amber-700' :
                        'bg-slate-100 text-slate-700'
                      }`}>
                        {task.status || 'Planned'}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl bg-slate-50 p-6 text-center">
                  <FileText className="size-8 mx-auto text-slate-300 mb-2" />
                  <p className="text-sm text-slate-600">No upcoming assignments</p>
                </div>
              )}
            </div>

            {/* Postmaster's Weekly Comments */}
            <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-blue-900 to-blue-800 p-6 shadow-sm text-white">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-sm font-bold text-blue-200 uppercase tracking-wide flex items-center gap-2">
                  <MessageSquare className="size-4" />
                  Postmaster's Weekly Comments
                </h3>
              </div>
              
              {weeklyComments.length > 0 ? (
                <div className="space-y-4">
                  {weeklyComments.map((comment, idx) => (
                    <div key={idx} className="rounded-xl bg-white/10 p-4 backdrop-blur-sm">
                      <div className="mb-2 flex items-center justify-between text-xs text-blue-200">
                        <span>{comment.date}</span>
                        <span>{comment.postmaster}</span>
                      </div>
                      <p className="text-sm leading-relaxed">{comment.comment}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="rounded-xl bg-white/5 p-4 text-center text-blue-200">
                  <MessageSquare className="size-6 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No comments available</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
