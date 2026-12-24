import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  User,
  Loader2,
  AlertCircle,
  ShieldCheck,
  Building2,
} from 'lucide-react'
import { useAuth } from '../data/auth'

export default function LoginPage() {
  const navigate = useNavigate()
  const { login } = useAuth()
  
  const [employeeId, setEmployeeId] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})

  const validateForm = () => {
    const errors = {}
    
    if (!employeeId.trim()) {
      errors.employeeId = 'Employee ID is required'
    }
    
    if (!password) {
      errors.password = 'Password is required'
    } else if (password.length < 6) {
      errors.password = 'Password must be at least 6 characters'
    }
    
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setFieldErrors({})

    if (!validateForm()) {
      return
    }

    setLoading(true)

    try {
      const result = await login(employeeId.trim(), password)
      
      if (result.success) {
        // Store remember me preference
        if (rememberMe) {
          localStorage.setItem('rememberedEmployee', employeeId)
        } else {
          localStorage.removeItem('rememberedEmployee')
        }

        // Redirect based on role
        if (result.user.role === 'postmaster') {
          navigate('/kpi-dashboard')
        } else if (result.user.role === 'admin') {
          navigate('/employee')
        } else {
          navigate('/employee-dashboard')
        }
      } else {
        setError(result.message || 'Invalid credentials. Please try again.')
      }
    } catch (err) {
      setError(err.message || 'Login failed. Please check your credentials and try again.')
    } finally {
      setLoading(false)
    }
  }

  // Load remembered employee ID on mount
  useState(() => {
    const remembered = localStorage.getItem('rememberedEmployee')
    if (remembered) {
      setEmployeeId(remembered)
      setRememberMe(true)
    }
  }, [])

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-900 via-blue-800 to-slate-900 flex items-center justify-center p-4">
      {/* Background Pattern */}
      <div className="absolute inset-0 opacity-10">
        <div className="absolute inset-0" style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' fill-rule='evenodd'%3E%3Cg fill='%23ffffff' fill-opacity='0.4'%3E%3Cpath d='M36 34v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zm0-30V0h-2v4h-4v2h4v4h2V6h4V4h-4zM6 34v-4H4v4H0v2h4v4h2v-4h4v-2H6zM6 4V0H4v4H0v2h4v4h2V6h4V4H6z'/%3E%3C/g%3E%3C/g%3E%3C/svg%3E")`,
        }} />
      </div>

      <div className="relative w-full max-w-md">
        {/* Logo and Header */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl bg-gradient-to-br from-blue-500 to-sky-400 shadow-2xl mb-4">
            <Building2 className="size-10 text-white" />
          </div>
          <h1 className="text-3xl font-black text-white mb-2">
            Sri Lanka Post Office
          </h1>
          <p className="text-blue-200 font-medium">
            Employee Performance & Operations Management
          </p>
        </div>

        {/* Login Card */}
        <div className="bg-white rounded-3xl shadow-2xl p-8">
          <div className="mb-6">
            <h2 className="text-2xl font-black text-slate-900 mb-2">
              Welcome Back
            </h2>
            <p className="text-slate-600 font-medium">
              Sign in to access your employee dashboard
            </p>
          </div>

          {/* Global Error Message */}
          {error && (
            <div className="mb-6 rounded-xl bg-red-50 border-2 border-red-200 p-4 flex items-start gap-3">
              <AlertCircle className="size-5 text-red-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-red-900">Authentication Failed</p>
                <p className="text-sm text-red-700 mt-1">{error}</p>
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Employee ID Field */}
            <div>
              <label htmlFor="employeeId" className="block text-sm font-bold text-slate-700 mb-2">
                Employee ID / Username
              </label>
              <div className="relative">
                <div className="absolute left-3 top-1/2 -translate-y-1/2">
                  <User className="size-5 text-slate-400" />
                </div>
                <input
                  id="employeeId"
                  type="text"
                  value={employeeId}
                  onChange={(e) => {
                    setEmployeeId(e.target.value)
                    setFieldErrors({ ...fieldErrors, employeeId: '' })
                    setError('')
                  }}
                  placeholder="Enter your employee ID"
                  className={`w-full h-12 pl-11 pr-4 rounded-xl border-2 ${
                    fieldErrors.employeeId
                      ? 'border-red-300 focus:border-red-500'
                      : 'border-slate-200 focus:border-blue-500'
                  } focus:ring-4 focus:ring-blue-100 focus:outline-none transition-all text-slate-900 placeholder:text-slate-400`}
                  disabled={loading}
                />
              </div>
              {fieldErrors.employeeId && (
                <p className="mt-2 text-sm text-red-600 font-medium flex items-center gap-1">
                  <AlertCircle className="size-4" />
                  {fieldErrors.employeeId}
                </p>
              )}
            </div>

            {/* Password Field */}
            <div>
              <label htmlFor="password" className="block text-sm font-bold text-slate-700 mb-2">
                Password
              </label>
              <div className="relative">
                <div className="absolute left-3 top-1/2 -translate-y-1/2">
                  <Lock className="size-5 text-slate-400" />
                </div>
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    setFieldErrors({ ...fieldErrors, password: '' })
                    setError('')
                  }}
                  placeholder="Enter your password"
                  className={`w-full h-12 pl-11 pr-12 rounded-xl border-2 ${
                    fieldErrors.password
                      ? 'border-red-300 focus:border-red-500'
                      : 'border-slate-200 focus:border-blue-500'
                  } focus:ring-4 focus:ring-blue-100 focus:outline-none transition-all text-slate-900 placeholder:text-slate-400`}
                  disabled={loading}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 hover:bg-slate-100 rounded-lg transition-colors"
                  disabled={loading}
                >
                  {showPassword ? (
                    <EyeOff className="size-5 text-slate-400" />
                  ) : (
                    <Eye className="size-5 text-slate-400" />
                  )}
                </button>
              </div>
              {fieldErrors.password && (
                <p className="mt-2 text-sm text-red-600 font-medium flex items-center gap-1">
                  <AlertCircle className="size-4" />
                  {fieldErrors.password}
                </p>
              )}
            </div>

            {/* Remember Me and Forgot Password */}
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-2 focus:ring-blue-500 focus:ring-offset-0"
                  disabled={loading}
                />
                <span className="text-sm font-medium text-slate-700 group-hover:text-slate-900">
                  Remember me
                </span>
              </label>
              <button
                type="button"
                className="text-sm font-bold text-blue-600 hover:text-blue-700 hover:underline"
                disabled={loading}
              >
                Forgot Password?
              </button>
            </div>

            {/* Login Button */}
            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-xl bg-gradient-to-r from-blue-600 to-blue-700 text-white font-bold shadow-lg hover:shadow-xl hover:from-blue-700 hover:to-blue-800 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <Loader2 className="size-5 animate-spin" />
                  <span>Signing in...</span>
                </>
              ) : (
                <>
                  <ShieldCheck className="size-5" />
                  <span>Sign In</span>
                </>
              )}
            </button>
          </form>

          {/* Demo Credentials */}
          <div className="mt-6 p-4 rounded-xl bg-blue-50 border border-blue-200">
            <p className="text-xs font-bold text-blue-900 mb-2">Demo Credentials:</p>
            <div className="space-y-1 text-xs text-blue-700">
              <p><strong>Employee:</strong> clerk / Clerk@123456</p>
              <p><strong>Postmaster:</strong> postmaster / YourStrongDemoPassword123!</p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="text-center mt-6">
          <p className="text-sm text-blue-200 font-medium">
            © 2024 Sri Lanka Post Office. All rights reserved.
          </p>
          <p className="text-xs text-blue-300 mt-1">
            Postal Employee Performance & Operations Management System
          </p>
        </div>
      </div>
    </div>
  )
}
