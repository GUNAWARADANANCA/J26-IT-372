import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  LogOut,
  User,
  Calendar,
  Clock,
  TrendingUp,
  Briefcase,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Settings,
} from 'lucide-react'
import { getStaffAuthToken, setStaffAuthToken, getStaffFullName, getStaffUsername } from '../data/auth'

export default function StaffDashboard() {
  const navigate = useNavigate()
  const staffToken = getStaffAuthToken()
  const staffFullName = getStaffFullName()
  const staffUsername = getStaffUsername()
  
  // State
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [dashboardData, setDashboardData] = useState(null)
  const [error, setError] = useState(null)

  // Redirect if not authenticated
  useEffect(() => {
    if (!staffToken) {
      navigate('/staff-login', { replace: true })
    }
  }, [staffToken, navigate])

  // Format current date
  const currentDate = new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  })

  // Handle logout
  const handleLogout = () => {
    setStaffAuthToken(null)
    localStorage.removeItem('staff_username')
    localStorage.removeItem('staff_full_name')
    navigate('/staff-login', { replace: true })
  }

  // Mock dashboard data - can be replaced with real API data
  useEffect(() => {
    setDashboardData({
      todayAttendance: {
        checkInTime: '09:15 AM',
        checkOutTime: null,
        status: 'Checked In',
        hours: 0,
      },
      kpiAchievement: {
        current: 86,
        target: 90,
        progress: 85.6,
        trend: '+2.5%',
      },
      weeklyProductivity: {
        hours: 42.5,
        target: 40,
        completed: 8,
        assigned: 2,
      },
      monthlyPerformance: {
        rating: 4.5,
        reviews: 3,
        status: 'Excellent',
      },
      workload: {
        assigned: 12,
        inProgress: 5,
        completed: 28,
        overdue: 0,
      },
      attendanceRate: 98,
    })
    setLoading(false)
  }, [])

  const handleRefresh = () => {
    setRefreshing(true)
    setTimeout(() => {
      setRefreshing(false)
    }, 1000)
  }

  if (!staffToken) {
    return null
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-slate-100">
      {/* Navigation Bar */}
      <nav className="sticky top-0 z-50 bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            {/* Left: Logo and Title */}
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-gradient-to-br from-blue-600 to-blue-700 rounded-lg flex items-center justify-center">
                <span className="text-white font-bold text-lg">P</span>
              </div>
              <div>
                <p className="text-slate-900 font-bold text-sm">PostAssist LK</p>
                <p className="text-slate-500 text-xs">Staff Dashboard</p>
              </div>
            </div>

            {/* Right: Actions */}
            <div className="flex items-center gap-3">
              <button
                onClick={handleRefresh}
                disabled={refreshing}
                className="p-2 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50"
                title="Refresh"
              >
                <RefreshCw className={`size-5 text-slate-600 ${refreshing ? 'animate-spin' : ''}`} />
              </button>
              <button
                onClick={handleLogout}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-medium text-sm transition-colors"
              >
                <LogOut className="size-4" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {/* Welcome Header */}
        <div className="space-y-2">
          <div className="flex items-start justify-between">
            <div>
              <h1 className="text-3xl font-bold text-slate-900">
                Welcome back, {staffFullName}! 👋
              </h1>
              <p className="text-slate-600 mt-2">
                Here is your staff performance overview for today.
              </p>
            </div>
          </div>
          <p className="text-slate-500 text-sm">{currentDate}</p>
        </div>

        {/* Error Alert - Only show if there's an actual error */}
        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3">
            <AlertCircle className="size-5 text-red-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-red-900 font-medium">Unable to load data</p>
              <p className="text-red-700 text-sm mt-1">{error}</p>
            </div>
          </div>
        )}

        {/* Quick Stats Row */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* KPI Achievement Card */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 hover:shadow-md transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <div>
                <p className="text-slate-600 text-sm font-medium">KPI Achievement</p>
                <p className="text-slate-500 text-xs">This week</p>
              </div>
              <div className="bg-blue-100 rounded-lg p-2">
                <TrendingUp className="size-5 text-blue-600" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold text-slate-900">
                  {dashboardData?.kpiAchievement?.current || 0}%
                </span>
                <span className="text-green-600 text-sm font-medium">
                  {dashboardData?.kpiAchievement?.trend}
                </span>
              </div>
              <div className="bg-slate-100 rounded-full h-2 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-blue-500 to-blue-600 transition-all duration-500"
                  style={{ width: `${dashboardData?.kpiAchievement?.progress || 0}%` }}
                />
              </div>
              <p className="text-slate-600 text-xs">
                Target: {dashboardData?.kpiAchievement?.target}%
              </p>
            </div>
          </div>

          {/* Today's Attendance Card */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 hover:shadow-md transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <div>
                <p className="text-slate-600 text-sm font-medium">Today's Attendance</p>
                <p className="text-slate-500 text-xs">{new Date().toLocaleDateString()}</p>
              </div>
              <div className="bg-green-100 rounded-lg p-2">
                <CheckCircle2 className="size-5 text-green-600" />
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-2xl font-bold text-green-600">
                {dashboardData?.todayAttendance?.status}
              </p>
              <p className="text-slate-600 text-sm">
                Check-in: <span className="font-medium">{dashboardData?.todayAttendance?.checkInTime}</span>
              </p>
              {dashboardData?.todayAttendance?.checkOutTime && (
                <p className="text-slate-600 text-sm">
                  Check-out: <span className="font-medium">{dashboardData?.todayAttendance?.checkOutTime}</span>
                </p>
              )}
            </div>
          </div>

          {/* Weekly Productivity Card */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 hover:shadow-md transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <div>
                <p className="text-slate-600 text-sm font-medium">Weekly Productivity</p>
                <p className="text-slate-500 text-xs">This week</p>
              </div>
              <div className="bg-purple-100 rounded-lg p-2">
                <Clock className="size-5 text-purple-600" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-baseline gap-2">
                <span className="text-3xl font-bold text-slate-900">
                  {dashboardData?.weeklyProductivity?.hours}h
                </span>
                <span className="text-slate-600 text-sm">
                  / {dashboardData?.weeklyProductivity?.target}h
                </span>
              </div>
              <p className="text-slate-600 text-sm">
                <span className="font-medium">{dashboardData?.weeklyProductivity?.completed}</span> completed
              </p>
            </div>
          </div>

          {/* Monthly Performance Card */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 hover:shadow-md transition-shadow">
            <div className="flex items-start justify-between mb-4">
              <div>
                <p className="text-slate-600 text-sm font-medium">Monthly Performance</p>
                <p className="text-slate-500 text-xs">Rating</p>
              </div>
              <div className="bg-amber-100 rounded-lg p-2">
                <Briefcase className="size-5 text-amber-600" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-3xl font-bold text-slate-900">
                  {dashboardData?.monthlyPerformance?.rating}
                </span>
                <span className="text-amber-600 text-sm font-medium">★</span>
              </div>
              <p className="text-slate-600 text-sm">
                Status: <span className="font-medium text-green-600">
                  {dashboardData?.monthlyPerformance?.status}
                </span>
              </p>
            </div>
          </div>
        </div>

        {/* Detailed Information Row */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Workload Summary */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 hover:shadow-md transition-shadow">
            <h3 className="text-lg font-bold text-slate-900 mb-6">Assigned Workload</h3>
            <div className="space-y-4">
              <div className="flex items-center justify-between p-3 bg-blue-50 rounded-lg">
                <span className="text-slate-700 font-medium">In Progress</span>
                <span className="bg-blue-200 text-blue-900 px-3 py-1 rounded-full text-sm font-semibold">
                  {dashboardData?.workload?.inProgress}
                </span>
              </div>
              <div className="flex items-center justify-between p-3 bg-green-50 rounded-lg">
                <span className="text-slate-700 font-medium">Completed</span>
                <span className="bg-green-200 text-green-900 px-3 py-1 rounded-full text-sm font-semibold">
                  {dashboardData?.workload?.completed}
                </span>
              </div>
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg">
                <span className="text-slate-700 font-medium">Assigned</span>
                <span className="bg-slate-300 text-slate-900 px-3 py-1 rounded-full text-sm font-semibold">
                  {dashboardData?.workload?.assigned}
                </span>
              </div>
              {dashboardData?.workload?.overdue > 0 && (
                <div className="flex items-center justify-between p-3 bg-red-50 rounded-lg">
                  <span className="text-slate-700 font-medium">Overdue</span>
                  <span className="bg-red-200 text-red-900 px-3 py-1 rounded-full text-sm font-semibold">
                    {dashboardData?.workload?.overdue}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Attendance Rate */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 hover:shadow-md transition-shadow">
            <h3 className="text-lg font-bold text-slate-900 mb-6">Attendance Rate</h3>
            <div className="flex flex-col items-center justify-center space-y-4">
              <div className="relative w-32 h-32">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 120 120">
                  {/* Background circle */}
                  <circle
                    cx="60"
                    cy="60"
                    r="50"
                    fill="none"
                    stroke="#e2e8f0"
                    strokeWidth="8"
                  />
                  {/* Progress circle */}
                  <circle
                    cx="60"
                    cy="60"
                    r="50"
                    fill="none"
                    stroke="#10b981"
                    strokeWidth="8"
                    strokeDasharray={`${3.14 * 100 * (dashboardData?.attendanceRate || 0) / 100} 314`}
                    strokeLinecap="round"
                  />
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-3xl font-bold text-slate-900">
                    {dashboardData?.attendanceRate}%
                  </span>
                </div>
              </div>
              <p className="text-slate-600 text-center text-sm">
                Excellent attendance record maintained consistently
              </p>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="bg-white rounded-xl border border-slate-200 p-6 hover:shadow-md transition-shadow">
            <h3 className="text-lg font-bold text-slate-900 mb-6">Quick Actions</h3>
            <div className="space-y-3">
              <button className="w-full px-4 py-3 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 font-medium text-sm transition-colors flex items-center gap-2">
                <Calendar className="size-4" />
                View Full Attendance
              </button>
              <button className="w-full px-4 py-3 rounded-lg bg-purple-50 hover:bg-purple-100 text-purple-700 font-medium text-sm transition-colors flex items-center gap-2">
                <TrendingUp className="size-4" />
                Performance Details
              </button>
              <button className="w-full px-4 py-3 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 font-medium text-sm transition-colors flex items-center gap-2">
                <Briefcase className="size-4" />
                View Assigned Tasks
              </button>
              <button className="w-full px-4 py-3 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 font-medium text-sm transition-colors flex items-center gap-2">
                <Settings className="size-4" />
                Account Settings
              </button>
            </div>
          </div>
        </div>

        {/* Footer Info */}
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-6">
          <div className="flex items-start gap-3">
            <User className="size-5 text-blue-600 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-blue-900 font-medium">Profile Information</p>
              <p className="text-blue-700 text-sm mt-1">
                Username: <span className="font-medium">{staffUsername}</span>
              </p>
              <p className="text-blue-700 text-sm">
                Full Name: <span className="font-medium">{staffFullName}</span>
              </p>
              <p className="text-blue-700 text-sm mt-2">
                Last Updated: {new Date().toLocaleString()}
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  )
}
