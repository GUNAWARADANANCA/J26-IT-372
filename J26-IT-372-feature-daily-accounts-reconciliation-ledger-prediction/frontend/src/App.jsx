import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { Navigate, Outlet, Route, Routes, useParams } from 'react-router-dom'
import { ThemeProvider } from '@mui/material/styles'
import CssBaseline from '@mui/material/CssBaseline'
import Box from '@mui/material/Box'
import CircularProgress from '@mui/material/CircularProgress'
import Typography from '@mui/material/Typography'
import Alert from '@mui/material/Alert'
import { useAuth } from './auth.jsx'
import Layout from './components/Layout.jsx'
import { Spinner } from './components/ui.jsx'
import Audit from './pages/Audit.jsx'
import CounterHome from './pages/CounterHome.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Devices from './pages/Devices.jsx'
import IntakeWizard from './pages/IntakeWizard.jsx'
import ItemDetail from './pages/ItemDetail.jsx'
import Items from './pages/Items.jsx'
import LabelPrint from './pages/LabelPrint.jsx'
import Login from './pages/Login.jsx'
import Notifications from './pages/Notifications.jsx'
import Offices from './pages/Offices.jsx'
import Reports from './pages/Reports.jsx'
import ReviewQueue from './pages/ReviewQueue.jsx'
import ScanEvent from './pages/ScanEvent.jsx'
import Track from './pages/Track.jsx'
import DeskLayout from './admin/layout/DeskLayout'
import frappeTheme from './admin/theme'
import { AuthProvider as KpiAuthProvider, useAuth as useKpiAuth } from './admin/data/auth'
import { ensureSeeded } from './admin/data/seed'
import { FieldOptionsProvider } from './admin/data/fieldOptions'

const EmployeeList = lazy(() => import('./admin/pages/EmployeeList'))
const EmployeeForm = lazy(() => import('./admin/pages/EmployeeForm'))
const EmployeeDashboardPage = lazy(() => import('./admin/pages/EmployeeDashboardPage'))
const EmployeeSelfServiceDashboard = lazy(() => import('./admin/pages/EmployeeSelfServiceDashboard'))
const MyPerformancePage = lazy(() => import('./admin/pages/MyPerformancePage'))
const DailyAttendancePage = lazy(() => import('./admin/pages/DailyAttendancePage'))
const DailyKpiList = lazy(() => import('./admin/pages/DailyKpiList'))
const DailyKpiForm = lazy(() => import('./admin/pages/DailyKpiForm'))
const SettingsPage = lazy(() => import('./admin/pages/SettingsPage'))
const AttendanceQrPage = lazy(() => import('./attendance/AttendanceQrPage'))
const ProductivityPage = lazy(() => import('./admin/pages/ProductivityPage'))
const KpiSimulatorPage = lazy(() => import('./admin/pages/KpiSimulatorEnhanced'))
const StaffLoginPage = lazy(() => import('./admin/pages/StaffLogin'))
const StaffDashboard = lazy(() => import('./admin/pages/StaffDashboard'))
const ForecastMonitoringPage = lazy(() => import('./admin/pages/ForecastMonitoringPage'))
const KpiForecastPage = lazy(() => import('./admin/pages/KpiForecastPage'))
const KpiForecastDashboard = lazy(() => import('./admin/pages/KpiForecastDashboard'))
const PostalKpiDashboard = lazy(() => import('./admin/pages/PostalKpiDashboard'))
const KpiDashboardPage = lazy(() => import('./admin/pages/KpiDashboardPage'))
const KpiEmployeesPage = lazy(() => import('./admin/pages/KpiEmployeesPage'))
const EmployeeKpiProfilePage = lazy(() => import('./admin/pages/EmployeeKpiProfilePage'))
const SignInPage = lazy(() => import('./admin/pages/SignInPage'))
const LoginPage = lazy(() => import('./admin/pages/LoginPage'))
const WorkAllocationPage = lazy(() => import('./admin/pages/WorkAllocationPage'))
const WorkAllocationDashboard = lazy(() => import('./admin/pages/WorkAllocationDashboard'))
const PowerBIDashboardPage = lazy(() => import('./admin/pages/PowerBIDashboardPage'))
const DailyAccountsPage = lazy(() => import('./admin/pages/DailyAccountsPage'))
const EntitlementDashboard = lazy(() => import('./entitlements/EntitlementDashboard'))
const PayrollPage = lazy(() => import('./entitlements/PayrollPage'))
const EntitlementPage = lazy(() => import('./entitlements/EntitlementPage'))

