import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Calendar,
  ChevronRight,
  Clock,
  MessageSquare,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Trophy,
  User,
  AlertCircle,
  CheckCircle2,
  Target,
  BarChart3,
  Activity,
  Info,
  Sparkles,
  Award,
} from 'lucide-react'
import { useAuth } from '../data/auth'
import { getEmployeeDashboard } from '../data/repository'

function formatDate(value) {
  if (!value) return 'Not recorded'
  const parsed = new Date(`${String(value).slice(0, 10)}T12:00:00`)
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
}

function percent(value) {
  return value === null || value === undefined || !Number.isFinite(Number(value))
    ? 'Not evaluated'
    : `${Number(value).toFixed(1)}%`
}

function PerformanceMetricCard({ icon: Icon, label, value, change, status }) {
  const statusStyles = {
    good: 'from-emerald-500 to-teal-500',
    warning: 'from-amber-500 to-orange-500',
    default: 'from-blue-500 to-sky-500',
  }

  return (
    <div className="group relative rounded-2xl border border-slate-200 bg-white p-6 shadow-sm hover:shadow-xl transition-all duration-300 overflow-hidden">
      {/* Animated gradient background on hover */}
      <div className={`absolute inset-0 bg-gradient-to-br ${statusStyles[status] || statusStyles.default} opacity-0 group-hover:opacity-5 transition-opacity duration-300`} />
      
      <div className="relative">
        <div className="flex items-start justify-between mb-4">
          <div className={`rounded-xl p-3 bg-gradient-to-br ${statusStyles[status] || statusStyles.default} shadow-lg`}>
            <Icon className="size-6 text-white" />
          </div>
          {change !== undefined && change !== null && (
            <div className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold ${
              change >= 0 
                ? 'bg-emerald-50 text-emerald-700' 
                : 'bg-rose-50 text-rose-700'
            }`}>
              {change >= 0 ? <TrendingUp className="size-4" /> : <TrendingDown className="size-4" />}
              {Math.abs(change).toFixed(1)}%
            </div>
          )}
        </div>
        <p className="text-sm font-semibold text-slate-600 mb-2">{label}</p>
        <p className="text-4xl font-bold bg-gradient-to-br from-slate-900 to-slate-700 bg-clip-text text-transparent">
          {value}
        </p>
      </div>
    </div>
  )
}

export default function MyPerformancePage() {
  const { user } = useAuth()
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    getEmployeeDashboard({ year, month })
      .then((data) => {
        if (!cancelled) setDashboard(data)
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load performance data.')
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
  }, [year, month])

  function refreshDashboard() {
    setRefreshing(true)
    setLoading(true)
    getEmployeeDashboard({ year, month })
      .then((data) => setDashboard(data))
      .catch((err) => setError(err.message))
      .finally(() => {
        setLoading(false)
        setRefreshing(false)
      })
  }

  const employee = dashboard?.employee
  const performance = dashboard?.performance
  const currentKpi = performance?.current
  const tasks = dashboard?.tasks || []
  const reminders = dashboard?.reminders || []
  
  const score = currentKpi?.kpi_score
  const scoreNumber = score === null || score === undefined ? null : Number(score)
  const previousScore = performance?.previous_month
  const change = performance?.change
  
  const performanceStatus = scoreNumber === null
    ? 'Not Evaluated'
    : scoreNumber >= 80
    ? 'Excellent'
    : scoreNumber >= 60
    ? 'Good'
    : scoreNumber >= 40
    ? 'Fair'
    : 'Needs Work'

  const statusColor = scoreNumber === null
    ? 'slate'
    : scoreNumber >= 80
    ? 'emerald'
    : scoreNumber >= 60
    ? 'blue'
    : scoreNumber >= 40
    ? 'amber'
    : 'rose'

  if (loading && !dashboard) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-sky-50 flex items-center justify-center">
        <div className="text-center">
          <RefreshCw className="size-8 animate-spin text-blue-600 mx-auto mb-4" />
          <p className="text-sm text-slate-600">Loading your performance data...</p>
        </div>
      </div>
    )
  }

  if (error && !dashboard) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-sky-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-rose-200 bg-white p-6 shadow-lg">
          <AlertCircle className="size-12 text-rose-600 mx-auto mb-4" />
          <h2 className="text-lg font-bold text-rose-900 text-center">Performance Data Unavailable</h2>
          <p className="mt-2 text-sm text-slate-600 text-center">{error}</p>
          <button
            onClick={refreshDashboard}
            className="mt-4 w-full rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 flex items-center justify-center gap-2"
          >
            <RefreshCw className="size-4" /> Try Again
          </button>
        </div>
      </div>
    )
  }

  const completedTasks = tasks.filter(t => t.completed).length
  const pendingTasks = tasks.filter(t => !t.completed).length
  const overdueTasks = tasks.filter(t => t.overdue).length

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-sky-50">
      {/* Header */}
      <div className="border-b border-slate-200 bg-white shadow-sm">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Link
                to="/employee-dashboard"
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <ArrowLeft className="size-5" />
              </Link>
              <div>
                <h1 className="text-2xl font-bold text-slate-900">My Performance</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Your personal KPI scores and performance evaluation
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={refreshDashboard}
                disabled={refreshing}
                className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 transition-colors disabled:opacity-50"
              >
                <RefreshCw className={`size-5 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
              <button className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100">
                <Bell className="size-5" />
                {reminders.length > 0 && (
                  <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-red-500" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Performance Summary Card */}
        <div className="mb-8 rounded-3xl bg-gradient-to-br from-slate-900 via-blue-900 to-slate-900 shadow-2xl overflow-hidden relative">
          {/* Decorative elements */}
          <div className="absolute top-0 right-0 w-64 h-64 bg-blue-500 rounded-full blur-3xl opacity-20" />
          <div className="absolute bottom-0 left-0 w-64 h-64 bg-sky-500 rounded-full blur-3xl opacity-20" />
          
          <div className="relative px-8 py-10">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
              {/* Score Display */}
              <div className="flex items-center gap-6">
                {/* Large circular score */}
                <div className="relative">
                  <div className="size-32 rounded-full bg-gradient-to-br from-blue-400 to-sky-300 p-1 shadow-2xl">
                    <div className="size-full rounded-full bg-slate-900 flex flex-col items-center justify-center">
                      <span className="text-4xl font-black text-white">
                        {scoreNumber !== null ? scoreNumber.toFixed(0) : '—'}
                      </span>
                      {scoreNumber !== null && (
                        <span className="text-xs font-bold text-blue-300 uppercase tracking-wider">
                          Score
                        </span>
                      )}
                    </div>
                  </div>
                  {/* Badge overlay */}
                  {scoreNumber >= 80 && (
                    <div className="absolute -top-2 -right-2 rounded-full bg-amber-400 p-2 shadow-lg">
                      <Award className="size-5 text-amber-900" />
                    </div>
                  )}
                </div>

                <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                    <span className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-sm font-bold ${
                      scoreNumber === null
                        ? 'bg-slate-700 text-slate-300'
                        : scoreNumber >= 80
                        ? 'bg-emerald-500 text-white'
                        : scoreNumber >= 60
                        ? 'bg-blue-500 text-white'
                        : scoreNumber >= 40
                        ? 'bg-amber-500 text-white'
                        : 'bg-rose-500 text-white'
                    }`}>
                      {scoreNumber >= 80 && <Sparkles className="size-4" />}
                      {performanceStatus}
                    </span>
                  </div>
                  <h2 className="text-2xl lg:text-3xl font-black text-white mb-2">
                    Monthly Performance
                  </h2>
                  <p className="text-blue-200 text-sm font-medium flex items-center gap-2">
                    <Calendar className="size-4" />
                    {new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                  </p>
                </div>
              </div>

              {/* Action button */}
              <Link
                to="/kpi-dashboard"
                className="group relative rounded-2xl bg-white px-6 py-4 font-bold text-slate-900 hover:bg-blue-50 transition-all duration-300 flex items-center justify-center gap-3 shadow-xl hover:shadow-2xl"
              >
                <span>View Full Report</span>
                {reminders.length > 0 && (
                  <span className="rounded-full bg-gradient-to-br from-red-500 to-rose-600 px-3 py-1 text-xs font-black text-white shadow-lg">
                    {reminders.length}
                  </span>
                )}
                <ArrowUpRight className="size-5 group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform" />
              </Link>
            </div>
          </div>

          {/* Stats Row */}
          <div className="relative bg-white/10 backdrop-blur-sm border-t border-white/20">
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-white/20">
              <div className="px-8 py-5 group hover:bg-white/5 transition-colors">
                <p className="text-xs font-black text-blue-200 uppercase tracking-widest mb-2 flex items-center gap-2">
                  <Target className="size-3" />
                  Current Period
                </p>
                <p className="text-3xl font-black text-white">
                  {scoreNumber !== null ? `${scoreNumber.toFixed(1)}%` : 'Not Evaluated'}
                </p>
              </div>
              <div className="px-8 py-5 group hover:bg-white/5 transition-colors">
                <p className="text-xs font-black text-blue-200 uppercase tracking-widest mb-2 flex items-center gap-2">
                  <Clock className="size-3" />
                  Last Period
                </p>
                <p className="text-3xl font-black text-white">
                  {percent(previousScore)}
                </p>
              </div>
              <div className="px-8 py-5 group hover:bg-white/5 transition-colors">
                <p className="text-xs font-black text-blue-200 uppercase tracking-widest mb-2 flex items-center gap-2">
                  <TrendingUp className="size-3" />
                  Growth
                </p>
                <div className="flex items-center gap-3">
                  <p className={`text-3xl font-black ${
                    change > 0 
                      ? 'text-emerald-300' 
                      : change < 0 
                      ? 'text-rose-300' 
                      : 'text-white'
                  }`}>
                    {change !== null && change !== undefined 
                      ? `${change > 0 ? '+' : ''}${change.toFixed(1)}%` 
                      : '—'}
                  </p>
                  {change > 0 && (
                    <div className="rounded-full bg-emerald-400 p-1.5">
                      <TrendingUp className="size-4 text-emerald-900" />
                    </div>
                  )}
                  {change < 0 && (
                    <div className="rounded-full bg-rose-400 p-1.5">
                      <TrendingDown className="size-4 text-rose-900" />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Performance Metrics Grid */}
        <div className="mb-8 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
          <PerformanceMetricCard
            icon={Target}
            label="Task Completion Rate"
            value={percent(currentKpi?.completion_rate)}
            status={currentKpi?.completion_rate >= 80 ? 'good' : currentKpi?.completion_rate >= 60 ? 'warning' : 'default'}
          />
          <PerformanceMetricCard
            icon={CheckCircle2}
            label="Work Accuracy"
            value={percent(currentKpi?.accuracy_rate)}
            status={currentKpi?.accuracy_rate >= 80 ? 'good' : currentKpi?.accuracy_rate >= 60 ? 'warning' : 'default'}
          />
          <PerformanceMetricCard
            icon={Clock}
            label="Timeliness"
            value={percent(currentKpi?.timeliness_rate)}
            status={currentKpi?.timeliness_rate >= 80 ? 'good' : currentKpi?.timeliness_rate >= 60 ? 'warning' : 'default'}
          />
          <PerformanceMetricCard
            icon={Activity}
            label="Overall KPI"
            value={scoreNumber !== null ? `${scoreNumber.toFixed(0)}%` : 'N/A'}
            change={change}
            status={scoreNumber >= 80 ? 'good' : scoreNumber >= 60 ? 'warning' : 'default'}
          />
        </div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Task Performance */}
          <div className="rounded-2xl bg-gradient-to-br from-white to-blue-50 border border-blue-100 p-6 shadow-lg">
            <div className="mb-6 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="rounded-xl bg-gradient-to-br from-blue-500 to-sky-500 p-3 shadow-lg">
                  <BarChart3 className="size-6 text-white" />
                </div>
                <h3 className="text-xl font-black text-slate-900">Task Overview</h3>
              </div>
              <Link 
                to="/employee-dashboard#tasks" 
                className="text-sm font-bold text-blue-600 hover:text-blue-700 flex items-center gap-1 hover:gap-2 transition-all"
              >
                View All <ChevronRight className="size-4" />
              </Link>
            </div>
            <div className="space-y-3">
              <div className="group relative rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-500 p-5 shadow-lg hover:shadow-xl transition-all overflow-hidden">
                <div className="absolute inset-0 bg-white opacity-0 group-hover:opacity-10 transition-opacity" />
                <div className="relative flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="rounded-xl bg-white/20 backdrop-blur-sm p-3">
                      <CheckCircle2 className="size-6 text-white" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-emerald-100">Completed Tasks</p>
                      <p className="text-3xl font-black text-white mt-1">{completedTasks}</p>
                    </div>
                  </div>
                  <Trophy className="size-10 text-white/20" />
                </div>
              </div>

              <div className="group relative rounded-2xl bg-gradient-to-br from-amber-500 to-orange-500 p-5 shadow-lg hover:shadow-xl transition-all overflow-hidden">
                <div className="absolute inset-0 bg-white opacity-0 group-hover:opacity-10 transition-opacity" />
                <div className="relative flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="rounded-xl bg-white/20 backdrop-blur-sm p-3">
                      <Clock className="size-6 text-white" />
                    </div>
                    <div>
                      <p className="text-sm font-bold text-amber-100">Pending Tasks</p>
                      <p className="text-3xl font-black text-white mt-1">{pendingTasks}</p>
                    </div>
                  </div>
                  <Activity className="size-10 text-white/20" />
                </div>
              </div>

              {overdueTasks > 0 && (
                <div className="group relative rounded-2xl bg-gradient-to-br from-rose-500 to-red-500 p-5 shadow-lg hover:shadow-xl transition-all overflow-hidden animate-pulse">
                  <div className="absolute inset-0 bg-white opacity-0 group-hover:opacity-10 transition-opacity" />
                  <div className="relative flex items-center justify-between">
                    <div className="flex items-center gap-4">
                      <div className="rounded-xl bg-white/20 backdrop-blur-sm p-3">
                        <AlertCircle className="size-6 text-white" />
                      </div>
                      <div>
                        <p className="text-sm font-bold text-rose-100">Overdue Tasks</p>
                        <p className="text-3xl font-black text-white mt-1">{overdueTasks}</p>
                      </div>
                    </div>
                    <AlertCircle className="size-10 text-white/20" />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Performance Insights */}
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">Performance Insights</h3>
              <BarChart3 className="size-5 text-slate-400" />
            </div>
            <div className="space-y-4">
              {scoreNumber >= 80 && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  <div className="flex items-start gap-3">
                    <Trophy className="size-5 text-emerald-600 mt-0.5" />
                    <div>
                      <p className="font-semibold text-emerald-900">Excellent Performance!</p>
                      <p className="mt-1 text-sm text-emerald-700">
                        You're consistently exceeding expectations. Keep up the great work!
                      </p>
                    </div>
                  </div>
                </div>
              )}
              {scoreNumber < 80 && scoreNumber >= 60 && (
                <div className="rounded-xl border border-blue-200 bg-blue-50 p-4">
                  <div className="flex items-start gap-3">
                    <TrendingUp className="size-5 text-blue-600 mt-0.5" />
                    <div>
                      <p className="font-semibold text-blue-900">Good Performance</p>
                      <p className="mt-1 text-sm text-blue-700">
                        You're meeting expectations well. Focus on consistency to reach excellent status.
                      </p>
                    </div>
                  </div>
                </div>
              )}
              {scoreNumber < 60 && scoreNumber !== null && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="size-5 text-amber-600 mt-0.5" />
                    <div>
                      <p className="font-semibold text-amber-900">Needs Improvement</p>
                      <p className="mt-1 text-sm text-amber-700">
                        Focus on completing assigned tasks on time and improving work accuracy.
                      </p>
                    </div>
                  </div>
                </div>
              )}
              {reminders.length > 0 && (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-slate-700">Action Required:</p>
                  {reminders.slice(0, 3).map((reminder, index) => (
                    <div key={index} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                      <p className="text-sm font-medium text-slate-900">{reminder.title}</p>
                      <p className="mt-1 text-xs text-slate-600">{reminder.detail}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Supervisor Feedback Section */}
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="mb-4 flex items-center gap-3">
            <div className="rounded-lg bg-purple-100 p-2">
              <MessageSquare className="size-5 text-purple-600" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">Supervisor Feedback</h3>
          </div>
          {performance?.reviews && performance.reviews.length > 0 ? (
            <div className="space-y-4">
              {performance.reviews.map((review, index) => (
                <div key={index} className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <User className="size-4 text-slate-600" />
                      <span className="text-sm font-semibold text-slate-900">
                        {review.reviewer || 'Post Master'}
                      </span>
                    </div>
                    <span className="text-xs text-slate-500">
                      <Calendar className="size-3 inline mr-1" />
                      {formatDate(review.date)}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700">{review.comment}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 p-8 text-center">
              <MessageSquare className="size-12 text-slate-300 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-600">No feedback available yet</p>
              <p className="mt-1 text-xs text-slate-500">
                Your supervisor will provide feedback during monthly reviews
              </p>
            </div>
          )}
        </div>

        {/* KPI Formula Information */}
        {performance?.formula?.description && (
          <div className="mt-6 rounded-2xl border border-blue-200 bg-blue-50 p-6">
            <div className="flex items-start gap-3">
              <Info className="size-5 text-blue-600 mt-0.5 flex-shrink-0" />
              <div>
                <p className="font-semibold text-blue-900 mb-1">How KPI is Calculated</p>
                <p className="text-sm text-blue-700">{performance.formula.description}</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
