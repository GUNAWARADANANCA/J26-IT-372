import { useEffect, useState, useMemo } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  Home,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  User,
  UsersRound,
  Zap,
} from 'lucide-react'
import { useAuth } from '../data/auth'
import { getEmployeeDashboard, list, update } from '../data/repository'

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

function getGreeting() {
  const hour = new Date().getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 17) return 'Good afternoon'
  return 'Good evening'
}

function formatDateLong() {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  })
}

export default function EmployeeDashboardPage() {
  const { user, logout } = useAuth()
  const location = useLocation()
  
  const [dashboard, setDashboard] = useState(null)
  const [kpiHistory, setKpiHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [refreshKey, setRefreshKey] = useState(0)
  const [searchQuery, setSearchQuery] = useState('')
  const [chartView, setChartView] = useState('6days')
  const [selectedBar, setSelectedBar] = useState(null)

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
          const sorted = employeeLogs.sort((a, b) => new Date(b.date) - new Date(a.date))
          setKpiHistory(sorted)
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
  const firstName = fullName.split(' ')[0]
  
  // KPI calculations
  const kpiScores = kpiHistory.slice(0, 6).map(k => Number(k.kpi_score) || 0)
  const avgKpi = kpiScores.length > 0 ? kpiScores.reduce((a, b) => a + b, 0) / kpiScores.length : null
  const latestKpi = kpiScores[0] || null
  const bestKpi = kpiScores.length > 0 ? Math.max(...kpiScores) : null
  const overdueTasks = tasks.filter(t => t.overdue).length + (currentKpi?.pending_tasks || 0)

  // Chart data based on view
  const chartData = useMemo(() => {
    const days = chartView === '3days' ? 3 : 6
    return kpiHistory.slice(0, days).reverse()
  }, [kpiHistory, chartView])

  // Mark task as done
  async function handleMarkDone(taskId) {
    try {
      await update('daily_kpi_log', taskId, { completed: true, completed_at: new Date().toISOString() })
      setRefreshKey(k => k + 1)
    } catch (err) {
      console.error('Failed to mark task done:', err)
    }
  }

  function refreshDashboard() {
    setRefreshing(true)
    setRefreshKey(k => k + 1)
  }

  // Navigation items
  const navItems = [
    { group: 'WORKSPACE', items: [
      { to: '/employee-dashboard', label: 'My Dashboard', icon: Home }
    ]},
    { group: 'PLANNING & ANALYTICS', items: [
      { to: '/kpi-dashboard', label: 'KPI Dashboard', icon: LayoutDashboard },
      { to: '/kpi-forecasts', label: 'Forecasts and Analytics', icon: TrendingUp },
      { to: '/kpi-simulator', label: 'KPI Simulator', icon: SlidersHorizontal },
      { to: '/work-allocation', label: 'Work Allocation', icon: UsersRound },
      { to: '/daily-accounts', label: 'Daily Accounts', icon: FileSpreadsheet }
    ]},
    { group: 'ADMINISTRATION', items: [
      { to: '/postal-kpi-dashboard', label: 'Administration', icon: ShieldCheck },
      { to: '/settings', label: 'Settings', icon: Settings }
    ]}
  ]

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center">
        <div className="text-center">
          <RefreshCw className="size-10 animate-spin text-blue-900 mx-auto mb-4" />
          <p className="text-slate-600 font-medium">Loading your dashboard...</p>
        </div>
      </div>
    )
  }

  if (error && !dashboard) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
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

  const pendingWork = tasks.filter(t => !t.completed).slice(0, 4)

  return (
    <div className="min-h-screen bg-slate-100 flex">
      {/* Sidebar */}
      <aside className="w-64 bg-blue-900 text-white flex flex-col fixed h-screen">
        {/* Logo */}
        <div className="p-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center">
              <span className="text-xl font-bold">P</span>
            </div>
            <span className="text-lg font-bold">PostAssist LK</span>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 overflow-y-auto py-4">
          {navItems.map((group) => (
            <div key={group.group} className="mb-6">
              <p className="px-4 text-[10px] font-bold text-blue-300 uppercase tracking-wider mb-2">
                {group.group}
              </p>
              {group.items.map((item) => {
                const isActive = location.pathname === item.to
                const Icon = item.icon
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`flex items-center gap-3 px-4 py-2.5 mx-2 rounded-lg transition-colors ${
                      isActive 
                        ? 'bg-white text-blue-900 font-semibold' 
                        : 'text-blue-100 hover:bg-white/10'
                    }`}
                  >
                    <Icon className="size-4" />
                    <span className="text-sm">{item.label}</span>
                  </Link>
                )
              })}
            </div>
          ))}
        </nav>

        {/* User at bottom */}
        <div className="p-4 border-t border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center text-sm font-bold">
              {initials(fullName)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium truncate">{firstName}</p>
              <p className="text-xs text-blue-300 truncate">{employee?.designation || 'Clerk'}</p>
            </div>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 ml-64">
        {/* Top Header */}
        <header className="bg-white border-b border-slate-200 sticky top-0 z-10">
          <div className="px-6 py-4">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-xl font-bold text-slate-900">{getGreeting()}, {firstName}</h1>
                <p className="text-sm text-slate-500">{formatDateLong()}</p>
              </div>
              
              <div className="flex items-center gap-3">
                {/* Search */}
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Search pages..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-64 pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
                
                {/* Refresh */}
                <button
                  onClick={refreshDashboard}
                  disabled={refreshing}
                  className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 transition-colors"
                  title="Refresh"
                >
                  <RefreshCw className={`size-5 text-slate-600 ${refreshing ? 'animate-spin' : ''}`} />
                </button>
                
                {/* Sign Out */}
                <button
                  onClick={logout}
                  className="flex items-center gap-2 px-4 py-2 bg-blue-900 text-white rounded-lg font-medium text-sm hover:bg-blue-800 transition-colors"
                >
                  <LogOut className="size-4" />
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </header>

        {/* Dashboard Content */}
        <main className="p-6">
          {/* Employee Profile Card */}
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 mb-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                {/* Avatar */}
                {employee?.profile_image || employee?.photo_url ? (
                  <img 
                    src={employee.profile_image || employee.photo_url} 
                    alt={fullName}
                    className="w-14 h-14 rounded-full object-cover ring-4 ring-blue-100"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-full bg-gradient-to-br from-blue-600 to-blue-800 flex items-center justify-center text-xl font-bold text-white ring-4 ring-blue-100">
                    {initials(fullName)}
                  </div>
                )}
                
                {/* Info */}
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{fullName}</h2>
                  <p className="text-sm text-slate-600">{employee?.designation || 'Counter Clerk'} • {employee?.post_office || 'Kaduwela'} Branch</p>
                  <p className="text-xs text-blue-600 font-medium mt-0.5">Employee ID: {employee?.employee_id || 'EMP1137'}</p>
                </div>
              </div>

              <div className="flex items-center gap-4">
                {/* Today's KPI */}
                <div className="text-center">
                  <p className="text-xs text-slate-500">Today's KPI</p>
                  <p className={`text-2xl font-bold ${latestKpi >= 80 ? 'text-emerald-600' : latestKpi >= 60 ? 'text-blue-600' : 'text-amber-600'}`}>
                    {latestKpi ? latestKpi.toFixed(0) : '—'}
                  </p>
                </div>
                
                {/* Record Work Button */}
                <Link
                  to="/daily-kpi-log/new"
                  className="px-5 py-2.5 bg-blue-600 text-white rounded-lg font-semibold text-sm hover:bg-blue-700 transition-colors flex items-center gap-2"
                >
                  <Zap className="size-4" />
                  Record Today's Work
                </Link>
              </div>
            </div>
          </div>

          {/* Main Grid */}
          <div className="grid gap-6 lg:grid-cols-3">
            {/* Left Column - KPI Section */}
            <div className="lg:col-span-2 space-y-6">
              {/* KPI Summary Cards */}
              <div className="grid grid-cols-4 gap-4">
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <BarChart3 className="size-4 text-blue-600" />
                    <span className="text-xs text-slate-500">6-Day Average</span>
                  </div>
                  <p className="text-2xl font-bold text-slate-900">{avgKpi ? avgKpi.toFixed(1) : '—'}</p>
                </div>
                
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <TrendingUp className="size-4 text-blue-600" />
                    <span className="text-xs text-slate-500">Latest Score</span>
                  </div>
                  <p className="text-2xl font-bold text-blue-900">{latestKpi ? latestKpi.toFixed(1) : '—'}</p>
                </div>
                
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Award className="size-4 text-emerald-600" />
                    <span className="text-xs text-slate-500">Best Score</span>
                  </div>
                  <p className="text-2xl font-bold text-emerald-600">{bestKpi ? bestKpi.toFixed(1) : '—'}</p>
                </div>
                
                <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
                  <div className="flex items-center gap-2 mb-2">
                    <Clock className="size-4 text-amber-600" />
                    <span className="text-xs text-slate-500">Overdue Tasks</span>
                  </div>
                  <p className="text-2xl font-bold text-amber-600">{overdueTasks}</p>
                </div>
              </div>

              {/* KPI Trend Chart */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
                <div className="flex items-center justify-between mb-5">
                  <h3 className="font-bold text-slate-900">KPI Trend</h3>
                  
                  {/* Toggle */}
                  <div className="flex bg-slate-100 rounded-lg p-1">
                    <button
                      onClick={() => setChartView('6days')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                        chartView === '6days' ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      6 Days
                    </button>
                    <button
                      onClick={() => setChartView('3days')}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                        chartView === '3days' ? 'bg-white text-blue-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      3 Days
                    </button>
                  </div>
                </div>

                {/* Chart */}
                <div className="h-48">
                  {chartData.length > 0 ? (
                    <div className="flex h-full items-end justify-between gap-3">
                      {chartData.map((k, idx) => {
                        const score = Number(k.kpi_score) || 0
                        const d = new Date(k.date)
                        const dayLabel = weekDays[d.getDay()]
                        const isLatest = idx === chartData.length - 1
                        const isSelected = selectedBar === k.date
                        const aboveAvg = avgKpi && score >= avgKpi
                        
                        return (
                          <div 
                            key={k.date} 
                            className="flex-1 flex flex-col items-center cursor-pointer group"
                            onClick={() => setSelectedBar(selectedBar === k.date ? null : k.date)}
                          >
                            {/* Score tooltip */}
                            <div className={`mb-2 text-xs font-bold transition-opacity ${isSelected ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'} ${aboveAvg ? 'text-emerald-600' : 'text-slate-600'}`}>
                              {score.toFixed(0)}%
                            </div>
                            
                            {/* Bar */}
                            <div 
                              className={`w-full rounded-t-lg transition-all duration-300 ${
                                isLatest ? 'bg-blue-900' : aboveAvg ? 'bg-emerald-500' : 'bg-blue-400'
                              } ${isSelected ? 'ring-2 ring-blue-600 ring-offset-2' : ''}`}
                              style={{ height: `${Math.max(20, score * 1.6)}px` }}
                            />
                            
                            {/* Day label */}
                            <div className={`mt-2 text-xs font-medium ${isLatest ? 'text-blue-900' : 'text-slate-500'}`}>
                              {dayLabel}
                            </div>
                            
                            {/* Comparison */}
                            {isSelected && avgKpi && (
                              <div className={`mt-1 text-[10px] ${score >= avgKpi ? 'text-emerald-600' : 'text-amber-600'}`}>
                                {score >= avgKpi ? '+' : ''}{(score - avgKpi).toFixed(1)} vs avg
                              </div>
                            )}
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

                {/* Legend */}
                <div className="flex items-center justify-center gap-6 mt-4 pt-4 border-t border-slate-100">
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <span className="w-3 h-3 rounded bg-blue-900"></span>
                    Latest
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <span className="w-3 h-3 rounded bg-emerald-500"></span>
                    Above Average
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <span className="w-3 h-3 rounded bg-blue-400"></span>
                    Below Average
                  </div>
                </div>
              </div>
            </div>

            {/* Right Column - Pending Work */}
            <div className="space-y-6">
              {/* Pending Work Card */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="font-bold text-slate-900">Pending Work</h3>
                  <span className="bg-amber-100 text-amber-700 text-xs font-bold px-2 py-1 rounded-full">
                    {pendingWork.length} tasks
                  </span>
                </div>

                {pendingWork.length > 0 ? (
                  <div className="space-y-3">
                    {pendingWork.map((task, idx) => {
                      const isOverdue = task.overdue || (task.deadline && new Date(task.deadline) < new Date())
                      return (
                        <div 
                          key={task.id || idx} 
                          className={`p-3 rounded-lg border ${isOverdue ? 'bg-red-50 border-red-200' : 'bg-slate-50 border-slate-200'}`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-slate-900 truncate">
                                {task.title || task.primary_task_type || 'Task'}
                              </p>
                              <div className="flex items-center gap-2 mt-1">
                                <Calendar className="size-3 text-slate-400" />
                                <span className={`text-xs ${isOverdue ? 'text-red-600 font-medium' : 'text-slate-500'}`}>
                                  {isOverdue ? 'Overdue: ' : 'Due: '}{formatDate(task.assignment_date || task.date, { day: 'numeric', month: 'short' })}
                                </span>
                              </div>
                            </div>
                            <div className="flex gap-1.5">
                              <button
                                onClick={() => handleMarkDone(task.id || task.name)}
                                className="p-1.5 rounded-md bg-emerald-100 text-emerald-600 hover:bg-emerald-200 transition-colors"
                                title="Mark Done"
                              >
                                <CheckCircle2 className="size-4" />
                              </button>
                              <Link
                                to={`/daily-kpi-log/${task.name || task.id}`}
                                className="p-1.5 rounded-md bg-blue-100 text-blue-600 hover:bg-blue-200 transition-colors"
                                title="Open"
                              >
                                <ChevronRight className="size-4" />
                              </Link>
                            </div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="py-6 text-center">
                    <CheckCircle2 className="size-10 mx-auto text-emerald-400 mb-2" />
                    <p className="text-sm font-medium text-emerald-600">All caught up!</p>
                    <p className="text-xs text-slate-500 mt-1">No pending work</p>
                  </div>
                )}
              </div>

              {/* Quick Actions */}
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
                <h3 className="font-bold text-slate-900 mb-4">Quick Actions</h3>
                <div className="space-y-2">
                  <Link
                    to="/work-allocation"
                    className="flex items-center gap-3 p-3 rounded-lg bg-blue-50 border border-blue-200 hover:bg-blue-100 transition-colors"
                  >
                    <UsersRound className="size-5 text-blue-600" />
                    <span className="text-sm font-medium text-slate-900">Work Allocation</span>
                    <ChevronRight className="size-4 text-slate-400 ml-auto" />
                  </Link>
                  
                  <Link
                    to="/kpi-simulator"
                    className="flex items-center gap-3 p-3 rounded-lg bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 transition-colors"
                  >
                    <SlidersHorizontal className="size-5 text-emerald-600" />
                    <span className="text-sm font-medium text-slate-900">KPI Simulator</span>
                    <ChevronRight className="size-4 text-slate-400 ml-auto" />
                  </Link>
                  
                  <Link
                    to="/daily-accounts"
                    className="flex items-center gap-3 p-3 rounded-lg bg-purple-50 border border-purple-200 hover:bg-purple-100 transition-colors"
                  >
                    <FileSpreadsheet className="size-5 text-purple-600" />
                    <span className="text-sm font-medium text-slate-900">Daily Accounts</span>
                    <ChevronRight className="size-4 text-slate-400 ml-auto" />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
