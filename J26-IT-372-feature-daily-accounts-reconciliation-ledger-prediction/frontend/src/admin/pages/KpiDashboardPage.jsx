import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  LineChart, Line, BarChart, Bar, PieChart, Pie, Cell, PieChart as GaugeChart,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  ScatterChart, Scatter
} from 'recharts'
import {
  TrendingUp, Users, Target, Zap, Award, Calendar, MapPin, Building2,
  ArrowRight, ChevronRight, AlertCircle, CheckCircle2, Info
} from 'lucide-react'

// Sample employee data
const employeesData = [
  { id: 'EMP001', name: 'Prasanna Mendis', role: 'Counter Clerk', achieved: 92.3, target: 90, status: 'Excellent' },
  { id: 'EMP002', name: 'Nuwan Silva', role: 'Accounting Officer', achieved: 88.5, target: 85, status: 'Very Good' },
  { id: 'EMP003', name: 'Kamal Fernando', role: 'Postmaster', achieved: 95.1, target: 90, status: 'Excellent' },
  { id: 'EMP004', name: 'Anura Perera', role: 'Postal Worker', achieved: 86.7, target: 85, status: 'Good' },
  { id: 'EMP005', name: 'Sudha Wijesinghe', role: 'Counter Clerk', achieved: 90.2, target: 90, status: 'Excellent' },
  { id: 'EMP006', name: 'Ravi Kumar', role: 'Accounting Officer', achieved: 87.5, target: 85, status: 'Very Good' },
  { id: 'EMP007', name: 'Sarah Johnson', role: 'Postmaster', achieved: 93.8, target: 90, status: 'Excellent' },
  { id: 'EMP008', name: 'Miguel Santos', role: 'Postal Worker', achieved: 84.3, target: 85, status: 'Good' },
  { id: 'EMP009', name: 'Priya Sharma', role: 'Counter Clerk', achieved: 91.6, target: 90, status: 'Excellent' },
  { id: 'EMP010', name: 'James Wilson', role: 'Accounting Officer', achieved: 89.4, target: 85, status: 'Very Good' },
  { id: 'EMP011', name: 'Maria Garcia', role: 'Postmaster', achieved: 94.2, target: 90, status: 'Excellent' },
  { id: 'EMP012', name: 'Ahmed Hassan', role: 'Postal Worker', achieved: 85.9, target: 85, status: 'Good' },
  { id: 'EMP013', name: 'Lisa Anderson', role: 'Counter Clerk', achieved: 92.7, target: 90, status: 'Excellent' },
  { id: 'EMP014', name: 'Chen Wei', role: 'Accounting Officer', achieved: 88.1, target: 85, status: 'Very Good' },
  { id: 'EMP015', name: 'Anna Kowalski', role: 'Postmaster', achieved: 91.5, target: 90, status: 'Excellent' },
  { id: 'EMP016', name: 'David Brown', role: 'Postal Worker', achieved: 86.5, target: 85, status: 'Good' },
  { id: 'EMP017', name: 'Emma Davis', role: 'Counter Clerk', achieved: 93.1, target: 90, status: 'Excellent' },
  { id: 'EMP018', name: 'Marco Rossi', role: 'Accounting Officer', achieved: 87.9, target: 85, status: 'Very Good' },
  { id: 'EMP019', name: 'Sophie Dubois', role: 'Postmaster', achieved: 92.8, target: 90, status: 'Excellent' },
  { id: 'EMP020', name: 'Ivan Petrov', role: 'Postal Worker', achieved: 85.2, target: 85, status: 'Good' },
]

// KPI Achievement vs Forecast data
const kpiTrendData = [
  { date: 'Dec 18', achieved: 78.5, forecast: 79.2 },
  { date: 'Dec 19', achieved: 81.2, forecast: 81.5 },
  { date: 'Dec 20', achieved: 84.7, forecast: 84.0 },
  { date: 'Dec 21', achieved: 86.9, forecast: 86.3 },
  { date: 'Dec 22', achieved: 87.1, forecast: 88.5 },
  { date: 'Dec 23', achieved: 90.1, forecast: 90.2 },
  { date: 'Dec 24', achieved: 92.3, forecast: 90.5 },
]

