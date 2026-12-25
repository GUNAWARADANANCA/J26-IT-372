import { useState, useCallback, useEffect, useMemo } from 'react'
import {
  Search,
  Plus,
  ChevronRight,
  Clock,
  AlertCircle,
  CheckCircle,
  Zap,
  LogOut,
  User,
  FileText,
} from 'lucide-react'

export default function WorkAllocationDashboard() {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedEmployee, setSelectedEmployee] = useState(null)
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)

  // Sample data - replace with API calls
  const sampleData = {
    late: [
      { id: 2, name: 'Staff member 2', taskCount: 1, status: 'Late' },
      { id: 4, name: 'Staff member 4', taskCount: 1, status: 'Late' },
      { id: 15, name: 'Staff member 15', taskCount: 2, status: 'Late' },
    ],
    urgent: [
      { id: 1, name: 'Staff member 1', taskCount: 1, status: 'Urgent work' },
      { id: 3, name: 'Staff member 3', taskCount: 1, status: 'Urgent work' },
      { id: 6, name: 'Staff member 6', taskCount: 1, status: 'Urgent work' },
      { id: 7, name: 'Staff member 7', taskCount: 2, status: 'Urgent work' },
      { id: 11, name: 'Staff member 11', taskCount: 1, status: 'Urgent work' },
      { id: 17, name: 'Staff member 17', taskCount: 1, status: 'Urgent work' },
    ],
    onTrack: [
      { id: 8, name: 'Staff member 8', taskCount: 2, status: 'On track' },
      { id: 10, name: 'Staff member 10', taskCount: 2, status: 'On track' },
      { id: 12, name: 'Staff member 12', taskCount: 4, status: 'On track' },
      { id: 14, name: 'Staff member 14', taskCount: 3, status: 'On track' },
      { id: 16, name: 'Staff member 16', taskCount: 2, status: 'On track' },
      { id: 19, name: 'Staff member 19', taskCount: 2, status: 'On track' },
      { id: 20, name: 'Staff member 20', taskCount: 3, status: 'On track' },
    ],
    free: [
      { id: 5, name: 'Staff member 5', taskCount: 1, status: 'Free' },
      { id: 9, name: 'Staff member 9', taskCount: 0, status: 'Free' },
      { id: 13, name: 'Staff member 13', taskCount: 1, status: 'Free' },
      { id: 18, name: 'Staff member 18', taskCount: 1, status: 'Free' },
    ],
  }

  useEffect(() => {
    setLoading(false)
    // Replace with API call to fetch employees
  }, [])

  const statusConfig = {
    Late: {
      bg: 'bg-orange-50',
      border: 'border-orange-200',
      badgeBg: 'bg-orange-100',
      badgeText: 'text-orange-800',
      icon: 'bg-orange-500',
      label: 'Late',
      subtitle: 'Help these people first',
    },
    'Urgent work': {
      bg: 'bg-rose-50',
      border: 'border-rose-200',
      badgeBg: 'bg-rose-100',
      badgeText: 'text-rose-800',
      icon: 'bg-rose-600',
      label: 'Urgent work',
      subtitle: 'Check along the day',
    },
    'On track': {
      bg: 'bg-blue-50',
      border: 'border-blue-200',
      badgeBg: 'bg-blue-100',
      badgeText: 'text-blue-800',
      icon: 'bg-blue-600',
      label: 'On track',
      subtitle: 'No action needed',
    },
    Free: {
      bg: 'bg-green-50',
      border: 'border-green-200',
      badgeBg: 'bg-green-100',
      badgeText: 'text-green-800',
      icon: 'bg-green-600',
      label: 'Free',
      subtitle: 'Give new work here',
    },
  }

  const renderStatusCard = (title, employees, count) => {
    const config = statusConfig[title] || {}
    
    return (
      <div className={`${config.bg} ${config.border} rounded-2xl border p-5`}>
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">{title} ({count})</h3>
            <p className="text-xs text-slate-600">{config.subtitle}</p>
          </div>
        </div>
        
        <div className="space-y-2">
          {employees.map((emp) => (
            <div
              key={emp.id}
              onClick={() => setSelectedEmployee(emp)}
              className={`flex items-center justify-between rounded-lg border-2 ${config.border} ${config.badgeBg} p-3 cursor-pointer hover:shadow-md transition-shadow`}
            >
              <div className="flex items-center gap-3">
                <div className={`${config.icon} flex size-8 items-center justify-center rounded-full text-white font-bold text-sm`}>
                  {emp.id}
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-900">{emp.name}</p>
                  <p className="text-[11px] text-slate-600">{emp.taskCount} {emp.taskCount === 1 ? 'task' : 'tasks'}</p>
                </div>
              </div>
              <ChevronRight className="size-4 text-slate-500" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      {/* Header Navigation */}
      <div className="bg-gradient-to-r from-rose-700 to-rose-800 px-6 py-3 text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between">
          <div className="flex items-center gap-6">
            <span className="font-bold text-sm">PostAssist LK</span>
            <nav className="flex gap-6 text-sm">
              <button className="hover:opacity-80 transition-opacity font-medium">My profile</button>
              <button className="hover:opacity-80 transition-opacity">New transaction</button>
              <button className="hover:opacity-80 transition-opacity">Work allocation</button>
              <button className="hover:opacity-80 transition-opacity">Sign out</button>
            </nav>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="mx-auto max-w-7xl px-6 py-8">
        {/* Page Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-slate-900">Who needs help today?</h1>
          <p className="text-sm text-slate-600">20 employees, Thursday 24 December 2026 (sample data)</p>
        </div>

        {/* Search and Give Work Button */}
        <div className="mb-8 flex gap-4">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 size-5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search a name..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white pl-10 pr-4 py-2.5 text-sm placeholder-slate-500 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <button className="inline-flex items-center gap-2 rounded-lg bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-800 transition-colors">
            <Plus className="size-4" />
            Give new work
          </button>
        </div>

        {/* Status Cards Grid */}
        <div className="grid gap-6 lg:grid-cols-4">
          {renderStatusCard('Late', sampleData.late, sampleData.late.length)}
          {renderStatusCard('Urgent work', sampleData.urgent, sampleData.urgent.length)}
          {renderStatusCard('On track', sampleData.onTrack, sampleData.onTrack.length)}
          {renderStatusCard('Free', sampleData.free, sampleData.free.length)}
        </div>

        {/* Selected Employee Detail */}
        {selectedEmployee && (
          <div className="mt-8 rounded-2xl border-2 border-rose-200 bg-white p-6 shadow-lg">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {selectedEmployee.name}, Ledger clerk
                </h2>
                <p className="text-sm text-slate-600">3 works to do</p>
              </div>
              <button className="rounded-lg border-2 border-rose-700 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-50 transition-colors">
                Move a work to a free person
              </button>
            </div>

            {/* Task List */}
            <div className="mt-6 space-y-3">
              {[
                {
                  title: 'Money order ledger check',
                  status: 'Late: due due 29 December',
                  statusColor: 'text-orange-700',
                  action: 'Update',
                  actionColor: 'text-rose-700 border-rose-700',
                },
                {
                  title: 'Month-end record check',
                  status: 'Urgent: due 31 December',
                  statusColor: 'text-rose-700',
                  action: 'Start',
                  actionColor: 'text-rose-700 border-rose-700',
                },
                {
                  title: 'Stamp stock count',
                  status: 'Due 28 December',
                  statusColor: 'text-slate-600',
                  action: 'Update',
                  actionColor: 'text-rose-700 border-rose-700',
                },
              ].map((task, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-4"
                >
                  <div>
                    <p className="font-semibold text-slate-900">{task.title}</p>
                    <p className={`text-sm ${task.statusColor}`}>{task.status}</p>
                  </div>
                  <button
                    className={`rounded-lg border-2 px-4 py-2 text-sm font-semibold transition-colors hover:bg-opacity-10 ${task.actionColor}`}
                  >
                    {task.action}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
