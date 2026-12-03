import { useState } from 'react'
import { ArrowLeft, Eye, EyeOff, Lock, Mail, User } from 'lucide-react'
import { authApi } from '../api/client'
import { ProofNestLogo } from '../components/ProofNestLogo'

function Signup({ onNavigate, onAuthSuccess }) {
  const [showPassword, setShowPassword] = useState(false)
  const [showConfirmPassword, setShowConfirmPassword] = useState(false)
  const [submitting, setSubmitting] = useState(false)

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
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

    if (!formData.name || !formData.email || !formData.password || !formData.confirmPassword) {
      setMessage('Please fill in all fields.')
      return
    }

    if (formData.password.length < 8) {
      setMessage('Password must contain at least 8 characters.')
      return
    }

    if (formData.password !== formData.confirmPassword) {
      setMessage('Passwords do not match.')
      return
    }

    setSubmitting(true)
    setMessage('')
    try {
      await authApi.register({
        name: formData.name.trim(),
        email: formData.email.trim(),
        password: formData.password,
      })
      const loginData = await authApi.login({
        email: formData.email.trim(),
        password: formData.password,
      })
      if (onAuthSuccess) {
        onAuthSuccess(loginData.user)
      } else {
        onNavigate('dashboard')
      }
    } catch (err) {
      setMessage(err.message || 'Unable to create account. Please try again.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#F7F7F2] px-5 py-8">
      <div className="mx-auto flex w-full max-w-md items-center justify-between">
        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="inline-flex items-center gap-2 rounded-xl border-2 border-[#171717] bg-white px-3.5 py-2 text-xs font-bold text-[#171717] transition hover:bg-[#ECEDE8]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Home
        </button>
        <ProofNestLogo size="sm" />
      </div>

      <div className="mx-auto my-8 w-full max-w-md pn-card p-7 sm:p-9 pn-animate-in">
        <div className="mb-7">
          <span className="inline-block rounded-lg border border-[#171717] bg-[#B8FF3B] px-3 py-1 text-xs font-bold uppercase tracking-wider">
            New Vault
          </span>
          <h1 className="mt-4 font-display text-3xl font-bold text-[#171717]">
            Create Account
          </h1>
          <p className="mt-1.5 text-sm text-[#666666]">
            Start organizing your purchases and warranties with ProofNest.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="signup-name"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
            >
              Full Name
            </label>
            <div className="flex items-center gap-3 rounded-xl border-2 border-[#171717] bg-white px-3.5 focus-within:ring-2 focus-within:ring-[#B8FF3B]">
              <User className="h-4 w-4 shrink-0 text-[#666666]" />
              <input
                id="signup-name"
                type="text"
                name="name"
                value={formData.name}
                onChange={handleChange}
                placeholder="Enter your name"
                className="w-full bg-transparent py-3 text-sm outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="signup-email"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
            >
              Email Address
            </label>
            <div className="flex items-center gap-3 rounded-xl border-2 border-[#171717] bg-white px-3.5 focus-within:ring-2 focus-within:ring-[#B8FF3B]">
              <Mail className="h-4 w-4 shrink-0 text-[#666666]" />
              <input
                id="signup-email"
                type="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="you@example.com"
                className="w-full bg-transparent py-3 text-sm outline-none"
                required
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="signup-password"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
            >
              Password
            </label>
            <div className="flex items-center gap-3 rounded-xl border-2 border-[#171717] bg-white px-3.5 focus-within:ring-2 focus-within:ring-[#B8FF3B]">
              <Lock className="h-4 w-4 shrink-0 text-[#666666]" />
              <input
                id="signup-password"
                type={showPassword ? 'text' : 'password'}
                name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="Minimum 8 characters"
                className="w-full bg-transparent py-3 text-sm outline-none"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="text-[#666666] hover:text-[#171717]"
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="signup-confirm"
              className="mb-1.5 block text-xs font-bold uppercase tracking-wider text-[#171717]"
            >
              Confirm Password
            </label>
            <div className="flex items-center gap-3 rounded-xl border-2 border-[#171717] bg-white px-3.5 focus-within:ring-2 focus-within:ring-[#B8FF3B]">
              <Lock className="h-4 w-4 shrink-0 text-[#666666]" />
              <input
                id="signup-confirm"
                type={showConfirmPassword ? 'text' : 'password'}
                name="confirmPassword"
                value={formData.confirmPassword}
                onChange={handleChange}
                placeholder="Re-enter password"
                className="w-full bg-transparent py-3 text-sm outline-none"
                required
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                className="text-[#666666] hover:text-[#171717]"
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
              >
                {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {message && (
            <div
              role="alert"
              className="rounded-xl border-2 border-[#171717] bg-red-50 p-3 text-sm font-medium text-red-800"
            >
              {message}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="pn-btn-lime w-full rounded-xl py-3.5 text-sm disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? 'Creating Account...' : 'Create Account'}
          </button>
        </form>

        <p className="mt-7 text-center text-sm text-[#666666]">
          Already have an account?{' '}
          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="font-bold text-[#171717] underline decoration-[#B8FF3B] decoration-2 underline-offset-4"
          >
            Log in
          </button>
        </p>
      </div>

      <div className="text-center text-xs text-[#666666]">
        ProofNest — Every product. Every warranty. One place.
      </div>
    </div>
  )
}

export default Signup