// Performance by Role data
const performanceByRole = [
  { role: 'Counter Clerk', achieved: 92.0, forecast: 90.0 },
  { role: 'Accounting Officer', achieved: 88.0, forecast: 86.0 },
  { role: 'Postmaster', achieved: 93.2, forecast: 91.0 },
  { role: 'Postal Worker', achieved: 85.7, forecast: 83.0 },
]

// Productivity Increase data
const productivityData = [
  { month: 'Dec 18', value: 65 },
  { month: 'Dec 19', value: 68 },
  { month: 'Dec 20', value: 72 },
  { month: 'Dec 21', value: 76 },
  { month: 'Dec 22', value: 80 },
  { month: 'Dec 23', value: 84 },
  { month: 'Dec 24', value: 90 },
]

// Future KPI Predictions
const futurePredictions = [
  { date: 'Jan 7', forecast: 90.8, confidence: 92.0, low: 88.0, high: 93.0 },
  { date: 'Feb 7', forecast: 91.2, confidence: 89.5, low: 87.5, high: 94.0 },
  { date: 'Mar 7', forecast: 92.5, confidence: 85.0, low: 88.0, high: 95.0 },
  { date: 'Apr 7', forecast: 93.0, confidence: 82.0, low: 89.0, high: 96.0 },
  { date: 'May 7', forecast: 93.5, confidence: 80.0, low: 90.0, high: 96.5 },
]

// KPI Summary Card Component
function KpiCard({ icon: Icon, label, value, change, changeType = 'positive', onClick, clickable = false, bgColor, iconBgColor }) {
  return (
    <div
      onClick={onClick}
      className={`bg-white rounded-xl p-6 border border-slate-200 hover:shadow-lg transition-all ${clickable ? 'cursor-pointer hover:border-blue-300' : ''}`}
    >
      <div className="flex items-start justify-between mb-4">
        <div className={`${iconBgColor} rounded-lg p-3`}>
          <Icon className="size-6 text-white" />
        </div>
        {change && (
          <div className={`text-sm font-semibold flex items-center gap-1 ${changeType === 'positive' ? 'text-green-600' : 'text-red-600'}`}>
            {changeType === 'positive' ? '↑' : '↓'} {change}
          </div>
        )}
      </div>
      <p className="text-slate-600 text-sm font-medium">{label}</p>
      <p className="text-3xl font-bold text-slate-900 mt-2">{value}</p>
      {clickable && (
        <p className="text-xs text-blue-600 mt-3 font-medium">Click to view details →</p>
      )}
    </div>
  )
}

