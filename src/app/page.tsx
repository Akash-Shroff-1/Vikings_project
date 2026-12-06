'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, LayoutDashboard, MessageCircle } from 'lucide-react';
import { useOps } from '@/context/OpsContext';
import { CustomerWhatsAppPanel } from '@/components/CustomerWhatsAppPanel';
import { OwnerDeskPanel } from '@/components/OwnerDeskPanel';

type MobileTab = 'customer' | 'owner';

export default function Home() {
  const { state, activeOperatorId, resetVersion } = useOps();

  const [tab, setTab] = useState<MobileTab>('customer');
  const [showResetToast, setShowResetToast] = useState(false);
  const lastSeenResetRef = useRef<number>(resetVersion);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (resetVersion !== lastSeenResetRef.current) {
      lastSeenResetRef.current = resetVersion;
      const showTimer = setTimeout(() => {
        setShowResetToast(true);
      }, 0);
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
      toastTimerRef.current = setTimeout(() => {
        setShowResetToast(false);
      }, 1100);
      return () => clearTimeout(showTimer);
    }
  }, [resetVersion]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const pendingCount =
    state.escalations.filter((e) => e.status === 'pending').length +
    state.callbacks.filter((c) => c.status === 'pending').length;

  return (
    <div className="relative flex min-h-dvh w-full flex-col bg-[#EFEFE9] text-[#141413] antialiased selection:bg-[#0E3A2A]/15 selection:text-[#0E3A2A] lg:h-dvh lg:flex-row lg:overflow-hidden">
      {/* Minimal Mobile Tab Switcher (< lg) */}
      <nav
        role="tablist"
        aria-label="Switch view"
        className="grid shrink-0 grid-cols-2 border-b border-[#E6E5E0] bg-white lg:hidden"
      >
        <MobileTabButton
          active={tab === 'customer'}
          onClick={() => setTab('customer')}
          controls="panel-customer"
        >
          <MessageCircle className="size-3.5" aria-hidden />
          <span>User Panel</span>
        </MobileTabButton>
        <MobileTabButton
          active={tab === 'owner'}
          onClick={() => setTab('owner')}
          controls="panel-owner"
        >
          <LayoutDashboard className="size-3.5" aria-hidden />
          <span>Owner Panel</span>
          {pendingCount > 0 && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#B45309] tabular-nums">
              <span className="size-1.5 rounded-full bg-[#B45309]" aria-hidden />
              {pendingCount}
            </span>
          )}
        </MobileTabButton>
      </nav>

      {/* 1-Second Reset Confirmation Toast */}
      {showResetToast && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-15 right-8 z-50 inline-flex items-center gap-1.5 rounded-lg border border-[#E6E5E0] bg-white px-3 py-1.5 text-[12px] font-medium text-[#0E3A2A] shadow-[0_8px_24px_-6px_rgba(20,20,19,0.12)]"
        >
          <Check className="size-3.5 shrink-0" aria-hidden />
          <span>{state.shortOperatorLabel} reset to seed</span>
        </div>
      )}

      {/* LEFT 35%: Gallery Backdrop + Header + Centered iPhone Mockup */}
      <aside
        id="panel-customer"
        aria-label="User Panel"
        className={`${tab === 'customer' ? 'flex' : 'hidden'} w-full flex-1 flex-col justify-between overflow-hidden bg-[#EFEFE9] px-6 py-4 lg:flex lg:h-dvh lg:w-[35%] lg:flex-none lg:shrink-0`}
      >
        <div className="shrink-0 pt-1">
          <h2 className="text-[18px] font-semibold leading-none tracking-tight text-[#141413]">
            User Panel
          </h2>
        </div>

        <div className="flex min-h-0 flex-1 items-center justify-center py-2">
          <CustomerWhatsAppPanel key={`customer-panel-${activeOperatorId}-${resetVersion}`} />
        </div>

        <p className="shrink-0 text-center text-[11px] tracking-[0.02em] text-[#75736D]">
          WhatsApp · Live Simulation
        </p>
      </aside>

      {/* RIGHT 65%: Edge-to-Edge Editorial Owner Workspace */}
      <section
        id="panel-owner"
        aria-label="Owner Panel"
        className={`${tab === 'owner' ? 'flex' : 'hidden'} h-full min-h-0 w-full flex-1 flex-col overflow-hidden bg-white lg:flex lg:w-[65%] lg:min-w-0 lg:border-l lg:border-[#E6E5E0]`}
      >
        <OwnerDeskPanel key={`owner-panel-${activeOperatorId}-${resetVersion}`} />
      </section>
    </div>
  );
}

function MobileTabButton({
  active,
  onClick,
  controls,
  children,
}: {
  active: boolean;
  onClick: () => void;
  controls: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      aria-controls={controls}
      onClick={onClick}
      className={`flex h-11 items-center justify-center gap-1.5 border-b-[1.5px] text-[12.5px] transition-colors ${
        active
          ? 'border-[#141413] font-medium text-[#141413]'
          : 'border-transparent font-normal text-[#75736D] hover:text-[#141413]'
      }`}
    >
      {children}
    </button>
  );
}
