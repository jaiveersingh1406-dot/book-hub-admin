import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowLeft, ExternalLink, Loader2, LockKeyhole, Mail, ShieldCheck, Wifi, WifiOff } from 'lucide-react'
import { Toaster } from 'react-hot-toast'
import { AdminProvider, useAdmin } from './context/AdminContext'
import AdminConsole from './pages/AdminConsole'

const STORE_URL = import.meta.env.VITE_STORE_URL || 'http://127.0.0.1:5173'

function AdminGate() {
  const { user, login, connected, apiUrl } = useAdmin()
  const [email, setEmail] = useState('admin@bookverse.com')
  const [password, setPassword] = useState('admin123')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = (event) => {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      login({ email, password })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  if (user) {
    return (
      <>
        <div className="noise-overlay pointer-events-none fixed inset-0 z-[200]" />
        <AdminConsole />
        <Toaster
          position="bottom-center"
          toastOptions={{
            duration: 2600,
            style: {
              background: 'rgba(17, 21, 44, 0.96)',
              color: '#f6f3ec',
              border: '1px solid rgba(255,255,255,0.08)',
              backdropFilter: 'blur(16px)',
              borderRadius: '999px',
              fontSize: '12px',
              padding: '12px 18px',
            },
          }}
        />
      </>
    )
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#05060d] px-4 py-12 text-white">
      <div className="pointer-events-none absolute -left-40 top-[-10%] h-[420px] w-[420px] rounded-full bg-violet/20 blur-[130px]" />
      <div className="pointer-events-none absolute -right-40 bottom-[-10%] h-[420px] w-[420px] rounded-full bg-gold/10 blur-[130px]" />
      <div className="noise-overlay pointer-events-none absolute inset-0" />

      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="glass-strong relative z-10 w-full max-w-md rounded-3xl p-7 md:p-9"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 place-items-center rounded-2xl border border-gold/25 bg-gold/[0.08] text-gold">
              <ShieldCheck size={19} />
            </span>
            <div>
              <p className="font-display text-[13px] font-bold tracking-[-0.02em]">BOOKVERSE <span className="text-gold">/ ADMIN</span></p>
              <p className="text-[9px] uppercase tracking-[0.16em] text-white/30">Separate control website</p>
            </div>
          </div>
          <span className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[8px] font-bold uppercase tracking-wider ${connected ? 'bg-emerald-500/10 text-emerald-300' : 'bg-rose-500/10 text-rose-300'}`}>
            {connected ? <Wifi size={10} /> : <WifiOff size={10} />} {connected ? 'Connected' : 'Offline'}
          </span>
        </div>

        <h1 className="mt-9 font-display text-3xl font-semibold tracking-[-0.04em]">Admin access.</h1>
        <p className="mt-2 text-[11px] leading-5 text-white/40">Sign in to manage the catalog, prices, orders and reading files. Changes sync to the main store instantly.</p>

        <form onSubmit={submit} className="mt-7 space-y-4">
          <label className="block">
            <span className="label">Email</span>
            <div className="relative">
              <Mail size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/25" />
              <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" required className="field pl-10" />
            </div>
          </label>
          <label className="block">
            <span className="label">Password</span>
            <div className="relative">
              <LockKeyhole size={14} className="absolute left-4 top-1/2 -translate-y-1/2 text-white/25" />
              <input value={password} onChange={(event) => setPassword(event.target.value)} type="password" required className="field pl-10" />
            </div>
          </label>
          {error && <p className="text-[10px] text-rose-300">{error}</p>}
          <button type="submit" disabled={busy} className="btn btn-gold w-full justify-center">
            {busy ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />} Enter console
          </button>
        </form>

        <div className="mt-6 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4">
          <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-gold">Demo credentials</p>
          <p className="mt-2 text-[11px] text-white/55">admin@bookverse.com <span className="text-white/25">·</span> admin123</p>
          <p className="mt-2 text-[9px] leading-5 text-white/25">Sync server: {apiUrl}</p>
        </div>

        <a href={STORE_URL} className="mt-6 flex items-center justify-center gap-2 text-[10px] text-white/40 transition-colors hover:text-gold">
          <ArrowLeft size={12} /> Back to main store <ExternalLink size={11} />
        </a>
      </motion.div>
    </div>
  )
}

export default function App() {
  return (
    <AdminProvider>
      <AdminGate />
    </AdminProvider>
  )
}
