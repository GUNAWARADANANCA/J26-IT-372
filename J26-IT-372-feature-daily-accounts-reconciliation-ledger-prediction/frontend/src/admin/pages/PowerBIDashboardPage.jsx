import { useState } from 'react'
import {
  BarChart3,
  TrendingUp,
  Users,
  Target,
  Award,
  Calendar,
  Filter,
  RefreshCw,
  Download,
  Maximize2,
  Info,
  ExternalLink,
  ChevronDown,
} from 'lucide-react'

export default function PowerBIDashboardPage() {
  const [selectedPeriod, setSelectedPeriod] = useState('This Month')
  const [selectedOffice, setSelectedOffice] = useState('All Branches')
  const [selectedDesignation, setSelectedDesignation] = useState('All Designations')
  const [selectedCategory, setSelectedCategory] = useState('All Categories')
  const [refreshing, setRefreshing] = useState(false)

  const handleRefresh = () => {
    setRefreshing(true)
    setTimeout(() => setRefreshing(false), 1000)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/30 to-white pb-8">
      {/* Modern Header */}
      <div className="bg-gradient-to-r from-red-700 via-red-600 to-red-700 shadow-2xl">
        <div className="mx-auto px-6 py-8">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-3 mb-2">
                <div className="rounded-xl bg-white/20 backdrop-blur-sm p-2.5">
                  <BarChart3 className="size-7 text-white" />
                </div>
                <div>
                  <h1 className="text-3xl font-black text-white tracking-tight">
                    Power BI Analytics Dashboard
                  </h1>
                  <p className="text-sm text-red-100 font-medium mt-0.5">
                    Real-time KPI Performance & Workforce Analytics
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={handleRefresh}
                disabled={refreshing}
                className="inline-flex items-center gap-2 rounded-xl bg-white/95 backdrop-blur-sm shadow-lg px-5 py-3 text-sm font-bold text-red-600 transition-all hover:bg-white hover:shadow-xl disabled:opacity-50"
              >
                <RefreshCw className={`size-5 ${refreshing ? 'animate-spin' : ''}`} />
                {refreshing ? 'Refreshing...' : 'Refresh Data'}
              </button>
              <button className="inline-flex items-center gap-2 rounded-xl bg-white/95 backdrop-blur-sm shadow-lg px-5 py-3 text-sm font-bold text-red-600 transition-all hover:bg-white hover:shadow-xl">
                <Download className="size-5" />
                Export Report
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto px-6 py-6 space-y-6">
        {/* Filter Controls */}
        <div className="rounded-2xl border border-slate-200 bg-white px-6 py-5 shadow-lg">
          <div className="flex items-center gap-2 mb-4">
            <Filter className="size-5 text-red-600" />
            <h2 className="text-lg font-black text-slate-900">Report Filters</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Period Filter */}
            <div className="relative">
              <label className="block text-xs font-bold text-slate-700 mb-2">
                <Calendar className="inline size-3.5 mr-1" />
                Period
              </label>
              <div className="relative">
                <select
                  value={selectedPeriod}
                  onChange={(e) => setSelectedPeriod(e.target.value)}
                  className="w-full h-11 appearance-none rounded-xl border-2 border-slate-300 bg-white px-4 pr-10 text-sm font-semibold text-slate-900 focus:border-red-500 focus:ring-2 focus:ring-red-100 focus:outline-none shadow-sm"
                >
                  <option>This Month</option>
                  <option>Last Month</option>
                  <option>This Quarter</option>
                  <option>Last Quarter</option>
                  <option>This Year</option>
                  <option>Custom Range</option>
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 size-5 text-slate-400 pointer-events-none" />
              </div>
            </div>

            {/* Post Office Filter */}
            <div className="relative">
              <label className="block text-xs font-bold text-slate-700 mb-2">
                <Users className="inline size-3.5 mr-1" />
                Post Office
              </label>
              <div className="relative">
                <select
                  value={selectedOffice}
                  onChange={(e) => setSelectedOffice(e.target.value)}
                  className="w-full h-11 appearance-none rounded-xl border-2 border-slate-300 bg-white px-4 pr-10 text-sm font-semibold text-slate-900 focus:border-red-500 focus:ring-2 focus:ring-red-100 focus:outline-none shadow-sm"
                >
                  <option>All Branches</option>
                  <option>Colombo Central</option>
                  <option>Kandy</option>
                  <option>Galle</option>
                  <option>Jaffna</option>
                  <option>Kurunegala</option>
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 size-5 text-slate-400 pointer-events-none" />
              </div>
            </div>

            {/* Designation Filter */}
            <div className="relative">
              <label className="block text-xs font-bold text-slate-700 mb-2">
                <Award className="inline size-3.5 mr-1" />
                Designation
              </label>
              <div className="relative">
                <select
                  value={selectedDesignation}
                  onChange={(e) => setSelectedDesignation(e.target.value)}
                  className="w-full h-11 appearance-none rounded-xl border-2 border-slate-300 bg-white px-4 pr-10 text-sm font-semibold text-slate-900 focus:border-red-500 focus:ring-2 focus:ring-red-100 focus:outline-none shadow-sm"
                >
                  <option>All Designations</option>
                  <option>Postal Clerk</option>
                  <option>Counter Officer</option>
                  <option>Postal Assistant</option>
                  <option>Delivery Officer</option>
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 size-5 text-slate-400 pointer-events-none" />
              </div>
            </div>

            {/* Work Category Filter */}
            <div className="relative">
              <label className="block text-xs font-bold text-slate-700 mb-2">
                <Target className="inline size-3.5 mr-1" />
                Work Category
              </label>
              <div className="relative">
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full h-11 appearance-none rounded-xl border-2 border-slate-300 bg-white px-4 pr-10 text-sm font-semibold text-slate-900 focus:border-red-500 focus:ring-2 focus:ring-red-100 focus:outline-none shadow-sm"
                >
                  <option>All Categories</option>
                  <option>Counter Service</option>
                  <option>Mail Delivery</option>
                  <option>Parcel Handling</option>
                  <option>Administrative</option>
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 size-5 text-slate-400 pointer-events-none" />
              </div>
            </div>
          </div>
        </div>

        {/* Key Metrics Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* Total Employees */}
          <div className="group relative rounded-2xl bg-gradient-to-br from-blue-500 to-sky-500 p-6 shadow-xl hover:shadow-2xl transition-all overflow-hidden">
            <div className="absolute inset-0 bg-white opacity-0 group-hover:opacity-10 transition-opacity" />
            <div className="relative">
              <div className="flex items-center justify-between mb-4">
                <div className="rounded-xl bg-white/20 backdrop-blur-sm p-3">
                  <Users className="size-8 text-white" />
                </div>
                <span className="rounded-full bg-white/20 backdrop-blur-sm px-3 py-1 text-xs font-black text-white">
                  +2%
                </span>
              </div>
              <p className="text-5xl font-black text-white mb-2">128</p>
              <p className="text-sm font-bold text-blue-100">Total Employees</p>
            </div>
          </div>

          {/* Average KPI */}
          <div className="group relative rounded-2xl bg-gradient-to-br from-red-500 to-rose-500 p-6 shadow-xl hover:shadow-2xl transition-all overflow-hidden">
            <div className="absolute inset-0 bg-white opacity-0 group-hover:opacity-10 transition-opacity" />
            <div className="relative">
              <div className="flex items-center justify-between mb-4">
                <div className="rounded-xl bg-white/20 backdrop-blur-sm p-3">
                  <Target className="size-8 text-white" />
                </div>
                <span className="rounded-full bg-white/20 backdrop-blur-sm px-3 py-1 text-xs font-black text-white">
                  +3.2%
                </span>
              </div>
              <p className="text-5xl font-black text-white mb-2">86.5%</p>
              <p className="text-sm font-bold text-red-100">Average KPI Achievement</p>
            </div>
          </div>

          {/* Task Completion */}
          <div className="group relative rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-500 p-6 shadow-xl hover:shadow-2xl transition-all overflow-hidden">
            <div className="absolute inset-0 bg-white opacity-0 group-hover:opacity-10 transition-opacity" />
            <div className="relative">
              <div className="flex items-center justify-between mb-4">
                <div className="rounded-xl bg-white/20 backdrop-blur-sm p-3">
                  <Award className="size-8 text-white" />
                </div>
                <span className="rounded-full bg-white/20 backdrop-blur-sm px-3 py-1 text-xs font-black text-white">
                  +1.5%
                </span>
              </div>
              <p className="text-5xl font-black text-white mb-2">92%</p>
              <p className="text-sm font-bold text-emerald-100">Task Completion Rate</p>
            </div>
          </div>

          {/* Predicted KPI */}
          <div className="group relative rounded-2xl bg-gradient-to-br from-purple-500 to-indigo-500 p-6 shadow-xl hover:shadow-2xl transition-all overflow-hidden">
            <div className="absolute inset-0 bg-white opacity-0 group-hover:opacity-10 transition-opacity" />
            <div className="relative">
              <div className="flex items-center justify-between mb-4">
                <div className="rounded-xl bg-white/20 backdrop-blur-sm p-3">
                  <TrendingUp className="size-8 text-white" />
                </div>
                <span className="rounded-full bg-white/20 backdrop-blur-sm px-3 py-1 text-xs font-black text-white">
                  +2.8%
                </span>
              </div>
              <p className="text-5xl font-black text-white mb-2">89%</p>
              <p className="text-sm font-bold text-purple-100">Predicted KPI Achievement</p>
            </div>
          </div>
        </div>

        {/* Power BI Embed Container */}
        <div className="rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
          <div className="bg-gradient-to-r from-red-700 to-red-600 px-6 py-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-white/20 backdrop-blur-sm p-2">
                <BarChart3 className="size-5 text-white" />
              </div>
              <div>
                <h3 className="text-lg font-black text-white">Interactive Analytics Dashboard</h3>
                <p className="text-xs text-red-100 font-medium">Sri Lanka Post Office KPI Performance Report</p>
              </div>
            </div>
            <button className="rounded-lg bg-white/20 backdrop-blur-sm p-2 hover:bg-white/30 transition-colors">
              <Maximize2 className="size-5 text-white" />
            </button>
          </div>

          {/* Power BI Iframe Placeholder */}
          <div className="relative bg-white" style={{ height: '800px' }}>
            {/* Placeholder with dashboard screenshot styling */}
            <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-slate-100 to-slate-50">
              <div className="text-center px-8">
                <div className="rounded-2xl bg-white border-4 border-red-200 p-8 shadow-2xl max-w-2xl mx-auto">
                  <div className="rounded-full bg-red-100 w-20 h-20 flex items-center justify-center mx-auto mb-6">
                    <BarChart3 className="size-10 text-red-600" />
                  </div>
                  <h3 className="text-2xl font-black text-slate-900 mb-3">
                    Power BI Dashboard Integration
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed mb-6">
                    To display your Power BI report here, you'll need to embed it using the Power BI Embedded service. 
                    <br />Replace this placeholder with your Power BI embed URL and authentication token.
                  </p>
                  
                  <div className="bg-slate-50 rounded-xl p-4 text-left mb-6 border border-slate-200">
                    <p className="text-xs font-bold text-slate-700 mb-2">Integration Steps:</p>
                    <ol className="text-xs text-slate-600 space-y-1 ml-4 list-decimal">
                      <li>Publish your Power BI report to Power BI Service</li>
                      <li>Get the embed URL from Power BI portal</li>
                      <li>Configure authentication (Service Principal or User credentials)</li>
                      <li>Add the embed URL to this component using an iframe or Power BI React component</li>
                    </ol>
                  </div>

                  <div className="flex flex-wrap gap-3 justify-center">
                    <a
                      href="https://docs.microsoft.com/en-us/power-bi/developer/embedded/embed-sample-for-customers"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-red-700 px-6 py-3 text-sm font-bold text-white shadow-lg hover:shadow-xl transition-all"
                    >
                      <ExternalLink className="size-4" />
                      Power BI Embed Documentation
                    </a>
                    <button className="inline-flex items-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-6 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 transition-all">
                      <Info className="size-4" />
                      Learn More
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Uncomment and configure when you have your Power BI embed URL
            <iframe
              title="Power BI Dashboard"
              width="100%"
              height="100%"
              src="YOUR_POWER_BI_EMBED_URL_HERE"
              frameBorder="0"
              allowFullScreen={true}
            />
            */}
          </div>
        </div>

        {/* Info Card */}
        <div className="rounded-2xl border border-blue-200 bg-gradient-to-r from-blue-50 to-sky-50 p-6">
          <div className="flex items-start gap-4">
            <div className="rounded-xl bg-blue-100 p-3">
              <Info className="size-6 text-blue-600" />
            </div>
            <div>
              <h3 className="text-lg font-black text-blue-900 mb-2">
                About Power BI Integration
              </h3>
              <p className="text-sm text-blue-800 leading-relaxed mb-4">
                This dashboard integrates with Microsoft Power BI to provide interactive analytics and insights about employee performance, 
                KPI achievements, and workforce metrics. The embedded report updates in real-time as data changes in your database.
              </p>
              <div className="flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-blue-200 px-3 py-1.5 text-xs font-bold text-blue-700">
                  <Award className="size-3.5" />
                  Real-time Data
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-blue-200 px-3 py-1.5 text-xs font-bold text-blue-700">
                  <TrendingUp className="size-3.5" />
                  Interactive Visuals
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-blue-200 px-3 py-1.5 text-xs font-bold text-blue-700">
                  <BarChart3 className="size-3.5" />
                  Advanced Analytics
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
