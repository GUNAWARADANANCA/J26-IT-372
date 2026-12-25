import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  Home,
  LogOut,
  RefreshCw,
  Settings,
  TrendingUp,
  User,
  X,
  Plus,
  Edit2,
  Trash2,
  AlertCircle,
  CheckCheck,
  Heart,
  MapPin,
  Phone,
  Mail,
  Briefcase,
  Users,
  Award,
  BarChart3,
} from 'lucide-react'
import { useAuth } from '../data/auth'
import { getEmployeeDashboard } from '../data/repository'

// Sample notification data
const sampleNotifications = [
  {
    id: 1,
    type: 'task-overdue',
    title: 'Overdue Task Alert',
    description: 'Your Payment API Integration task is overdue. Please update your task progress immediately.',
    timestamp: '2 hours ago',
    urgent: true,
    read: false,
    taskId: 1,
  },
  {
    id: 2,
    type: 'task-deadline',
    title: 'Upcoming Deadline',
    description: 'Reminder: Your Database Backup Script task is due tomorrow.',
    timestamp: '1 day ago',
    urgent: false,
    read: false,
    taskId: 4,
  },
  {
    id: 3,
    type: 'kpi-update',
    title: 'KPI Performance Update',
    description: 'Your KPI score improved by 2 points this week. Great work!',
    timestamp: '2 days ago',
    urgent: false,
    read: true,
    taskId: null,
  },
  {
    id: 4,
    type: 'leave-approved',
    title: 'Leave Request Approved',
    description: 'Your leave application for Dec 20-22 has been approved.',
    timestamp: '3 days ago',
    urgent: false,
    read: true,
    taskId: null,
  },
]

// Sample leave data
const sampleLeaves = [
  {
    id: 1,
    type: 'Annual Leave',
    startDate: '2026-12-20',
    endDate: '2026-12-22',
    days: 3,
    reason: 'Holiday vacation',
    status: 'Approved',
    appliedDate: '2026-12-01',
  },
  {
    id: 2,
    type: 'Casual Leave',
    startDate: '2026-12-25',
    endDate: '2026-12-25',
    days: 1,
    reason: 'Personal appointment',
    status: 'Pending',
    appliedDate: '2026-12-15',
  },
  {
    id: 3,
    type: 'Medical Leave',
    startDate: '2026-12-10',
    endDate: '2026-12-11',
    days: 2,
    reason: 'Medical treatment',
    status: 'Approved',
    appliedDate: '2026-12-08',
  },
]

// Sample tasks
const sampleTasks = [
  { id: 1, name: 'Payment API integration', status: 'Pending', priority: 'High', dueDate: '2026-12-28', progress: 75, overdue: true },
  { id: 2, name: 'Fix login timeout bug', status: 'Pending', priority: 'High', dueDate: '2026-12-29', progress: 60 },
  { id: 3, name: 'Unit tests for reports', status: 'Pending', priority: 'Medium', dueDate: '2026-12-31', progress: 50 },
  { id: 4, name: 'Database backup script', status: 'Assigned', priority: 'Medium', dueDate: '2027-01-04', progress: 0 },
  { id: 5, name: 'API documentation', status: 'Assigned', priority: 'Low', dueDate: '2027-01-06', progress: 0 },
  { id: 6, name: 'Dashboard redesign', status: 'Completed', priority: 'High', dueDate: '2026-12-18', progress: 100 },
  { id: 7, name: 'Code review, sprint 12', status: 'Completed', priority: 'Medium', dueDate: '2026-12-16', progress: 100 },
]

// Sample employee profile
const sampleEmployee = {
  id: 'EMP-1042',
  fullName: 'Nimal Perera',
  email: 'nimal.perera@postassist.lk',
  phone: '+94 71 234 5678',
  dob: '1992-05-15',
  gender: 'Male',
  address: '123 Main Street, Colombo 05, Sri Lanka',
  profileImage: null,
  jobTitle: 'Software Engineer',
  department: 'Product Development',
  team: 'Product Team',
  joiningDate: '2020-03-15',
  employmentType: 'Permanent',
  employmentStatus: 'Active',
  supervisor: 'S. Fernando',
  workingHours: '08:30 - 17:30',
}

