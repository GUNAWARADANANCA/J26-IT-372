import { useEffect, useState } from 'react'
import {
  User,
  Mail,
  Phone,
  MapPin,
  Briefcase,
  Calendar,
  Shield,
  Edit2,
  Save,
  X,
  Camera,
  Building2,
  Clock,
  Award,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react'
import { useAuth } from '../data/auth'
import { getEmployeeDashboard, update } from '../data/repository'

function formatDate(value) {
  if (!value) return 'Not recorded'
  const parsed = new Date(`${String(value).slice(0, 10)}T12:00:00`)
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })
}

function initials(name) {
  return String(name || 'Employee')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase()
}

export default function EmployeeProfilePage() {
  const { user } = useAuth()
  const [employee, setEmployee] = useState(null)
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  
  const [formData, setFormData] = useState({
    contact_number: '',
    email: '',
    emergency_contact: '',
    emergency_contact_number: '',
    address: '',
  })

  useEffect(() => {
    loadEmployeeData()
  }, [])

  const loadEmployeeData = async () => {
    setLoading(true)
    setError('')
    try {
      const data = await getEmployeeDashboard({ year: new Date().getFullYear(), month: new Date().getMonth() + 1 })
      setEmployee(data.employee)
      setFormData({
        contact_number: data.employee?.contact_number || '',
        email: data.employee?.email || '',
        emergency_contact: data.employee?.emergency_contact || '',
        emergency_contact_number: data.employee?.emergency_contact_number || '',
        address: data.employee?.address || '',
      })
    } catch (err) {
      setError(err.message || 'Failed to load profile data')
    } finally {
      setLoading(false)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    setError('')
    setSuccess('')
    
    try {
      await update('employee', employee.employee_id, {
        ...employee,
        ...formData,
      })
      
      setSuccess('Profile updated successfully!')
      setEditing(false)
      await loadEmployeeData()
      
      setTimeout(() => setSuccess(''), 3000)
    } catch (err) {
      setError(err.message || 'Failed to update profile')
    } finally {
      setSaving(false)
    }
  }

  const handleCancel = () => {
    setFormData({
      contact_number: employee?.contact_number || '',
      email: employee?.email || '',
      emergency_contact: employee?.emergency_contact || '',
      emergency_contact_number: employee?.emergency_contact_number || '',
      address: employee?.address || '',
    })
    setEditing(false)
    setError('')
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/20 to-white flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mb-4"></div>
          <p className="text-slate-600 font-medium">Loading your profile...</p>
        </div>
      </div>
    )
  }

  if (!employee) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/20 to-white flex items-center justify-center p-4">
        <div className="rounded-2xl bg-white border-2 border-red-200 p-8 max-w-md text-center">
          <AlertCircle className="size-16 text-red-600 mx-auto mb-4" />
          <h2 className="text-xl font-black text-red-900 mb-2">Profile Not Found</h2>
          <p className="text-slate-600">Unable to load employee profile data.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/20 to-white pb-8">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-900 to-blue-800 shadow-xl">
        <div className="mx-auto px-6 py-8">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-black text-white tracking-tight">
                My Profile
              </h1>
              <p className="text-blue-200 font-medium mt-1">
                View and manage your personal information
              </p>
            </div>
            {!editing ? (
              <button
                onClick={() => setEditing(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-blue-600 shadow-lg hover:bg-blue-50 transition-all"
              >
                <Edit2 className="size-4" />
                Edit Profile
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  onClick={handleCancel}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-white/10 backdrop-blur-sm border-2 border-white/30 px-5 py-3 text-sm font-bold text-white hover:bg-white/20 transition-all disabled:opacity-50"
                >
                  <X className="size-4" />
                  Cancel
                </button>
                <button
                  onClick={handleSave}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-blue-600 shadow-lg hover:bg-blue-50 transition-all disabled:opacity-50"
                >
                  <Save className="size-4" />
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="mx-auto px-6 py-6 max-w-7xl">
        {/* Success/Error Messages */}
        {success && (
          <div className="mb-6 rounded-xl bg-emerald-50 border-2 border-emerald-200 p-4 flex items-start gap-3">
            <CheckCircle2 className="size-5 text-emerald-600 flex-shrink-0 mt-0.5" />
            <p className="text-sm font-bold text-emerald-900">{success}</p>
          </div>
        )}

        {error && (
          <div className="mb-6 rounded-xl bg-red-50 border-2 border-red-200 p-4 flex items-start gap-3">
            <AlertCircle className="size-5 text-red-600 flex-shrink-0 mt-0.5" />
            <p className="text-sm font-bold text-red-900">{error}</p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Profile Card */}
          <div className="lg:col-span-1">
            <div className="rounded-2xl bg-white border border-slate-200 shadow-lg p-6">
              <div className="text-center">
                {/* Profile Picture */}
                <div className="relative inline-block mb-4">
                  <div className="size-32 rounded-full bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center text-white text-4xl font-black shadow-xl">
                    {employee.profile_image ? (
                      <img
                        src={employee.profile_image}
                        alt={employee.employee_name}
                        className="size-32 rounded-full object-cover"
                      />
                    ) : (
                      initials(employee.employee_name)
                    )}
                  </div>
                  <button className="absolute bottom-0 right-0 rounded-full bg-blue-600 p-2 text-white shadow-lg hover:bg-blue-700 transition-colors">
                    <Camera className="size-4" />
                  </button>
                </div>

                <h2 className="text-2xl font-black text-slate-900 mb-1">
                  {employee.employee_name}
                </h2>
                <p className="text-blue-600 font-bold mb-1">{employee.designation}</p>
                <p className="text-sm text-slate-600 font-medium">{employee.employee_id}</p>

                {/* Status Badge */}
                <div className="mt-4 inline-flex items-center gap-2 rounded-full bg-emerald-50 border border-emerald-200 px-4 py-2">
                  <div className="size-2 rounded-full bg-emerald-500 animate-pulse"></div>
                  <span className="text-sm font-bold text-emerald-700">Active</span>
                </div>
              </div>

              {/* Quick Stats */}
              <div className="mt-6 pt-6 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-600 font-medium">Post Office</span>
                  <span className="text-sm font-bold text-slate-900">{employee.post_office}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-600 font-medium">Department</span>
                  <span className="text-sm font-bold text-slate-900">{employee.work_category}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-600 font-medium">Joined</span>
                  <span className="text-sm font-bold text-slate-900">{formatDate(employee.date_of_joining)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Information Sections */}
          <div className="lg:col-span-2 space-y-6">
            {/* Personal Information */}
            <div className="rounded-2xl bg-white border border-slate-200 shadow-lg p-6">
              <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-200">
                <div className="rounded-xl bg-blue-100 p-2">
                  <User className="size-5 text-blue-600" />
                </div>
                <h3 className="text-xl font-black text-slate-900">Personal Information</h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    <User className="inline size-4 mr-1" />
                    Full Name
                  </label>
                  <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="text-slate-900 font-semibold">{employee.employee_name}</p>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    <Shield className="inline size-4 mr-1" />
                    Employee ID
                  </label>
                  <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="text-slate-900 font-semibold font-mono">{employee.employee_id}</p>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    <Mail className="inline size-4 mr-1" />
                    Email Address
                  </label>
                  {editing ? (
                    <input
                      type="email"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full rounded-xl border-2 border-blue-300 px-4 py-3 text-slate-900 font-semibold focus:border-blue-500 focus:ring-4 focus:ring-blue-100 focus:outline-none"
                      placeholder="email@example.com"
                    />
                  ) : (
                    <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-slate-900 font-semibold">{employee.email || 'Not provided'}</p>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    <Phone className="inline size-4 mr-1" />
                    Contact Number
                  </label>
                  {editing ? (
                    <input
                      type="tel"
                      value={formData.contact_number}
                      onChange={(e) => setFormData({ ...formData, contact_number: e.target.value })}
                      className="w-full rounded-xl border-2 border-blue-300 px-4 py-3 text-slate-900 font-semibold focus:border-blue-500 focus:ring-4 focus:ring-blue-100 focus:outline-none"
                      placeholder="+94 XX XXX XXXX"
                    />
                  ) : (
                    <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-slate-900 font-semibold">{employee.contact_number || 'Not provided'}</p>
                    </div>
                  )}
                </div>

                <div className="md:col-span-2">
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    <MapPin className="inline size-4 mr-1" />
                    Address
                  </label>
                  {editing ? (
                    <textarea
                      value={formData.address}
                      onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                      rows={3}
                      className="w-full rounded-xl border-2 border-blue-300 px-4 py-3 text-slate-900 font-semibold focus:border-blue-500 focus:ring-4 focus:ring-blue-100 focus:outline-none"
                      placeholder="Enter your address"
                    />
                  ) : (
                    <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-slate-900 font-semibold">{employee.address || 'Not provided'}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Employment Details */}
            <div className="rounded-2xl bg-white border border-slate-200 shadow-lg p-6">
              <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-200">
                <div className="rounded-xl bg-purple-100 p-2">
                  <Briefcase className="size-5 text-purple-600" />
                </div>
                <h3 className="text-xl font-black text-slate-900">Employment Details</h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    <Award className="inline size-4 mr-1" />
                    Designation
                  </label>
                  <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="text-slate-900 font-semibold">{employee.designation}</p>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    <Building2 className="inline size-4 mr-1" />
                    Post Office
                  </label>
                  <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="text-slate-900 font-semibold">{employee.post_office}</p>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    <Briefcase className="inline size-4 mr-1" />
                    Work Category
                  </label>
                  <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="text-slate-900 font-semibold">{employee.work_category}</p>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    <Calendar className="inline size-4 mr-1" />
                    Date of Joining
                  </label>
                  <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="text-slate-900 font-semibold">{formatDate(employee.date_of_joining)}</p>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    <User className="inline size-4 mr-1" />
                    Assigned Supervisor
                  </label>
                  <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3">
                    <p className="text-slate-900 font-semibold">{employee.supervisor_name || 'Post Master'}</p>
                  </div>
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    <Shield className="inline size-4 mr-1" />
                    Employment Status
                  </label>
                  <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50 px-4 py-3">
                    <p className="text-emerald-900 font-black">Active Employee</p>
                  </div>
                </div>
              </div>
            </div>

            {/* Emergency Contact */}
            <div className="rounded-2xl bg-white border border-slate-200 shadow-lg p-6">
              <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-200">
                <div className="rounded-xl bg-red-100 p-2">
                  <Phone className="size-5 text-red-600" />
                </div>
                <h3 className="text-xl font-black text-slate-900">Emergency Contact</h3>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    <User className="inline size-4 mr-1" />
                    Contact Name
                  </label>
                  {editing ? (
                    <input
                      type="text"
                      value={formData.emergency_contact}
                      onChange={(e) => setFormData({ ...formData, emergency_contact: e.target.value })}
                      className="w-full rounded-xl border-2 border-blue-300 px-4 py-3 text-slate-900 font-semibold focus:border-blue-500 focus:ring-4 focus:ring-blue-100 focus:outline-none"
                      placeholder="Emergency contact name"
                    />
                  ) : (
                    <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-slate-900 font-semibold">{employee.emergency_contact || 'Not provided'}</p>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-2">
                    <Phone className="inline size-4 mr-1" />
                    Contact Number
                  </label>
                  {editing ? (
                    <input
                      type="tel"
                      value={formData.emergency_contact_number}
                      onChange={(e) => setFormData({ ...formData, emergency_contact_number: e.target.value })}
                      className="w-full rounded-xl border-2 border-blue-300 px-4 py-3 text-slate-900 font-semibold focus:border-blue-500 focus:ring-4 focus:ring-blue-100 focus:outline-none"
                      placeholder="+94 XX XXX XXXX"
                    />
                  ) : (
                    <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-3">
                      <p className="text-slate-900 font-semibold">{employee.emergency_contact_number || 'Not provided'}</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
