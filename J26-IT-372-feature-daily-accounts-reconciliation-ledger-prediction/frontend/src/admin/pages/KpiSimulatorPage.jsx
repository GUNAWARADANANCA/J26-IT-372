import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  BarChart3,
  ChevronRight,
  Clock,
  LogOut,
  RefreshCw,
  Save,
  Sliders,
  TrendingUp,
  Users,
  X,
  Plus,
  Edit2,
  Trash2,
  Check,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Circle,
} from 'lucide-react'
import { useAuth } from '../data/auth'
import { getEmployeeDashboard, list } from '../data/repository'

const weekLabels = ['Week 1', 'Week 2', 'Week 3', 'Week 4']

// Sample tasks data
const sampleTasks = [
  { id: 1, name: 'Payment API integration', status: 'Pending', priority: 'High', dueDate: '2026-12-28', progress: 75 },
  { id: 2, name: 'Fix login timeout bug', status: 'Pending', priority: 'High', dueDate: '2026-12-29', progress: 60 },
  { id: 3, name: 'Unit tests for reports', status: 'Pending', priority: 'Medium', dueDate: '2026-12-31', progress: 50 },
  { id: 4, name: 'Database backup script', status: 'Assigned', priority: 'Medium', dueDate: '2027-01-04', progress: 0 },
  { id: 5, name: 'API documentation', status: 'Assigned', priority: 'Low', dueDate: '2027-01-06', progress: 0 },
  { id: 6, name: 'Dashboard redesign', status: 'Completed', priority: 'High', dueDate: '2026-12-18', progress: 100 },
  { id: 7, name: 'Code review, sprint 12', status: 'Completed', priority: 'Medium', dueDate: '2026-12-16', progress: 100 },
]

function calculateSimulatedKPI(baselineKPI, workloadChange, extraHours, absenceRate) {
  const base = baselineKPI || 85
  
  // Calculate impact of workload change (±20% max effect)
  const workloadImpact = (workloadChange / 100) * 0.2
  
  // Calculate impact of extra hours (each hour adds up to 0.5% to max 2.5%)
  const hoursImpact = Math.min(extraHours * 0.005, 0.025)
  
  // Calculate impact of absence (each % reduces by 0.3% to max -6%)
  const absenceImpact = Math.min(absenceRate * -0.003, -0.06)
  
  // Total impact and final simulated KPI
  const totalImpact = workloadImpact + hoursImpact + absenceImpact
  const simulated = Math.max(50, Math.min(100, base + (totalImpact * 100)))
  
  return {
    simulated: Number(simulated.toFixed(1)),
    change: Number((simulated - base).toFixed(1)),
    workloadImpact: Number((workloadImpact * 100).toFixed(1)),
    hoursImpact: Number((hoursImpact * 100).toFixed(1)),
    absenceImpact: Number((absenceImpact * 100).toFixed(1))
  }
}

function calculateWeeklyForecast(currentKPI, simulatedKPI) {
  const weeks = weekLabels.map((label, idx) => {
    const weekNum = idx + 1
    // Simulate gradual transition from current to simulated KPI
    const transition = weekNum / 4 // 25% each week
    const forecast = currentKPI + (simulatedKPI - currentKPI) * transition
    
    return {
      week: label,
      current: Number((currentKPI + (weekNum * 0.1)).toFixed(1)), // Slight growth
      simulated: Number(forecast.toFixed(1))
    }
  })
  return weeks
}