// Sample leave balance
const sampleLeaveBalance = {
  annualLeave: { total: 20, used: 7, remaining: 13 },
  casualLeave: { total: 5, used: 2, remaining: 3 },
  medicalLeave: { total: 7, used: 2, remaining: 5 },
  otherLeave: { total: 3, used: 1, remaining: 2 },
}

// Notification Bell Component
function NotificationBell({ notifications, onNotificationClick }) {
  const [showPanel, setShowPanel] = useState(false)
  const unreadCount = notifications.filter(n => !n.read).length

  return (
    <div className="relative">
      <button
        onClick={() => setShowPanel(!showPanel)}
        className="relative p-2 rounded-lg hover:bg-white/10 transition-colors"
      >
        <Bell className="size-5 text-white" />
        {unreadCount > 0 && (
          <span className="absolute top-0 right-0 w-5 h-5 bg-red-500 text-white text-xs rounded-full flex items-center justify-center font-bold">
            {unreadCount}
          </span>
        )}
      </button>

      {showPanel && (
        <div className="absolute right-0 mt-2 w-96 bg-white rounded-lg shadow-xl border border-slate-200 z-50 max-h-96 overflow-y-auto">
          <div className="sticky top-0 bg-gradient-to-r from-slate-50 to-slate-100 px-4 py-3 border-b border-slate-200">
            <h3 className="text-sm font-bold text-slate-900">Notifications ({unreadCount} unread)</h3>
          </div>

          {notifications.length === 0 ? (
            <div className="p-4 text-center text-slate-500">No notifications</div>
          ) : (
            <div className="divide-y divide-slate-200">
              {notifications.map((notif) => (
                <div
                  key={notif.id}
                  onClick={() => {
                    onNotificationClick(notif)
                    setShowPanel(false)
                  }}
                  className={`p-4 cursor-pointer hover:bg-slate-50 transition-colors ${
                    notif.read ? 'opacity-70' : 'bg-blue-50'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div className={`w-2 h-2 rounded-full mt-2 flex-shrink-0 ${
                      notif.urgent ? 'bg-red-500' : notif.read ? 'bg-slate-300' : 'bg-blue-500'
                    }`} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{notif.title}</p>
                      <p className="text-xs text-slate-600 mt-1 line-clamp-2">{notif.description}</p>
                      <p className="text-xs text-slate-500 mt-2">{notif.timestamp}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

// Leave Application Form Modal
function LeaveApplicationModal({ onClose, onSubmit }) {
  const [leaveType, setLeaveType] = useState('Annual Leave')
  const [startDate, setStartDate] = useState('')
  const [endDate, setEndDate] = useState('')
  const [reason, setReason] = useState('')

  const calculateDays = () => {
    if (!startDate || !endDate) return 0
    const start = new Date(startDate)
    const end = new Date(endDate)
    const diffTime = Math.abs(end - start)
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1
    return diffDays
  }

  const handleSubmit = () => {
    if (!startDate || !endDate || !reason.trim()) {
      alert('Please fill all required fields')
      return
    }
    if (new Date(endDate) < new Date(startDate)) {
      alert('End date must be after start date')
      return
    }
    onSubmit({
      type: leaveType,
      startDate,
      endDate,
      days: calculateDays(),
      reason,
      status: 'Pending',
      appliedDate: new Date().toISOString().split('T')[0],
    })
    onClose()
  }

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
      <div className="bg-white rounded-lg shadow-xl p-6 max-w-md w-full max-h-96 overflow-y-auto">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-slate-900">Apply for Leave</h2>
          <button onClick={onClose} className="text-slate-500 hover:text-slate-700">
            <X className="size-5" />
          </button>
        </div>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Leave Type</label>
            <select
              value={leaveType}
              onChange={(e) => setLeaveType(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              <option>Annual Leave</option>
              <option>Casual Leave</option>
              <option>Medical Leave</option>
              <option>Other Leave</option>
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">Start Date</label>
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-2">End Date</label>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
              />
            </div>
          </div>

          {startDate && endDate && (
            <div className="bg-teal-50 rounded-lg p-3">
              <p className="text-sm text-teal-900"><strong>Leave days:</strong> {calculateDays()}</p>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Reason for Leave</label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Provide a reason for your leave application"
              rows={3}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
            />
          </div>

          <div className="flex gap-3 pt-4">
            <button
              onClick={handleSubmit}
              className="flex-1 bg-teal-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-teal-700 transition-colors"
            >
              Submit Application
            </button>
            <button
              onClick={onClose}
              className="flex-1 bg-slate-200 text-slate-700 px-4 py-2 rounded-lg font-medium hover:bg-slate-300 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

// Main Component
export default function EmployeeSelfServiceDashboard() {
  const { user, logout } = useAuth()
  const [activeSection, setActiveSection] = useState('overview')
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [notifications, setNotifications] = useState(sampleNotifications)
  const [tasks, setTasks] = useState(sampleTasks)
  const [leaves, setLeaves] = useState(sampleLeaves)
  const [leaveBalance, setLeaveBalance] = useState(sampleLeaveBalance)
  const [showLeaveModal, setShowLeaveModal] = useState(false)
  const [employee] = useState(sampleEmployee)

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

  const empData = employee || {
    fullName: user?.full_name || 'Employee',
    email: user?.username + '@company.com',
  }

  const taskSummary = useMemo(() => ({
    pending: tasks.filter(t => t.status === 'Pending').length,
    completed: tasks.filter(t => t.status === 'Completed').length,
    overdue: tasks.filter(t => t.overdue).length,
  }), [tasks])

  const currentKpi = dashboard?.performance?.current?.kpi_score || 86

  function markNotificationAsRead(id) {
    setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n))
  }

  function handleLeaveSubmit(leaveData) {
    const newLeave = {
      id: Math.max(...leaves.map(l => l.id), 0) + 1,
      ...leaveData,
    }
    setLeaves(prev => [newLeave, ...prev])
    alert('Leave application submitted successfully!')
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-teal-100 flex items-center justify-center">
            <div className="w-8 h-8 border-2 border-teal-600 border-t-transparent rounded-full animate-spin" />
          </div>
          <p className="text-slate-600 font-medium">Loading your dashboard...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Top Navigation */}
      <nav className="bg-blue-900 text-white shadow-lg sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center">
                <span className="text-xl font-bold">P</span>
              </div>
              <span className="text-lg font-bold hidden sm:block">PostAssist LK</span>
            </div>

            <div className="flex items-center gap-4">
              <NotificationBell 
                notifications={notifications}
                onNotificationClick={(notif) => {
                  markNotificationAsRead(notif.id)
                  if (notif.taskId) setActiveSection('tasks')
                }}
              />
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
        {/* Welcome Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-slate-900">Welcome back, {empData.fullName}!</h1>
          <p className="text-slate-600 mt-1">Here's your work dashboard and performance overview</p>
        </div>

        {/* Navigation Tabs */}
        <div className="flex gap-2 mb-6 overflow-x-auto pb-2">
          {[
            { id: 'overview', label: 'Dashboard Overview', icon: Home },
            { id: 'tasks', label: 'My Tasks', icon: CheckCircle2 },
            { id: 'performance', label: 'My Performance', icon: TrendingUp },
            { id: 'leaves', label: 'My Leaves', icon: Calendar },
            { id: 'profile', label: 'My Profile', icon: User },
            { id: 'notifications', label: 'Notifications', icon: Bell },
          ].map(tab => {
            const TabIcon = tab.icon
            return (
              <button
                key={tab.id}
                onClick={() => setActiveSection(tab.id)}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-lg font-medium text-sm transition-colors whitespace-nowrap ${
                  activeSection === tab.id
                    ? 'bg-teal-600 text-white'
                    : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
                }`}
              >
                <TabIcon className="size-4" />
                {tab.label}
              </button>
            )
          })}
        </div>

        {/* Dashboard Overview */}
        {activeSection === 'overview' && (
          <div className="space-y-6">
            {/* Summary Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-slate-600 text-sm font-medium">Pending Tasks</p>
                    <p className="text-3xl font-bold text-blue-600 mt-2">{taskSummary.pending}</p>
                  </div>
                  <CheckCircle2 className="size-12 text-blue-100" />
                </div>
              </div>

              <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-slate-600 text-sm font-medium">Completed Tasks</p>
                    <p className="text-3xl font-bold text-teal-600 mt-2">{taskSummary.completed}</p>
                  </div>
                  <Award className="size-12 text-teal-100" />
                </div>
              </div>

              <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-slate-600 text-sm font-medium">Current KPI Score</p>
                    <p className="text-3xl font-bold text-slate-900 mt-2">{currentKpi}</p>
                  </div>
                  <BarChart3 className="size-12 text-slate-200" />
                </div>
              </div>

              <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-slate-600 text-sm font-medium">Remaining Leave</p>
                    <p className="text-3xl font-bold text-green-600 mt-2">{leaveBalance.annualLeave.remaining}</p>
                  </div>
                  <Calendar className="size-12 text-green-100" />
                </div>
              </div>
            </div>

            {/* Recent Activity */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Upcoming Deadlines */}
              <div className="lg:col-span-2 bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 mb-4">Upcoming Deadlines</h2>
                <div className="space-y-3">
                  {tasks.filter(t => t.status !== 'Completed').slice(0, 4).map(task => (
                    <div key={task.id} className="flex items-center justify-between p-3 bg-slate-50 rounded-lg hover:bg-slate-100 transition-colors">
                      <div className="flex-1">
                        <p className="font-medium text-slate-900 text-sm">{task.name}</p>
                        <p className="text-xs text-slate-500">Due: {task.dueDate}</p>
                      </div>
                      <div className={`text-xs font-bold px-2 py-1 rounded ${
                        task.overdue ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                      }`}>
                        {task.overdue ? 'Overdue' : 'Upcoming'}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Recent Notifications */}
              <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
                <h2 className="text-lg font-bold text-slate-900 mb-4">Recent Alerts</h2>
                <div className="space-y-3">
                  {notifications.slice(0, 3).map(notif => (
                    <div key={notif.id} className={`p-3 rounded-lg text-sm ${
                      notif.urgent ? 'bg-red-50 border border-red-200' : 'bg-blue-50 border border-blue-200'
                    }`}>
                      <p className={`font-medium ${notif.urgent ? 'text-red-900' : 'text-blue-900'}`}>
                        {notif.title}
                      </p>
                      <p className={`text-xs mt-1 ${notif.urgent ? 'text-red-700' : 'text-blue-700'}`}>
                        {notif.timestamp}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* My Tasks */}
        {activeSection === 'tasks' && (
          <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
            <h2 className="text-xl font-bold text-slate-900 mb-4">My Tasks</h2>
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full">
                <thead className="bg-slate-50 border-b border-slate-200">
                  <tr>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Task Name</th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Status</th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Priority</th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Due Date</th>
                    <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Progress</th>
                  </tr>
                </thead>
                <tbody>
                  {tasks.map((task) => (
                    <tr key={task.id} className="border-b border-slate-200 hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4 text-sm font-medium text-slate-900">{task.name}</td>
                      <td className="px-6 py-4 text-sm">
                        <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                          task.status === 'Completed' ? 'bg-teal-100 text-teal-700' :
                          task.status === 'Pending' ? 'bg-amber-100 text-amber-700' :
                          'bg-blue-100 text-blue-700'
                        }`}>
                          {task.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm">
                        <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                          task.priority === 'High' ? 'bg-red-100 text-red-700' :
                          task.priority === 'Medium' ? 'bg-yellow-100 text-yellow-700' :
                          'bg-green-100 text-green-700'
                        }`}>
                          {task.priority}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-sm text-slate-600">{task.dueDate}</td>
                      <td className="px-6 py-4 text-sm">
                        <div className="flex items-center gap-2">
                          <div className="flex-1 w-16 h-2 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-teal-500"
                              style={{ width: `${task.progress}%` }}
                            />
                          </div>
                          <span className="text-xs font-medium text-slate-600">{task.progress}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* My Performance */}
        {activeSection === 'performance' && (
          <div className="space-y-6">
            <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
              <h2 className="text-xl font-bold text-slate-900 mb-6">Performance Overview</h2>
              
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
                <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-lg p-4">
                  <p className="text-sm text-blue-900 font-medium">Current KPI Score</p>
                  <p className="text-3xl font-bold text-blue-900 mt-2">{currentKpi}</p>
                  <p className="text-xs text-blue-700 mt-1">↑ 2 points from last week</p>
                </div>

                <div className="bg-gradient-to-br from-teal-50 to-teal-100 rounded-lg p-4">
                  <p className="text-sm text-teal-900 font-medium">Task Completion</p>
                  <p className="text-3xl font-bold text-teal-900 mt-2">71%</p>
                  <p className="text-xs text-teal-700 mt-1">14 of 20 tasks completed</p>
                </div>

                <div className="bg-gradient-to-br from-green-50 to-green-100 rounded-lg p-4">
                  <p className="text-sm text-green-900 font-medium">Quality Score</p>
                  <p className="text-3xl font-bold text-green-900 mt-2">92%</p>
                  <p className="text-xs text-green-700 mt-1">Excellent work quality</p>
                </div>

                <div className="bg-gradient-to-br from-purple-50 to-purple-100 rounded-lg p-4">
                  <p className="text-sm text-purple-900 font-medium">Timeliness</p>
                  <p className="text-3xl font-bold text-purple-900 mt-2">88%</p>
                  <p className="text-xs text-purple-700 mt-1">On-time delivery rate</p>
                </div>
              </div>

              {/* Performance Chart */}
              <div className="bg-slate-50 rounded-lg p-4">
                <p className="text-sm font-medium text-slate-700 mb-4">Weekly KPI Trend</p>
                <div className="h-32 flex items-end justify-between gap-2">
                  {[82, 84, 83, 85, 86].map((score, idx) => (
                    <div key={idx} className="flex-1 flex flex-col items-center">
                      <div className="w-full bg-gradient-to-t from-teal-400 to-teal-600 rounded-t" style={{ height: `${(score / 100) * 120}px` }} />
                      <p className="text-xs text-slate-600 mt-1">W{idx + 2}</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Supervisor Feedback */}
            <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900 mb-4">Supervisor Comments</h2>
              <div className="bg-blue-50 rounded-lg p-4 border border-blue-200">
                <p className="text-sm text-slate-700">
                  "Great progress on the Payment API integration. Keep up the good work and try to complete the pending tasks on schedule."
                </p>
                <p className="text-xs text-slate-500 mt-2">- S. Fernando (2 days ago)</p>
              </div>
            </div>
          </div>
        )}

        {/* My Leaves */}
        {activeSection === 'leaves' && (
          <div className="space-y-6">
            {/* Leave Balance Summary */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {Object.entries(leaveBalance).map(([key, value]) => {
                const labels = {
                  annualLeave: 'Annual Leave',
                  casualLeave: 'Casual Leave',
                  medicalLeave: 'Medical Leave',
                  otherLeave: 'Other Leave',
                }
                return (
                  <div key={key} className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
                    <p className="text-sm font-medium text-slate-700">{labels[key]}</p>
                    <div className="mt-3 space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-600">Total:</span>
                        <span className="font-semibold text-slate-900">{value.total}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-600">Used:</span>
                        <span className="font-semibold text-slate-900">{value.used}</span>
                      </div>
                      <div className="flex justify-between text-sm">
                        <span className="text-slate-600">Remaining:</span>
                        <span className="font-semibold text-teal-600">{value.remaining}</span>
                      </div>
                      <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden mt-2">
                        <div
                          className="h-full bg-teal-500"
                          style={{ width: `${(value.remaining / value.total) * 100}%` }}
                        />
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Apply Leave Button */}
            <div className="flex gap-3">
              <button
                onClick={() => setShowLeaveModal(true)}
                className="flex items-center gap-2 bg-teal-600 text-white px-6 py-3 rounded-lg font-semibold hover:bg-teal-700 transition-colors"
              >
                <Plus className="size-5" />
                Apply for Leave
              </button>
            </div>

            {/* Leave History */}
            <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900 mb-4">Leave History</h2>
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Leave Type</th>
                      <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Start Date</th>
                      <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">End Date</th>
                      <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Days</th>
                      <th className="px-6 py-3 text-left text-sm font-semibold text-slate-900">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {leaves.map((leave) => (
                      <tr key={leave.id} className="border-b border-slate-200 hover:bg-slate-50 transition-colors">
                        <td className="px-6 py-4 text-sm font-medium text-slate-900">{leave.type}</td>
                        <td className="px-6 py-4 text-sm text-slate-600">{leave.startDate}</td>
                        <td className="px-6 py-4 text-sm text-slate-600">{leave.endDate}</td>
                        <td className="px-6 py-4 text-sm font-medium text-slate-900">{leave.days}</td>
                        <td className="px-6 py-4 text-sm">
                          <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                            leave.status === 'Approved' ? 'bg-green-100 text-green-700' :
                            leave.status === 'Rejected' ? 'bg-red-100 text-red-700' :
                            'bg-yellow-100 text-yellow-700'
                          }`}>
                            {leave.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* My Profile */}
        {activeSection === 'profile' && (
          <div className="space-y-6">
            {/* Profile Header */}
            <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm flex items-center gap-6">
              <div className="w-24 h-24 rounded-full bg-teal-500 flex items-center justify-center text-white text-4xl font-bold">
                NP
              </div>
              <div className="flex-1">
                <h2 className="text-2xl font-bold text-slate-900">{employee.fullName}</h2>
                <p className="text-slate-600">{employee.jobTitle} • {employee.department}</p>
                <p className="text-sm text-slate-500 mt-2">Employee ID: {employee.id}</p>
              </div>
            </div>

            {/* Personal Information */}
            <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
              <h3 className="text-lg font-bold text-slate-900 mb-4">Personal Information</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <p className="text-sm text-slate-600 font-medium">Email Address</p>
                  <p className="text-slate-900 mt-1">{employee.email}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-600 font-medium">Phone Number</p>
                  <p className="text-slate-900 mt-1">{employee.phone}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-600 font-medium">Date of Birth</p>
                  <p className="text-slate-900 mt-1">{employee.dob}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-600 font-medium">Gender</p>
                  <p className="text-slate-900 mt-1">{employee.gender}</p>
                </div>
                <div className="md:col-span-2">
                  <p className="text-sm text-slate-600 font-medium">Residential Address</p>
                  <p className="text-slate-900 mt-1">{employee.address}</p>
                </div>
              </div>
            </div>

            {/* Employment Information */}
            <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
              <h3 className="text-lg font-bold text-slate-900 mb-4">Employment Information</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <p className="text-sm text-slate-600 font-medium">Job Title</p>
                  <p className="text-slate-900 mt-1">{employee.jobTitle}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-600 font-medium">Department</p>
                  <p className="text-slate-900 mt-1">{employee.department}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-600 font-medium">Team</p>
                  <p className="text-slate-900 mt-1">{employee.team}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-600 font-medium">Joining Date</p>
                  <p className="text-slate-900 mt-1">{employee.joiningDate}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-600 font-medium">Employment Type</p>
                  <p className="text-slate-900 mt-1">{employee.employmentType}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-600 font-medium">Status</p>
                  <p className="text-slate-900 mt-1">
                    <span className="px-3 py-1 rounded-full text-xs font-semibold bg-green-100 text-green-700">
                      {employee.employmentStatus}
                    </span>
                  </p>
                </div>
                <div>
                  <p className="text-sm text-slate-600 font-medium">Reporting Supervisor</p>
                  <p className="text-slate-900 mt-1">{employee.supervisor}</p>
                </div>
                <div>
                  <p className="text-sm text-slate-600 font-medium">Working Hours</p>
                  <p className="text-slate-900 mt-1">{employee.workingHours}</p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Notifications */}
        {activeSection === 'notifications' && (
          <div className="bg-white rounded-lg border border-slate-200 p-6 shadow-sm">
            <h2 className="text-xl font-bold text-slate-900 mb-4">All Notifications</h2>
            <div className="space-y-3">
              {notifications.map((notif) => (
                <div
                  key={notif.id}
                  onClick={() => markNotificationAsRead(notif.id)}
                  className={`p-4 rounded-lg cursor-pointer transition-colors border ${
                    notif.read
                      ? 'bg-slate-50 border-slate-200'
                      : notif.urgent
                      ? 'bg-red-50 border-red-200'
                      : 'bg-blue-50 border-blue-200'
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <div className={`w-3 h-3 rounded-full mt-2 flex-shrink-0 ${
                      notif.urgent ? 'bg-red-500' : notif.read ? 'bg-slate-400' : 'bg-blue-500'
                    }`} />
                    <div className="flex-1">
                      <div className="flex items-start justify-between">
                        <div>
                          <p className={`font-semibold text-sm ${notif.urgent || !notif.read ? 'text-slate-900' : 'text-slate-700'}`}>
                            {notif.title}
                          </p>
                          <p className="text-sm text-slate-600 mt-1">{notif.description}</p>
                          <p className="text-xs text-slate-500 mt-2">{notif.timestamp}</p>
                        </div>
                        {!notif.read && (
                          <span className="text-xs font-bold text-blue-600 bg-blue-100 px-2 py-1 rounded">New</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* Leave Application Modal */}
      {showLeaveModal && (
        <LeaveApplicationModal
          onClose={() => setShowLeaveModal(false)}
          onSubmit={handleLeaveSubmit}
        />
      )}
    </div>
  )
}