// Key Insight Component
function KeyInsight({ icon: Icon, title, description, type = 'info' }) {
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

export default function KpiDashboardPage() {
  const navigate = useNavigate()
  const [dateRange, setDateRange] = useState('Last 30 Days')
  const [region, setRegion] = useState('All Regions')
  const [branch, setBranch] = useState('All Branches')

  // Calculate KPI metrics
  const kpiMetrics = useMemo(() => {
    const achievedAvg = (employeesData.reduce((sum, e) => sum + e.achieved, 0) / employeesData.length).toFixed(1)
    const targetAvg = (employeesData.reduce((sum, e) => sum + e.target, 0) / employeesData.length).toFixed(1)
    const productivity = 8.7
    const totalEmployees = employeesData.length
    const overall = ((parseFloat(achievedAvg) + parseFloat(futurePredictions[0].forecast)) / 2).toFixed(1)

    return {
      achievedKpi: achievedAvg,
      forecastKpi: futurePredictions[0].forecast,
      productivity,
      totalEmployees,
      overall,
    }
  }, [])

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-6 py-6">
          <div className="flex items-start justify-between mb-6">
            <div>
              <h1 className="text-3xl font-bold text-slate-900">
                PostAssist LK – KPI Dashboard
              </h1>
              <p className="text-slate-600 mt-1">Smarter Insights. Stronger Performance.</p>
            </div>
            <div className="text-right text-sm text-slate-600">
              <p className="font-medium">Last Updated</p>
              <p>21 Dec 2026, 14:35 PM</p>
            </div>
          </div>

          {/* Filters */}
          <div className="flex gap-4 flex-wrap">
            <div className="flex items-center gap-2 px-4 py-2 bg-slate-50 rounded-lg border border-slate-200">
              <Calendar className="size-4 text-slate-600" />
              <select
                value={dateRange}
                onChange={(e) => setDateRange(e.target.value)}
                className="bg-transparent text-sm font-medium text-slate-700 outline-none cursor-pointer"
              >
                <option>Last 7 Days</option>
                <option>Last 30 Days</option>
                <option>Last 90 Days</option>
                <option>This Year</option>
              </select>
            </div>

            <div className="flex items-center gap-2 px-4 py-2 bg-slate-50 rounded-lg border border-slate-200">
              <MapPin className="size-4 text-slate-600" />
              <select
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="bg-transparent text-sm font-medium text-slate-700 outline-none cursor-pointer"
              >
                <option>All Regions</option>
                <option>Western</option>
                <option>Central</option>
                <option>Northern</option>
              </select>
            </div>

            <div className="flex items-center gap-2 px-4 py-2 bg-slate-50 rounded-lg border border-slate-200">
              <Building2 className="size-4 text-slate-600" />
              <select
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                className="bg-transparent text-sm font-medium text-slate-700 outline-none cursor-pointer"
              >
                <option>All Branches</option>
                <option>Colombo Central</option>
                <option>Kandy</option>
                <option>Galle</option>
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-6 py-8 space-y-8">
        {/* KPI Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-4">
          <KpiCard
            icon={Target}
            label="Achieved KPI Score"
            value={`${kpiMetrics.achievedKpi}%`}
            change="+12.5% last month"
            changeType="positive"
            iconBgColor="bg-amber-500"
            clickable={true}
            onClick={() => navigate('/admin/kpi-employees')}
          />
          <KpiCard
            icon={TrendingUp}
            label="KPI Forecast"
            value={`${kpiMetrics.forecastKpi}%`}
            change="+1.4% prev period"
            changeType="positive"
            iconBgColor="bg-blue-500"
          />
          <KpiCard
            icon={Zap}
            label="Productivity Increase"
            value="+8.7%"
            change="+2.0% vs last month"
            changeType="positive"
            iconBgColor="bg-green-500"
          />
          <KpiCard
            icon={Users}
            label="Total Employees"
            value={kpiMetrics.totalEmployees}
            change="+12.5% vs last month"
            changeType="positive"
            iconBgColor="bg-purple-500"
          />
          <KpiCard
            icon={Award}
            label="Overall Performance"
            value={`${kpiMetrics.overall}%`}
            change="+1.1% vs last month"
            changeType="positive"
            iconBgColor="bg-cyan-500"
          />
        </div>

        {/* Charts Row 1 */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* KPI Achievement vs Forecast */}
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center gap-2 mb-6">
              <TrendingUp className="size-5 text-blue-600" />
              <h3 className="text-lg font-bold text-slate-900">KPI Achievement vs Forecast</h3>
            </div>
            <ResponsiveContainer width="100%" height={300}>
              <LineChart data={kpiTrendData} margin={{ top: 5, right: 30, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" stroke="#94a3b8" style={{ fontSize: '12px' }} />
                <YAxis stroke="#94a3b8" style={{ fontSize: '12px' }} domain={[60, 100]} />
                <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px' }} />
                <Legend />
                <Line type="monotone" dataKey="achieved" stroke="#0f172a" strokeWidth={3} dot={{ fill: '#0f172a', r: 5 }} name="Achieved KPI" />
                <Line type="monotone" dataKey="forecast" stroke="#1677d2" strokeWidth={2} strokeDasharray="5 5" name="Forecast KPI" />
              </LineChart>
            </ResponsiveContainer>
          </div>

          {/* Performance Analysis by Role */}
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center gap-2 mb-6">
              <Users className="size-5 text-blue-600" />
              <h3 className="text-lg font-bold text-slate-900">Performance Analysis by Role</h3>
            </div>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={performanceByRole} margin={{ top: 5, right: 30, left: 0, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="role" stroke="#94a3b8" style={{ fontSize: '12px' }} />
                <YAxis stroke="#94a3b8" style={{ fontSize: '12px' }} domain={[0, 100]} />
                <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px' }} />
                <Legend />
                <Bar dataKey="achieved" fill="#0f172a" name="Achieved" />
                <Bar dataKey="forecast" fill="#1677d2" name="Forecast" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Charts Row 2 */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Achieved KPI Score Gauge */}
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center gap-2 mb-6">
              <Award className="size-5 text-green-600" />
              <h3 className="text-lg font-bold text-slate-900">Achieved KPI Score</h3>
            </div>
            <div className="flex flex-col items-center justify-center">
              <div className="relative w-40 h-40 rounded-full bg-gradient-to-br from-green-100 to-green-50 flex items-center justify-center border-8 border-green-500">
                <div className="text-center">
                  <p className="text-4xl font-bold text-green-600">{kpiMetrics.achievedKpi}%</p>
                  <p className="text-sm text-slate-600 mt-1">Target: 90%</p>
                </div>
              </div>
              <p className="text-sm text-green-600 font-semibold mt-6 flex items-center gap-1">
                <CheckCircle2 className="size-4" /> On Track
              </p>
            </div>
          </div>

          {/* Productivity Increase */}
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center gap-2 mb-6">
              <Zap className="size-5 text-blue-600" />
              <h3 className="text-lg font-bold text-slate-900">Productivity Increase</h3>
            </div>
            <div className="flex flex-col items-center justify-center h-48">
              <div className="text-center">
                <p className="text-5xl font-bold text-green-600">+8.7%</p>
                <p className="text-sm text-slate-600 mt-2">vs. last month</p>
                <div className="mt-6 text-sm text-green-600 font-semibold flex items-center gap-1 justify-center">
                  <TrendingUp className="size-4" /> Improving
                </div>
              </div>
            </div>
            <ResponsiveContainer width="100%" height={80} margin={{ top: 10, right: 0, left: 0, bottom: 0 }}>
              <BarChart data={productivityData.slice(-4)}>
                <Bar dataKey="value" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Future KPI Predictions */}
          <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
            <div className="flex items-center gap-2 mb-6">
              <TrendingUp className="size-5 text-blue-600" />
              <h3 className="text-lg font-bold text-slate-900">Future KPI Predictions</h3>
            </div>
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={futurePredictions} margin={{ top: 5, right: 10, left: -20, bottom: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" stroke="#94a3b8" style={{ fontSize: '11px' }} />
                <YAxis stroke="#94a3b8" style={{ fontSize: '11px' }} domain={[80, 95]} />
                <Tooltip contentStyle={{ backgroundColor: '#fff', border: '1px solid #e2e8f0', borderRadius: '8px' }} />
                <Line type="monotone" dataKey="forecast" stroke="#1677d2" strokeWidth={2} dot={{ fill: '#1677d2', r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Key Insights */}
        <div className="bg-white rounded-xl p-6 border border-slate-200 shadow-sm">
          <div className="flex items-center gap-2 mb-6">
            <Info className="size-5 text-blue-600" />
            <h3 className="text-lg font-bold text-slate-900">Key Performance Insights</h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <KeyInsight
              icon={CheckCircle2}
              title="KPI Target Achievement"
              description="KPI is on track to exceed targets by 2.3% this month"
              type="positive"
            />
            <KeyInsight
              icon={Zap}
              title="Productivity Surge"
              description="Productivity increased by 8.7% this month, strong growth ahead"
              type="positive"
            />
            <KeyInsight
              icon={TrendingUp}
              title="Forecast Growth"
              description="Forecast shows strong growth ahead, next period shows 93%+ achievement"
              type="positive"
            />
            <KeyInsight
              icon={Users}
              title="Team Performance"
              description="All 20 employees performing above 80% KPI target consistently"
              type="info"
            />
            <KeyInsight
              icon={Award}
              title="Role-based Performance"
              description="Postmasters lead with 93.2%, strong performance across all roles"
              type="positive"
            />
            <KeyInsight
              icon={AlertCircle}
              title="Action Required"
              description="Consider training for Postal Workers to reach 90%+ target"
              type="warning"
            />
          </div>
        </div>

        {/* Bottom Action */}
        <div className="bg-gradient-to-r from-blue-50 to-cyan-50 rounded-xl p-8 border border-blue-200">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">View Employee KPI Details</h3>
              <p className="text-slate-600 text-sm mt-1">Click the "Achieved KPI Score" card above or use the button below to view individual employee performance metrics</p>
            </div>
            <button
              onClick={() => navigate('/admin/kpi-employees')}
              className="flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg transition-colors"
            >
              View Employee Details
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
