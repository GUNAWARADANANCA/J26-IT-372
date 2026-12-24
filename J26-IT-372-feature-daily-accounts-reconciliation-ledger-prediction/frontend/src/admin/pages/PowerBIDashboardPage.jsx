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
  Building2,
  Briefcase,
  Layers,
  Activity,
  ArrowUpRight,
  CheckCircle2,
  TrendingDown,
  Sparkles,
} from 'lucide-react'

export default function PowerBIDashboardPage() {
  const [selectedPeriod, setSelectedPeriod] = useState('This Month')
  const [selectedOffice, setSelectedOffice] = useState('All Branches')
  const [selectedDesignation, setSelectedDesignation] = useState('All Designations')
  const [selectedCategory, setSelectedCategory] = useState('All Categories')
  const [refreshing, setRefreshing] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)

  const handleRefresh = () => {
    setRefreshing(true)
    setTimeout(() => setRefreshing(false), 1000)
  }

  const handleFullscreen = () => {
    setIsFullscreen(!isFullscreen)
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50/20 to-white">
      {/* Compact Modern Header */}
      <div className="bg-gradient-to-r from-red-700 via-red-600 to-red-700 shadow-xl border-b-4 border-red-800">
        <div className="mx-auto px-6 py-6">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-white/20 backdrop-blur-sm p-2.5 shadow-lg">
                <BarChart3 className="size-7 text-white" />
              </div>
              <div>
                <h1 className="text-2xl font-black text-white tracking-tight">
                  Power BI Analytics Dashboard
                </h1>
                <p className="text-sm text-red-100 font-semibold">
                  Real-time KPI Performance & Workforce Analytics
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                onClick={handleRefresh}
                disabled={refreshing}
                className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-red-600 shadow-lg transition-all hover:bg-red-50 hover:shadow-xl disabled:opacity-50"
              >
                <RefreshCw className={`size-4 ${refreshing ? 'animate-spin' : ''}`} />
                Refresh Data
              </button>
              <button className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2.5 text-sm font-bold text-red-600 shadow-lg transition-all hover:bg-red-50 hover:shadow-xl">
                <Download className="size-4" />
                Export Report
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto px-6 py-6 space-y-5">
        {/* Compact Filter Bar */}
        <div className="rounded-2xl bg-white px-5 py-4 shadow-lg border border-slate-200">
          <div className="flex items-center gap-3 mb-3">
            <div className="rounded-lg bg-red-100 p-2">
              <Filter className="size-4 text-red-600" />
            </div>
            <h2 className="text-base font-black text-slate-900">Report Filters</h2>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Period Filter */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                <Calendar className="size-3.5 text-red-600" />
                Period
              </label>
              <div className="relative">
                <select
                  value={selectedPeriod}
                  onChange={(e) => setSelectedPeriod(e.target.value)}
                  className="w-full h-10 appearance-none rounded-lg border-2 border-slate-200 bg-white px-3 pr-9 text-sm font-semibold text-slate-900 focus:border-red-500 focus:ring-2 focus:ring-red-100 focus:outline-none transition-all"
                >
                  <option>This Month</option>
                  <option>Last Month</option>
                  <option>This Quarter</option>
                  <option>Last Quarter</option>
                  <option>This Year</option>
                  <option>Custom Range</option>
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-slate-400 pointer-events-none" />
              </div>
            </div>

            {/* Post Office Filter */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                <Building2 className="size-3.5 text-red-600" />
                Post Office
              </label>
              <div className="relative">
                <select
                  value={selectedOffice}
                  onChange={(e) => setSelectedOffice(e.target.value)}
                  className="w-full h-10 appearance-none rounded-lg border-2 border-slate-200 bg-white px-3 pr-9 text-sm font-semibold text-slate-900 focus:border-red-500 focus:ring-2 focus:ring-red-100 focus:outline-none transition-all"
                >
                  <option>All Branches</option>
                  <option>Colombo Central</option>
                  <option>Kandy</option>
                  <option>Galle</option>
                  <option>Jaffna</option>
                  <option>Kurunegala</option>
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-slate-400 pointer-events-none" />
              </div>
            </div>

            {/* Designation Filter */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                <Award className="size-3.5 text-red-600" />
                Designation
              </label>
              <div className="relative">
                <select
                  value={selectedDesignation}
                  onChange={(e) => setSelectedDesignation(e.target.value)}
                  className="w-full h-10 appearance-none rounded-lg border-2 border-slate-200 bg-white px-3 pr-9 text-sm font-semibold text-slate-900 focus:border-red-500 focus:ring-2 focus:ring-red-100 focus:outline-none transition-all"
                >
                  <option>All Designations</option>
                  <option>Postal Clerk</option>
                  <option>Counter Officer</option>
                  <option>Postal Assistant</option>
                  <option>Delivery Officer</option>
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-slate-400 pointer-events-none" />
              </div>
            </div>

            {/* Work Category Filter */}
            <div>
              <label className="flex items-center gap-1.5 text-xs font-bold text-slate-700 mb-1.5">
                <Briefcase className="size-3.5 text-red-600" />
                Work Category
              </label>
              <div className="relative">
                <select
                  value={selectedCategory}
                  onChange={(e) => setSelectedCategory(e.target.value)}
                  className="w-full h-10 appearance-none rounded-lg border-2 border-slate-200 bg-white px-3 pr-9 text-sm font-semibold text-slate-900 focus:border-red-500 focus:ring-2 focus:ring-red-100 focus:outline-none transition-all"
                >
                  <option>All Categories</option>
                  <option>Counter Service</option>
                  <option>Mail Delivery</option>
                  <option>Parcel Handling</option>
                  <option>Administrative</option>
                </select>
                <ChevronDown className="absolute right-3 top-1/2 -translate-y-1/2 size-4 text-slate-400 pointer-events-none" />
              </div>
            </div>
          </div>
        </div>

        {/* Compact Key Metrics Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Total Employees */}
          <div className="group relative rounded-2xl bg-gradient-to-br from-blue-500 to-sky-400 p-5 shadow-lg hover:shadow-2xl transition-all overflow-hidden">
            <div className="absolute top-0 right-0 opacity-10">
              <Users className="size-24 text-white" />
            </div>
            <div className="relative">
              <div className="flex items-center justify-between mb-3">
                <div className="rounded-xl bg-white/25 backdrop-blur-sm p-2.5">
                  <Users className="size-6 text-white" />
                </div>
                <div className="flex items-center gap-1 rounded-full bg-white/25 backdrop-blur-sm px-2.5 py-1">
                  <ArrowUpRight className="size-3.5 text-white" />
                  <span className="text-xs font-black text-white">+2%</span>
                </div>
              </div>
              <p className="text-5xl font-black text-white mb-1">128</p>
              <p className="text-sm font-bold text-blue-100">Total Employees</p>
            </div>
          </div>

          {/* Average KPI */}
          <div className="group relative rounded-2xl bg-gradient-to-br from-red-500 to-rose-400 p-5 shadow-lg hover:shadow-2xl transition-all overflow-hidden">
            <div className="absolute top-0 right-0 opacity-10">
              <Target className="size-24 text-white" />
            </div>
            <div className="relative">
              <div className="flex items-center justify-between mb-3">
                <div className="rounded-xl bg-white/25 backdrop-blur-sm p-2.5">
                  <Target className="size-6 text-white" />
                </div>
                <div className="flex items-center gap-1 rounded-full bg-white/25 backdrop-blur-sm px-2.5 py-1">
                  <ArrowUpRight className="size-3.5 text-white" />
                  <span className="text-xs font-black text-white">+3.2%</span>
                </div>
              </div>
              <p className="text-5xl font-black text-white mb-1">86.5%</p>
              <p className="text-sm font-bold text-red-100">Average KPI Achievement</p>
            </div>
          </div>

          {/* Task Completion */}
          <div className="group relative rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-400 p-5 shadow-lg hover:shadow-2xl transition-all overflow-hidden">
            <div className="absolute top-0 right-0 opacity-10">
              <CheckCircle2 className="size-24 text-white" />
            </div>
            <div className="relative">
              <div className="flex items-center justify-between mb-3">
                <div className="rounded-xl bg-white/25 backdrop-blur-sm p-2.5">
                  <CheckCircle2 className="size-6 text-white" />
                </div>
                <div className="flex items-center gap-1 rounded-full bg-white/25 backdrop-blur-sm px-2.5 py-1">
                  <ArrowUpRight className="size-3.5 text-white" />
                  <span className="text-xs font-black text-white">+1.5%</span>
                </div>
              </div>
              <p className="text-5xl font-black text-white mb-1">92%</p>
              <p className="text-sm font-bold text-emerald-100">Task Completion Rate</p>
            </div>
          </div>

          {/* Predicted KPI */}
          <div className="group relative rounded-2xl bg-gradient-to-br from-purple-500 to-indigo-400 p-5 shadow-lg hover:shadow-2xl transition-all overflow-hidden">
            <div className="absolute top-0 right-0 opacity-10">
              <Activity className="size-24 text-white" />
            </div>
            <div className="relative">
              <div className="flex items-center justify-between mb-3">
                <div className="rounded-xl bg-white/25 backdrop-blur-sm p-2.5">
                  <Activity className="size-6 text-white" />
                </div>
                <div className="flex items-center gap-1 rounded-full bg-white/25 backdrop-blur-sm px-2.5 py-1">
                  <ArrowUpRight className="size-3.5 text-white" />
                  <span className="text-xs font-black text-white">+2.8%</span>
                </div>
              </div>
              <p className="text-5xl font-black text-white mb-1">89%</p>
              <p className="text-sm font-bold text-purple-100">Predicted KPI Achievement</p>
            </div>
          </div>
        </div>

        {/* Power BI Embed Container - Cleaner Design */}
        <div className="rounded-2xl bg-white shadow-xl overflow-hidden border border-slate-200">
          <div className="bg-gradient-to-r from-red-700 to-red-600 px-5 py-4 flex items-center justify-between border-b-4 border-red-800">
            <div className="flex items-center gap-3">
              <div className="rounded-lg bg-white/20 backdrop-blur-sm p-2">
                <BarChart3 className="size-5 text-white" />
              </div>
              <div>
                <h3 className="text-base font-black text-white">Interactive Analytics Dashboard</h3>
                <p className="text-xs text-red-100 font-semibold">Sri Lanka Post Office KPI Performance Report</p>
              </div>
            </div>
            <button 
              onClick={handleFullscreen}
              className="rounded-lg bg-white/20 backdrop-blur-sm p-2 hover:bg-white/30 transition-colors"
            >
              <Maximize2 className="size-4 text-white" />
            </button>
          </div>

          {/* Power BI Iframe Placeholder */}
          <div className="relative bg-gradient-to-br from-slate-50 to-white" style={{ height: '700px' }}>
            {/* Professional Placeholder */}
            <div className="absolute inset-0 flex items-center justify-center p-8">
              <div className="text-center max-w-3xl">
                <div className="inline-flex items-center justify-center rounded-2xl bg-gradient-to-br from-red-600 to-red-700 w-20 h-20 shadow-2xl mb-6">
                  <BarChart3 className="size-10 text-white" />
                </div>
                
                <h3 className="text-3xl font-black text-slate-900 mb-3">
                  Power BI Dashboard Integration
                </h3>
                <p className="text-base text-slate-600 leading-relaxed mb-8">
                  Connect your Power BI report to display real-time analytics and interactive visualizations.
                  Replace this placeholder with your embedded Power BI report URL.
                </p>
                
                {/* Quick Integration Guide */}
                <div className="bg-white rounded-2xl border-2 border-slate-200 p-6 text-left mb-8 shadow-lg">
                  <div className="flex items-center gap-2 mb-4">
                    <div className="rounded-lg bg-red-100 p-2">
                      <Sparkles className="size-5 text-red-600" />
                    </div>
                    <h4 className="text-sm font-black text-slate-900">Quick Integration Steps</h4>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-3">
                      <div className="flex items-start gap-3">
                        <div className="flex-shrink-0 w-6 h-6 rounded-full bg-red-100 flex items-center justify-center">
                          <span className="text-xs font-black text-red-600">1</span>
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900">Publish Report</p>
                          <p className="text-xs text-slate-600">Upload to Power BI Service</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-3">
                        <div className="flex-shrink-0 w-6 h-6 rounded-full bg-red-100 flex items-center justify-center">
                          <span className="text-xs font-black text-red-600">2</span>
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900">Get Embed URL</p>
                          <p className="text-xs text-slate-600">File → Embed → Website</p>
                        </div>
                      </div>
                    </div>
                    <div className="space-y-3">
                      <div className="flex items-start gap-3">
                        <div className="flex-shrink-0 w-6 h-6 rounded-full bg-red-100 flex items-center justify-center">
                          <span className="text-xs font-black text-red-600">3</span>
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900">Configure Auth</p>
                          <p className="text-xs text-slate-600">Set up authentication</p>
                        </div>
                      </div>
                      <div className="flex items-start gap-3">
                        <div className="flex-shrink-0 w-6 h-6 rounded-full bg-red-100 flex items-center justify-center">
                          <span className="text-xs font-black text-red-600">4</span>
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900">Update Code</p>
                          <p className="text-xs text-slate-600">Add URL to iframe below</p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Code Example */}
                <div className="bg-slate-900 rounded-xl p-4 text-left mb-8 font-mono text-sm overflow-x-auto">
                  <div className="flex items-center gap-2 mb-3 pb-3 border-b border-slate-700">
                    <div className="flex gap-1.5">
                      <div className="w-3 h-3 rounded-full bg-red-500"></div>
                      <div className="w-3 h-3 rounded-full bg-yellow-500"></div>
                      <div className="w-3 h-3 rounded-full bg-green-500"></div>
                    </div>
                    <span className="text-xs text-slate-400">PowerBIDashboardPage.jsx</span>
                  </div>
                  <code className="text-green-400 text-xs leading-relaxed">
                    <span className="text-purple-400">&lt;iframe</span><br />
                    <span className="text-blue-400">  title=</span><span className="text-amber-300">"Power BI Dashboard"</span><br />
                    <span className="text-blue-400">  width=</span><span className="text-amber-300">"100%"</span><br />
                    <span className="text-blue-400">  height=</span><span className="text-amber-300">"100%"</span><br />
                    <span className="text-blue-400">  src=</span><span className="text-amber-300">"YOUR_POWER_BI_EMBED_URL"</span><br />
                    <span className="text-blue-400">  frameBorder=</span><span className="text-amber-300">"0"</span><br />
                    <span className="text-blue-400">  allowFullScreen=</span><span className="text-amber-300">{'{true}'}</span><br />
                    <span className="text-purple-400">/&gt;</span>
                  </code>
                </div>

                {/* Action Buttons */}
                <div className="flex flex-wrap gap-3 justify-center">
                  <a
                    href="https://docs.microsoft.com/en-us/power-bi/developer/embedded/embed-sample-for-customers"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-red-600 to-red-700 px-6 py-3 text-sm font-bold text-white shadow-lg hover:shadow-xl transition-all"
                  >
                    <ExternalLink className="size-4" />
                    View Documentation
                  </a>
                  <button className="inline-flex items-center gap-2 rounded-xl border-2 border-slate-300 bg-white px-6 py-3 text-sm font-bold text-slate-700 hover:bg-slate-50 transition-all shadow-sm">
                    <Info className="size-4" />
                    Learn More
                  </button>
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

        {/* Compact Info Card */}
        <div className="rounded-2xl border-2 border-blue-200 bg-gradient-to-r from-blue-50 to-sky-50 p-5 shadow-lg">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-blue-500 p-2.5 shadow-lg">
              <Info className="size-5 text-white" />
            </div>
            <div className="flex-1">
              <h3 className="text-base font-black text-blue-900 mb-2">
                Real-Time Analytics Integration
              </h3>
              <p className="text-sm text-blue-800 leading-relaxed mb-3">
                This dashboard connects with Microsoft Power BI for interactive analytics, real-time KPI tracking, 
                and workforce performance insights. Data updates automatically from your database.
              </p>
              <div className="flex flex-wrap gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-blue-200 px-3 py-1.5 text-xs font-bold text-blue-700 shadow-sm">
                  <Activity className="size-3.5" />
                  Live Data
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-blue-200 px-3 py-1.5 text-xs font-bold text-blue-700 shadow-sm">
                  <TrendingUp className="size-3.5" />
                  Interactive
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-lg bg-white border border-blue-200 px-3 py-1.5 text-xs font-bold text-blue-700 shadow-sm">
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
