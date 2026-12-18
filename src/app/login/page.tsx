'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowRight, Eye, EyeOff, Loader2, Lock, User } from 'lucide-react';
import { api, ApiError, storeSession, type SessionUser } from '@/lib/api';
import { disconnectRealtime } from '@/lib/realtime';
import { LogoMark } from '@/components/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { useFadeIn } from '@/lib/use-fade-in';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: SessionUser;
}

export default function LoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  useFadeIn();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = await api.post<LoginResponse>('/auth/login', { username, password });
      disconnectRealtime();
      queryClient.clear();
      storeSession(result.accessToken, result.user);
      router.replace('/dashboard');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'ເຂົ້າສູ່ລະບົບບໍ່ສຳເລັດ');
    } finally {
      setBusy(false);
    }
  };

  const handlePasswordKey = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof event.getModifierState === 'function') {
      setCapsLock(event.getModifierState('CapsLock'));
    }
  };

  const errorProps = error
    ? { 'aria-invalid': true as const, 'aria-describedby': 'login-error' }
    : {};

  return (
    <div className="login-stage flex min-h-dvh w-full items-center justify-center overflow-x-hidden px-4 py-10 sm:p-8">
      {/* Static ambient light + Minimal Abstract geometric shapes */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <div
          className="absolute -left-24 -top-24 h-[420px] w-[420px] rounded-full opacity-55 blur-3xl"
          style={{
            background: 'radial-gradient(circle, rgba(217, 178, 82, 0.24) 0%, transparent 68%)',
          }}
        />
        <div
          className="absolute -bottom-28 -right-24 h-[440px] w-[440px] rounded-full opacity-45 blur-3xl"
          style={{
            background: 'radial-gradient(circle, rgba(139, 30, 36, 0.24) 0%, transparent 68%)',
          }}
        />

        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full"
          fill="none"
        >
          {/* Top-left: concentric gold rings + intersecting 45-deg diamond */}
          <g className="geo-pulse-ring">
            <circle
              cx="155"
              cy="145"
              r="265"
              stroke="var(--login-geo-stroke)"
              strokeWidth="1.2"
            />
            <circle
              cx="155"
              cy="145"
              r="195"
              stroke="var(--login-geo-stroke-soft)"
              strokeWidth="1"
            />
            <circle cx="155" cy="145" r="130" fill="var(--login-geo-fill-gold)" />
            <circle cx="348" cy="145" r="3.5" fill="var(--login-geo-stroke)" />
          </g>
          <g className="geo-float-a">
            <rect
              x="175"
              y="155"
              width="195"
              height="195"
              rx="8"
              transform="rotate(45 272.5 252.5)"
              fill="var(--login-geo-fill-gold)"
              stroke="var(--login-geo-stroke)"
              strokeWidth="1.15"
            />
          </g>

          {/* Top-right: architectural diagonal & partial ring arc */}
          <line
            x1="1090"
            y1="-20"
            x2="1460"
            y2="350"
            stroke="var(--login-geo-stroke-soft)"
            strokeWidth="1"
          />
          <g className="geo-float-b">
            <circle
              cx="1325"
              cy="115"
              r="195"
              stroke="var(--login-geo-stroke)"
              strokeWidth="1.1"
            />
            <rect
              x="1235"
              y="75"
              width="110"
              height="110"
              rx="6"
              transform="rotate(45 1290 130)"
              stroke="var(--login-geo-stroke-soft)"
              strokeWidth="1"
            />
          </g>

          {/* Bottom-left: minimal rotated diamond & fine diagonal */}
          <line
            x1="-20"
            y1="610"
            x2="310"
            y2="920"
            stroke="var(--login-geo-stroke-soft)"
            strokeWidth="1"
          />
          <g className="geo-tilt-slow">
            <rect
              x="68"
              y="695"
              width="175"
              height="175"
              rx="8"
              transform="rotate(45 155.5 782.5)"
              fill="var(--login-geo-fill-crimson)"
              stroke="var(--login-geo-stroke)"
              strokeWidth="1.1"
            />
          </g>

          {/* Bottom-right: sculpted translucent crimson diamond + gold ring */}
          <g className="geo-float-b">
            <rect
              x="1090"
              y="545"
              width="320"
              height="320"
              rx="14"
              transform="rotate(45 1250 705)"
              fill="var(--login-geo-fill-crimson)"
              stroke="var(--login-geo-stroke)"
              strokeWidth="1.2"
            />
            <rect
              x="1145"
              y="600"
              width="210"
              height="210"
              rx="10"
              transform="rotate(45 1250 705)"
              stroke="var(--login-geo-stroke-soft)"
              strokeWidth="1"
            />
          </g>
          <g className="geo-float-a">
            <circle
              cx="1165"
              cy="785"
              r="210"
              stroke="var(--login-geo-stroke)"
              strokeWidth="1.15"
            />
            <circle cx="1165" cy="575" r="3.5" fill="var(--login-geo-stroke)" />
          </g>
        </svg>
      </div>

      <ThemeToggle className="absolute right-4 top-4 z-20 h-10 w-10 rounded-xl border-[var(--gold)]/30 bg-card/85 shadow-sm backdrop-blur-sm hover:border-[var(--gold)]/55 sm:right-6 sm:top-6" />

      <main id="main" className="relative z-10 w-full max-w-[920px]">
        <div
          data-fade
          className="login-card grid w-full overflow-hidden lg:grid-cols-[0.92fr_1.08fr]"
        >
          {/* Left Showcase: Sculpted Imperial Crimson + Floating Logo */}
          <aside
            aria-label="ຮ້ານຄຳພູວົງ"
            className="login-brand-panel flex flex-col items-center justify-center overflow-hidden border-b border-[#E8C76E]/25 px-8 py-12 text-center text-[var(--nav-fg)] sm:py-14 lg:border-b-0 lg:border-r lg:px-12 lg:py-20"
          >
            {/* Single subtle hairline gold inset frame */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-4 rounded-2xl border border-[#E8C76E]/15 sm:inset-5"
            />

            {/* Echoing minimal geometric ring & diamond motif behind the logo */}
            <svg
              aria-hidden="true"
              viewBox="0 0 420 560"
              preserveAspectRatio="xMidYMid slice"
              className="pointer-events-none absolute inset-0 h-full w-full"
              fill="none"
            >
              <g className="geo-pulse-ring">
                <circle
                  cx="210"
                  cy="245"
                  r="156"
                  stroke="#F5DE9E"
                  strokeOpacity="0.16"
                  strokeWidth="1.1"
                />
                <circle
                  cx="210"
                  cy="245"
                  r="122"
                  stroke="#F5DE9E"
                  strokeOpacity="0.09"
                  strokeWidth="1"
                />
              </g>
              <g className="geo-tilt-slow">
                <rect
                  x="100"
                  y="135"
                  width="220"
                  height="220"
                  rx="10"
                  transform="rotate(45 210 245)"
                  stroke="#F5DE9E"
                  strokeOpacity="0.15"
                  strokeWidth="1.1"
                />
              </g>
              <g className="geo-float-b">
                <circle
                  cx="35"
                  cy="525"
                  r="130"
                  stroke="#F5DE9E"
                  strokeOpacity="0.11"
                  strokeWidth="1"
                />
              </g>
              <g className="geo-float-a">
                <circle
                  cx="388"
                  cy="42"
                  r="92"
                  stroke="#F5DE9E"
                  strokeOpacity="0.11"
                  strokeWidth="1"
                />
              </g>
            </svg>

            <LogoMark className="relative z-10 h-28 w-auto drop-shadow-[0_12px_28px_rgba(20,3,5,0.52)] sm:h-32 lg:h-40" />

            <div
              aria-hidden="true"
              className="relative z-10 my-6 h-px w-24 bg-gradient-to-r from-transparent via-[#F5DE9E]/75 to-transparent lg:my-7"
            />

            <h1 className="relative z-10 font-serif text-lg font-bold leading-[1.5] text-[var(--nav-fg)] sm:text-xl lg:text-[22px]">
              ລະບົບບໍລິຫານຈັດການຮ້ານຄຳ
            </h1>
          </aside>

          {/* Right Panel: Clean Silk-Ivory Form */}
          <div className="login-form-panel relative flex flex-col justify-center px-7 py-9 sm:px-12 sm:py-12 lg:px-14 lg:py-16">
            {/* Whisper-thin gold top accent hairline */}
            <div
              aria-hidden="true"
              className="absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[var(--gold)]/70 to-transparent"
            />

            <div className="mx-auto w-full max-w-[360px]">
              <div className="mb-8">
                <h2 className="font-serif text-2xl font-bold tracking-tight text-foreground sm:text-[28px]">
                  ເຂົ້າສູ່ລະບົບ
                </h2>
                <div
                  aria-hidden="true"
                  className="mt-2.5 h-[2px] w-9 rounded-full bg-[var(--gold)]"
                />
              </div>

              <form onSubmit={submit} className="space-y-5">
                <div className="group space-y-2">
                  <Label
                    htmlFor="username"
                    className="text-[13px] font-semibold text-foreground"
                  >
                    ຊື່ຜູ້ໃຊ້
                  </Label>
                  <div className="relative">
                    <User
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors duration-200 group-focus-within:text-[var(--gold-text)]"
                      aria-hidden="true"
                    />
                    <Input
                      id="username"
                      placeholder="ປ້ອນຊື່ຜູ້ໃຊ້"
                      className="h-12 rounded-xl border-border/90 bg-card/90 pl-10 text-base shadow-[inset_0_1px_2px_rgba(38,30,25,0.04)] transition-all duration-200 hover:border-[var(--gold)]/50 focus-visible:border-[var(--gold)] focus-visible:bg-card focus-visible:ring-[var(--gold)]/30 sm:text-sm"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      autoComplete="username"
                      autoFocus
                      required
                      {...errorProps}
                    />
                  </div>
                </div>

                <div className="group space-y-2">
                  <Label
                    htmlFor="password"
                    className="text-[13px] font-semibold text-foreground"
                  >
                    ລະຫັດຜ່ານ
                  </Label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground transition-colors duration-200 group-focus-within:text-[var(--gold-text)]"
                      aria-hidden="true"
                    />
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      placeholder="ປ້ອນລະຫັດຜ່ານ"
                      className="h-12 rounded-xl border-border/90 bg-card/90 pl-10 pr-12 text-base shadow-[inset_0_1px_2px_rgba(38,30,25,0.04)] transition-all duration-200 hover:border-[var(--gold)]/50 focus-visible:border-[var(--gold)] focus-visible:bg-card focus-visible:ring-[var(--gold)]/30 sm:text-sm"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyUp={handlePasswordKey}
                      onKeyDown={handlePasswordKey}
                      autoComplete="current-password"
                      required
                      {...errorProps}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label="ສະແດງລະຫັດຜ່ານ"
                      aria-pressed={showPassword}
                      className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <Eye className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {capsLock && (
                    <p className="flex items-center gap-1.5 pt-0.5 text-xs font-medium text-warning">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>ເປີດ Caps Lock ຢູ່</span>
                    </p>
                  )}
                </div>

                {error && (
                  <div
                    id="login-error"
                    role="alert"
                    className="notice status-danger w-full"
                  >
                    {error}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="login-cta mt-2 inline-flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-6 text-[15px] font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:opacity-55"
                >
                  {busy ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin text-[#F5DE9E]"
                        aria-hidden="true"
                      />
                      <span>ກຳລັງເຂົ້າສູ່ລະບົບ...</span>
                    </>
                  ) : (
                    <>
                      <span>ເຂົ້າສູ່ລະບົບ</span>
                      <ArrowRight className="h-4 w-4 text-[#F5DE9E]" aria-hidden="true" />
                    </>
                  )}
                </button>
              </form>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