export default function KpiSimulatorPage() {
  const { user, logout } = useAuth()
  
  // Tab state
  const [activeTab, setActiveTab] = useState('profile') // 'profile' or 'performance'
  
  // Task state
  const [tasks, setTasks] = useState(sampleTasks)
  const [filterStatus, setFilterStatus] = useState('All')
  const [editingTask, setEditingTask] = useState(null)
  const [showAddTask, setShowAddTask] = useState(false)
  const [newTaskName, setNewTaskName] = useState('')
  const [newTaskPriority, setNewTaskPriority] = useState('Medium')
  const [newTaskDueDate, setNewTaskDueDate] = useState('')
  
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  
  // Scenario state
  const [selectedScenario, setSelectedScenario] = useState('no-change')
  const [workloadChange, setWorkloadChange] = useState(0)
  const [extraHours, setExtraHours] = useState(0)
  const [absenceRate, setAbsenceRate] = useState(0)
  
  // Saved scenarios
  const [savedScenarios, setSavedScenarios] = useState([])
  const [scenarioName, setScenarioName] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')
    
    getEmployeeDashboard({ year: new Date().getFullYear(), month: new Date().getMonth() + 1 })
      .then((dashData) => {
        if (!cancelled) setDashboard(dashData)
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || 'Could not load dashboard data.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    
    return () => { cancelled = true }
  }, [])

  const employee = dashboard?.employee || {
    employee_id: 'EMP-1042',
    employee_name: 'Nimal Perera',
    designation: 'Software engineer',
    post_office: 'Product team',
    profile_image: null,
  }
  const performance = dashboard?.performance
  const currentKpi = performance?.current?.kpi_score || 86
  
  const fullName = employee?.employee_name || user?.full_name || user?.username || 'Employee'
  const firstName = fullName.split(' ')[0]
  
  // Task summary calculations
  const taskSummary = useMemo(() => {
    return {
      assigned: tasks.filter(t => t.status === 'Assigned').length,
      pending: tasks.filter(t => t.status === 'Pending').length,
      completed: tasks.filter(t => t.status === 'Completed').length,
      kpiScore: currentKpi,
    }
  }, [tasks, currentKpi])

  // Filtered tasks
  const filteredTasks = useMemo(() => {
    if (filterStatus === 'All') return tasks
    return tasks.filter(t => t.status === filterStatus)
  }, [tasks, filterStatus])
  
  // Apply scenario presets
  useEffect(() => {
    switch (selectedScenario) {
      case 'no-change':
        setWorkloadChange(0)
        setExtraHours(0)
        setAbsenceRate(0)
        break
      case 'busy-season':
        setWorkloadChange(25)
        setExtraHours(10)
        setAbsenceRate(2)
        break
      case 'staff-absence':
        setWorkloadChange(15)
        setExtraHours(5)
        setAbsenceRate(15)
        break
      case 'lighter-load':
        setWorkloadChange(-20)
        setExtraHours(0)
        setAbsenceRate(5)
        break
    }
  }, [selectedScenario])

  // Calculate simulated KPI
  const simulation = useMemo(() => {
    return calculateSimulatedKPI(currentKpi, workloadChange, extraHours, absenceRate)
  }, [currentKpi, workloadChange, extraHours, absenceRate])

  // Calculate weekly forecast
  const weeklyForecast = useMemo(() => {
    return calculateWeeklyForecast(currentKpi, simulation.simulated)
  }, [currentKpi, simulation.simulated])

  function refreshData() {
    setRefreshing(true)
    // Reload page
    window.location.reload()
  }

  function resetScenario() {
    setSelectedScenario('no-change')
    setScenarioName('')
  }

  function saveScenario() {
    if (!scenarioName.trim()) {
      alert('Please enter a name for this scenario')
      return
    }
    
    const newScenario = {
      id: Date.now(),
      name: scenarioName,
      scenario: selectedScenario,
      workloadChange,
      extraHours,
      absenceRate,
      currentKpi,
      simulatedKpi: simulation.simulated,
      change: simulation.change,
      timestamp: new Date().toLocaleString()
    }
    
    setSavedScenarios(prev => [newScenario, ...prev])
    setScenarioName('')
  }

  function removeScenario(id) {
    setSavedScenarios(prev => prev.filter(s => s.id !== id))
  }

  function applySavedScenario(scenario) {
    setSelectedScenario(scenario.scenario)
    setWorkloadChange(scenario.workloadChange)
    setExtraHours(scenario.extraHours)
    setAbsenceRate(scenario.absenceRate)
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-blue-100 flex items-center justify-center">
            <div className="w-8 h-8 border-2 border-blue-600 border-t-transparent rounded-full animate-spin" />
          </div>
          <p className="text-slate-600 font-medium">Loading KPI Simulator...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Top Navigation */}
      <nav className="bg-blue-900 text-white shadow-lg">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-8">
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
                <Link to="/kpi-simulator" className="px-4 py-2 rounded-lg bg-white/10 font-medium text-sm">
                  KPI Simulator
                </Link>
                <Link to="/work-allocation" className="px-4 py-2 rounded-lg hover:bg-white/10 font-medium text-sm transition-colors">
                  Work Allocation
                </Link>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button onClick={refreshData} disabled={refreshing} className="p-2 rounded-lg hover:bg-white/10 transition-colors" title="Refresh">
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
        {/* Dashboard Header */}
        <div className="mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">KPI Simulator</h1>
              <p className="text-slate-600 mt-1">{fullName} • {employee?.designation || 'Counter Clerk'}</p>
            </div>
            
            <div className="flex items-center gap-2 bg-amber-100 text-amber-800 px-3 py-1.5 rounded-lg text-sm font-medium">
              <span className="text-xs">⚠</span>
              <span>Demo formula: replace with your KPI model</span>
            </div>
          </div>
        </div>

        {/* Main Grid */}
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Left Column - Scenario Builder */}
          <div className="lg:col-span-2 space-y-6">
            {/* Build a Scenario Card */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <div className="flex items-center gap-2 mb-6">
                <Sliders className="size-5 text-blue-600" />
                <h2 className="text-xl font-bold text-slate-900">Build a scenario</h2>
              </div>

              {/* Scenario Selection */}
              <div className="mb-8">
                <p className="text-sm font-medium text-slate-700 mb-3">Select scenario</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <button
                    onClick={() => setSelectedScenario('no-change')}
                    className={`px-4 py-3 rounded-lg border text-sm font-medium transition-colors ${
                      selectedScenario === 'no-change' 
                        ? 'bg-blue-50 border-blue-300 text-blue-700' 
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    No change
                  </button>
                  <button
                    onClick={() => setSelectedScenario('busy-season')}
                    className={`px-4 py-3 rounded-lg border text-sm font-medium transition-colors ${
                      selectedScenario === 'busy-season' 
                        ? 'bg-blue-50 border-blue-300 text-blue-700' 
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Busy season
                  </button>
                  <button
                    onClick={() => setSelectedScenario('staff-absence')}
                    className={`px-4 py-3 rounded-lg border text-sm font-medium transition-colors ${
                      selectedScenario === 'staff-absence' 
                        ? 'bg-blue-50 border-blue-300 text-blue-700' 
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Staff absence
                  </button>
                  <button
                    onClick={() => setSelectedScenario('lighter-load')}
                    className={`px-4 py-3 rounded-lg border text-sm font-medium transition-colors ${
                      selectedScenario === 'lighter-load' 
                        ? 'bg-blue-50 border-blue-300 text-blue-700' 
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    Lighter load
                  </button>
                </div>
              </div>

              {/* Interactive Sliders */}
              <div className="space-y-6">
                {/* Workload Change */}
                <div>
                  <div className="flex justify-between mb-2">
                    <span className="text-sm font-medium text-slate-700">Workload change</span>
                    <span className="text-sm font-bold text-blue-700">{workloadChange}%</span>
                  </div>
                  <input
                    type="range"
                    min="-50"
                    max="50"
                    value={workloadChange}
                    onChange={(e) => setWorkloadChange(Number(e.target.value))}
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-blue-600"
                  />
                  <div className="flex justify-between text-xs text-slate-500 mt-1">
                    <span>-50%</span>
                    <span>0%</span>
                    <span>+50%</span>
                  </div>
                </div>

                {/* Extra Working Hours */}
                <div>
                  <div className="flex justify-between mb-2">
                    <span className="text-sm font-medium text-slate-700">Extra working hours</span>
                    <span className="text-sm font-bold text-blue-700">{extraHours} hrs</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="20"
                    value={extraHours}
                    onChange={(e) => setExtraHours(Number(e.target.value))}
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-blue-600"
                  />
                  <div className="flex justify-between text-xs text-slate-500 mt-1">
                    <span>0 hrs</span>
                    <span>10 hrs</span>
                    <span>20 hrs</span>
                  </div>
                </div>

                {/* Absence Rate */}
                <div>
                  <div className="flex justify-between mb-2">
                    <span className="text-sm font-medium text-slate-700">Absence rate</span>
                    <span className="text-sm font-bold text-blue-700">{absenceRate}%</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="30"
                    value={absenceRate}
                    onChange={(e) => setAbsenceRate(Number(e.target.value))}
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:h-4 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-blue-600"
                  />
                  <div className="flex justify-between text-xs text-slate-500 mt-1">
                    <span>0%</span>
                    <span>15%</span>
                    <span>30%</span>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-3 mt-8 pt-6 border-t border-slate-100">
                <div className="flex-1">
                  <input
                    type="text"
                    value={scenarioName}
                    onChange={(e) => setScenarioName(e.target.value)}
                    placeholder="Enter scenario name"
                    className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  />
                </div>
                <button
                  onClick={saveScenario}
                  className="px-5 py-2.5 bg-blue-600 text-white rounded-lg font-semibold text-sm hover:bg-blue-700 transition-colors flex items-center gap-2"
                >
                  <Save className="size-4" />
                  Save to compare
                </button>
                <button
                  onClick={resetScenario}
                  className="px-5 py-2.5 bg-white border border-slate-300 text-slate-700 rounded-lg font-medium text-sm hover:bg-slate-50 transition-colors"
                >
                  Reset
                </button>
              </div>
            </div>

            {/* Weekly Forecast Chart */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <div className="flex items-center justify-between mb-6">
                <div className="flex items-center gap-2">
                  <BarChart3 className="size-5 text-blue-600" />
                  <h2 className="text-xl font-bold text-slate-900">Weekly forecast</h2>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="flex items-center gap-1.5">
                    <div className="w-3 h-0.5 bg-blue-900"></div>
                    Current KPI
                  </span>
                  <span className="flex items-center gap-1.5">
                    <div className="w-3 h-0.5 bg-blue-400 border-2 border-dashed border-blue-400"></div>
                    Simulated KPI
                  </span>
                </div>
              </div>

              {/* Simple Line Chart */}
              <div className="h-64">
                <div className="flex h-full items-end justify-between">
                  {weeklyForecast.map((week, idx) => {
                    const maxValue = Math.max(...weeklyForecast.map(w => Math.max(w.current, w.simulated)))
                    const scale = 200 / maxValue
                    
                    return (
                      <div key={week.week} className="flex-1 flex flex-col items-center px-2">
                        {/* Lines */}
                        <div className="relative w-full flex justify-center mb-2">
                          {/* Current KPI line */}
                          <div
                            className="absolute w-0.5 bg-blue-900 rounded-full"
                            style={{ height: `${week.current * scale}px`, bottom: 0 }}
                          />
                          
                          {/* Simulated KPI line (dashed) */}
                          <div
                            className="absolute w-0.5 bg-blue-400 border-2 border-dashed border-blue-400 rounded-full"
                            style={{ height: `${week.simulated * scale}px`, bottom: 0, left: '50%', transform: 'translateX(-50%)' }}
                          />
                        </div>
                        
                        {/* Labels */}
                        <div className="text-center">
                          <div className="text-xs text-slate-500 mb-1">{week.week}</div>
                          <div className="text-xs font-medium text-blue-900">{week.current}%</div>
                          <div className="text-xs font-medium text-blue-400">{week.simulated}%</div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              {/* Effect Summary */}
              <div className="mt-6 pt-6 border-t border-slate-100">
                <p className="text-sm font-medium text-slate-700 mb-3">Effect summary</p>
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-blue-50 rounded-lg p-3">
                    <p className="text-xs text-slate-600">Workload</p>
                    <p className={`text-sm font-bold ${simulation.workloadImpact >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                      {simulation.workloadImpact >= 0 ? '+' : ''}{simulation.workloadImpact}%
                    </p>
                  </div>
                  <div className="bg-blue-50 rounded-lg p-3">
                    <p className="text-xs text-slate-600">Extra hours</p>
                    <p className={`text-sm font-bold ${simulation.hoursImpact >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                      {simulation.hoursImpact >= 0 ? '+' : ''}{simulation.hoursImpact}%
                    </p>
                  </div>
                  <div className="bg-blue-50 rounded-lg p-3">
                    <p className="text-xs text-slate-600">Absence rate</p>
                    <p className={`text-sm font-bold ${simulation.absenceImpact >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                      {simulation.absenceImpact >= 0 ? '+' : ''}{simulation.absenceImpact}%
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column */}
          <div className="space-y-6">
            {/* KPI Summary Cards */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <h2 className="text-lg font-bold text-slate-900 mb-6">KPI Summary</h2>
              
              <div className="space-y-4">
                <div className="bg-blue-50 rounded-xl p-4">
                  <p className="text-xs text-slate-600">Current KPI</p>
                  <p className="text-3xl font-bold text-blue-900">{Number(currentKpi).toFixed(1)}%</p>
                </div>
                
                <div className="bg-emerald-50 rounded-xl p-4">
                  <p className="text-xs text-slate-600">Simulated KPI</p>
                  <p className="text-3xl font-bold text-emerald-600">{simulation.simulated}%</p>
                </div>
                
                <div className={`rounded-xl p-4 ${simulation.change >= 0 ? 'bg-emerald-50' : 'bg-red-50'}`}>
                  <p className="text-xs text-slate-600">Change</p>
                  <div className="flex items-center gap-2">
                    <p className={`text-3xl font-bold ${simulation.change >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                      {simulation.change >= 0 ? '+' : ''}{simulation.change}
                    </p>
                    {simulation.change >= 0 ? (
                      <TrendingUp className="size-6 text-emerald-600" />
                    ) : (
                      <span className="text-red-600 text-2xl">↓</span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Saved Scenarios */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-lg font-bold text-slate-900">Saved scenarios</h2>
                {savedScenarios.length > 0 && (
                  <span className="bg-blue-100 text-blue-700 text-xs font-bold px-2 py-1 rounded-full">
                    {savedScenarios.length}
                  </span>
                )}
              </div>

              {savedScenarios.length > 0 ? (
                <div className="space-y-3">
                  {savedScenarios.map((scenario) => (
                    <div key={scenario.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-medium text-slate-900 truncate">{scenario.name}</p>
                          <div className="flex items-center gap-3 mt-1">
                            <span className="text-xs text-slate-500">Change: </span>
                            <span className={`text-xs font-bold ${scenario.change >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                              {scenario.change >= 0 ? '+' : ''}{scenario.change}%
                            </span>
                          </div>
                          <p className="text-[10px] text-slate-500 mt-1">{scenario.timestamp}</p>
                        </div>
                        <div className="flex gap-1">
                          <button
                            onClick={() => applySavedScenario(scenario)}
                            className="p-1.5 rounded-md bg-blue-100 text-blue-600 hover:bg-blue-200 transition-colors"
                            title="Apply"
                          >
                            <ChevronRight className="size-3" />
                          </button>
                          <button
                            onClick={() => removeScenario(scenario.id)}
                            className="p-1.5 rounded-md bg-red-100 text-red-600 hover:bg-red-200 transition-colors"
                            title="Remove"
                          >
                            <X className="size-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="py-8 text-center">
                  <div className="w-16 h-16 mx-auto mb-3 rounded-full bg-blue-100 flex items-center justify-center">
                    <Save className="size-8 text-blue-400" />
                  </div>
                  <p className="text-sm text-slate-600">No saved scenarios yet</p>
                  <p className="text-xs text-slate-500 mt-1">Click "Save to compare" to save scenarios here</p>
                </div>
              )}
            </div>

            {/* Quick Navigation */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
              <h3 className="text-sm font-bold text-slate-900 mb-4">Quick navigation</h3>
              <div className="space-y-2">
                <Link
                  to="/employee-dashboard"
                  className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 hover:bg-slate-100 transition-colors"
                >
                  <span className="text-sm font-medium text-slate-900">Employee Dashboard</span>
                  <ChevronRight className="size-4 text-slate-400 ml-auto" />
                </Link>
                
                <Link
                  to="/kpi-forecasts"
                  className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 hover:bg-slate-100 transition-colors"
                >
                  <span className="text-sm font-medium text-slate-900">KPI Forecasts</span>
                  <ChevronRight className="size-4 text-slate-400 ml-auto" />
                </Link>
                
                <Link
                  to="/work-allocation"
                  className="flex items-center gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200 hover:bg-slate-100 transition-colors"
                >
                  <span className="text-sm font-medium text-slate-900">Work Allocation</span>
                  <ChevronRight className="size-4 text-slate-400 ml-auto" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
