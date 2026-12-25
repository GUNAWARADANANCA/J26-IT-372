import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  Mail,
} from 'lucide-react'
import { useAuth } from '../data/auth'

export default function StaffLoginPage() {
  const navigate = useNavigate()
  const { login } = useAuth()
  
  const [staffId, setStaffId] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (!staffId.trim()) {
      setError('Please enter your Staff ID')
      return
    }

    if (!password) {
      setError('Please enter your password')
      return
    }

    setLoading(true)

    try {
      const result = await login(staffId.trim(), password)
      
      if (result.success) {
        // Redirect to employee dashboard
        navigate('/employee-dashboard')
      } else {
        setError('Sign-in failed.')
      }
    } catch (err) {
      setError('Sign-in failed.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Header Bar */}
      <div className="bg-[#003366] text-white px-6 py-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="w-4 h-4 rounded-full border-2 border-white flex items-center justify-center">
            <div className="w-1.5 h-1.5 rounded-full bg-white"></div>
          </div>
          <span className="text-sm font-semibold">Official use – authorised postal staff only</span>
        </div>
        <span className="text-sm font-semibold">Research prototype</span>
      </div>

      {/* Logo Bar */}
      <div className="bg-[#004080] px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="relative">
            <div className="w-12 h-12 rounded-lg bg-white flex items-center justify-center">
              <Mail className="size-7 text-[#004080]" />
            </div>
          </div>
          <div>
            <h1 className="text-2xl font-black text-white">PostAssist LK</h1>
            <p className="text-xs text-blue-100 font-medium">Smart Registered Mail Intake & Tracking</p>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 flex">
        {/* Left Side - Information */}
        <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-slate-50 to-slate-100 p-12 flex-col justify-center">
          <div className="max-w-md">
            <h2 className="text-4xl font-black text-slate-900 mb-6">
              Staff sign-in
            </h2>
            <p className="text-lg text-slate-700 mb-8 leading-relaxed">
              Use the account issued to you by your postmaster. After signing in you can:
            </p>

            <div className="space-y-6">
              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center flex-shrink-0">
                  <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                  </svg>
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 mb-1">Register letters at the counter</h3>
                  <p className="text-sm text-slate-600">Capture the envelope, check the address, weigh and print the label.</p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center flex-shrink-0">
                  <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4" />
                  </svg>
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 mb-1">Record handover scans</h3>
                  <p className="text-sm text-slate-600">Dispatch, in-transit and arrival scans for each item.</p>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <div className="w-10 h-10 rounded-lg bg-blue-100 flex items-center justify-center flex-shrink-0">
                  <svg className="w-5 h-5 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                  </svg>
                </div>
                <div>
                  <h3 className="font-bold text-slate-900 mb-1">Find any registered item</h3>
                  <p className="text-sm text-slate-600">See its verified history and where it is now.</p>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Side - Sign In Form */}
        <div className="flex-1 flex items-center justify-center p-8 bg-white">
          <div className="w-full max-w-md">
            {/* Mobile Title */}
            <h2 className="lg:hidden text-3xl font-black text-slate-900 mb-6">
              Staff sign-in
            </h2>

            <div className="bg-white rounded-xl border border-slate-200 shadow-lg p-8">
              <h3 className="text-2xl font-bold text-slate-900 mb-6">
                Sign in to continue
              </h3>
              <p className="text-sm text-slate-600 mb-6">Both fields are required.</p>

              {/* Error Message */}
              {error && (
                <div className="mb-6 rounded-lg bg-red-50 border-l-4 border-red-500 p-4 flex items-start gap-3">
                  <AlertCircle className="size-5 text-red-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-bold text-red-900">{error}</p>
                  </div>
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-5">
                {/* Username/Email Field */}
                <div>
                  <label htmlFor="staffId" className="block text-sm font-bold text-slate-900 mb-2">
                    Username
                  </label>
                  <input
                    id="staffId"
                    type="text"
                    value={staffId}
                    onChange={(e) => {
                      setStaffId(e.target.value)
                      setError('')
                    }}
                    placeholder=""
                    className="w-full h-12 px-4 rounded-md border-2 border-slate-300 focus:border-blue-600 focus:ring-4 focus:ring-blue-100 focus:outline-none transition-all text-slate-900"
                    disabled={loading}
                    autoFocus
                  />
                </div>

                {/* Password Field */}
                <div>
                  <label htmlFor="password" className="block text-sm font-bold text-slate-900 mb-2">
                    Password
                  </label>
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      setError('')
                    }}
                    placeholder=""
                    className="w-full h-12 px-4 rounded-md border-2 border-slate-300 focus:border-blue-600 focus:ring-4 focus:ring-blue-100 focus:outline-none transition-all text-slate-900"
                    disabled={loading}
                  />
                </div>

                {/* Sign In Button */}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 rounded-md bg-[#003366] text-white font-bold shadow-lg hover:bg-[#004080] disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
                >
                  {loading ? (
                    <>
                      <Loader2 className="size-5 animate-spin" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    <span>Sign in</span>
                  )}
                </button>
              </form>

              {/* Footer Links */}
              <div className="mt-6 text-center">
                <button className="text-sm text-blue-600 hover:underline font-medium">
                  Cannot sign in? Contact your postmaster or the system administrator.
                </button>
              </div>
            </div>

            {/* Demo Credentials */}
            <div className="mt-6 p-4 rounded-lg bg-blue-50 border border-blue-200">
              <p className="text-xs font-bold text-blue-900 mb-2">Demo Credentials:</p>
              <div className="space-y-1 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 font-medium">Username:</span>
                  <code className="font-mono font-bold text-blue-900">clerk</code>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-600 font-medium">Password:</span>
                  <code className="font-mono font-bold text-blue-900">Clerk@123456</code>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Footer */}
      <div className="bg-slate-100 border-t border-slate-200 px-6 py-4">
        <p className="text-xs text-slate-600 text-center">
          Research prototype. Use synthetic mail only unless operational and office approval has been obtained.
        </p>
      </div>
    </div>
  )
}
