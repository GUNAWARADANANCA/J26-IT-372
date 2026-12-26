import { useState, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Search, ChevronLeft, ArrowUpRight, ArrowDownRight, TrendingUp,
  Users, Target, Award, Zap, Calendar, MapPin, Building2, Eye
} from 'lucide-react'

// Employee data
const employeesData = [
  { id: 'EMP001', name: 'Prasanna Mendis', role: 'Counter Clerk', achieved: 92.3, target: 90, status: 'Excellent', ranking: 1 },
  { id: 'EMP002', name: 'Nuwan Silva', role: 'Accounting Officer', achieved: 88.5, target: 85, status: 'Very Good', ranking: 8 },
  { id: 'EMP003', name: 'Kamal Fernando', role: 'Postmaster', achieved: 95.1, target: 90, status: 'Excellent', ranking: 2 },
  { id: 'EMP004', name: 'Anura Perera', role: 'Postal Worker', achieved: 86.7, target: 85, status: 'Good', ranking: 15 },
  { id: 'EMP005', name: 'Sudha Wijesinghe', role: 'Counter Clerk', achieved: 90.2, target: 90, status: 'Excellent', ranking: 5 },
  { id: 'EMP006', name: 'Ravi Kumar', role: 'Accounting Officer', achieved: 87.5, target: 85, status: 'Very Good', ranking: 9 },
  { id: 'EMP007', name: 'Sarah Johnson', role: 'Postmaster', achieved: 93.8, target: 90, status: 'Excellent', ranking: 3 },
  { id: 'EMP008', name: 'Miguel Santos', role: 'Postal Worker', achieved: 84.3, target: 85, status: 'Good', ranking: 18 },
  { id: 'EMP009', name: 'Priya Sharma', role: 'Counter Clerk', achieved: 91.6, target: 90, status: 'Excellent', ranking: 4 },
  { id: 'EMP010', name: 'James Wilson', role: 'Accounting Officer', achieved: 89.4, target: 85, status: 'Very Good', ranking: 7 },
  { id: 'EMP011', name: 'Maria Garcia', role: 'Postmaster', achieved: 94.2, target: 90, status: 'Excellent', ranking: 1 },
  { id: 'EMP012', name: 'Ahmed Hassan', role: 'Postal Worker', achieved: 85.9, target: 85, status: 'Good', ranking: 16 },
  { id: 'EMP013', name: 'Lisa Anderson', role: 'Counter Clerk', achieved: 92.7, target: 90, status: 'Excellent', ranking: 2 },
  { id: 'EMP014', name: 'Chen Wei', role: 'Accounting Officer', achieved: 88.1, target: 85, status: 'Very Good', ranking: 10 },
  { id: 'EMP015', name: 'Anna Kowalski', role: 'Postmaster', achieved: 91.5, target: 90, status: 'Excellent', ranking: 4 },
  { id: 'EMP016', name: 'David Brown', role: 'Postal Worker', achieved: 86.5, target: 85, status: 'Good', ranking: 17 },
  { id: 'EMP017', name: 'Emma Davis', role: 'Counter Clerk', achieved: 93.1, target: 90, status: 'Excellent', ranking: 3 },
  { id: 'EMP018', name: 'Marco Rossi', role: 'Accounting Officer', achieved: 87.9, target: 85, status: 'Very Good', ranking: 11 },
  { id: 'EMP019', name: 'Sophie Dubois', role: 'Postmaster', achieved: 92.8, target: 90, status: 'Excellent', ranking: 5 },
  { id: 'EMP020', name: 'Ivan Petrov', role: 'Postal Worker', achieved: 85.2, target: 85, status: 'Good', ranking: 19 },
]

// Status badge component
function StatusBadge({ status }) {
  const bgColor = status === 'Excellent' ? 'bg-green-100' : status === 'Very Good' ? 'bg-blue-100' : 'bg-amber-100'
  const textColor = status === 'Excellent' ? 'text-green-700' : status === 'Very Good' ? 'text-blue-700' : 'text-amber-700'

  return (
    <span className={`${bgColor} ${textColor} text-xs font-semibold px-3 py-1 rounded-full`}>
      {status}
    </span>
  )
}

// KPI Score Indicator
function KpiIndicator({ achieved, target }) {
  const percentage = ((achieved / target) * 100).toFixed(1)
  const isExceeded = achieved >= target
  const color = isExceeded ? 'text-green-600' : 'text-amber-600'

  return (
    <div className="flex items-center gap-2">
      <div className="text-left">
        <p className={`text-lg font-bold ${color}`}>{achieved}%</p>
        <p className="text-xs text-slate-600">Target: {target}%</p>
      </div>
      {isExceeded && <ArrowUpRight className="size-5 text-green-600 flex-shrink-0" />}
    </div>
  )
}

