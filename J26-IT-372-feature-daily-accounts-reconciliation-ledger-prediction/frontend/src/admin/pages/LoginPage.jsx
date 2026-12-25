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

export default function LoginPage() {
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
        setError('Invalid Staff ID or password. Please try again.')
      }
    } catch (err) {
      setError('Login failed. Please check your credentials.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex">
      {/* Left Side - Blue Background with Branding */}
      <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-blue-900 via-blue-800 to-blue-900 p-12 flex-col justify-between">
        <div>
          {/* Logo */}
          <div className="flex items-center gap-4 mb-12">
            <div className="relative">
              <div className="w-20 h-20 rounded-full bg-white/10 backdrop-blur-sm flex items-center justify-center">
                <Mail className="size-10 text-white" />
              </div>
              <div className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-red-500 border-4 border-blue-900"></div>
            </div>
          </div>

          {/* Title */}
          <div className="max-w-md">
            <h1 className="text-5xl font-black text-white mb-6 leading-tight">
              PostAssist LK
            </h1>
            <p className="text-xl text-blue-100 font-medium leading-relaxed">
              Ledger, reconciliation and KPI workspace for postal branch staff.
            </p>
          </div>
        </div>

        {/* Bottom Decoration */}
        <div className="flex gap-4">
          <div className="w-16 h-2 bg-blue-600 rounded-full"></div>
          <div className="w-32 h-2 bg-blue-700 rounded-full"></div>
          <div className="w-8 h-2 bg-blue-800 rounded-full"></div>
        </div>
      </div>

      {/* Right Side - Login Form */}
      <div className="flex-1 flex items-center justify-center p-8 bg-white">
        <div className="w-full max-w-md">
          {/* Language Selector */}
          <div className="flex justify-end gap-2 mb-8">
            <button className="px-4 py-2 rounded-lg border-2 border-blue-900 text-blue-900 font-bold hover:bg-blue-50 transition-colors">
              සිංහල
            </button>
            <button className="px-4 py-2 rounded-lg border-2 border-blue-900 text-blue-900 font-bold hover:bg-blue-50 transition-colors">
              தமிழ்
            </button>
            <button className="px-4 py-2 rounded-lg border-2 border-blue-900 bg-blue-900 text-white font-bold">
              English
            </button>
          </div>

          {/* Mobile Logo */}
          <div className="lg:hidden mb-8 text-center">
            <div className="inline-flex items-center gap-3 mb-4">
              <div className="relative">
                <div className="w-16 h-16 rounded-full bg-blue-900 flex items-center justify-center">
                  <Mail className="size-8 text-white" />
                </div>
                <div className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-red-500 border-4 border-white"></div>
              </div>
            </div>
            <h2 className="text-2xl font-black text-blue-900">PostAssist LK</h2>
          </div>

          {/* Title */}
          <h2 className="text-4xl font-black text-slate-900 mb-8">
            Staff sign in
          </h2>

          {/* Error Message */}
          {error && (
            <div className="mb-6 rounded-lg bg-red-50 border-2 border-red-200 p-4 flex items-start gap-3">
              <AlertCircle className="size-5 text-red-600 flex-shrink-0 mt-0.5" />
              <p className="text-sm font-semibold text-red-900">{error}</p>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-6">
            {/* Staff ID Field */}
            <div>
              <label htmlFor="staffId" className="block text-lg font-bold text-slate-900 mb-3">
                Staff ID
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
                className="w-full h-14 px-4 rounded-lg border-2 border-slate-300 focus:border-blue-900 focus:ring-4 focus:ring-blue-100 focus:outline-none transition-all text-slate-900 text-lg"
                disabled={loading}
                autoFocus
              />
            </div>

            {/* Password Field */}
            <div>
              <label htmlFor="password" className="block text-lg font-bold text-slate-900 mb-3">
                Password
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    setError('')
                  }}
                  placeholder=""
                  className="w-full h-14 px-4 pr-12 rounded-lg border-2 border-slate-300 focus:border-blue-900 focus:ring-4 focus:ring-blue-100 focus:outline-none transition-all text-slate-900 text-lg"
                  disabled={loading}
                />
              </div>
            </div>

            {/* Show Password & Forgot Password */}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border-2 border-slate-300 text-slate-700 font-semibold hover:bg-slate-50 transition-colors"
                disabled={loading}
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                Show password
              </button>
              <button
                type="button"
                className="text-blue-900 font-semibold hover:underline"
                disabled={loading}
              >
                Forgot password?
              </button>
            </div>

            {/* Sign In Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full h-14 rounded-lg bg-blue-900 text-white text-lg font-bold shadow-lg hover:bg-blue-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2 mt-8"
            >
              {loading ? (
                <>
                  <Loader2 className="size-6 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <span>Sign In</span>
              )}
            </button>
          </form>

          {/* Footer Note */}
          <div className="mt-6 p-4 rounded-lg bg-slate-50 border border-slate-200">
            <p className="text-sm text-slate-700 leading-relaxed">
              <strong>Authorised staff only.</strong> Your account sets what you can see. 
              Sign out after using a shared counter computer.
            </p>
          </div>

          {/* Demo Credentials */}
          <div className="mt-6 p-4 rounded-lg bg-blue-50 border border-blue-200">
            <p className="text-xs font-bold text-blue-900 mb-2 uppercase tracking-wide">Demo Credentials:</p>
            <div className="space-y-1.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-600 font-medium">Staff ID:</span>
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
  )
}
