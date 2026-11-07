/**
 * Email + password sign-in, with sign-up on the same form.
 *
 * One panel rather than two routes: the app has a single account per user and
 * no onboarding flow, so a mode toggle carries the whole difference and a
 * second page would only add a navigation step.
 *
 * Visually it shares the app shell's cosmic backdrop, so signing in feels like
 * stepping into the same space rather than leaving a separate login page. The
 * left-hand brand column is decorative and drops out below `lg`.
 */
import {
  useState,
  type FormEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  ArrowRight,
  Cloud,
  Eye,
  EyeOff,
  LineChart,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { CosmicBackground } from "@/components/layout/CosmicBackground";
import { Logo, LogoMark } from "@/components/ui/Logo";
import { signIn, signUp } from "@/lib/supabase/useAuth";
import { cn } from "@/lib/utils";

type Mode = "signin" | "signup";

const COPY: Record<Mode, { title: string; subtitle: string; cta: string }> = {
  signin: {
    title: "Welcome back",
    subtitle: "Sign in to sync your portfolio and budget across every device.",
    cta: "Sign in",
  },
  signup: {
    title: "Create your account",
    subtitle: "One account keeps your holdings, budget and watchlists in sync.",
    cta: "Create account",
  },
};

const FEATURES = [
  {
    icon: LineChart,
    title: "Stocks & crypto, one book",
    body: "PSX, global equities and coins side by side.",
  },
  {
    icon: Cloud,
    title: "Synced everywhere",
    body: "Pick up on your phone where you left off on desktop.",
  },
  {
    icon: Sparkles,
    title: "AI insights",
    body: "Suggestions and news, tuned to what you hold.",
  },
] as const;

export function SignInPanel() {
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function switchMode(next: Mode) {
    if (next === mode) return;
    setMode(next);
    setError(null);
    setNotice(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);

    try {
      if (mode === "signup") {
        await signUp(email, password);
        // With email confirmation enabled there is no session yet, so say so
        // rather than leaving the user on a form that looks like it failed.
        setNotice(
          "Account created. Check your email if confirmation is on, then sign in.",
        );
        setMode("signin");
      } else {
        await signIn(email, password);
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Something went wrong.",
      );
    } finally {
      setBusy(false);
    }
  }

  // Cursor-tracked spotlight on the card. Written straight to CSS variables so
  // it never re-renders React on mouse move.
  function trackSpotlight(event: MouseEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty(
      "--mx",
      `${event.clientX - rect.left}px`,
    );
    event.currentTarget.style.setProperty(
      "--my",
      `${event.clientY - rect.top}px`,
    );
  }

  const copy = COPY[mode];

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen overflow-hidden bg-bg">
        <CosmicBackground />

        {/* Drifting light orbs behind the card. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0"
        >
          <motion.div
            className="absolute -left-24 top-1/4 size-[28rem] rounded-full bg-sky-500/20 blur-[110px]"
            animate={{ x: [0, 60, 0], y: [0, -40, 0] }}
            transition={{ duration: 18, repeat: Infinity, ease: "easeInOut" }}
          />
          <motion.div
            className="absolute -right-20 bottom-0 size-[32rem] rounded-full bg-violet-600/20 blur-[120px]"
            animate={{ x: [0, -50, 0], y: [0, 30, 0] }}
            transition={{ duration: 22, repeat: Infinity, ease: "easeInOut" }}
          />
        </div>

        <main className="relative z-10 mx-auto grid min-h-screen w-full max-w-6xl items-center gap-12 px-4 py-10 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
          {/* ---------------------------------------------------------------
              Brand column
              --------------------------------------------------------------- */}
          <motion.section
            initial={{ opacity: 0, x: -24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
            className="hidden lg:block"
          >
            <Logo />

            <div className="mt-10 inline-flex items-center gap-2 rounded-full border border-border bg-surface/60 px-3 py-1 text-xs font-medium text-text-muted backdrop-blur-xl">
              <span className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-positive opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-positive" />
              </span>
              Live markets · Cloud sync
            </div>

            <h1 className="mt-5 text-5xl font-semibold leading-[1.05] tracking-tight text-text xl:text-6xl">
              Your wealth,
              <br />
              <span className="auth-gradient-text">in orbit.</span>
            </h1>
            <p className="mt-5 max-w-md text-base leading-relaxed text-text-muted">
              Track every holding, budget with intent, and let the numbers
              follow you from desk to pocket.
            </p>

            <TrendGlyph />

            <ul className="mt-8 grid max-w-md gap-3">
              {FEATURES.map(({ icon: Icon, title, body }, index) => (
                <motion.li
                  key={title}
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.35 + index * 0.1, duration: 0.5 }}
                  className="flex items-start gap-3"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-border bg-surface/70 text-accent shadow-[0_0_24px_-8px_var(--accent)] backdrop-blur-xl">
                    <Icon className="size-4" strokeWidth={1.8} />
                  </span>
                  <span>
                    <span className="block text-sm font-medium text-text">
                      {title}
                    </span>
                    <span className="block text-xs text-text-muted">
                      {body}
                    </span>
                  </span>
                </motion.li>
              ))}
            </ul>
          </motion.section>

          {/* ---------------------------------------------------------------
              Form card
              --------------------------------------------------------------- */}
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.7, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto w-full max-w-md"
          >
            <div className="mb-8 flex justify-center lg:hidden">
              <Logo />
            </div>

            <div className="relative">
              <div aria-hidden="true" className="auth-card-halo" />
              <div onMouseMove={trackSpotlight} className="auth-card">
                <div className="relative z-10 p-7 sm:p-9">
                  <div className="flex items-center justify-between">
                    <LogoMark className="size-10 drop-shadow-[0_0_18px_rgba(74,147,236,0.55)]" />
                    <ModeSwitch mode={mode} onChange={switchMode} />
                  </div>

                  <AnimatePresence mode="wait" initial={false}>
                    <motion.div
                      key={mode}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={{ duration: 0.22 }}
                      className="mt-7"
                    >
                      <h2 className="text-2xl font-semibold tracking-tight text-text">
                        {copy.title}
                      </h2>
                      <p className="mt-1.5 text-sm text-text-muted">
                        {copy.subtitle}
                      </p>
                    </motion.div>
                  </AnimatePresence>

                  <form onSubmit={handleSubmit} className="mt-7 space-y-4">
                    <Field label="Email" icon={<Mail className="size-4" />}>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        placeholder="you@example.com"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="auth-input"
                      />
                    </Field>

                    <Field
                      label="Password"
                      icon={<Lock className="size-4" />}
                      trailing={
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={
                            showPassword ? "Hide password" : "Show password"
                          }
                          className="rounded-md p-1.5 text-text-subtle transition-colors hover:text-text"
                        >
                          {showPassword ? (
                            <EyeOff className="size-4" />
                          ) : (
                            <Eye className="size-4" />
                          )}
                        </button>
                      }
                    >
                      <input
                        type={showPassword ? "text" : "password"}
                        required
                        minLength={6}
                        autoComplete={
                          mode === "signin"
                            ? "current-password"
                            : "new-password"
                        }
                        placeholder={
                          mode === "signin"
                            ? "••••••••"
                            : "At least 6 characters"
                        }
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="auth-input pr-11"
                      />
                    </Field>

                    <AnimatePresence initial={false}>
                      {error && (
                        <motion.p
                          key="error"
                          role="alert"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden rounded-xl border border-negative/30 bg-negative/10 px-3 py-2 text-sm text-negative"
                        >
                          {error}
                        </motion.p>
                      )}
                      {notice && (
                        <motion.p
                          key="notice"
                          role="status"
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: "auto" }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden rounded-xl border border-positive/30 bg-positive/10 px-3 py-2 text-sm text-positive"
                        >
                          {notice}
                        </motion.p>
                      )}
                    </AnimatePresence>

                    <button
                      type="submit"
                      disabled={busy}
                      className="auth-button group/btn"
                    >
                      <span className="relative z-10 inline-flex items-center gap-2">
                        {busy ? (
                          <>
                            <Loader2 className="size-4 animate-spin" />
                            {mode === "signin"
                              ? "Signing in…"
                              : "Creating account…"}
                          </>
                        ) : (
                          <>
                            {copy.cta}
                            <ArrowRight className="size-4 transition-transform duration-300 group-hover/btn:translate-x-1" />
                          </>
                        )}
                      </span>
                    </button>
                  </form>

                  <p className="mt-6 text-center text-sm text-text-muted">
                    {mode === "signin"
                      ? "Don't have an account? "
                      : "Already have an account? "}
                    <button
                      type="button"
                      onClick={() =>
                        switchMode(mode === "signin" ? "signup" : "signin")
                      }
                      className="font-medium text-accent transition-colors hover:text-accent-hover"
                    >
                      {mode === "signin" ? "Sign up" : "Sign in"}
                    </button>
                  </p>
                </div>
              </div>
            </div>

            <p className="mt-5 flex items-center justify-center gap-1.5 text-xs text-text-subtle">
              <ShieldCheck className="size-3.5" />
              Secured with Supabase Auth over an encrypted connection
            </p>
          </motion.div>
        </main>
      </div>
    </MotionConfig>
  );
}

