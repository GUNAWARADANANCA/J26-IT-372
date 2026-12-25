import { createContext, useContext, useEffect, useState } from 'react'
import { currentUser, login as loginRequest, logout as logoutRequest, setCsrfToken } from './repository'

const AuthContext = createContext(null)
const StaffAuthContext = createContext(null)

// Store JWT token in localStorage
let storedToken = null
let staffStoredToken = null

export function getAuthToken() {
  if (!storedToken && typeof window !== 'undefined') {
    storedToken = localStorage.getItem('auth_token')
  }
  return storedToken
}

export function setAuthToken(token) {
  storedToken = token
  if (typeof window !== 'undefined') {
    if (token) {
      localStorage.setItem('auth_token', token)
    } else {
      localStorage.removeItem('auth_token')
    }
  }
}

// Staff-specific auth helpers
export function getStaffAuthToken() {
  if (!staffStoredToken && typeof window !== 'undefined') {
    staffStoredToken = localStorage.getItem('staff_auth_token')
  }
  return staffStoredToken
}

export function setStaffAuthToken(token) {
  staffStoredToken = token
  if (typeof window !== 'undefined') {
    if (token) {
      localStorage.setItem('staff_auth_token', token)
    } else {
      localStorage.removeItem('staff_auth_token')
    }
  }
}

export function getStaffUsername() {
  if (typeof window !== 'undefined') {
    return localStorage.getItem('staff_username') || ''
  }
  return ''
}

export function getStaffFullName() {
  if (typeof window !== 'undefined') {
    return localStorage.getItem('staff_full_name') || ''
  }
  return ''
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let cancelled = false
    // Retrieve stored token on mount
    const token = getAuthToken()
    if (token) {
      currentUser()
        .then((session) => {
          if (cancelled) return
          setCsrfToken(session.csrf_token)
          setUser(session)
        })
        .catch(() => {
          if (!cancelled) {
            setCsrfToken('')
            setUser(null)
            setAuthToken(null)
          }
        })
        .finally(() => {
          if (!cancelled) setReady(true)
        })
    } else {
      setReady(true)
    }
    return () => {
      cancelled = true
    }
  }, [])

  async function login(username, password) {
    const result = await loginRequest(username, password)
    if (result.token) {
      setAuthToken(result.token)
      setCsrfToken(result.csrf_token)
    }
    setUser(result.user)
    return { success: true }
  }

  async function logout() {
    await logoutRequest()
    setCsrfToken('')
    setAuthToken(null)
    setUser(null)
  }

  return (
    <AuthContext.Provider value={{ user, ready, login, logout }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}

// Staff Authentication Provider
export function StaffAuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let cancelled = false
    // Check if user is authenticated
    const token = getStaffAuthToken()
    if (token) {
      setUser({ 
        username: getStaffUsername(), 
        full_name: getStaffFullName() 
      })
    }
    if (!cancelled) {
      setLoading(false)
    }
    return () => {
      cancelled = true
    }
  }, [])

  function logout() {
    setStaffAuthToken(null)
    localStorage.removeItem('staff_username')
    localStorage.removeItem('staff_full_name')
    setUser(null)
  }

  return (
    <StaffAuthContext.Provider value={{ user, loading, logout }}>
      {children}
    </StaffAuthContext.Provider>
  )
}

export function useStaffAuth() {
  return useContext(StaffAuthContext)
}