export default function KpiEmployeesPage() {
  const navigate = useNavigate()
  const [searchTerm, setSearchTerm] = useState('')
  const [roleFilter, setRoleFilter] = useState('All')
  const [sortBy, setSortBy] = useState('ranking')

  // Filter and sort employees
  const filteredEmployees = useMemo(() => {
    let filtered = employeesData.filter(emp => {
      const matchesSearch = emp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        emp.id.toLowerCase().includes(searchTerm.toLowerCase())
      const matchesRole = roleFilter === 'All' || emp.role === roleFilter

      return matchesSearch && matchesRole
    })

    // Sort
    if (sortBy === 'ranking') {
      filtered.sort((a, b) => a.ranking - b.ranking)
    } else if (sortBy === 'achieved') {
      filtered.sort((a, b) => b.achieved - a.achieved)
    } else if (sortBy === 'name') {
      filtered.sort((a, b) => a.name.localeCompare(b.name))
    }

    return filtered
  }, [searchTerm, roleFilter, sortBy])

  const uniqueRoles = ['All', ...new Set(employeesData.map(e => e.role))]

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Header */}
      <div className="bg-white border-b border-slate-200 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-6 py-6">
          <div className="flex items-center gap-4 mb-6">
            <button
              onClick={() => navigate('/admin/kpi-dashboard')}
              className="p-2 hover:bg-slate-100 rounded-lg transition-colors"
              title="Back to Dashboard"
            >
              <ChevronLeft className="size-6 text-slate-600" />
            </button>
            <div>
              <h1 className="text-3xl font-bold text-slate-900">Employee KPI Details</h1>
              <p className="text-slate-600 mt-1">View individual KPI scores and performance metrics for all {employeesData.length} employees</p>
            </div>
          </div>

          {/* Search and Filters */}
          <div className="flex gap-4 flex-wrap">
            <div className="flex-1 min-w-64 relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 size-5 text-slate-400" />
              <input
                type="text"
                placeholder="Search by name or ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-12 pr-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value)}
              className="px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white cursor-pointer"
            >
              {uniqueRoles.map(role => (
                <option key={role} value={role}>{role}</option>
              ))}
            </select>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="px-4 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white cursor-pointer"
            >
              <option value="ranking">Sort: Top Performers</option>
              <option value="achieved">Sort: Highest KPI</option>
              <option value="name">Sort: By Name</option>
            </select>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Summary Stats */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
          <div className="bg-white rounded-xl p-4 border border-slate-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-slate-600 text-sm">Average KPI Score</p>
                <p className="text-2xl font-bold text-slate-900">
                  {(employeesData.reduce((sum, e) => sum + e.achieved, 0) / employeesData.length).toFixed(1)}%
                </p>
              </div>
              <Award className="size-8 text-blue-600 opacity-20" />
            </div>
          </div>

          <div className="bg-white rounded-xl p-4 border border-slate-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-slate-600 text-sm">Exceeding Target</p>
                <p className="text-2xl font-bold text-green-600">
                  {employeesData.filter(e => e.achieved >= e.target).length} / {employeesData.length}
                </p>
              </div>
              <TrendingUp className="size-8 text-green-600 opacity-20" />
            </div>
          </div>

          <div className="bg-white rounded-xl p-4 border border-slate-200">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-slate-600 text-sm">Filtered Results</p>
                <p className="text-2xl font-bold text-slate-900">{filteredEmployees.length}</p>
              </div>
              <Users className="size-8 text-purple-600 opacity-20" />
            </div>
          </div>
        </div>

        {/* Employee Table */}
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-slate-50 border-b border-slate-200">
                <tr>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-slate-900">Rank</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-slate-900">Employee</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-slate-900">Role</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-slate-900">Achieved</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-slate-900">Target</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-slate-900">Achievement %</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-slate-900">Status</th>
                  <th className="px-6 py-4 text-left text-sm font-semibold text-slate-900">Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredEmployees.map((emp, idx) => {
                  const achievementPercent = ((emp.achieved / emp.target) * 100).toFixed(1)
                  return (
                    <tr key={emp.id} className="border-b border-slate-200 hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center justify-center">
                          {idx < 3 ? (
                            <div className="flex items-center justify-center w-8 h-8 rounded-full bg-gradient-to-br from-amber-400 to-amber-600 text-white text-sm font-bold">
                              {idx + 1}
                            </div>
                          ) : (
                            <span className="text-sm font-semibold text-slate-600">#{idx + 1}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div>
                          <p className="font-semibold text-slate-900">{emp.name}</p>
                          <p className="text-sm text-slate-600">{emp.id}</p>
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-700">{emp.role}</td>
                      <td className="px-6 py-4">
                        <span className="font-bold text-blue-600">{emp.achieved}%</span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="font-semibold text-slate-700">{emp.target}%</span>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-2 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all ${achievementPercent >= 100 ? 'bg-green-500' : achievementPercent >= 90 ? 'bg-blue-500' : 'bg-amber-500'}`}
                              style={{ width: `${Math.min(achievementPercent, 100)}%` }}
                            />
                          </div>
                          <span className={`text-sm font-semibold ${achievementPercent >= 100 ? 'text-green-600' : 'text-slate-600'}`}>
                            {achievementPercent}%
                          </span>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <StatusBadge status={emp.status} />
                      </td>
                      <td className="px-6 py-4">
                        <button
                          onClick={() => navigate(`/admin/employee-kpi-profile/${emp.id}`, { state: { employee: emp } })}
                          className="p-2 hover:bg-blue-100 rounded-lg transition-colors text-blue-600"
                          title="View detailed profile"
                        >
                          <Eye className="size-4" />
                        </button>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>

          {filteredEmployees.length === 0 && (
            <div className="text-center py-12">
              <Users className="size-12 text-slate-300 mx-auto mb-4" />
              <p className="text-slate-600 font-medium">No employees found matching your criteria</p>
            </div>
          )}
        </div>

        {/* Footer Info */}
        <div className="mt-8 bg-blue-50 border border-blue-200 rounded-xl p-6">
          <p className="text-sm text-blue-900">
            💡 <span className="font-semibold">Tip:</span> Click the eye icon to view detailed KPI analysis and performance history for any employee. The dashboard shows individual achievements, monthly trends, training participation, and future KPI forecasts.
          </p>
        </div>
      </div>
    </div>
  )
}