function Protected({ children }) {
  const { user, loading } = useAuth()
  if (loading) return <div className="grid h-full place-items-center"><Spinner /></div>
  if (!user) return <Navigate to="/login" replace />
  return children
}

function RequirePostmaster({ children }) {
  const { user } = useKpiAuth()
  if (user?.role !== 'postmaster') return <Navigate to="/employee" replace />
  return children
}

function RequireStaffAuth({ children }) {
  const staffToken = typeof window !== 'undefined' ? localStorage.getItem('staff_auth_token') : null
  if (!staffToken) return <Navigate to="/staff-login" replace />
  return children
}

function EmployeeFormRoute({ onSaved }) {
  const { id } = useParams()
  const isNew = id === 'new'
  return <EmployeeForm name={isNew ? null : decodeURIComponent(id)} isNew={isNew} onSaved={onSaved} />
}

function DailyKpiFormRoute({ onSaved }) {
  const { id } = useParams()
  const isNew = id === 'new'
  return <DailyKpiForm name={isNew ? null : decodeURIComponent(id)} isNew={isNew} onSaved={onSaved} />
}

function PageLoadingFallback() {
  return (
    <Box
      sx={{
        p: 4,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '40vh',
        gap: 1.5,
      }}
    >
      <CircularProgress size={30} sx={{ color: '#1677D2' }} />
      <Typography variant="body2" sx={{ color: '#475569', fontWeight: 500 }}>
        Loading Sri Lanka Post module...
      </Typography>
    </Box>
  )
}

function BootScreen({ children }) {
  return (
    <Box
      sx={{
        minHeight: '100vh',
        display: 'grid',
        placeContent: 'center',
        gap: 1.5,
        bgcolor: '#F3F6FB',
        px: 2,
      }}
    >
      {children}
    </Box>
  )
}

