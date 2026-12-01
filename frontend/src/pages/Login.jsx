
import { useState } from 'react'
import { ShieldCheck, Eye, EyeOff, Mail, Lock } from 'lucide-react'
import { authApi } from '../api/client'

function Login({ onNavigate, onAuthSuccess }) {
  const [showPassword, setShowPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const [formData, setFormData] = useState({
    email: '',
    password: '',
  })

  const [message, setMessage] = useState('')

  function handleChange(e) {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    })
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (submitting) return

    if (!formData.email || !formData.password) {
      setMessage('Please fill in all fields.')
      return
    }

    setSubmitting(true)
    setMessage('')
    try {
      const data = await authApi.login({
        email: formData.email.trim(),
        password: formData.password,
      })
      if (onAuthSuccess) {
        onAuthSuccess(data.user)
      } else {
        onNavigate('dashboard')
      }
    } catch (err) {
      setMessage(err.message || 'Unable to log in. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-5 py-12">

      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 shadow-xl">

        {/* LOGO AND HEADING */}
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-900">
            <ShieldCheck className="h-8 w-8 text-white" />
          </div>

          <h1 className="text-3xl font-extrabold text-emerald-950">
            Welcome Back
          </h1>

          <p className="mt-2 text-sm text-slate-500">
            Log in to access your ProofNest account.
          </p>
        </div>

        {/* LOGIN FORM */}
        <form onSubmit={handleSubmit} className="space-y-5">

          {/* EMAIL */}
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Email Address
            </label>

            <div className="flex items-center gap-3 rounded-xl border border-slate-200 px-4">
              <Mail className="h-5 w-5 text-slate-400" />

              <input
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="you@example.com"
                className="w-full py-3 outline-none"
                required
              />
            </div>
          </div>

          {/* PASSWORD */}
          <div>
            <label className="mb-2 block text-sm font-semibold text-slate-700">
              Password
            </label>

            <div className="flex items-center gap-3 rounded-xl border border-slate-200 px-4">
              <Lock className="h-5 w-5 text-slate-400" />

              <input
                type={showPassword ? 'text' : 'password'}
                name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="Enter your password"
                className="w-full py-3 outline-none"
                required
              />

              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="text-slate-400"
                aria-label="Toggle password visibility"
              >
                {showPassword ? <EyeOff /> : <Eye />}
              </button>
            </div>
          </div>

          {/* MESSAGE */}
          {message && (
            <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">
              {message}
            </p>
          )}

          {/* SUBMIT */}
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl bg-emerald-900 py-3.5 font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Logging in...' : 'Log In'}
          </button>

        </form>

        {/* SIGNUP LINK */}
        <p className="mt-7 text-center text-sm text-slate-500">
          Don't have an account?{' '}
          <button
            onClick={() => onNavigate('signup')}
            className="font-bold text-emerald-800 hover:underline"
          >
            Sign Up
          </button>
        </p>

        {/* HOME LINK */}
        <button
          onClick={() => onNavigate('home')}
          className="mt-4 w-full text-center text-sm text-slate-500 hover:text-emerald-800"
        >
          ← Back to Home
        </button>

      </div>
    </div>
  )
}

export default Login