/* ---------------------------------------------------------------------------
   Pieces
   --------------------------------------------------------------------------- */

function ModeSwitch({
  mode,
  onChange,
}: {
  mode: Mode;
  onChange: (mode: Mode) => void;
}) {
  return (
    <div className="relative flex rounded-full border border-border bg-surface-sunken/70 p-1 text-xs font-medium backdrop-blur">
      {(["signin", "signup"] as const).map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={mode === value}
          onClick={() => onChange(value)}
          className={cn(
            "relative rounded-full px-3.5 py-1.5 transition-colors",
            mode === value
              ? "text-accent-fg"
              : "text-text-muted hover:text-text",
          )}
        >
          {mode === value && (
            <motion.span
              layoutId="auth-mode-pill"
              className="absolute inset-0 rounded-full bg-gradient-to-r from-accent to-violet-500 shadow-[0_4px_18px_-6px_var(--accent)]"
              transition={{ type: "spring", stiffness: 420, damping: 34 }}
            />
          )}
          <span className="relative">
            {value === "signin" ? "Sign in" : "Sign up"}
          </span>
        </button>
      ))}
    </div>
  );
}

interface FieldProps {
  label: string;
  icon: ReactNode;
  trailing?: ReactNode;
  children: ReactNode;
}

function Field({ label, icon, trailing, children }: FieldProps) {
  return (
    <label className="block">
      <span className="text-xs font-medium tracking-wide text-text-muted">
        {label}
      </span>
      <span className="auth-field mt-1.5">
        <span className="auth-field__icon">{icon}</span>
        {children}
        {trailing ? (
          <span className="absolute right-1.5 top-1/2 -translate-y-1/2">
            {trailing}
          </span>
        ) : null}
      </span>
    </label>
  );
}

