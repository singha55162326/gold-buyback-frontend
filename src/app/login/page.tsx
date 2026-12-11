'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Eye, EyeOff, Lock, User } from 'lucide-react';
import { api, ApiError, storeSession, type SessionUser } from '@/lib/api';
import { LogoMark } from '@/components/logo';
import { ThemeToggle } from '@/components/theme-toggle';
import { useFadeIn } from '@/lib/use-fade-in';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  user: SessionUser;
}

export default function LoginPage() {
  const router = useRouter();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useFadeIn();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = await api.post<LoginResponse>('/auth/login', { username, password });
      storeSession(result.accessToken, result.user);
      router.replace('/dashboard');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'ເຂົ້າສູ່ລະບົບບໍ່ສຳເລັດ');
    } finally {
      setBusy(false);
    }
  };

  const errorProps = error
    ? { 'aria-invalid': true as const, 'aria-describedby': 'login-error' }
    : {};

  return (
    <div className="relative flex min-h-dvh items-center justify-center bg-background px-4 py-12 sm:p-8">
      <ThemeToggle className="absolute right-4 top-4 sm:right-6 sm:top-6" />

      <Card className="grid w-full max-w-[960px] overflow-hidden rounded-2xl border-border bg-card shadow-sm lg:grid-cols-[0.95fr_1.05fr]">
        {/* 30% Rich Crimson Red Brand Panel + 10% Burnished Gold Accents */}
        <div
          data-fade
          className="flex flex-col items-center justify-center border-b border-[#C99B35]/30 bg-[var(--nav-bg)] px-8 py-10 text-center text-[var(--nav-fg)] lg:border-b-0 lg:border-r lg:px-12 lg:py-16"
        >
          <LogoMark className="h-20 w-20 text-[var(--gold-bright)] lg:h-24 lg:w-24" />
          <h1 className="mt-5 font-serif text-[26px] font-bold leading-[1.45] text-[var(--nav-fg)] lg:text-[32px]">
            ຮ້ານຄຳພູວົງ
          </h1>
          <div className="mt-1 font-latin text-[12px] font-semibold uppercase tracking-[0.42em] text-[var(--gold-bright)] lg:text-[13px]">
            Khamphouvong
          </div>
          <div className="my-6 flex w-32 items-center gap-2" aria-hidden="true">
            <span className="h-px flex-1 bg-[#C99B35]/40" />
            <span className="h-1.5 w-1.5 rotate-45 bg-[var(--gold-bright)]" />
            <span className="h-px flex-1 bg-[#C99B35]/40" />
          </div>
          <p className="text-sm font-normal text-[var(--nav-muted)]">
            ລະບົບບໍລິຫານຈັດການຮ້ານຄຳ
          </p>
        </div>

        {/* 60% Warm White Minimalist Form Panel */}
        <div className="flex flex-col justify-center bg-card px-6 py-8 sm:px-10 lg:px-12 lg:py-14">
          <div className="mb-6" data-fade>
            <h2 className="font-serif text-xl font-bold text-foreground">ເຂົ້າສູ່ລະບົບ</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              ປ້ອນຊື່ຜູ້ໃຊ້ ແລະ ລະຫັດຜ່ານເພື່ອເຂົ້າໃຊ້ງານ
            </p>
          </div>

          <form onSubmit={submit} className="space-y-5" data-fade>
            <div className="space-y-1.5">
              <Label htmlFor="username">ຊື່ຜູ້ໃຊ້</Label>
              <div className="relative">
                <User
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="username"
                  className="h-12 pl-10 text-base sm:text-sm"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  autoFocus
                  required
                  {...errorProps}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">ລະຫັດຜ່ານ</Label>
              <div className="relative">
                <Lock
                  className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  className="h-12 pl-10 pr-12 text-base sm:text-sm"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                  {...errorProps}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label="ສະແດງລະຫັດຜ່ານ"
                  aria-pressed={showPassword}
                  className="absolute right-1.5 top-1/2 inline-flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {error && (
              <Alert id="login-error" variant="destructive">
                <AlertCircle className="h-4 w-4" aria-hidden="true" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <Button type="submit" size="lg" className="h-12 w-full text-base" disabled={busy}>
              {busy ? 'ກຳລັງເຂົ້າສູ່ລະບົບ...' : 'ເຂົ້າສູ່ລະບົບ'}
            </Button>
          </form>
        </div>
      </Card>
    </div>
  );
}
