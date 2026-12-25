import { useEffect, useState, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  Download,
  FileText,
  LogOut,
  MessageSquare,
  RefreshCw,
  Target,
  TrendingDown,
  TrendingUp,
  User,
  Zap,
} from 'lucide-react'
import { useAuth } from '../data/auth'
import { list, create, update } from '../data/repository'

const weekDays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function formatDate(value, options = { day: 'numeric', month: 'short' }) {
  if (!value) return '—'
  const parsed = new Date(`${String(value).slice(0, 10)}T12:00:00`)
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleDateString(undefined, options)
}

function forecastKPI(historicalScores) {
  if (!historicalScores || historicalScores.length < 3) return null
  
  const scores = historicalScores.slice(-7).map(s => Number(s) || 0)
  if (scores.length < 3) return null
  
  // Simple moving average with trend adjustment
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length
  const trend = scores.length > 1 ? (scores[scores.length - 1] - scores[0]) / scores.length : 0
  const forecast = Math.min(100, Math.max(0, avg + trend * 1.5))
  
  return Math.round(forecast * 10) / 10
}

function calculateTrend(scores) {
  if (!scores || scores.length < 2) return 'stable'
  const recent = scores.slice(-3)
  const older = scores.slice(-6, -3)
  if (older.length === 0) return 'stable'
  
  const recentAvg = recent.reduce((a, b) => a + b, 0) / recent.length
  const olderAvg = older.reduce((a, b) => a + b, 0) / older.length
  
  if (recentAvg > olderAvg + 5) return 'improving'
  if (recentAvg < olderAvg - 5) return 'declining'
  return 'stable'
}

