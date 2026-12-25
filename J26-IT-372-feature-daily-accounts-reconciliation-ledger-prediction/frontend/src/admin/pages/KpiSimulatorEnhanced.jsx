import { useState, useEffect, useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  BarChart3,
  LogOut,
  RefreshCw,
  Save,
  Sliders,
  TrendingUp,
  X,
  Plus,
  Trash2,
  Calendar,
  CheckCircle2,
  Circle,
  AlertCircle,
} from 'lucide-react'
import { useAuth } from '../data/auth'
import { getStaffAuthToken, setStaffAuthToken, getStaffFullName } from '../data/auth'
import { getEmployeeDashboard } from '../data/repository'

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
  const workloadImpact = (workloadChange / 100) * 0.2
  const hoursImpact = Math.min(extraHours * 0.005, 0.025)
  const absenceImpact = Math.min(absenceRate * -0.003, -0.06)
  const totalImpact = workloadImpact + hoursImpact + absenceImpact
  const simulated = Math.max(50, Math.min(100, base + (totalImpact * 100)))
  
  return {
    simulated: Number(simulated.toFixed(1)),
    change: Number((simulated - base).toFixed(1)),
  }
}

function calculateWeeklyForecast(currentKPI, simulatedKPI) {
  return weekLabels.map((label, idx) => {
    const weekNum = idx + 1
    const transition = weekNum / 4
    const forecast = currentKPI + (simulatedKPI - currentKPI) * transition
    
    return {
      week: label,
      current: Number((currentKPI + (weekNum * 0.1)).toFixed(1)),
      simulated: Number(forecast.toFixed(1))
    }
  })
}

function getStatusColor(status) {
  if (status === 'Completed') return 'text-teal-600'
  if (status === 'Pending') return 'text-amber-600'
  if (status === 'Assigned') return 'text-blue-600'
  return 'text-slate-600'
}

function getPriorityColor(priority) {
  if (priority === 'High') return 'bg-red-100 text-red-700'
  if (priority === 'Medium') return 'bg-yellow-100 text-yellow-700'
  if (priority === 'Low') return 'bg-green-100 text-green-700'
  return 'bg-slate-100 text-slate-700'
}

function getProgressBarColor(status) {
  if (status === 'Completed') return 'bg-teal-500'
  if (status === 'Pending') return 'bg-amber-500'
  if (status === 'Assigned') return 'bg-slate-300'
  return 'bg-blue-500'
}

