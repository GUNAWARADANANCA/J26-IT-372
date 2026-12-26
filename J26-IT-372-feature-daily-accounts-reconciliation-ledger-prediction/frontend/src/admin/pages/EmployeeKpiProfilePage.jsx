import { useState } from 'react'
import { useNavigate, useParams, useLocation } from 'react-router-dom'
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, RadarChart, Radar, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer, Area, AreaChart
} from 'recharts'
import {
  ChevronLeft, TrendingUp, Calendar, Award, Users, Target, Zap, AlertCircle,
  CheckCircle2, Clock, BookOpen, TrendingDown
} from 'lucide-react'

// Mock monthly performance data
const monthlyPerformanceData = [
  { month: 'Nov', kpi: 85.2, attendance: 95, tasks: 42 },
  { month: 'Dec 1-7', kpi: 86.5, attendance: 97, tasks: 45 },
  { month: 'Dec 8-14', kpi: 89.1, attendance: 98, tasks: 48 },
  { month: 'Dec 15-21', kpi: 91.5, attendance: 99, tasks: 52 },
  { month: 'Dec 22-24', kpi: 92.3, attendance: 100, tasks: 55 },
]

// Daily task data
const dailyTasksData = [
  { day: 'Mon', completed: 12, pending: 2 },
  { day: 'Tue', completed: 13, pending: 1 },
  { day: 'Wed', completed: 14, pending: 0 },
  { day: 'Thu', completed: 11, pending: 2 },
  { day: 'Fri', completed: 15, pending: 0 },
]

// Training participation data
const trainingData = [
  { name: 'Communication', value: 95 },
  { name: 'Customer Service', value: 88 },
  { name: 'Systems', value: 92 },
  { name: 'Postal Procedures', value: 90 },
  { name: 'Soft Skills', value: 85 },
]

// Future predictions
const futurePredictions = [
  { period: 'Week 1', forecast: 93.0 },
  { period: 'Week 2', forecast: 93.5 },
  { period: 'Week 3', forecast: 94.0 },
  { period: 'Week 4', forecast: 94.2 },
]

// Recommendation component
function Recommendation({ icon: Icon, title, description, type = 'info' }) {
  const bgColor = type === 'positive' ? 'bg-green-50' : type === 'warning' ? 'bg-amber-50' : 'bg-blue-50'
  const iconColor = type === 'positive' ? 'text-green-600' : type === 'warning' ? 'text-amber-600' : 'text-blue-600'
  const borderColor = type === 'positive' ? 'border-green-200' : type === 'warning' ? 'border-amber-200' : 'border-blue-200'

  return (
    <div className={`${bgColor} border ${borderColor} rounded-lg p-4 flex gap-3`}>
      <Icon className={`size-5 flex-shrink-0 ${iconColor} mt-0.5`} />
      <div>
        <p className="font-semibold text-slate-900 text-sm">{title}</p>
        <p className="text-slate-600 text-sm mt-1">{description}</p>
      </div>
    </div>
  )
}

// Metric card component
function MetricCard({ icon: Icon, label, value, change, unit = '' }) {
  const isPositive = change > 0

  return (
    <div className="bg-white rounded-lg border border-slate-200 p-4">
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="text-slate-600 text-sm">{label}</p>
          <p className="text-2xl font-bold text-slate-900 mt-1">{value}{unit}</p>
        </div>
        <Icon className="size-5 text-blue-600 opacity-30" />
      </div>
      <div className={`text-sm font-semibold flex items-center gap-1 ${isPositive ? 'text-green-600' : 'text-red-600'}`}>
        {isPositive ? '↑' : '↓'} {Math.abs(change)}%
      </div>
    </div>
  )
}