export default function KpiForecastDashboard() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  
  const [employees, setEmployees] = useState([])
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('')
  const [kpiLogs, setKpiLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  
  const [recordModalOpen, setRecordModalOpen] = useState(false)
  const [recordDate, setRecordDate] = useState('')
  const [recordScore, setRecordScore] = useState('')
  const [recordSaving, setRecordSaving] = useState(false)
  
  const [forecastNotes, setForecastNotes] = useState('')

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    setError('')
    try {
      const [empList, logList] = await Promise.all([
        list('employee'),
        list('daily_kpi_log')
      ])
      setEmployees(Array.isArray(empList) ? empList : [])
      setKpiLogs(Array.isArray(logList) ? logList : [])
      
      // Auto-select first employee if none selected
      if (!selectedEmployeeId && Array.isArray(empList) && empList.length > 0) {
        setSelectedEmployeeId(empList[0].employee_id || empList[0].name)
      }
    } catch (err) {
      setError(err.message || 'Failed to load data')
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  function refresh() {
    setRefreshing(true)
    loadData()
  }

  // Filter KPI logs for selected employee
  const employeeKpiLogs = useMemo(() => {
    if (!selectedEmployeeId) return []
    return kpiLogs
      .filter(log => log.employee_id === selectedEmployeeId)
      .sort((a, b) => new Date(a.date) - new Date(b.date))
  }, [kpiLogs, selectedEmployeeId])

  // Get historical scores
  const historicalScores = useMemo(() => {
    return employeeKpiLogs.map(log => Number(log.kpi_score) || 0)
  }, [employeeKpiLogs])

  // Calculate forecast
  const forecastResult = useMemo(() => {
    if (historicalScores.length < 3) return null
    return forecastKPI(historicalScores)
  }, [historicalScores])

  // Current KPI (last recorded)
  const currentKpi = useMemo(() => {
    if (employeeKpiLogs.length === 0) return null
    const last = employeeKpiLogs[employeeKpiLogs.length - 1]
    return Number(last.kpi_score) || 0
  }, [employeeKpiLogs])

  // Performance trend
  const trend = useMemo(() => calculateTrend(historicalScores), [historicalScores])

  // Forecast improvement
  const forecastImprovement = useMemo(() => {
    if (forecastResult === null || currentKpi === null) return null
    return forecastResult - currentKpi
  }, [forecastResult, currentKpi])

  // Generate forecast notes
  useEffect(() => {
    if (forecastResult === null) {
      setForecastNotes('Insufficient historical data for accurate forecasting. At least 3 days of KPI records are required.')
      return
    }
    
    let notes = ''
    if (forecastResult >= 88.2) {
      notes = `Forecast indicates strong performance trajectory at ${forecastResult.toFixed(1)}%. `
      if (trend === 'improving') {
        notes += 'Employee is showing consistent improvement. Key contributing factors include steady task completion rates and good attendance. Recommend recognizing this performance in weekly reviews.'
      } else {
        notes += 'Performance is stable at a high level. Continue current work allocation and monitor for any changes.'
      }
    } else {
      notes = `Forecast indicates potential performance gap at ${forecastResult.toFixed(1)}%. `
      if (trend === 'declining') {
        notes += 'Attention needed: Performance trend is declining. Review workload distribution, check for any personal or professional challenges, and consider additional training or support.'
      } else {
        notes += 'Performance is below target. Recommend reviewing task completion rates, attendance patterns, and accuracy metrics to identify improvement areas.'
      }
    }
    setForecastNotes(notes)
  }, [forecastResult, trend])

  // Chart data - 7 days history + 3 days forecast
  const chartData = useMemo(() => {
    const data = []
    const today = new Date()
    
    // Last 7 days actual
    for (let i = 6; i >= 0; i--) {
      const date = new Date(today)
      date.setDate(date.getDate() - i)
      const dateStr = date.toISOString().split('T')[0]
      const log = employeeKpiLogs.find(l => l.date === dateStr)
      
      data.push({
        date: dateStr,
        label: weekDays[date.getDay()],
        actual: log ? Number(log.kpi_score) || 0 : null,
        forecast: null,
        isForecast: false
      })
    }
    
    // Next 3 days forecast
    if (forecastResult !== null) {
      for (let i = 1; i <= 3; i++) {
        const date = new Date(today)
        date.setDate(date.getDate() + i)
        data.push({
          date: date.toISOString().split('T')[0],
          label: weekDays[date.getDay()],
          actual: null,
          forecast: forecastResult + (Math.random() * 4 - 2), // Small variation
          isForecast: true
        })
      }
    }
    
    return data
  }, [employeeKpiLogs, forecastResult])

  async function handleRecordKpi(e) {
    e.preventDefault()
    if (!selectedEmployeeId || !recordDate || !recordScore) return
    
    setRecordSaving(true)
    try {
      const emp = employees.find(e => e.employee_id === selectedEmployeeId || e.name === selectedEmployeeId)
      const docId = `${selectedEmployeeId}-${recordDate}`
      
      await create('daily_kpi_log', {
        name: docId,
        employee_id: selectedEmployeeId,
        employee_name: emp?.employee_name || selectedEmployeeId,
        date: recordDate,
        kpi_score: Number(recordScore),
        assigned_tasks: emp?.assigned_tasks || 0,
        completed_tasks: emp?.completed_tasks || 0,
        post_office: emp?.post_office || '',
        designation: emp?.designation || ''
      })
      
      setRecordModalOpen(false)
      setRecordDate('')
      setRecordScore('')
      loadData()
    } catch (err) {
      setError(err.message || 'Failed to record KPI')
    } finally {
      setRecordSaving(false)
    }
  }

  // Forecast accuracy (compare last forecast vs actual if available)
  const forecastAccuracy = useMemo(() => {
    if (historicalScores.length < 5) return null
    const lastActual = historicalScores[historicalScores.length - 1]
    const predicted = forecastKPI(historicalScores.slice(0, -1))
    if (predicted === null) return null
    return Math.max(0, 100 - Math.abs(lastActual - predicted))
  }, [historicalScores])

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-center">
          <RefreshCw className="size-8 animate-spin text-blue-900 mx-auto mb-4" />
          <p className="text-slate-600">Loading KPI Forecast...</p>
        </div>
      </div>
    )
  }

  const selectedEmployee = employees.find(e => e.employee_id === selectedEmployeeId || e.name === selectedEmployeeId)

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Top Navigation */}
      <nav className="bg-blue-900 text-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center">
                <span className="text-xl font-bold">P</span>
              </div>
              <span className="text-lg font-bold hidden sm:block">PostAssist LK</span>
            </div>

            <div className="hidden md:flex items-center gap-1">
              <Link to="/employee-dashboard" className="px-4 py-2 rounded-lg hover:bg-white/10 font-medium text-sm transition-colors">
                Dashboard
              </Link>
              <Link to="/kpi-forecasts" className="px-4 py-2 rounded-lg bg-white/10 font-medium text-sm">
                KPI Forecast
              </Link>
              <Link to="/work-allocation" className="px-4 py-2 rounded-lg hover:bg-white/10 font-medium text-sm transition-colors">
                Work Allocation
              </Link>
            </div>

            <div className="flex items-center gap-2">
              <button onClick={refresh} disabled={refreshing} className="p-2 rounded-lg hover:bg-white/10 transition-colors">
                <RefreshCw className={`size-5 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
              <button onClick={logout} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-sm font-medium">
                <LogOut className="size-4" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700">
            {error}
          </div>
        )}

        {/* Header */}
        <div className="mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">KPI Forecast</h1>
              <p className="text-slate-600 mt-1">7-day performance outlook with predictive analytics</p>
            </div>
            
            {/* Employee Selector */}
            <div className="flex items-center gap-3">
              <div className="relative">
                <select
                  value={selectedEmployeeId}
                  onChange={(e) => setSelectedEmployeeId(e.target.value)}
                  className="appearance-none bg-white border border-slate-300 rounded-lg pl-4 pr-10 py-2.5 text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="">Select Staff Member</option>
                  {employees.map(emp => (
                    <option key={emp.employee_id || emp.name} value={emp.employee_id || emp.name}>
                      {emp.employee_name || emp.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-slate-400 pointer-events-none" />
              </div>
            </div>
          </div>
        </div>

        {/* KPI Summary Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
            <p className="text-xs text-slate-500 uppercase tracking-wide">Current KPI</p>
            <p className="text-3xl font-bold text-blue-900 mt-2">{currentKpi !== null ? currentKpi.toFixed(0) : '—'}%</p>
            <p className="text-xs text-slate-500 mt-1">Latest recorded</p>
          </div>
          
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
            <p className="text-xs text-slate-500 uppercase tracking-wide">Forecast KPI</p>
            <p className="text-3xl font-bold text-emerald-600 mt-2">{forecastResult !== null ? forecastResult.toFixed(1) : '—'}%</p>
            <p className="text-xs text-slate-500 mt-1">7-day prediction</p>
          </div>
          
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
            <p className="text-xs text-slate-500 uppercase tracking-wide">Trend</p>
            <div className="flex items-center gap-2 mt-2">
              {trend === 'improving' && <TrendingUp className="size-6 text-emerald-600" />}
              {trend === 'declining' && <TrendingDown className="size-6 text-red-600" />}
              {trend === 'stable' && <Target className="size-6 text-blue-600" />}
              <span className={`text-lg font-bold ${
                trend === 'improving' ? 'text-emerald-600' : 
                trend === 'declining' ? 'text-red-600' : 'text-blue-600'
              }`}>
                {trend.charAt(0).toUpperCase() + trend.slice(1)}
              </span>
            </div>
          </div>
          
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
            <p className="text-xs text-slate-500 uppercase tracking-wide">Forecast Change</p>
            <p className={`text-3xl font-bold mt-2 ${forecastImprovement >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
              {forecastImprovement !== null ? (forecastImprovement >= 0 ? '+' : '') + forecastImprovement.toFixed(1) : '—'}%
            </p>
            <p className="text-xs text-slate-500 mt-1">Expected change</p>
          </div>
        </div>

        {/* Main Grid */}
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Left Column */}
          <div className="space-y-6">
            {/* KPI Chart */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <BarChart3 className="size-5 text-blue-600" />
                  <h3 className="font-bold text-slate-900">KPI Forecast Chart</h3>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-blue-900"></span>
                    Actual
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-3 h-3 rounded bg-blue-400"></span>
                    Forecast
                  </span>
                </div>
              </div>

              {/* Simple Bar Chart */}
              <div className="h-64">
                {chartData.length > 0 ? (
                  <div className="flex h-full items-end justify-between gap-1.5">
                    {chartData.map((d, idx) => (
                      <div key={idx} className="flex flex-1 flex-col items-center">
                        <div className="relative w-full flex justify-center gap-0.5">
                          {d.actual !== null && (
                            <div className="relative">
                              <div
                                className="w-5 bg-blue-900 rounded-t transition-all duration-500"
                                style={{ height: `${Math.max(8, d.actual * 2)}px` }}
                              />
                              <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[10px] font-bold text-slate-600">
                                {d.actual}
                              </span>
                            </div>
                          )}
                          {d.forecast !== null && (
                            <div className="relative">
                              <div
                                className="w-5 bg-blue-400 rounded-t border-2 border-dashed border-blue-500 transition-all duration-500"
                                style={{ height: `${Math.max(8, d.forecast * 2)}px` }}
                              />
                              <span className="absolute -top-5 left-1/2 -translate-x-1/2 text-[10px] font-bold text-blue-500">
                                {d.forecast.toFixed(0)}
                              </span>
                            </div>
                          )}
                        </div>
                        <span className={`mt-2 text-[10px] font-medium ${d.isForecast ? 'text-blue-500' : 'text-slate-500'}`}>
                          {d.label}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="flex h-full items-center justify-center text-slate-400">
                    <p>Select an employee to view forecast</p>
                  </div>
                )}
              </div>
            </div>

            {/* KPI Analysis */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <div className="flex items-center gap-2 mb-6">
                <Target className="size-5 text-blue-600" />
                <h3 className="font-bold text-slate-900">Forecast Analysis</h3>
              </div>

              <div className="space-y-5">
                {/* Current Achievement */}
                <div>
                  <div className="flex justify-between text-sm mb-2">
                    <span className="text-slate-600">Current KPI Achievement</span>
                    <span className="font-bold text-blue-900">{currentKpi !== null ? currentKpi.toFixed(0) : 0}%</span>
                  </div>
                  <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-900 rounded-full" style={{ width: `${currentKpi || 0}%` }} />
                  </div>
                </div>

                {/* Forecast Achievement */}
                <div>
                  <div className="flex justify-between text-sm mb-2">
                    <span className="text-slate-600">Forecast KPI Achievement</span>
                    <span className="font-bold text-emerald-600">{forecastResult !== null ? forecastResult.toFixed(0) : 0}%</span>
                  </div>
                  <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${forecastResult || 0}%` }} />
                  </div>
                </div>

                {/* Expected Achievement */}
                <div className="pt-4 border-t border-slate-100">
                  <div className="flex justify-between text-sm mb-2">
                    <span className="text-slate-600">Expected Achievement Rate</span>
                    <span className="font-bold text-blue-600">
                      {forecastResult !== null && currentKpi !== null 
                        ? Math.min(100, ((forecastResult / 100) * 100)).toFixed(0) 
                        : 0}%
                    </span>
                  </div>
                  <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-blue-500 rounded-full" style={{ width: `${forecastResult || 0}%` }} />
                  </div>
                </div>

                {/* Accuracy */}
                {forecastAccuracy !== null && (
                  <div className="pt-4 border-t border-slate-100">
                    <div className="flex justify-between text-sm mb-2">
                      <span className="text-slate-600">Prediction Accuracy</span>
                      <span className="font-bold text-purple-600">{forecastAccuracy.toFixed(0)}%</span>
                    </div>
                    <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                      <div className="h-full bg-purple-500 rounded-full" style={{ width: `${forecastAccuracy}%` }} />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Column */}
          <div className="space-y-6">
            {/* Review Actions */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <div className="flex items-center gap-2 mb-6">
                <FileText className="size-5 text-blue-600" />
                <h3 className="font-bold text-slate-900">Review Actions</h3>
              </div>

              <div className="space-y-4">
                {/* Record Actual KPI */}
                <div className="p-4 bg-blue-50 rounded-xl border border-blue-200">
                  <h4 className="font-semibold text-slate-900 mb-2">Record Actual KPI</h4>
                  <p className="text-sm text-slate-600 mb-4">Record the actual KPI score for evaluation</p>
                  <button
                    onClick={() => setRecordModalOpen(true)}
                    className="w-full bg-blue-900 text-white py-2.5 rounded-lg font-semibold hover:bg-blue-800 transition-colors"
                  >
                    Record KPI
                  </button>
                </div>

                {/* Check Forecast Error */}
                <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                  <h4 className="font-semibold text-slate-900 mb-2">Check Forecast Error</h4>
                  <p className="text-sm text-slate-600 mb-2">
                    Compare predicted vs actual KPI
                  </p>
                  {forecastAccuracy !== null ? (
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-slate-600">Accuracy:</span>
                      <span className={`text-lg font-bold ${forecastAccuracy >= 80 ? 'text-emerald-600' : 'text-amber-600'}`}>
                        {forecastAccuracy.toFixed(1)}%
                      </span>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">Insufficient data for comparison</p>
                  )}
                </div>
              </div>
            </div>

            {/* Next Steps */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <div className="flex items-center gap-2 mb-6">
                <Zap className="size-5 text-blue-600" />
                <h3 className="font-bold text-slate-900">Next Steps</h3>
              </div>

              <div className="space-y-3">
                <div className="flex items-start gap-3 p-3 bg-slate-50 rounded-lg">
                  <CheckCircle2 className="size-5 text-emerald-600 mt-0.5" />
                  <div>
                    <p className="font-medium text-slate-900">Review Drivers</p>
                    <p className="text-sm text-slate-500">Analyze productivity & attendance</p>
                  </div>
                </div>
                
                <div className="flex items-start gap-3 p-3 bg-slate-50 rounded-lg">
                  <Clock className="size-5 text-blue-600 mt-0.5" />
                  <div>
                    <p className="font-medium text-slate-900">Update Model</p>
                    <p className="text-sm text-slate-500">Retrain with new data</p>
                  </div>
                </div>
                
                <div className="flex items-start gap-3 p-3 bg-slate-50 rounded-lg">
                  <Download className="size-5 text-purple-600 mt-0.5" />
                  <div>
                    <p className="font-medium text-slate-900">Export Report</p>
                    <p className="text-sm text-slate-500">Download forecast analysis</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Forecast Notes */}
            <div className="bg-gradient-to-br from-blue-900 to-blue-800 rounded-2xl shadow-sm p-6 text-white">
              <div className="flex items-center gap-2 mb-4">
                <MessageSquare className="size-5 text-blue-300" />
                <h3 className="font-bold text-blue-100">Forecast Notes</h3>
              </div>
              
              <div className="bg-white/10 rounded-xl p-4 backdrop-blur-sm">
                <p className="text-sm leading-relaxed text-blue-50">{forecastNotes}</p>
              </div>
              
              {historicalScores.length < 3 && (
                <div className="mt-4 p-3 bg-amber-500/20 rounded-lg flex items-start gap-2">
                  <AlertTriangle className="size-4 text-amber-300 mt-0.5" />
                  <p className="text-xs text-amber-100">
                    Need at least 3 days of KPI records for accurate forecasting. Current: {historicalScores.length} days.
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Record KPI Modal */}
      {recordModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl font-bold text-slate-900">Record Actual KPI</h2>
              <button onClick={() => setRecordModalOpen(false)} className="p-2 hover:bg-slate-100 rounded-lg">
                <span className="sr-only">Close</span>
                ×
              </button>
            </div>

            <form onSubmit={handleRecordKpi} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Employee</label>
                <input
                  type="text"
                  value={selectedEmployee?.employee_name || selectedEmployeeId}
                  disabled
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">Evaluation Date</label>
                <input
                  type="date"
                  value={recordDate}
                  onChange={(e) => setRecordDate(e.target.value)}
                  required
                  className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1.5">KPI Score (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={recordScore}
                  onChange={(e) => setRecordScore(e.target.value)}
                  required
                  placeholder="Enter score (0-100)"
                  className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  type="button"
                  onClick={() => setRecordModalOpen(false)}
                  className="flex-1 px-4 py-2.5 border border-slate-300 rounded-lg font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={recordSaving}
                  className="flex-1 px-4 py-2.5 bg-blue-900 text-white rounded-lg font-semibold hover:bg-blue-800 disabled:opacity-50"
                >
                  {recordSaving ? 'Saving...' : 'Save KPI'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
