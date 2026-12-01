import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../auth/AuthProvider";
import { defaultPathForSession, redirectPathForRoles } from "../auth/roleAccess";
import AuthVisualPanel from "../components/ui/AuthVisualPanel";
import AlertBanner from "../components/ui/AlertBanner";
import "./LoginPage.css";

const MIN_PASSWORD_LENGTH = 8;

const REQUIRED_FIELDS = [
  ["full_name", "Enter your full name."],
  ["email", "Enter your email."],
  ["business_name", "Enter a business name."],
];

const INITIAL_FORM = {
  full_name: "",
  email: "",
  password: "",
  confirm_password: "",
  business_name: "",
  business_type: "buyer",
};

export default function RegisterPage() {
  const { user, register: authRegister, activeRoles, isAdmin } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState(INITIAL_FORM);
  const [showPassword, setShowPassword] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    const defaultPath = redirectPathForRoles(activeRoles, isAdmin);
    return <Navigate to={defaultPath} replace />;
  }

  function setField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
    setSubmitError("");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setSubmitError("");

    const missing = REQUIRED_FIELDS.find(([field]) => !form[field].trim());
    if (missing) {
      setSubmitError(missing[1]);
      return;
    }
    if (form.password !== form.confirm_password) {
      setSubmitError("Passwords do not match.");
      return;
    }
    if (form.password.length < MIN_PASSWORD_LENGTH) {
      setSubmitError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }

    setSubmitting(true);

    try {
      const payload = await authRegister({
        email: form.email.trim(),
        password: form.password,
        full_name: form.full_name.trim(),
        business_name: form.business_name.trim(),
        business_type: form.business_type,
      });
      const stored = window.localStorage.getItem("linko-active-business");
      const defaultPath = defaultPathForSession(payload, stored);
      navigate(defaultPath, { replace: true });
    } catch (error) {
      setSubmitError(error.status === 409
        ? 'Email already registered. Log in and use "Add a business" to create another business.'
        : error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-form-panel">
          <div className="auth-topbar">
            <Link to="/" className="auth-back-link">Back to LINKO</Link>
            <div className="auth-brand-mark">
              LINK<span>O</span>
            </div>
          </div>

          <div className="auth-form-body">
            <h1 className="auth-heading">Start with LINKO.</h1>

            <form onSubmit={handleSubmit} noValidate>
              <label className="auth-field">
                <span className="auth-label">Full name</span>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  placeholder="Full name"
                  value={form.full_name}
                  onChange={(event) => setField("full_name", event.target.value)}
                />
              </label>

              <label className="auth-field">
                <span className="auth-label">Email address</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  placeholder="you@business.com"
                  value={form.email}
                  onChange={(event) => setField("email", event.target.value)}
                />
              </label>

              <label className="auth-field">
                <span className="auth-label">Password</span>
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  autoComplete="new-password"
                  placeholder="Password (at least 8 characters)"
                  value={form.password}
                  onChange={(event) => setField("password", event.target.value)}
                />
                <button
                  type="button"
                  className="auth-visibility-toggle"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </label>

              <label className="auth-field">
                <span className="auth-label">Confirm password</span>
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={MIN_PASSWORD_LENGTH}
                  autoComplete="new-password"
                  placeholder="Confirm password"
                  value={form.confirm_password}
                  onChange={(event) => setField("confirm_password", event.target.value)}
                />
                <button
                  type="button"
                  className="auth-visibility-toggle"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </label>

              <label className="auth-field">
                <span className="auth-label">Business name</span>
                <input
                  type="text"
                  required
                  autoComplete="organization"
                  placeholder="Business name"
                  value={form.business_name}
                  onChange={(event) => setField("business_name", event.target.value)}
                />
              </label>

              <label className="auth-field">
                <span className="auth-label">Business type</span>
                <select
                  value={form.business_type}
                  onChange={(event) => setField("business_type", event.target.value)}
                >
                  <option value="buyer">Buyer</option>
                  <option value="wholesaler">Wholesaler</option>
                </select>
              </label>

              {submitError && <AlertBanner variant="error">{submitError}</AlertBanner>}

              <button type="submit" className="auth-submit" disabled={submitting}>
                {submitting ? "Creating account..." : "Create account"}
              </button>
            </form>

            <p className="auth-alt">
              Already have an account? <Link to="/login">Log in</Link>
            </p>
          </div>
        </div>

        <AuthVisualPanel />
      </div>
    </div>
  );
}
