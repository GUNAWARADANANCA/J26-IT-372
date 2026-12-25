import { createContext, useContext, useEffect, useState } from 'react'
import { currentUser, login as loginRequest, logout as logoutRequest, setCsrfToken } from './repository'

const AuthContext = createContext(null)

// Store JWT token in localStorage
let storedToken = null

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