function KpiDeskShell() {
  const [ready, setReady] = useState(false)
  const [bootError, setBootError] = useState('')
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    setBootError('')
    ensureSeeded()
      .then(() => { if (!cancelled) setReady(true) })
      .catch((err) => {
        if (!cancelled) {
          setBootError(err.message || 'Failed to reach the API')
          const timer = setTimeout(() => {
            if (!cancelled) setRetryKey((k) => k + 1)
          }, 3000)
          return () => clearTimeout(timer)
        }
      })
    return () => { cancelled = true }
  }, [retryKey])

  let body
  if (bootError) {
    body = (
      <BootScreen>
        <Typography variant="h5" sx={{ color: '#0B1F3A', fontWeight: 700 }}>
          Could not connect to Post-Assist LK service
        </Typography>
        <Alert severity="error" sx={{ borderRadius: 2 }}>{bootError}</Alert>
        <Box sx={{ display: 'flex', gap: 1.5, alignItems: 'center', mt: 1 }}>
          <button
            type="button"
            onClick={() => setRetryKey((k) => k + 1)}
            style={{
              backgroundColor: '#1677D2',
              color: '#FFFFFF',
              border: 'none',
              borderRadius: '8px',
              padding: '8px 16px',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Retry Now
          </button>
          <Typography variant="caption" sx={{ color: '#64748B' }}>
            Auto-reconnecting every 3 seconds...
          </Typography>
        </Box>
      </BootScreen>
    )
  } else if (!ready) {
    body = (
      <BootScreen>
        <CircularProgress size={32} sx={{ color: '#1677D2' }} />
        <Typography sx={{ color: '#475569', fontWeight: 500 }}>
          Loading Post-Assist LK Desk...
        </Typography>
      </BootScreen>
    )
  } else {
    body = <Outlet />
  }

  return (
    <ThemeProvider theme={frappeTheme}>
      <CssBaseline />
      <KpiAuthProvider>
        <FieldOptionsProvider>
          <Suspense fallback={<PageLoadingFallback />}>
            {body}
          </Suspense>
        </FieldOptionsProvider>
      </KpiAuthProvider>
    </ThemeProvider>
  )
}

export default function App() {
  const [refreshKey, setRefreshKey] = useState(0)
  const bump = useCallback(() => setRefreshKey((key) => key + 1), [])

  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/track/:trackingId" element={<Track />} />
      <Route path="/items/:trackingId/print" element={<Protected><LabelPrint /></Protected>} />
      <Route element={<Protected><Layout /></Protected>}>
        <Route index element={<Dashboard />} />
        <Route path="counter" element={<CounterHome />} />
        <Route path="counter/:draftId" element={<IntakeWizard />} />
        <Route path="items" element={<Items />} />
        <Route path="items/:trackingId" element={<ItemDetail />} />
        <Route path="scan" element={<ScanEvent />} />
        <Route path="review" element={<ReviewQueue />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="devices" element={<Devices />} />
        <Route path="offices" element={<Offices />} />
        <Route path="reports" element={<Reports />} />
        <Route path="audit" element={<Audit />} />
      </Route>

      <Route element={<KpiDeskShell />}>
        <Route index element={<Navigate to="/login" replace />} />
        <Route path="attendance-qr/token" element={<AttendanceQrPage />} />
        <Route path="sign-in" element={<SignInPage />} />
        <Route path="login" element={<StaffLoginPage />} />
        <Route path="staff-login" element={<StaffLoginPage />} />
        <Route path="daily-accounts" element={<DailyAccountsPage />} />
        <Route path="daily-accounts/*" element={<DailyAccountsPage />} />
        <Route element={<DeskLayout />}>
          <Route path="employee-dashboard" element={<EmployeeDashboardPage />} />
          <Route path="employee-self-service" element={<EmployeeSelfServiceDashboard />} />
          <Route path="my-performance" element={<MyPerformancePage />} />
          <Route path="employee" element={<EmployeeList refreshKey={refreshKey} />} />
          <Route path="employee/:id" element={<EmployeeFormRoute onSaved={bump} />} />
          <Route path="daily-kpi-log" element={<DailyKpiList refreshKey={refreshKey} />} />
          <Route path="daily-kpi-log/:id" element={<DailyKpiFormRoute onSaved={bump} />} />
          <Route path="daily-attendance" element={<DailyAttendancePage refreshKey={refreshKey} />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="productivity" element={<ProductivityPage />} />
          <Route path="staff-dashboard" element={<RequireStaffAuth><StaffDashboard /></RequireStaffAuth>} />
          <Route path="forecast-monitoring" element={<RequirePostmaster><ForecastMonitoringPage /></RequirePostmaster>} />
          <Route path="kpi-dashboard" element={<KpiDashboardPage />} />
          <Route path="kpi-employees" element={<KpiEmployeesPage />} />
          <Route path="employee-kpi-profile/:employeeId" element={<EmployeeKpiProfilePage />} />
          <Route path="kpi-forecasts" element={<KpiForecastDashboard />} />
          <Route path="kpi-forecast-analytics" element={<KpiForecastPage />} />
          <Route path="postal-kpi-dashboard" element={<RequirePostmaster><PostalKpiDashboard /></RequirePostmaster>} />
          <Route path="power-bi-dashboard" element={<PowerBIDashboardPage />} />
          <Route path="work-allocation" element={<WorkAllocationDashboard />} />
          <Route path="work-allocation-details" element={<WorkAllocationPage />} />
          <Route path="entitlements" element={<EntitlementDashboard />} />
          <Route path="entitlements/payroll" element={<PayrollPage />} />
          <Route path="entitlements/epf" element={<PayrollPage mode="epf" />} />
          <Route path="entitlements/etf" element={<PayrollPage mode="etf" />} />
          <Route path="entitlements/leave" element={<EntitlementPage pageKey="leave" />} />
          <Route path="entitlements/holiday-pay" element={<EntitlementPage pageKey="holiday-pay" />} />
          <Route path="entitlements/overtime" element={<EntitlementPage pageKey="overtime" />} />
          <Route path="entitlements/gratuity" element={<EntitlementPage pageKey="gratuity" />} />
          <Route path="entitlements/promotions" element={<EntitlementPage pageKey="promotions" />} />
          <Route path="entitlements/transfers" element={<EntitlementPage pageKey="transfers" />} />
          <Route path="entitlements/family-benefits" element={<EntitlementPage pageKey="family-benefits" />} />
          <Route path="entitlements/retirement" element={<EntitlementPage pageKey="retirement" />} />
          <Route path="entitlements/loans" element={<EntitlementPage pageKey="loans" />} />
          <Route path="*" element={<Navigate to="/employee" replace />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