export default function EmployeeKpiProfilePage() {
  const navigate = useNavigate()
  const { employeeId } = useParams()
  const location = useLocation()
  const employee = location.state?.employee

  // Fallback employee data if not passed through state
  const empData = employee || {
    id: employeeId,
    name: 'Prasanna Mendis',
    role: 'Counter Clerk',
    achieved: 92.3,
    target: 90,
    status: 'Excellent',
  }

  if (!empData) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 flex items-center justify-center">
        <div className="text-center">
          <AlertCircle className="size-12 text-amber-600 mx-auto mb-4" />
          <p className="text-slate-700 font-semibold">Employee not found</p>
          <button
            onClick={() => navigate('/admin/kpi-employees')}
            className="mt-4 px-6 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            Back to Employees
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-6 py-6">
          <div className="flex items-center gap-4 mb-6">
            <button
              onClick={() => navigate('/admin/kpi-employees')}
              className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
              title="Back to Employees"
            >
              <ChevronLeft className="size-6 text-slate-600" />
            </button>
            <div className="flex-1">
              <h1 className="text-3xl font-bold text-slate-900">{empData.name}</h1>
              <p className="text-slate-600 mt-1">{empData.role} • {empData.id}</p>
            </div>
            <div className="text-right">
              <p className="text-sm text-slate-600">Current KPI Score</p>
              <p className="text-3xl font-bold text-green-600">{empData.achieved}%</p>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-6 py-8 space-y-8">
        {/* KPI Metrics Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <MetricCard
            icon={Target}
            label="Target KPI"
            value={empData.target}
            change={5.2}
            unit="%"
          />
          <MetricCard
            icon={Award}
            label="Achievement"
            value={(((empData.achieved / empData.target) * 100)).toFixed(0)}
            change={8.5}
            unit="%"
          />
          <MetricCard
            icon={TrendingUp}
            label="Productivity"
            value="8.7"
            change={2.1}
            unit="%"
          />
          <MetricCard
            icon={Calendar}
            label="Attendance"
            value="99"
            change={1.5}
            unit="%"
          />
        </div>

        {/* Charts Section */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Monthly Performance */}
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center gap-2 mb-6">
              <TrendingUp className="size-5 text-blue-600" />
              <h3 className="text-lg font-bold text-slate-900">Monthly Performance Trend</h3>
            </div>
            <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={monthlyPerformanceData} margin={{ top: 5, right: 30, left: 0, bottom: 5 }}>
                <defs>
                  <linearGradient id="colorKpi" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#1677d2" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#1677d2" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" stroke="#94a3b8" style={{ fontSize: '12px' }} />
                <YAxis stroke="#94a3b8" style={{ fontSize: '12px' }} domain={[80, 95]} />
                <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px' }} />
                <Area type="monotone" dataKey="kpi" stroke="#1677d2" fillOpacity={1} fill="url(#colorKpi)" name="KPI Score" />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Daily Task Completion */}
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center gap-2 mb-6">
              <Zap className="size-5 text-blue-600" />
              <h3 className="text-lg font-bold text-slate-900">Daily Task Completion</h3>
            </div>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={dailyTasksData} margin={{ top: 5, right: 30, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="day" stroke="#94a3b8" style={{ fontSize: '12px' }} />
                <YAxis stroke="#94a3b8" style={{ fontSize: '12px' }} />
                <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px' }} />
                <Legend />
                <Bar dataKey="completed" fill="#10b981" name="Completed" />
                <Bar dataKey="pending" fill="#f59e0b" name="Pending" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Training & Predictions Row */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Training Participation */}
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center gap-2 mb-6">
              <BookOpen className="size-5 text-blue-600" />
              <h3 className="text-lg font-bold text-slate-900">Training Participation</h3>
            </div>
            <ResponsiveContainer width="100%" height={300}>
              <RadarChart data={trainingData}>
                <PolarGrid stroke="#e2e8f0" />
                <PolarAngleAxis dataKey="name" stroke="#94a3b8" style={{ fontSize: '12px' }} />
                <PolarRadiusAxis angle={90} domain={[0, 100]} stroke="#94a3b8" style={{ fontSize: '11px' }} />
                <Radar name="Score" dataKey="value" stroke="#1677d2" fill="#1677d2" fillOpacity={0.6} />
                <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px' }} />
              </RadarChart>
            </ResponsiveContainer>
          </div>

          {/* Future KPI Forecast */}
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center gap-2 mb-6">
              <TrendingUp className="size-5 text-blue-600" />
              <h3 className="text-lg font-bold text-slate-900">Future KPI Forecast</h3>
            </div>
            <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={futurePredictions} margin={{ top: 5, right: 30, left: -20, bottom: 5 }}>
                <defs>
                  <linearGradient id="colorForecast" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="period" stroke="#94a3b8" style={{ fontSize: '12px' }} />
                <YAxis stroke="#94a3b8" style={{ fontSize: '12px' }} domain={[92, 95]} />
                <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px' }} />
                <Area type="monotone" dataKey="forecast" stroke="#10b981" fill="url(#colorForecast)" name="Forecast" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Performance Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Attendance & Punctuality */}
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <Calendar className="size-5 text-blue-600" />
              <h3 className="font-bold text-slate-900">Attendance & Punctuality</h3>
            </div>
            <div className="space-y-3">
              <div>
                <p className="text-sm text-slate-600 mb-1">Overall Attendance</p>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div className="h-full bg-green-500" style={{ width: '99%' }} />
                  </div>
                  <span className="text-sm font-bold text-slate-900">99%</span>
                </div>
              </div>
              <div>
                <p className="text-sm text-slate-600 mb-1">On-Time Arrivals</p>
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-2 bg-slate-200 rounded-full overflow-hidden">
                    <div className="h-full bg-green-500" style={{ width: '98%' }} />
                  </div>
                  <span className="text-sm font-bold text-slate-900">98%</span>
                </div>
              </div>
              <div className="mt-4 p-3 bg-green-50 rounded-lg border border-green-200">
                <p className="text-sm text-green-700 font-semibold flex items-center gap-2">
                  <CheckCircle2 className="size-4" /> Excellent punctuality record
                </p>
              </div>
            </div>
          </div>

          {/* Productivity Metrics */}
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <Zap className="size-5 text-blue-600" />
              <h3 className="font-bold text-slate-900">Productivity Metrics</h3>
            </div>
            <div className="space-y-3">
              <div>
                <p className="text-sm text-slate-600 mb-1">Tasks Completed Today</p>
                <p className="text-3xl font-bold text-slate-900">15</p>
              </div>
              <div>
                <p className="text-sm text-slate-600 mb-1">Weekly Average</p>
                <p className="text-2xl font-bold text-blue-600">12.8</p>
              </div>
              <div className="mt-4 p-3 bg-blue-50 rounded-lg border border-blue-200">
                <p className="text-sm text-blue-700 font-semibold flex items-center gap-2">
                  <TrendingUp className="size-4" /> +8.7% vs last month
                </p>
              </div>
            </div>
          </div>

          {/* Performance Status */}
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <Award className="size-5 text-blue-600" />
              <h3 className="font-bold text-slate-900">Performance Status</h3>
            </div>
            <div className="space-y-3">
              <div>
                <span className="inline-block px-3 py-1 bg-green-100 text-green-700 text-sm font-semibold rounded-full">
                  Excellent
                </span>
              </div>
              <div>
                <p className="text-sm text-slate-600">Overall Rating</p>
                <div className="flex items-center gap-1 mt-1">
                  {[...Array(5)].map((_, i) => (
                    <span key={i} className="text-lg">⭐</span>
                  ))}
                </div>
              </div>
              <div className="mt-4 p-3 bg-amber-50 rounded-lg border border-amber-200">
                <p className="text-sm text-amber-700 font-semibold">Ranking: Top 5% of team</p>
              </div>
            </div>
          </div>
        </div>

        {/* Performance Improvement Recommendations */}
        <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <AlertCircle className="size-5 text-blue-600" />
            <h3 className="text-lg font-bold text-slate-900">Performance Improvement Recommendations</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Recommendation
              icon={CheckCircle2}
              title="Maintain Excellence"
              description="Employee is performing at top level. Continue current practices and consider for leadership training"
              type="positive"
            />
            <Recommendation
              icon={TrendingUp}
              title="Growth Opportunity"
              description="Strong consistent performance suggests readiness for advanced responsibilities or team lead position"
              type="positive"
            />
            <Recommendation
              icon={BookOpen}
              title="Advanced Training"
              description="Consider enrollment in specialized training programs to broaden skill set and expertise"
              type="info"
            />
            <Recommendation
              icon={Users}
              title="Mentorship Role"
              description="Outstanding performer - ideal candidate to mentor junior team members and contribute to team development"
              type="positive"
            />
          </div>
        </div>

        {/* Back Button */}
        <div className="flex gap-4">
          <button
            onClick={() => navigate('/admin/kpi-employees')}
            className="flex items-center gap-2 px-6 py-3 bg-slate-200 hover:bg-slate-300 text-slate-900 font-semibold rounded-lg transition-colors"
          >
            <ChevronLeft className="size-4" />
            Back to Employees List
          </button>
          <button
            onClick={() => navigate('/admin/kpi-dashboard')}
            className="flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg transition-colors"
          >
            Back to Dashboard
          </button>
        </div>
      </div>
    </div>
  )
}