/**
 * Decorative rising line that draws itself in — the same up-and-to-the-right
 * cue as the logo's "A". Carries no data, so it is hidden from assistive tech.
 */
function TrendGlyph() {
  const line =
    "M0 92 C 30 88, 44 70, 70 74 S 112 96, 140 70 S 186 40, 210 52 S 252 30, 276 22 S 306 14, 320 8";
  return (
    <div
      aria-hidden="true"
      className="relative mt-8 max-w-md overflow-hidden rounded-2xl border border-border bg-surface/50 p-4 backdrop-blur-xl"
    >
      <svg
        viewBox="0 0 320 110"
        className="h-28 w-full"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="auth-trend-stroke" x1="0" x2="1">
            <stop offset="0" stopColor="#38bdf8" />
            <stop offset="0.55" stopColor="#8b5cf6" />
            <stop offset="1" stopColor="#3DDC9A" />
          </linearGradient>
          <linearGradient id="auth-trend-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8b5cf6" stopOpacity="0.35" />
            <stop offset="1" stopColor="#8b5cf6" stopOpacity="0" />
          </linearGradient>
        </defs>
        {[28, 56, 84].map((y) => (
          <line
            key={y}
            x1="0"
            x2="320"
            y1={y}
            y2={y}
            stroke="currentColor"
            className="text-border"
            strokeDasharray="2 6"
          />
        ))}
        <motion.path
          d={`${line} L320 110 L0 110 Z`}
          fill="url(#auth-trend-fill)"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1, duration: 1 }}
        />
        <motion.path
          d={line}
          fill="none"
          stroke="url(#auth-trend-stroke)"
          strokeWidth="2.5"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ delay: 0.4, duration: 1.6, ease: "easeInOut" }}
        />
      </svg>
      <motion.span
        className="absolute right-[11px] top-[19px] size-2.5 rounded-full bg-positive shadow-[0_0_14px_4px_rgba(61,220,154,0.6)]"
        initial={{ scale: 0 }}
        animate={{ scale: [0, 1.3, 1] }}
        transition={{ delay: 2, duration: 0.5 }}
      />
    </div>
  );
}