export default function KpiSimulatorEnhanced() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  
  // Check if user is staff (via staff auth token)
  const staffToken = getStaffAuthToken()
  const staffFullName = getStaffFullName()
  const isStaffUser = !!staffToken
  
  // Handle staff logout
  function handleLogout() {
    if (isStaffUser) {
      setStaffAuthToken(null)
      localStorage.removeItem('staff_username')
      localStorage.removeItem('staff_full_name')
      navigate('/staff-login')
    } else {
      logout()
    }
  }
  
  // Tab state
  const [activeTab, setActiveTab] = useState('profile')
  
  // Task state
  const [tasks, setTasks] = useState(sampleTasks)
  const [filterStatus, setFilterStatus] = useState('All')
  const [showAddTask, setShowAddTask] = useState(false)
  const [newTaskName, setNewTaskName] = useState('')
  const [newTaskPriority, setNewTaskPriority] = useState('Medium')
  const [newTaskDueDate, setNewTaskDueDate] = useState('')
  
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  
  // Scenario state
  const [selectedScenario, setSelectedScenario] = useState('no-change')
  const [workloadChange, setWorkloadChange] = useState(0)
  const [extraHours, setExtraHours] = useState(0)
  const [absenceRate, setAbsenceRate] = useState(0)
  const [savedScenarios, setSavedScenarios] = useState([])
  const [scenarioName, setScenarioName] = useState('')

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    
    getEmployeeDashboard({ year: new Date().getFullYear(), month: new Date().getMonth() + 1 })
      .then((dashData) => {
        if (!cancelled) setDashboard(dashData)
      })
      .catch((err) => {
        console.error(err)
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
    full_name: 'Nimal Perera',
  }
  const currentKpi = dashboard?.performance?.current?.kpi_score || 86
  
  // Task summary
  const taskSummary = useMemo(() => ({
    assigned: tasks.filter(t => t.status === 'Assigned').length,
    pending: tasks.filter(t => t.status === 'Pending').length,
    completed: tasks.filter(t => t.status === 'Completed').length,
    kpiScore: currentKpi,
  }), [tasks, currentKpi])

  // Filtered tasks
  const filteredTasks = useMemo(() => {
    return filterStatus === 'All' ? tasks : tasks.filter(t => t.status === filterStatus)
  }, [tasks, filterStatus])
  
  // Scenario handlers
  useEffect(() => {
    switch (selectedScenario) {
      case 'no-change':
        setWorkloadChange(0); setExtraHours(0); setAbsenceRate(0)
        break
      case 'busy-season':
        setWorkloadChange(25); setExtraHours(10); setAbsenceRate(2)
        break
      case 'staff-absence':
        setWorkloadChange(15); setExtraHours(5); setAbsenceRate(15)
        break
      case 'lighter-load':
        setWorkloadChange(-20); setExtraHours(0); setAbsenceRate(5)
        break
    }
  }, [selectedScenario])

  const simulation = useMemo(() => 
    calculateSimulatedKPI(currentKpi, workloadChange, extraHours, absenceRate),
    [currentKpi, workloadChange, extraHours, absenceRate]
  )

  const weeklyForecast = useMemo(() => 
    calculateWeeklyForecast(currentKpi, simulation.simulated),
    [currentKpi, simulation.simulated]
  )

  // Task functions
  function addTask() {
    if (!newTaskName.trim()) return
    const newTask = {
      id: Date.now(),
      name: newTaskName,
      status: 'Assigned',
      priority: newTaskPriority,
      dueDate: newTaskDueDate || new Date().toISOString().split('T')[0],
      progress: 0,
    }
    setTasks(prev => [newTask, ...prev])
    setNewTaskName('')
    setNewTaskPriority('Medium')
    setNewTaskDueDate('')
    setShowAddTask(false)
  }

  function updateTaskStatus(taskId, newStatus) {
    setTasks(prev => prev.map(t => 
      t.id === taskId ? { ...t, status: newStatus, progress: newStatus === 'Completed' ? 100 : t.progress } : t
    ))
  }

  function updateTaskProgress(taskId, newProgress) {
    setTasks(prev => prev.map(t =>
      t.id === taskId ? { ...t, progress: newProgress } : t
    ))
  }

  function updateTaskPriority(taskId, newPriority) {
    setTasks(prev => prev.map(t =>
      t.id === taskId ? { ...t, priority: newPriority } : t
    ))
  }

  function deleteTask(taskId) {
    setTasks(prev => prev.filter(t => t.id !== taskId))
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
    }
    
    setSavedScenarios(prev => [newScenario, ...prev])
    setScenarioName('')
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
            </div>

            <div className="flex items-center gap-2">
              <button className="p-2 rounded-lg hover:bg-white/10 transition-colors" title="Refresh">
                <RefreshCw className="size-5" />
              </button>
              <button onClick={handleLogout} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20 transition-colors text-sm font-medium">
                <LogOut className="size-4" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Personalized Welcome Message for Staff */}
        {isStaffUser && (
          <div className="mb-8 p-6 bg-gradient-to-r from-teal-500/10 to-blue-500/10 border border-teal-200/50 rounded-xl">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">
                  Welcome, {staffFullName}!
                </h2>
                <p className="text-slate-600 mt-1">
                  Good to see you again. Here's your Staff Dashboard.
                </p>
              </div>
              <div className="text-teal-600 text-3xl">👋</div>
            </div>
          </div>
        )}
        
        {/* Tabs */}
        <div className="flex gap-0 mb-8 bg-white rounded-t-2xl border border-slate-200 border-b-0">
          <button
            onClick={() => setActiveTab('profile')}
            className={`px-6 py-3 font-medium text-sm transition-colors border-b-2 ${
              activeTab === 'profile'
                ? 'text-teal-600 border-teal-600 bg-white'
                : 'text-slate-600 border-transparent hover:text-slate-900'
            }`}
          >
            Profile and tasks
          </button>
          <button
            onClick={() => setActiveTab('performance')}
            className={`px-6 py-3 font-medium text-sm transition-colors border-b-2 ${
              activeTab === 'performance'
                ? 'text-teal-600 border-teal-600 bg-white'
                : 'text-slate-600 border-transparent hover:text-slate-900'
            }`}
          >
            Performance and KPI
          </button>
        </div>

        {/* Profile and Tasks Tab */}
        {activeTab === 'profile' && (
          <div className="bg-white rounded-b-2xl border border-t-0 border-slate-200 p-6 space-y-6">
            {/* Employee Profile Card */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-14 h-14 rounded-full bg-teal-500 flex items-center justify-center text-white font-bold text-xl">
                  NP
                </div>
                <div className="flex-1">
                  <h2 className="text-2xl font-bold text-slate-900">{employee.employee_name}</h2>
                  <p className="text-slate-600 text-sm">{employee.designation}, {employee.post_office}. Employee ID {employee.employee_id}. Supervisor: S. Fernando</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <div className="bg-teal-50 border-2 border-teal-500 px-4 py-2 rounded-full">
                  <span className="text-teal-600 font-semibold text-sm">Status: Active</span>
                </div>
                <button className="bg-teal-600 text-white px-6 py-2 rounded-full font-semibold text-sm hover:bg-teal-700 transition-colors">
                  View performance
                </button>
              </div>
            </div>

            {/* Task Summary Cards */}
            <div className="grid grid-cols-4 gap-4">
              <div className="bg-white rounded-lg border border-slate-200 p-4">
                <p className="text-blue-600 text-3xl font-bold">{taskSummary.assigned}</p>
                <p className="text-slate-600 text-sm">Assigned, not started</p>
              </div>
              <div className="bg-white rounded-lg border border-slate-200 p-4">
                <p className="text-amber-600 text-3xl font-bold">{taskSummary.pending}</p>
                <p className="text-slate-600 text-sm">Pending, in progress</p>
              </div>
              <div className="bg-white rounded-lg border border-slate-200 p-4">
                <p className="text-teal-600 text-3xl font-bold">{taskSummary.completed}</p>
                <p className="text-slate-600 text-sm">Completed</p>
              </div>
              <div className="bg-white rounded-lg border border-slate-200 p-4">
                <p className="text-slate-900 text-3xl font-bold">{taskSummary.kpiScore}</p>
                <p className="text-slate-600 text-sm">KPI score, week 6</p>
              </div>
            </div>

            {/* Task Board */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xl font-bold text-slate-900">Task board</h3>
                <button
                  onClick={() => setShowAddTask(!showAddTask)}
                  className="flex items-center gap-2 bg-teal-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-teal-700 transition-colors"
                >
                  <Plus className="size-4" />
                  Add task
                </button>
              </div>

              {/* Filter */}
              <div className="flex gap-2">
                {['All', 'Assigned', 'Pending', 'Completed'].map(status => (
                  <button
                    key={status}
                    onClick={() => setFilterStatus(status)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                      filterStatus === status
                        ? 'bg-teal-100 text-teal-700'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {status}
                  </button>
                ))}
              </div>

              {/* Add Task Form */}
              {showAddTask && (
                <div className="bg-slate-50 rounded-lg border border-slate-200 p-4 space-y-4">
                  <div className="grid grid-cols-3 gap-4">
                    <input
                      type="text"
                      value={newTaskName}
                      onChange={(e) => setNewTaskName(e.target.value)}
                      placeholder="Task name"
                      className="col-span-2 px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                    <select
                      value={newTaskPriority}
                      onChange={(e) => setNewTaskPriority(e.target.value)}
                      className="px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                    >
                      <option>Low</option>
                      <option>Medium</option>
                      <option>High</option>
                    </select>
                  </div>
                  <input
                    type="date"
                    value={newTaskDueDate}
                    onChange={(e) => setNewTaskDueDate(e.target.value)}
                    className="w-full px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                  <div className="flex gap-2">
                    <button
                      onClick={addTask}
                      className="flex-1 bg-teal-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-teal-700 transition-colors"
                    >
                      Add
                    </button>
                    <button
                      onClick={() => setShowAddTask(false)}
                      className="flex-1 bg-slate-300 text-slate-700 px-4 py-2 rounded-lg font-medium hover:bg-slate-400 transition-colors"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              {/* Task Table */}
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Task name</th>
                      <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Status</th>
                      <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Priority</th>
                      <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Due date</th>
                      <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Progress</th>
                      <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTasks.map((task) => (
                      <tr key={task.id} className="border-b border-slate-200 hover:bg-slate-50 transition-colors">
                        <td className="px-6 py-4 text-sm font-medium text-slate-900">{task.name}</td>
                        <td className="px-6 py-4 text-sm">
                          <select
                            value={task.status}
                            onChange={(e) => updateTaskStatus(task.id, e.target.value)}
                            className={`px-3 py-1 rounded-lg border-0 text-sm font-medium cursor-pointer ${
                              task.status === 'Completed' ? 'bg-teal-100 text-teal-700' :
                              task.status === 'Pending' ? 'bg-amber-100 text-amber-700' :
                              'bg-blue-100 text-blue-700'
                            }`}
                          >
                            <option>Assigned</option>
                            <option>Pending</option>
                            <option>Completed</option>
                          </select>
                        </td>
                        <td className="px-6 py-4 text-sm">
                          <select
                            value={task.priority}
                            onChange={(e) => updateTaskPriority(task.id, e.target.value)}
                            className={`px-3 py-1 rounded-lg border-0 text-sm font-medium cursor-pointer ${getPriorityColor(task.priority)}`}
                          >
                            <option>Low</option>
                            <option>Medium</option>
                            <option>High</option>
                          </select>
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-600">{task.dueDate}</td>
                        <td className="px-6 py-4 text-sm">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 w-20 h-2 bg-slate-200 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${getProgressBarColor(task.status)}`}
                                style={{ width: `${task.progress}%` }}
                              />
                            </div>
                            <span className="text-xs font-medium text-slate-600">{task.progress}%</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-sm">
                          <button
                            onClick={() => deleteTask(task.id)}
                            className="text-red-600 hover:text-red-800 transition-colors"
                          >
                            <Trash2 className="size-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <p className="text-xs text-slate-500 mt-4">All names and figures are sample data.</p>
          </div>
        )}

        {/* Performance and KPI Tab */}
        {activeTab === 'performance' && (
          <div className="bg-white rounded-b-2xl border border-t-0 border-slate-200 p-6 space-y-6">
            <div className="grid gap-6 lg:grid-cols-3">
              {/* Left Column - Scenario Builder */}
              <div className="lg:col-span-2 space-y-6">
                {/* Build a Scenario */}
                <div className="bg-white rounded-lg border border-slate-200 p-6">
                  <h2 className="text-xl font-bold text-slate-900 mb-6">Build a scenario</h2>

                  {/* Scenario Selection */}
                  <div className="mb-8">
                    <p className="text-sm font-medium text-slate-700 mb-3">Select scenario</p>
                    <div className="grid grid-cols-4 gap-2">
                      {['no-change', 'busy-season', 'staff-absence', 'lighter-load'].map((scenario) => (
                        <button
                          key={scenario}
                          onClick={() => setSelectedScenario(scenario)}
                          className={`px-4 py-3 rounded-lg border text-sm font-medium transition-colors ${
                            selectedScenario === scenario
                              ? 'bg-blue-50 border-blue-300 text-blue-700'
                              : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {scenario === 'no-change' && 'No change'}
                          {scenario === 'busy-season' && 'Busy season'}
                          {scenario === 'staff-absence' && 'Staff absence'}
                          {scenario === 'lighter-load' && 'Lighter load'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Sliders */}
                  <div className="space-y-6">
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
                        className="w-full"
                      />
                    </div>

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
                        className="w-full"
                      />
                    </div>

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
                        className="w-full"
                      />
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
                        className="w-full px-4 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                    <button
                      onClick={saveScenario}
                      className="px-5 py-2.5 bg-blue-600 text-white rounded-lg font-semibold text-sm hover:bg-blue-700 transition-colors flex items-center gap-2"
                    >
                      <Save className="size-4" />
                      Save
                    </button>
                  </div>
                </div>

                {/* Weekly Forecast */}
                <div className="bg-white rounded-lg border border-slate-200 p-6">
                  <h2 className="text-xl font-bold text-slate-900 mb-6">Weekly forecast</h2>
                  <div className="h-64 flex items-end justify-between">
                    {weeklyForecast.map((week) => {
                      const maxValue = Math.max(...weeklyForecast.map(w => Math.max(w.current, w.simulated)))
                      const scale = 200 / maxValue
                      
                      return (
                        <div key={week.week} className="flex-1 flex flex-col items-center px-2">
                          <div className="relative w-full h-48 flex justify-center items-end">
                            <div
                              className="w-1 bg-blue-900 rounded-t"
                              style={{ height: `${week.current * scale}px` }}
                            />
                            <div
                              className="w-1 bg-blue-400 rounded-t border-t-2 border-blue-400"
                              style={{ height: `${week.simulated * scale}px`, marginLeft: '8px' }}
                            />
                          </div>
                          <div className="text-center mt-2">
                            <div className="text-xs text-slate-500 mb-1">{week.week}</div>
                            <div className="text-xs font-medium text-blue-900">{week.current}%</div>
                            <div className="text-xs font-medium text-blue-400">{week.simulated}%</div>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Right Column - Summary */}
              <div className="space-y-6">
                <div className="bg-white rounded-lg border border-slate-200 p-6">
                  <h2 className="text-lg font-bold text-slate-900 mb-6">KPI Summary</h2>
                  
                  <div className="space-y-4">
                    <div className="bg-blue-50 rounded-lg p-4">
                      <p className="text-xs text-slate-600">Current KPI</p>
                      <p className="text-3xl font-bold text-blue-900">{Number(currentKpi).toFixed(1)}%</p>
                    </div>
                    
                    <div className="bg-emerald-50 rounded-lg p-4">
                      <p className="text-xs text-slate-600">Simulated KPI</p>
                      <p className="text-3xl font-bold text-emerald-600">{simulation.simulated}%</p>
                    </div>
                    
                    <div className={`rounded-lg p-4 ${simulation.change >= 0 ? 'bg-emerald-50' : 'bg-red-50'}`}>
                      <p className="text-xs text-slate-600">Change</p>
                      <p className={`text-3xl font-bold ${simulation.change >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                        {simulation.change >= 0 ? '+' : ''}{simulation.change}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Saved Scenarios */}
                {savedScenarios.length > 0 && (
                  <div className="bg-white rounded-lg border border-slate-200 p-6">
                    <h2 className="text-lg font-bold text-slate-900 mb-4">Saved scenarios</h2>
                    <div className="space-y-3">
                      {savedScenarios.map((scenario) => (
                        <div key={scenario.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                          <p className="text-sm font-medium text-slate-900">{scenario.name}</p>
                          <p className={`text-xs font-bold mt-1 ${scenario.change >= 0 ? 'text-emerald-600' : 'text-red-600'}`}>
                            Change: {scenario.change >= 0 ? '+' : ''}{scenario.change}%
                          </p>
                          <button
                            onClick={() => applySavedScenario(scenario)}
                            className="mt-2 w-full bg-blue-600 text-white px-3 py-2 rounded text-xs font-medium hover:bg-blue-700 transition-colors"
                          >
                            Apply
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
