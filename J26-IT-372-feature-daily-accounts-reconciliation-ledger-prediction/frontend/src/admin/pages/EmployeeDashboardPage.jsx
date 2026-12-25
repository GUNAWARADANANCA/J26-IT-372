import { useEffect, useState } from 'react'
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
  Target,
  TrendingUp,
  User,
  Zap,
} from 'lucide-react'
import { useAuth } from '../data/auth'
import { getEmployeeDashboard, list } from '../data/repository'

const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function formatDate(value, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  if (!value) return '—'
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
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-blue-100 flex items-center justify-center">
            <RefreshCw className="size-8 animate-spin text-blue-600" />
          </div>
          <p className="text-slate-600 font-medium">Loading your dashboard...</p>
        </div>
      </div>
    )
  }

  if (error && !dashboard) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white rounded-2xl shadow-lg p-8 max-w-md w-full text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-red-100 flex items-center justify-center">
            <span className="text-2xl">⚠️</span>
          </div>
          <h2 className="text-xl font-bold text-slate-800 mb-2">Something went wrong</h2>
          <p className="text-slate-600 mb-6">{error}</p>
          <button
            onClick={refreshDashboard}
            className="w-full bg-blue-900 text-white py-3 px-4 rounded-xl font-semibold hover:bg-blue-800 transition-colors"
          >
            Try Again
          </button>
        </div>
      </div>
    )
  }

  const pendingWork = tasks.filter(t => !t.completed).slice(0, 3)
  const assignedNext = tasks.filter(t => t.status === 'New' || t.status === 'Planned').slice(0, 3)
  
  const weeklyComments = [
    {
      date: 'Dec 16 - Dec 22',
      comment: 'Excellent accuracy in transaction processing. Maintained high productivity throughout the week. Keep up the good work!',
      postmaster: 'Postmaster Gunawardhana'
    }
  ]

  const today = new Date()
  const greeting = today.getHours() < 12 ? 'Good Morning' : today.getHours() < 17 ? 'Good Afternoon' : 'Good Evening'

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Navigation */}
      <nav className="bg-blue-900 text-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Logo */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center">
                <span className="text-xl font-bold">P</span>
              </div>
              <span className="text-lg font-bold hidden sm:block">PostAssist LK</span>
            </div>

            {/* Nav Links */}
            <div className="hidden md:flex items-center gap-1">
              <Link to="/employee-dashboard" className="px-4 py-2 rounded-lg bg-white/10 font-medium text-sm">
                Dashboard
              </Link>
              <Link to="/work-allocation" className="px-4 py-2 rounded-lg hover:bg-white/10 font-medium text-sm transition-colors">
                Work Allocation
              </Link>
            </div>

            {/* Right Actions */}
            <div className="flex items-center gap-2">
              <button 
                onClick={refreshDashboard} 
                disabled={refreshing}
                className="p-2 rounded-lg hover:bg-white/10 transition-colors"
                title="Refresh"
              >
                <RefreshCw className={`size-5 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
              <button 
                onClick={logout}
                className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-sm font-medium"
              >
                <LogOut className="size-4" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Welcome Header */}
        <div className="mb-8">
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            {greeting}, {fullName.split(' ')[0]}! 👋
          </h1>
          <p className="text-slate-600 mt-1">Here's your performance summary for today</p>
        </div>

        {/* Staff Info Card */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6 mb-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            {/* Avatar */}
            {employee?.profile_image || employee?.photo_url ? (
              <img 
                src={employee.profile_image || employee.photo_url} 
                alt={fullName}
                className="w-16 h-16 rounded-full object-cover ring-4 ring-blue-100"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-gradient-to-br from-blue-600 to-blue-800 flex items-center justify-center text-2xl font-bold text-white ring-4 ring-blue-100">
                {initials(fullName)}
              </div>
            )}
            
            {/* Info */}
            <div className="flex-1">
              <h2 className="text-xl font-bold text-slate-900">{fullName}</h2>
              <p className="text-slate-600">{employee?.designation || 'Counter Clerk'} • {employee?.post_office || 'Kaduwela Branch'}</p>
              <p className="text-sm text-blue-600 font-medium mt-1">ID: {employee?.employee_id || 'EMP5102'}</p>
            </div>

            {/* KPI Scores */}
            <div className="flex gap-4 sm:gap-6 w-full sm:w-auto">
              <div className="flex-1 sm:flex-none text-center sm:text-left">
                <p className="text-xs text-slate-500 uppercase tracking-wide">Today's KPI</p>
                <p className="text-2xl sm:text-3xl font-bold text-blue-900">{todayKpi ? Number(todayKpi).toFixed(0) : '—'}</p>
              </div>
              <div className="flex-1 sm:flex-none text-center sm:text-left">
                <p className="text-xs text-slate-500 uppercase tracking-wide">6-Day Avg</p>
                <p className="text-2xl sm:text-3xl font-bold text-emerald-600">{avgKpi ? avgKpi.toFixed(0) : '—'}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Dashboard Grid */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Left Column */}
          <div className="space-y-6">
            {/* KPI Chart Card */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <BarChart3 className="size-5 text-blue-600" />
                  <h3 className="font-bold text-slate-900">KPI Scores</h3>
                </div>
                <span className="text-xs text-slate-500 bg-slate-100 px-2 py-1 rounded-full">Last 6 days</span>
              </div>
              
              {kpiHistory.length > 0 ? (
                <div className="space-y-3">
                  {kpiHistory.map((k, idx) => {
                    const score = Number(k.kpi_score) || 0
                    const d = new Date(k.date)
                    const dayLabel = weekDays[d.getDay()]
                    const isToday = idx === kpiHistory.length - 1
                    const scoreColor = score >= 80 ? 'bg-emerald-500' : score >= 60 ? 'bg-blue-500' : score >= 40 ? 'bg-amber-500' : 'bg-red-500'
                    
                    return (
                      <div key={k.date || idx} className="flex items-center gap-3">
                        <div className={`w-10 text-xs font-medium ${isToday ? 'text-blue-900 font-bold' : 'text-slate-500'}`}>
                          {dayLabel}
                        </div>
                        <div className="flex-1 h-6 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-500 ${isToday ? 'bg-blue-900' : scoreColor}`}
                            style={{ width: `${score}%` }}
                          />
                        </div>
                        <div className={`w-8 text-sm font-bold text-right ${isToday ? 'text-blue-900' : 'text-slate-700'}`}>
                          {score}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <div className="py-12 text-center text-slate-400">
                  <BarChart3 className="size-10 mx-auto mb-2" />
                  <p className="text-sm">No KPI data available</p>
                </div>
              )}
            </div>

            {/* Current Performance */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <div className="flex items-center gap-2 mb-6">
                <Target className="size-5 text-blue-600" />
                <h3 className="font-bold text-slate-900">Current Performance</h3>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-3 gap-3 mb-6">
                <div className="bg-blue-50 rounded-xl p-4 text-center">
                  <p className="text-2xl font-bold text-blue-900">{currentKpi?.assigned_tasks || 0}</p>
                  <p className="text-xs text-slate-600 mt-1">Assigned</p>
                </div>
                <div className="bg-emerald-50 rounded-xl p-4 text-center">
                  <p className="text-2xl font-bold text-emerald-600">{currentKpi?.completed_tasks || 0}</p>
                  <p className="text-xs text-slate-600 mt-1">Completed</p>
                </div>
                <div className="bg-amber-50 rounded-xl p-4 text-center">
                  <p className="text-2xl font-bold text-amber-600">{currentKpi?.pending_tasks || 0}</p>
                  <p className="text-xs text-slate-600 mt-1">Pending</p>
                </div>
              </div>

              {/* Progress Bars */}
              <div className="space-y-4">
                <div>
                  <div className="flex justify-between text-sm mb-2">
                    <span className="text-slate-600">Completed Transactions</span>
                    <span className="font-semibold text-slate-900">{currentKpi?.completed_tasks || 0}</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-blue-900 rounded-full transition-all duration-500" 
                      style={{ width: `${Math.min(100, (currentKpi?.completed_tasks || 0) * 10)}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-sm mb-2">
                    <span className="text-slate-600">Accepted Without Corrections</span>
                    <span className="font-semibold text-emerald-600">
                      {currentKpi?.completed_tasks ? Math.round(currentKpi.completed_tasks * 0.9) : 0}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-emerald-500 rounded-full transition-all duration-500" 
                      style={{ width: `${Math.min(100, (currentKpi?.completed_tasks || 0) * 9)}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-sm mb-2">
                    <span className="text-slate-600">Reconciliation Completion</span>
                    <span className="font-semibold text-blue-600">
                      {todayKpi ? `${Number(todayKpi).toFixed(0)}%` : '0%'}
                    </span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-blue-600 rounded-full transition-all duration-500" 
                      style={{ width: `${todayKpi || 0}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column */}
          <div className="space-y-6">
            {/* Pending Work */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <Clock className="size-5 text-amber-600" />
                  <h3 className="font-bold text-slate-900">Pending Work</h3>
                </div>
                {pendingWork.length > 0 && (
                  <span className="bg-amber-100 text-amber-700 text-xs font-bold px-2.5 py-1 rounded-full">
                    {pendingWork.length} tasks
                  </span>
                )}
              </div>

              {pendingWork.length > 0 ? (
                <div className="space-y-3">
                  {pendingWork.map((task, idx) => (
                    <div key={task.id || idx} className="flex items-center justify-between p-4 bg-slate-50 rounded-xl hover:bg-slate-100 transition-colors">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900 truncate">{task.title || task.primary_task_type || 'Task'}</p>
                        <p className="text-sm text-slate-500 mt-1">
                          Due: {formatDate(task.assignment_date || task.date, { day: 'numeric', month: 'short' })}
                        </p>
                      </div>
                      <button className="ml-3 px-4 py-2 bg-blue-900 text-white text-sm font-semibold rounded-lg hover:bg-blue-800 transition-colors">
                        Open
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center">
                  <div className="w-16 h-16 mx-auto mb-3 rounded-full bg-emerald-100 flex items-center justify-center">
                    <CheckCircle2 className="size-8 text-emerald-600" />
                  </div>
                  <p className="font-semibold text-emerald-700">All caught up!</p>
                  <p className="text-sm text-slate-500 mt-1">No pending work</p>
                </div>
              )}
            </div>

            {/* Assigned Next */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <div className="flex items-center gap-2 mb-6">
                <Zap className="size-5 text-blue-600" />
                <h3 className="font-bold text-slate-900">Assigned Next</h3>
              </div>

              {assignedNext.length > 0 ? (
                <div className="space-y-3">
                  {assignedNext.map((task, idx) => (
                    <div key={task.id || idx} className="flex items-center justify-between p-4 bg-slate-50 rounded-xl">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-slate-900 truncate">{task.title || task.primary_task_type || 'Task'}</p>
                        <p className="text-sm text-slate-500 mt-1">
                          {formatDate(task.assignment_date || task.date, { day: 'numeric', month: 'short' })}
                        </p>
                      </div>
                      <span className={`ml-3 px-2.5 py-1 text-xs font-bold rounded-full ${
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
                <div className="py-8 text-center text-slate-400">
                  <FileText className="size-10 mx-auto mb-2" />
                  <p className="text-sm">No upcoming assignments</p>
                </div>
              )}
            </div>

            {/* Weekly Comments */}
            <div className="bg-gradient-to-br from-blue-900 to-blue-800 rounded-2xl shadow-sm p-6 text-white">
              <div className="flex items-center gap-2 mb-6">
                <MessageSquare className="size-5 text-blue-300" />
                <h3 className="font-bold text-blue-100">Postmaster's Comments</h3>
              </div>

              {weeklyComments.length > 0 ? (
                <div className="space-y-4">
                  {weeklyComments.map((comment, idx) => (
                    <div key={idx} className="bg-white/10 rounded-xl p-4 backdrop-blur-sm">
                      <div className="flex justify-between text-xs text-blue-200 mb-2">
                        <span>{comment.date}</span>
                        <span>{comment.postmaster}</span>
                      </div>
                      <p className="text-sm leading-relaxed text-blue-50">{comment.comment}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-4 text-center text-blue-200">
                  <MessageSquare className="size-6 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No comments available</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
