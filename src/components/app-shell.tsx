'use client';

import { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { api, clearSession, getStoredUser, type SessionUser } from '@/lib/api';
import { disconnectRealtime } from '@/lib/realtime';
import { useFadeIn } from '@/lib/use-fade-in';
import { Navbar } from './navbar';
import { ShiftBanner } from './shift-banner';

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const [user, setUser] = useState<SessionUser | null>(null);

  useFadeIn(user ? pathname : null);

  useEffect(() => {
    const stored = getStoredUser();
    if (!stored) {
      router.replace('/login');
      return;
    }
    setUser(stored);
  }, [router]);

  if (!user) {
    return (
      <div className="app-stage flex h-dvh items-center justify-center text-sm text-muted-foreground">
        ກຳລັງໂຫຼດ...
      </div>
    );
  }

  const logout = async () => {
    await api.post('/auth/logout').catch(() => undefined);
    disconnectRealtime();
    clearSession();
    queryClient.clear();
    router.replace('/login');
  };

  return (
    <div className="app-stage flex min-h-dvh flex-col">
      {/* Ultra-subtle fixed corner-only geometric backdrop (hidden on print) */}
      <div
        aria-hidden="true"
        className="no-print pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <svg
          viewBox="0 0 1440 900"
          preserveAspectRatio="xMidYMid slice"
          className="h-full w-full"
          fill="none"
        >
          {/* Top-left edge accent */}
          <g className="app-geo-float-a">
            <circle
              cx="18"
              cy="148"
              r="135"
              stroke="var(--app-geo-stroke-soft)"
              strokeWidth="1"
            />
          </g>
          <line
            x1="-10"
            y1="230"
            x2="180"
            y2="40"
            stroke="var(--app-geo-stroke-soft)"
            strokeWidth="0.9"
          />

          {/* Top-right corner gold rings + faint diamond */}
          <g className="app-geo-float-b">
            <circle
              cx="1385"
              cy="155"
              r="220"
              stroke="var(--app-geo-stroke)"
              strokeWidth="1.1"
            />
            <circle
              cx="1385"
              cy="155"
              r="155"
              stroke="var(--app-geo-stroke-soft)"
              strokeWidth="0.95"
            />
            <circle cx="1385" cy="155" r="95" fill="var(--app-geo-fill-gold)" />
          </g>
          <g className="app-geo-tilt">
            <rect
              x="1265"
              y="145"
              width="125"
              height="125"
              rx="6"
              transform="rotate(45 1327.5 207.5)"
              stroke="var(--app-geo-stroke-soft)"
              strokeWidth="0.95"
            />
          </g>

          {/* Bottom-left corner sculpted diamond + ring */}
          <g className="app-geo-tilt">
            <rect
              x="-20"
              y="715"
              width="210"
              height="210"
              rx="10"
              transform="rotate(45 85 820)"
              fill="var(--app-geo-fill-gold)"
              stroke="var(--app-geo-stroke)"
              strokeWidth="1"
            />
          </g>
          <g className="app-geo-float-a">
            <circle
              cx="140"
              cy="845"
              r="160"
              stroke="var(--app-geo-stroke-soft)"
              strokeWidth="0.95"
            />
          </g>

          {/* Bottom-right corner crimson diamond + gold ring */}
          <g className="app-geo-float-b">
            <rect
              x="1235"
              y="690"
              width="250"
              height="250"
              rx="12"
              transform="rotate(45 1360 815)"
              fill="var(--app-geo-fill-crimson)"
              stroke="var(--app-geo-stroke)"
              strokeWidth="1.05"
            />
          </g>
          <g className="app-geo-float-a">
            <circle
              cx="1285"
              cy="855"
              r="175"
              stroke="var(--app-geo-stroke-soft)"
              strokeWidth="1"
            />
          </g>
        </svg>
      </div>

      <a href="#main" className="skip-link">
        ຂ້າມໄປເນື້ອຫາ
      </a>

      <Navbar user={user} onLogout={logout} />

      <div className="relative z-10 mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        <ShiftBanner role={user.role} />
        <main id="main" tabIndex={-1} className="outline-none">
          {children}
        </main>
      </div>
    </div>
  );
}
