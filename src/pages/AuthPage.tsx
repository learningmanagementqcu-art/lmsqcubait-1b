import { useState, type FormEvent } from "react";
import { useWorkspace } from "../app/WorkspaceContext";
import { evaluatePasswordStrength, isValidEmail } from "../lib/format";
import { Icon } from "../components/Icon";

function PasswordInput({
  id,
  label,
  value,
  onChange,
  placeholder,
  autoComplete,
  required = true,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  autoComplete: string;
  required?: boolean;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div>
      <label
        htmlFor={id}
        className="block text-xs font-semibold text-slate-700 mb-1.5"
      >
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required={required}
          className="w-full h-11 rounded-xl border border-slate-200 bg-white pl-3.5 pr-11 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none transition-colors"
        />
        <button
          type="button"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? `Hide ${label}` : `Show ${label}`}
          aria-pressed={visible}
          className="absolute right-1.5 top-1.5 w-8 h-8 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 flex items-center justify-center transition-colors"
        >
          <Icon name={visible ? "eyeOff" : "eye"} size={17} />
        </button>
      </div>
    </div>
  );
}

export function AuthPage() {
  const {
    state,
    update,
    closeAuthPage,
    signIn,
    signUp,
    resendVerification,
    requestPasswordReset,
    updatePassword,
  } = useWorkspace();

  const mode = state.authMode;
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [verificationEmail, setVerificationEmail] = useState<string | null>(null);

  const strength = evaluatePasswordStrength(password);

  const switchMode = (nextMode: "signin" | "signup" | "forgot") => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setVerificationEmail(null);
    setPassword("");
    setConfirmPassword("");
    update({ authMode: nextMode });
  };

  const handleSignIn = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!isValidEmail(email)) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }
    if (!password) {
      setErrorMsg("Please enter your password.");
      return;
    }
    setBusy(true);
    const res = await signIn(email, password);
    setBusy(false);
    if (!res.ok) {
      const msg = res.error || "Sign in failed. Please try again.";
      setErrorMsg(msg);
      if (/not verified|not confirmed|confirm/i.test(msg)) {
        setVerificationEmail(email.trim().toLowerCase());
      } else {
        setVerificationEmail(null);
      }
    }
  };

  const handleSignUp = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    if (fullName.trim().length < 2) {
      setErrorMsg("Please enter your full name.");
      return;
    }
    if (!isValidEmail(email)) {
      setErrorMsg("Please enter a valid email address.");
      return;
    }
    if (!strength.valid) {
      setErrorMsg(
        "Use at least 8 characters with uppercase, lowercase, and a number.",
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setBusy(true);
    const res = await signUp({
      email,
      password,
      confirmPassword,
      fullName,
      university: "Quezon City University",
    });
    setBusy(false);

    if (res.status === "error") {
      setErrorMsg(res.error || "Registration failed. Please try again.");
      return;
    }
    if (res.status === "confirm") {
      setVerificationEmail(email.trim().toLowerCase());
      setSuccessMsg(
        "Student account created. Check your inbox to verify your email, then sign in to finish setting up your course and year.",
      );
      setPassword("");
      setConfirmPassword("");
    }
  };

  const handleForgot = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!isValidEmail(email)) {
      setErrorMsg("Please enter your registered email address.");
      return;
    }
    setBusy(true);
    const res = await requestPasswordReset(email);
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || "Could not send password reset email.");
    } else {
      setSuccessMsg(
        "Password reset instructions sent. Check your email inbox and follow the recovery link.",
      );
    }
  };

  const handleRecoveryUpdate = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setErrorMsg(null);
    setSuccessMsg(null);
    if (!strength.valid) {
      setErrorMsg(
        "Use at least 8 characters with uppercase, lowercase, and a number.",
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }
    setBusy(true);
    const res = await updatePassword(password);
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || "Could not update password.");
    }
  };

  const handleResend = async () => {
    const targetEmail = verificationEmail || (isValidEmail(email) ? email.trim().toLowerCase() : null);
    if (!targetEmail || busy) return;
    setErrorMsg(null);
    setBusy(true);
    const res = await resendVerification(targetEmail);
    setBusy(false);
    if (!res.ok) {
      setErrorMsg(res.error || "Failed to resend verification email.");
    } else {
      setVerificationEmail(targetEmail);
      setSuccessMsg("A new verification email has been sent.");
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-slate-50">
      {/* Left Campus Showcase Panel */}
      <aside className="hidden lg:flex lg:col-span-5 relative overflow-hidden bg-emerald-950 text-white p-10 flex-col justify-between">
        <img
          src="/assets/aistudio/qxcuu_45fc7f1a.jpg"
          alt="Quezon City University campus facade"
          className="absolute inset-0 w-full h-full object-cover object-[center_20%] opacity-60"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-emerald-950 via-emerald-950/60 to-emerald-950/55" />

        <div className="relative z-10 flex items-center justify-between">
          <button
            type="button"
            onClick={closeAuthPage}
            className="inline-flex items-center gap-2.5 text-white hover:opacity-90 transition-opacity"
          >
            <img
              src="/assets/aistudio/eduvance_75c14b66.jpg"
              alt="EduVance logo"
              className="w-9 h-9 rounded-xl object-cover border border-white/25"
            />
            <span className="font-bold text-lg tracking-tight">EduVance</span>
          </button>
          <button
            type="button"
            onClick={closeAuthPage}
            className="text-xs font-medium text-emerald-100 hover:text-white inline-flex items-center gap-1.5"
          >
            <Icon name="back" size={14} />
            Back to overview
          </button>
        </div>

        <div className="relative z-10 max-w-md space-y-5">
          <p className="text-xs font-semibold uppercase tracking-widest text-lime-300">
            Quezon City University · Student Portal
          </p>
          <h1 className="text-3xl font-bold leading-tight text-white">
            Your subjects, lessons, and academics in one student workspace.
          </h1>
          <p className="text-sm text-emerald-100/90 leading-relaxed">
            Sign in with your email to organize your semester subjects, complete
            lessons, upload study materials, and stay on top of deadlines.
          </p>
          <div className="pt-4 border-t border-white/15 flex flex-wrap gap-x-5 gap-y-2 text-xs text-emerald-100/90">
            <span className="inline-flex items-center gap-1.5">
              <Icon name="courses" size={14} className="text-lime-300" />
              Self-managed subjects
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Icon name="lock" size={14} className="text-lime-300" />
              Supabase Auth security
            </span>
          </div>
        </div>
      </aside>

      {/* Right Authentication Form Column */}
      <main className="lg:col-span-7 flex flex-col justify-center px-5 py-10 sm:px-10 md:px-16">
        <div className="w-full max-w-md mx-auto">
          <div className="flex items-center justify-between lg:hidden mb-8">
            <button
              type="button"
              onClick={closeAuthPage}
              className="inline-flex items-center gap-2.5 text-slate-900 font-bold text-lg"
            >
              <img
                src="/assets/aistudio/eduvance_75c14b66.jpg"
                alt="EduVance logo"
                className="w-8 h-8 rounded-lg object-cover border border-slate-200"
              />
              EduVance
            </button>
            <button
              type="button"
              onClick={closeAuthPage}
              className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1"
            >
              <Icon name="back" size={14} /> Back
            </button>
          </div>

          {mode !== "recovery" && (
            <div className="inline-flex p-1 rounded-xl bg-slate-200/70 mb-7">
              <button
                type="button"
                onClick={() => switchMode("signin")}
                className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  mode === "signin" || mode === "forgot"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => switchMode("signup")}
                className={`px-4 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
                  mode === "signup"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Student registration
              </button>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 space-y-2"
            >
              <div className="flex items-start gap-2.5">
                <Icon name="close" size={17} className="text-red-600 mt-0.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
              {mode === "signin" && verificationEmail && (
                <div className="pl-6">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleResend}
                    className="text-xs font-semibold text-red-900 underline hover:text-red-950"
                  >
                    Resend verification email
                  </button>
                </div>
              )}
            </div>
          )}

          {successMsg && (
            <div
              role="status"
              className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 space-y-2"
            >
              <div className="flex items-start gap-2.5">
                <Icon
                  name="checkCircle"
                  size={17}
                  className="text-emerald-700 mt-0.5"
                />
                <span>{successMsg}</span>
              </div>
              {verificationEmail && (
                <div className="pl-6">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleResend}
                    className="text-xs font-semibold text-emerald-800 underline hover:text-emerald-950"
                  >
                    Resend verification email
                  </button>
                </div>
              )}
            </div>
          )}

          {mode === "signin" && (
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                Sign in to EduVance
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 mb-6">
                Enter your registered student email and password to open your
                learning dashboard.
              </p>

              <form onSubmit={handleSignIn} className="space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="loginEmail"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Email address
                  </label>
                  <input
                    id="loginEmail"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    required
                    placeholder="student@qcu.edu.ph"
                    className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none transition-colors"
                  />
                </div>

                <PasswordInput
                  id="loginPassword"
                  label="Password"
                  value={password}
                  onChange={setPassword}
                  placeholder="Enter your password"
                  autoComplete="current-password"
                />

                <div className="flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => switchMode("forgot")}
                    className="text-xs font-semibold text-emerald-800 hover:text-emerald-950"
                  >
                    Forgot password?
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-11 rounded-xl bg-emerald-900 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors"
                >
                  {busy ? (
                    <>
                      <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      Signing in...
                    </>
                  ) : (
                    <>
                      Sign in
                      <Icon name="arrow" size={16} />
                    </>
                  )}
                </button>
              </form>
            </div>
          )}

          {mode === "signup" && (
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                Create student account
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 mb-6">
                Sign up for your EduVance student workspace. After signing in,
                you will set your course and year level for your dashboard.
              </p>

              <form onSubmit={handleSignUp} className="space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="regFullName"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Full name
                  </label>
                  <input
                    id="regFullName"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    autoComplete="name"
                    required
                    placeholder="Juan Dela Cruz"
                    className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="regEmail"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    University or personal email
                  </label>
                  <input
                    id="regEmail"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    required
                    placeholder="student@qcu.edu.ph"
                    className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <PasswordInput
                  id="regPassword"
                  label="Password"
                  value={password}
                  onChange={setPassword}
                  placeholder="Create a strong password"
                  autoComplete="new-password"
                />

                {password.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-500">Password strength</span>
                      <span
                        className={`font-semibold ${
                          strength.score <= 1
                            ? "text-red-600"
                            : strength.score === 2
                              ? "text-amber-600"
                              : "text-emerald-700"
                        }`}
                      >
                        {strength.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((step) => (
                        <div
                          key={step}
                          className={`h-1.5 rounded-full transition-colors ${
                            strength.score >= step
                              ? strength.score <= 1
                                ? "bg-red-500"
                                : strength.score === 2
                                  ? "bg-amber-500"
                                  : "bg-emerald-600"
                              : "bg-slate-200"
                          }`}
                        />
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-[11px] text-slate-500 pt-1">
                      <span className={strength.checks.minLength ? "text-emerald-700 font-medium" : ""}>
                        {strength.checks.minLength ? "✓" : "•"} 8+ characters
                      </span>
                      <span className={strength.checks.hasUpper ? "text-emerald-700 font-medium" : ""}>
                        {strength.checks.hasUpper ? "✓" : "•"} Uppercase letter
                      </span>
                      <span className={strength.checks.hasLower ? "text-emerald-700 font-medium" : ""}>
                        {strength.checks.hasLower ? "✓" : "•"} Lowercase letter
                      </span>
                      <span className={strength.checks.hasNumber ? "text-emerald-700 font-medium" : ""}>
                        {strength.checks.hasNumber ? "✓" : "•"} Number (0–9)
                      </span>
                    </div>
                  </div>
                )}

                <PasswordInput
                  id="regConfirmPassword"
                  label="Confirm password"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  placeholder="Re-enter your password"
                  autoComplete="new-password"
                />

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-11 rounded-xl bg-emerald-900 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-colors"
                >
                  {busy ? (
                    <>
                      <span className="w-4 h-4 rounded-full border-2 border-white/30 border-t-white animate-spin" />
                      Creating student account...
                    </>
                  ) : (
                    <>
                      Create student account
                      <Icon name="arrow" size={16} />
                    </>
                  )}
                </button>
              </form>
            </div>
          )}

          {mode === "forgot" && (
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                Reset your password
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 mb-6">
                Enter your email address and we will send you a secure recovery
                link to set a new password.
              </p>

              <form onSubmit={handleForgot} className="space-y-4" noValidate>
                <div>
                  <label
                    htmlFor="forgotEmail"
                    className="block text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    Email address
                  </label>
                  <input
                    id="forgotEmail"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    autoComplete="email"
                    required
                    placeholder="student@qcu.edu.ph"
                    className="w-full h-11 rounded-xl border border-slate-200 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-700 focus:outline-none"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-11 rounded-xl bg-emerald-900 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-60 flex items-center justify-center gap-2 transition-colors"
                >
                  {busy ? "Sending recovery link..." : "Send reset link"}
                </button>

                <button
                  type="button"
                  onClick={() => switchMode("signin")}
                  className="w-full h-10 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Return to sign in
                </button>
              </form>
            </div>
          )}

          {mode === "recovery" && (
            <div>
              <h2 className="text-2xl font-bold text-slate-900">
                Set a new password
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 mb-6">
                Your recovery link was verified. Choose a strong new password
                for your account.
              </p>

              <form
                onSubmit={handleRecoveryUpdate}
                className="space-y-4"
                noValidate
              >
                <PasswordInput
                  id="newPassword"
                  label="New password"
                  value={password}
                  onChange={setPassword}
                  placeholder="Minimum 8 characters"
                  autoComplete="new-password"
                />
                <PasswordInput
                  id="confirmNewPassword"
                  label="Confirm new password"
                  value={confirmPassword}
                  onChange={setConfirmPassword}
                  placeholder="Re-enter new password"
                  autoComplete="new-password"
                />

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full h-11 rounded-xl bg-emerald-900 text-white text-sm font-semibold hover:bg-emerald-800 disabled:opacity-60 flex items-center justify-center gap-2 transition-colors"
                >
                  {busy ? "Updating password..." : "Save new password"}
                </button>
              </form>
            </div>
          )}

          <p className="mt-8 text-xs text-slate-400 text-center">
            EduVance · Protected by Supabase Authentication and Row Level Security.
          </p>
        </div>
      </main>
    </div>
  );
}
