'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Clock,
  PhoneMissed,
  RotateCcw,
  Send,
  TriangleAlert,
} from 'lucide-react';
import { useOps, type OwnerTabId } from '@/context/OpsContext';
import { formatInr, seatsLeft } from '@/lib/format';
import {
  extractFaqKeywords,
  formatWeatherDateLabel,
  getBestRescheduleTargetSlot,
  type RiverRisePlanItem,
} from '@/lib/ruleEngine';
import type {
  Activity,
  ApprovedFaq,
  Customer,
  Escalation,
  EscalationType,
  Message,
  Slot,
} from '@/lib/types';

// ---------------------------------------------------------------------------
// Local Helpers
// ---------------------------------------------------------------------------

function currentIstLabel(): string {
  try {
    const timePart = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date());
    return `Sat ${timePart}`;
  } catch {
    return 'Sat 1:15 PM';
  }
}

const DEFAULT_SATURDAY_ISO_DATE = '2026-12-05';

function getDefaultSaturdayIsoDate(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      weekday: 'short',
    }).formatToParts(new Date());
    const year = Number(parts.find((p) => p.type === 'year')?.value);
    const month = Number(parts.find((p) => p.type === 'month')?.value);
    const day = Number(parts.find((p) => p.type === 'day')?.value);
    const weekday = parts.find((p) => p.type === 'weekday')?.value ?? 'Sat';
    const weekdayIndex: Record<string, number> = {
      Sun: 0,
      Mon: 1,
      Tue: 2,
      Wed: 3,
      Thu: 4,
      Fri: 5,
      Sat: 6,
    };
    const dow = weekdayIndex[weekday] ?? 6;
    const diffDays = dow === 0 ? -1 : 6 - dow;
    const utcDate = new Date(Date.UTC(year, month - 1, day + diffDays));
    return utcDate.toISOString().slice(0, 10);
  } catch {
    return DEFAULT_SATURDAY_ISO_DATE;
  }
}

function parseTimeLabelMinutes(timeLabel: string): number {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(timeLabel.trim());
  if (!match) return 0;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (meridiem === 'PM' && hours !== 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;
  return hours * 60 + minutes;
}

function formatShortTimeBadge(timeLabel: string): string {
  return timeLabel.replace(':00 ', ' ');
}

function buildUniqueMsgId(existing: Message[], customerId: string): string {
  const used = new Set(existing.map((m) => m.id));
  let seq = existing.length + 1;
  let id = `msg-owner-${customerId}-${seq}`;
  while (used.has(id)) {
    seq += 1;
    id = `msg-owner-${customerId}-${seq}`;
  }
  return id;
}

const ESCALATION_STATUS_META: Record<
  EscalationType,
  { label: string; dotClass: string; textClass: string }
> = {
  discount: {
    label: 'Discount request',
    dotClass: 'bg-[#B45309]',
    textClass: 'text-[#B45309]',
  },
  safety_exception: {
    label: 'Safety override',
    dotClass: 'bg-[#9B1C1C]',
    textClass: 'text-[#9B1C1C]',
  },
  unknown_question: {
    label: 'Policy question',
    dotClass: 'bg-[#B45309]',
    textClass: 'text-[#B45309]',
  },
};

function quickFillPresetReply(
  preset: 'fixed_rate' | 'group_offer' | 'confirm_hold',
  esc: Escalation,
): string {
  switch (preset) {
    case 'fixed_rate':
      if (esc.type === 'safety_exception') {
        return 'Safety limits for age and weight are strictly enforced at check-in with no exceptions — happy to book any eligible guests on the standard batch.';
      }
      return 'Saturday tariffs are fixed across all groups (certified guide & safety gear included). Let us know if you would like to lock seats at the standard rate.';
    case 'group_offer':
      return 'Rates stay fixed per seat, though for 6+ guests we can reserve one dedicated batch together with priority check-in. Shall we hold those seats?';
    case 'confirm_hold':
      return 'All confirmed on our side — reply with your preferred batch time and final headcount and we will lock the seats right away.';
  }
}

function summarizePromiseMade(
  customer: Customer,
  activity: Activity | undefined,
  slot: Slot | undefined,
): string {
  const hasSafetyBlock = customer.messages.some((m) => m.tag === 'safety_block');
  const slotLabel = slot ? `${slot.dayLabel} ${slot.timeLabel}` : '';

  if (hasSafetyBlock && !customer.activeSlotId) {
    return 'Refused under safety rule · Alternative offered';
  }
  if (customer.stage === 'rescheduled' && slotLabel) {
    const total = customer.quotedTotalInr ? ` (${formatInr(customer.quotedTotalInr)})` : '';
    return `Moved to ${slotLabel}${total} · No extra fee`;
  }
  if (customer.stage === 'needs_owner') {
    if (customer.activeSlotId && customer.groupSize && customer.quotedTotalInr) {
      return `${customer.groupSize} held at ${formatInr(customer.quotedTotalInr)} · Query flagged`;
    }
    return 'No unverified promise · Flagged for owner';
  }
  if (customer.seatStatus === 'confirmed' && customer.quotedTotalInr) {
    return `Confirmed ${formatInr(customer.quotedTotalInr)} (paid)`;
  }
  if (
    (customer.stage === 'held' || customer.seatStatus === 'held') &&
    customer.quotedTotalInr &&
    activity
  ) {
    return `Provisional hold · ${formatInr(customer.quotedTotalInr)} (${formatInr(activity.priceInr)}/pax)`;
  }
  if (customer.stage === 'callback_8pm') {
    return 'Queued for 8:00 PM callback';
  }
  if (customer.messages.length > 0) {
    return 'Rule-checked info shared · No hold yet';
  }
  return 'Blank thread · No seats promised';
}

// ---------------------------------------------------------------------------
// Main OwnerDeskPanel Component
// ---------------------------------------------------------------------------

export function OwnerDeskPanel() {
  const {
    state,
    activeCustomerId,
    setActiveCustomerId,
    activeOwnerTab,
    setActiveOwnerTab,
    summaryFilter,
    setSummaryFilter,
    updateState,
    generateWeatherCancelPreview,
    approveWeatherCancel,
    resetDemo,
  } = useOps();

  const [defaultWeatherDate, setDefaultWeatherDate] = useState<string>(DEFAULT_SATURDAY_ISO_DATE);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [sentFollowUpKeys, setSentFollowUpKeys] = useState<Record<string, boolean>>({});
  const [riverPreviewPlan, setRiverPreviewPlan] = useState<RiverRisePlanItem[] | null>(null);
  const [viewingRulesTab, setViewingRulesTab] = useState(false);
  const [selectedWeatherDate, setSelectedWeatherDate] = useState<string>(DEFAULT_SATURDAY_ISO_DATE);
  const [selectedWeatherSlotId, setSelectedWeatherSlotId] = useState<string>(
    () => state.weatherConfig.slotId,
  );
  const [selectedWeatherTime, setSelectedWeatherTime] = useState<string>(
    () => state.slots.find((s) => s.id === state.weatherConfig.slotId)?.timeLabel ?? '3:00 PM',
  );
  const [selectedTargetSlotId, setSelectedTargetSlotId] = useState<string>(
    () => state.weatherConfig.targetSlotId,
  );

  useEffect(() => {
    const t = setTimeout(() => {
      const satDate = getDefaultSaturdayIsoDate();
      setDefaultWeatherDate(satDate);
      setSelectedWeatherDate((prev) => (prev === DEFAULT_SATURDAY_ISO_DATE ? satDate : prev));
    }, 0);
    return () => clearTimeout(t);
  }, []);

  // Sync away from Rules tab whenever shared OwnerTab changes externally
  useEffect(() => {
    const t = setTimeout(() => {
      setViewingRulesTab(false);
    }, 0);
    return () => clearTimeout(t);
  }, [activeOwnerTab]);

  const selectCoreTab = (tab: OwnerTabId) => {
    setViewingRulesTab(false);
    setActiveOwnerTab(tab);
  };

  const activityById = useMemo(
    () => new Map(state.activities.map((a) => [a.id, a])),
    [state.activities],
  );
  const slotById = useMemo(
    () => new Map(state.slots.map((s) => [s.id, s])),
    [state.slots],
  );

  // Derived Saturday Metrics
  const pendingEscalations = state.escalations.filter((e) => e.status === 'pending');
  const pendingCallbacks = state.callbacks.filter((c) => c.status === 'pending');
  const pendingCallbackCustomerIds = useMemo(
    () => new Set(pendingCallbacks.map((cb) => cb.customerId)),
    [pendingCallbacks],
  );

  const openSatSlots = state.slots.filter((s) => s.dayLabel === 'Sat' && s.status === 'open');
  const emptySeatsToday = openSatSlots.reduce((sum, s) => sum + seatsLeft(s), 0);

  const totalHeldSeats = state.slots.reduce((sum, s) => sum + s.heldSeats, 0);
  const totalBookedSeats = state.slots
    .filter((s) => s.status !== 'cancelled_weather')
    .reduce((sum, s) => sum + s.bookedSeats, 0);

  const satSlotsWithEmptySeats = openSatSlots.filter((s) => seatsLeft(s) > 0);
  const operatorBrand = state.operatorName.split('·')[0]?.trim() || state.operatorName;

  // Derived Weather Cancel Controls (always safe/controlled even across resets)
  const effectiveWeatherSlot = useMemo(
    () =>
      state.slots.find((s) => s.id === selectedWeatherSlotId) ??
      state.slots.find((s) => s.id === state.weatherConfig.slotId) ??
      state.slots[0],
    [selectedWeatherSlotId, state.slots, state.weatherConfig.slotId],
  );

  const uniqueSlotTimes = useMemo(() => {
    const seen = new Set<string>();
    const times: string[] = [];
    for (const slot of state.slots) {
      if (!seen.has(slot.timeLabel)) {
        seen.add(slot.timeLabel);
        times.push(slot.timeLabel);
      }
    }
    return times.sort((a, b) => parseTimeLabelMinutes(a) - parseTimeLabelMinutes(b));
  }, [state.slots]);

  const effectiveWeatherTime = useMemo(() => {
    if (selectedWeatherTime && uniqueSlotTimes.includes(selectedWeatherTime)) {
      return selectedWeatherTime;
    }
    return effectiveWeatherSlot?.timeLabel ?? uniqueSlotTimes[0] ?? '3:00 PM';
  }, [effectiveWeatherSlot?.timeLabel, selectedWeatherTime, uniqueSlotTimes]);

  const effectiveWeatherDate = selectedWeatherDate || defaultWeatherDate;
  const selectedDateFormatted = useMemo(
    () => formatWeatherDateLabel(effectiveWeatherDate),
    [effectiveWeatherDate],
  );

  const openTargetSlotCandidates = useMemo(() => {
    if (!effectiveWeatherSlot) return [];
    return state.slots.filter(
      (s) => s.id !== effectiveWeatherSlot.id && s.status === 'open',
    );
  }, [effectiveWeatherSlot, state.slots]);

  const effectiveTargetSlot = useMemo(() => {
    if (!effectiveWeatherSlot) return undefined;
    if (selectedTargetSlotId === '') return undefined;
    const chosen = openTargetSlotCandidates.find((s) => s.id === selectedTargetSlotId);
    if (chosen) return chosen;
    return getBestRescheduleTargetSlot(state.slots, effectiveWeatherSlot);
  }, [effectiveWeatherSlot, openTargetSlotCandidates, selectedTargetSlotId, state.slots]);

  const effectiveTargetSlotId = effectiveTargetSlot?.id ?? '';
  const selectedWeatherActivityName =
    (effectiveWeatherSlot ? activityById.get(effectiveWeatherSlot.activityId)?.name : undefined) ??
    'Activity';
  const affectedBooked = effectiveWeatherSlot?.bookedSeats ?? 0;
  const affectedHeld = effectiveWeatherSlot?.heldSeats ?? 0;
  const affectedTotal = affectedBooked + affectedHeld;

  // -------------------------------------------------------------------------
  // Actions: Tab 1 (Escalations & Missed Calls)
  // -------------------------------------------------------------------------

  const resolveEscalation = (escalation: Escalation, saveAsFaqRule: boolean) => {
    const rawReply = (replyDrafts[escalation.id] ?? '').trim();
    if (!rawReply) return;

    const timestamp = currentIstLabel();

    updateState((prev) => {
      const otherPendingForSameCustomer = prev.escalations.some(
        (e) =>
          e.id !== escalation.id &&
          e.customerId === escalation.customerId &&
          e.status === 'pending',
      );

      const nextEscalations = prev.escalations.map((e) =>
        e.id === escalation.id
          ? { ...e, status: 'approved' as const, ownerAnswer: rawReply }
          : e,
      );

      const keywords = extractFaqKeywords(escalation.question);

      const nextCustomers = prev.customers.map((c) => {
        if (c.id !== escalation.customerId) return c;

        const ownerMsg: Message = {
          id: buildUniqueMsgId(c.messages, c.id),
          sender: 'owner',
          text: rawReply,
          timestamp,
          tag: 'rule_verified',
          receipt: {
            checked: [`escalation=${escalation.type}`, 'human owner review'],
            decision: saveAsFaqRule
              ? `OWNER_APPROVED_RULE → Sent & indexed [${keywords.slice(0, 3).join(', ')}]`
              : 'OWNER_DIRECT_REPLY → Sent one-off decision',
            boundary: 'Written & approved directly by human operator',
          },
        };

        let nextStage = c.stage;
        if (!otherPendingForSameCustomer && c.stage === 'needs_owner') {
          nextStage =
            c.seatStatus === 'held' && (c.groupSize ?? 0) > 0 ? 'held' : 'enquiry';
        }

        return {
          ...c,
          stage: nextStage,
          messages: [...c.messages, ownerMsg],
        };
      });

      let nextApprovedFaqs = prev.approvedFaqs;
      if (saveAsFaqRule) {
        const newFaq: ApprovedFaq = {
          id: `faq-owner-${prev.approvedFaqs.length + 1}`,
          keywords: keywords.length > 0 ? keywords : [escalation.question.toLowerCase()],
          questionSummary: escalation.question,
          approvedAnswer: rawReply,
          approvedAt: timestamp,
        };
        nextApprovedFaqs = [...prev.approvedFaqs, newFaq];
      }

      return {
        ...prev,
        escalations: nextEscalations,
        customers: nextCustomers,
        approvedFaqs: nextApprovedFaqs,
      };
    });

    setReplyDrafts((prev) => {
      const copy = { ...prev };
      delete copy[escalation.id];
      return copy;
    });
    setActiveCustomerId(escalation.customerId);
  };

  const handleMissedCallbackReply = (callbackId: string, customerId: string) => {
    const timestamp = currentIstLabel();
    const isBir = state.operatorId === 'bir-skyflyers';
    const text = isBir
      ? 'Morning! Saw your 7:15 AM missed call before our desk opened. Yes, shared 4x4 gypsy transfer from our Chougan landing office up to Billing takeoff is included — please reach Chougan 45 mins prior to your 3:30 PM slot.'
      : 'Morning! Saw your 7:00 AM missed call before our desk opened. Please report at our Tapovan office 30 mins prior to your slot with photo ID — local jeep transfer to the Shivpuri start point is included.';

    updateState((prev) => ({
      ...prev,
      callbacks: prev.callbacks.map((cb) =>
        cb.id === callbackId ? { ...cb, status: 'done' as const } : cb,
      ),
      customers: prev.customers.map((c) => {
        if (c.id !== customerId) return c;
        const msg: Message = {
          id: buildUniqueMsgId(c.messages, c.id),
          sender: 'owner',
          text,
          timestamp,
          tag: 'rule_verified',
          receipt: {
            checked: [
              isBir ? '7:15 AM missed call log' : '7:00 AM missed call log',
              `${c.name} (${c.groupSize ?? 0} pax)`,
            ],
            decision: 'CALLBACK_RESOLVED → Sent reporting & transfer details',
            boundary: 'Triggered explicitly by human owner from Needs Decision',
          },
        };
        return {
          ...c,
          messages: [...c.messages, msg],
        };
      }),
    }));
    setActiveCustomerId(customerId);
  };

  const handleDeferCallback8pm = (callbackId: string, customerId: string) => {
    updateState((prev) => ({
      ...prev,
      callbacks: prev.callbacks.map((cb) =>
        cb.id === callbackId ? { ...cb, status: 'done' as const } : cb,
      ),
      customers: prev.customers.map((c) =>
        c.id === customerId ? { ...c, stage: 'callback_8pm' as const } : c,
      ),
    }));
  };

  // -------------------------------------------------------------------------
  // Actions: Tab 2 (Empty Seat Rescue)
  // -------------------------------------------------------------------------

  const handleSendSlotFollowUp = (slot: Slot, activity: Activity, customer: Customer) => {
    const empty = seatsLeft(slot);
    if (empty <= 0) return;

    const firstName = customer.name.split(/[\s(]+/)[0] ?? 'there';
    const seatPhrase = empty === 1 ? '1 open seat' : `${empty} open seats`;
    const holdPronoun = empty === 1 ? 'it' : 'any of them';
    const text = `Hi ${firstName}, quick update from ${operatorBrand}: we have ${seatPhrase} remaining on today's ${slot.dayLabel} ${slot.timeLabel} ${activity.name} (${formatInr(activity.priceInr)}/person). Reply here if you'd like us to hold ${holdPronoun} before check-in closes.`;

    const timestamp = currentIstLabel();
    const key = `${slot.id}:${customer.id}`;

    updateState((prev) => ({
      ...prev,
      customers: prev.customers.map((c) => {
        if (c.id !== customer.id) return c;
        const msg: Message = {
          id: buildUniqueMsgId(c.messages, c.id),
          sender: 'owner',
          text,
          timestamp,
          tag: 'rule_verified',
          receipt: {
            checked: [
              `${slot.dayLabel} ${slot.timeLabel}: ${empty} unsold seats`,
              `${customer.name} unconfirmed lead`,
            ],
            decision: `SLOT_RESCUE_ALERT → Offered ${seatPhrase} @ ${formatInr(activity.priceInr)}/pax`,
            boundary: 'Initiated by owner from Empty Seats rescue board',
          },
        };
        return {
          ...c,
          messages: [...c.messages, msg],
        };
      }),
    }));

    setSentFollowUpKeys((prev) => ({ ...prev, [key]: true }));
    setActiveCustomerId(customer.id);
  };

  // -------------------------------------------------------------------------
  // Actions: Tab 3 (Weather Cancel)
  // -------------------------------------------------------------------------

  const handleWeatherDateChange = (nextDate: string) => {
    setSelectedWeatherDate(nextDate || defaultWeatherDate);
    setRiverPreviewPlan(null);
  };

  const handleWeatherTimeChange = (nextTime: string) => {
    setSelectedWeatherTime(nextTime);
    const matchingSlot =
      state.slots.find(
        (s) =>
          s.timeLabel === nextTime &&
          s.activityId === effectiveWeatherSlot?.activityId &&
          s.status === 'open',
      ) ??
      state.slots.find((s) => s.timeLabel === nextTime && s.status === 'open') ??
      state.slots.find((s) => s.timeLabel === nextTime);

    if (matchingSlot) {
      setSelectedWeatherSlotId(matchingSlot.id);
      const bestTarget = getBestRescheduleTargetSlot(state.slots, matchingSlot);
      setSelectedTargetSlotId(bestTarget?.id ?? '');
    }
    setRiverPreviewPlan(null);
  };

  const handleWeatherSlotChange = (nextSlotId: string) => {
    setSelectedWeatherSlotId(nextSlotId);
    const matchingSlot = state.slots.find((s) => s.id === nextSlotId);
    if (matchingSlot) {
      setSelectedWeatherTime(matchingSlot.timeLabel);
      const bestTarget = getBestRescheduleTargetSlot(state.slots, matchingSlot);
      setSelectedTargetSlotId(bestTarget?.id ?? '');
    }
    setRiverPreviewPlan(null);
  };

  const handleTargetSlotChange = (nextTargetSlotId: string) => {
    setSelectedTargetSlotId(nextTargetSlotId);
    setRiverPreviewPlan(null);
  };

  const handleTriggerRiverRisePreview = () => {
    if (!effectiveWeatherSlot || effectiveWeatherSlot.status === 'cancelled_weather') return;
    const plan = generateWeatherCancelPreview({
      slotId: effectiveWeatherSlot.id,
      targetSlotId: effectiveTargetSlotId,
      date: effectiveWeatherDate,
      time: effectiveWeatherTime,
    });
    setRiverPreviewPlan(plan);
  };

  const handleApproveRiverRise = () => {
    if (!effectiveWeatherSlot) return;
    const firstAffectedCustomerId = riverPreviewPlan?.[0]?.customerId;
    const timestamp = currentIstLabel();

    approveWeatherCancel(
      {
        slotId: effectiveWeatherSlot.id,
        targetSlotId: effectiveTargetSlotId,
        date: effectiveWeatherDate,
        time: effectiveWeatherTime,
      },
      timestamp,
    );
    setRiverPreviewPlan(null);

    if (firstAffectedCustomerId && firstAffectedCustomerId !== 'okghumo-batch-manifest') {
      setActiveCustomerId(firstAffectedCustomerId);
    }
  };

  // -------------------------------------------------------------------------
  // Derived Lists for Tab 4 (8 PM Summary)
  // -------------------------------------------------------------------------

  const needsOwnerCallbackFn = (c: Customer): boolean =>
    c.stage === 'needs_owner' ||
    c.stage === 'callback_8pm' ||
    pendingCallbackCustomerIds.has(c.id);

  const isSafetyBlockedFn = (c: Customer): boolean =>
    c.messages.some((m) => m.tag === 'safety_block');

  const isHeldFn = (c: Customer): boolean =>
    c.stage === 'held' || c.seatStatus === 'held';

  const activeEnquiries = state.customers.filter(
    (c) => c.messages.length > 0 || Boolean(c.activeSlotId) || c.stage !== 'enquiry',
  );

  const filteredSummaryCustomers = activeEnquiries.filter((c) => {
    switch (summaryFilter) {
      case 'owner_callback':
        return needsOwnerCallbackFn(c);
      case 'held':
        return isHeldFn(c);
      case 'safety_blocked':
        return isSafetyBlockedFn(c);
      case 'all':
        return true;
    }
  });

  const decisionBadgeCount = pendingEscalations.length + pendingCallbacks.length;
  const isSelectedSlotCancelled = effectiveWeatherSlot?.status === 'cancelled_weather';
  const weatherTabBadge = formatShortTimeBadge(effectiveWeatherTime);

  const currentTab: OwnerTabId | 'rules' = viewingRulesTab ? 'rules' : activeOwnerTab;

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      {/* A. Whisper-Quiet Utility Top Bar */}
      <header className="flex h-13 shrink-0 items-center justify-between gap-4 border-b border-[#EFECE6] px-8">
        <div className="flex min-w-0 items-center gap-2 text-[13px]">
          <span className="shrink-0 font-semibold tracking-[-0.01em] text-[#141413]">
            OkGhumo
          </span>
          <span className="text-[#D4D2CC]" aria-hidden>
            /
          </span>
          <span className="truncate text-[#75736D]">Ganga Rapid Adventures · Rishikesh</span>
        </div>

        <div className="flex shrink-0 items-center gap-4 text-[12px] text-[#75736D]">
          <span className="hidden items-center gap-1.5 sm:inline-flex">
            <span className="size-1.5 rounded-full bg-emerald-600" aria-hidden />
            <span>Saturday Live</span>
          </span>

          <a
            href="https://3d-thrill.vercel.app/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[12px] font-medium text-[#5C5A55] hover:text-[#141413] transition-colors"
          >
            <span>3D Thrill</span>
            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden />
          </a>

          <button
            type="button"
            onClick={() => {
              const satDate = getDefaultSaturdayIsoDate();
              setDefaultWeatherDate(satDate);
              setReplyDrafts({});
              setSentFollowUpKeys({});
              setRiverPreviewPlan(null);
              setViewingRulesTab(false);
              setSelectedWeatherDate(satDate);
              setSelectedWeatherSlotId(state.weatherConfig.slotId);
              setSelectedWeatherTime(
                state.slots.find((s) => s.id === state.weatherConfig.slotId)?.timeLabel ??
                  '3:00 PM',
              );
              setSelectedTargetSlotId(state.weatherConfig.targetSlotId);
              resetDemo();
            }}
            aria-label="Reset Saturday"
            className="inline-flex items-center gap-1.5 rounded-md py-1 text-[12px] font-medium text-[#75736D] transition-colors hover:text-[#141413] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0E3A2A]"
          >
            <RotateCcw className="size-[13px]" aria-hidden />
            <span>Reset</span>
          </button>
        </div>
      </header>

      {/* B. Editorial Header + Inline Typographic Telemetry Strip + Clean Navigation */}
      <div className="shrink-0 bg-white px-8 pt-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <h1 className="text-[22px] font-semibold leading-none tracking-[-0.025em] text-[#141413]">
            Owner Panel
          </h1>

          {/* Minimalist Inline Telemetry Strip (NO boxes, hairline dividers only) */}
          <div className="flex flex-wrap items-center gap-5 tabular-nums">
            <TelemetryFigure
              valueText={String(decisionBadgeCount)}
              label="Needs owner"
              tone={decisionBadgeCount > 0 ? 'amber' : 'neutral'}
              valueAmber={decisionBadgeCount > 0}
              signature={`${pendingEscalations.length}:${pendingCallbacks.length}`}
            />

            <span className="h-7 w-px bg-[#E6E5E0]" aria-hidden />

            <TelemetryFigure
              valueText={String(totalHeldSeats)}
              label="Active holds"
              tone="neutral"
              signature={`${totalHeldSeats}`}
            />

            <span className="h-7 w-px bg-[#E6E5E0]" aria-hidden />

            <TelemetryFigure
              valueText={String(totalBookedSeats)}
              label="Booked today"
              tone="neutral"
              signature={`${totalBookedSeats}`}
            />
          </div>
        </div>

        {/* Clean 5-Item Navigation Bar */}
        <div
          role="tablist"
          aria-label="Owner Panel sections"
          className="mt-6 flex items-center gap-7 overflow-x-auto overflow-y-hidden border-b border-[#E6E5E0] pb-px whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <EditorialTab
            active={currentTab === 'decisions'}
            onClick={() => selectCoreTab('decisions')}
            label="Needs Decision"
            count={String(decisionBadgeCount)}
            attentionDot={decisionBadgeCount > 0}
          />
          <EditorialTab
            active={currentTab === 'summary_8pm'}
            onClick={() => selectCoreTab('summary_8pm')}
            label="8 PM Summary"
            count={String(activeEnquiries.length)}
          />
          <EditorialTab
            active={currentTab === 'empty_seats'}
            onClick={() => selectCoreTab('empty_seats')}
            label="Empty Seats"
            count={String(emptySeatsToday)}
          />
          <EditorialTab
            active={currentTab === 'weather_cancel'}
            onClick={() => selectCoreTab('weather_cancel')}
            label="Weather Cancel"
            count={weatherTabBadge}
          />
          <EditorialTab
            active={currentTab === 'rules'}
            onClick={() => setViewingRulesTab(true)}
            label="Rules"
            count={String(state.approvedFaqs.length)}
          />
        </div>
      </div>

      {/* C. Spacious Focused Content Area */}
      <div className="min-h-0 flex-1 overflow-y-auto px-8 py-7">
        <div className="max-w-[760px] space-y-6">
          {/* =============================================================== */}
          {/* TAB 1: NEEDS DECISION                                           */}
          {/* =============================================================== */}
          {currentTab === 'decisions' && (
            <div className="space-y-6">
              {pendingEscalations.length === 0 && pendingCallbacks.length === 0 ? (
                <div className="py-16 text-center">
                  <div className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-[#F5F5F0]">
                    <Check className="size-5 text-[#0E3A2A]" aria-hidden />
                  </div>
                  <p className="text-[15px] font-medium text-[#141413]">All caught up</p>
                  <p className="mt-1 text-[13px] text-[#75736D]">
                    Discount requests, safety overrides, and new guest questions appear here.
                  </p>
                </div>
              ) : (
                <div className="space-y-5">
                  {pendingEscalations.map((esc) => {
                    const customer = state.customers.find((c) => c.id === esc.customerId);
                    const meta = ESCALATION_STATUS_META[esc.type];
                    const draftValue = replyDrafts[esc.id] ?? '';

                    return (
                      <article
                        key={esc.id}
                        className="space-y-5 rounded-2xl border border-[#E6E5E0] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <h2 className="text-[14.5px] font-semibold text-[#141413]">
                              {esc.customerName}
                            </h2>
                            <span className="text-[12.5px] text-[#8C8A84] tabular-nums">
                              {customer ? `· ${customer.mockPhone} · ` : '· '}
                              {esc.createdAt}
                            </span>
                            <button
                              type="button"
                              onClick={() => setActiveCustomerId(esc.customerId)}
                              className="inline-flex items-center gap-0.5 text-[12px] font-medium text-[#0E3A2A] hover:underline"
                            >
                              <span>View chat</span>
                              <ArrowUpRight className="size-3" aria-hidden />
                            </button>
                          </div>

                          <span
                            className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${meta.textClass}`}
                          >
                            <span className={`size-1.5 rounded-full ${meta.dotClass}`} aria-hidden />
                            <span>{meta.label}</span>
                          </span>
                        </div>

                        {/* Soft Inset Quoted Message */}
                        <p className="rounded-xl bg-[#F7F7F4] px-4 py-3.5 text-[14px] leading-relaxed text-[#141413]">
                          “{esc.question}”
                        </p>

                        {/* Quick-Fill Chips + Reply Composer */}
                        <div className="space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label
                              htmlFor={`reply-${esc.id}`}
                              className="text-[12px] font-medium text-[#5C5A55]"
                            >
                              Reply on WhatsApp
                            </label>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  setReplyDrafts((prev) => ({
                                    ...prev,
                                    [esc.id]: quickFillPresetReply('fixed_rate', esc),
                                  }))
                                }
                                className="rounded-full bg-[#F7F7F4] px-3 py-1.5 text-[11.5px] text-[#5C5A55] transition-colors hover:bg-[#EFEFE9]"
                              >
                                Fixed rate
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setReplyDrafts((prev) => ({
                                    ...prev,
                                    [esc.id]: quickFillPresetReply('group_offer', esc),
                                  }))
                                }
                                className="rounded-full bg-[#F7F7F4] px-3 py-1.5 text-[11.5px] text-[#5C5A55] transition-colors hover:bg-[#EFEFE9]"
                              >
                                Group offer
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setReplyDrafts((prev) => ({
                                    ...prev,
                                    [esc.id]: quickFillPresetReply('confirm_hold', esc),
                                  }))
                                }
                                className="rounded-full bg-[#F7F7F4] px-3 py-1.5 text-[11.5px] text-[#5C5A55] transition-colors hover:bg-[#EFEFE9]"
                              >
                                Confirm hold
                              </button>
                            </div>
                          </div>

                          <textarea
                            id={`reply-${esc.id}`}
                            rows={2}
                            value={draftValue}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({
                                ...prev,
                                [esc.id]: e.target.value,
                              }))
                            }
                            placeholder="Write reply to send straight to WhatsApp..."
                            className="w-full rounded-xl border border-[#E6E5E0] bg-[#FAFAF8] px-3.5 py-2.5 text-[13.5px] text-[#141413] placeholder:text-[#A3A19B] transition-colors focus:border-[#141413] focus:bg-white focus:outline-none"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2.5">
                          <button
                            type="button"
                            disabled={!draftValue.trim()}
                            onClick={() => resolveEscalation(esc, false)}
                            className="rounded-lg px-4 py-2 text-[13px] font-medium text-[#5C5A55] transition-colors hover:bg-[#F5F5F0] hover:text-[#141413] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            Send once
                          </button>

                          <button
                            type="button"
                            disabled={!draftValue.trim()}
                            onClick={() => resolveEscalation(esc, true)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E3A2A] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#09281D] disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            <Check className="size-3.5" aria-hidden />
                            <span>Approve &amp; teach desk</span>
                          </button>
                        </div>
                      </article>
                    );
                  })}

                  {pendingCallbacks.map((cb) => (
                    <article
                      key={cb.id}
                      className="space-y-4 rounded-2xl border border-[#E6E5E0] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <PhoneMissed className="size-4 shrink-0 text-[#B45309]" aria-hidden />
                          <h2 className="text-[14.5px] font-semibold text-[#141413]">
                            {cb.customerName}
                          </h2>
                          <span className="text-[12.5px] text-[#8C8A84] tabular-nums">
                            · {cb.mockPhone}
                          </span>
                          <button
                            type="button"
                            onClick={() => setActiveCustomerId(cb.customerId)}
                            className="inline-flex items-center gap-0.5 text-[12px] font-medium text-[#0E3A2A] hover:underline"
                          >
                            <span>View chat</span>
                            <ArrowUpRight className="size-3" aria-hidden />
                          </button>
                        </div>

                        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#B45309] tabular-nums">
                          <span className="size-1.5 rounded-full bg-[#B45309]" aria-hidden />
                          <span>Missed · {cb.missedAt}</span>
                        </span>
                      </div>

                      <p className="rounded-xl bg-[#F7F7F4] px-4 py-3 text-[13px] leading-relaxed text-[#5C5A55]">
                        {cb.note}
                      </p>

                      <div className="flex flex-wrap items-center justify-end gap-2.5">
                        <button
                          type="button"
                          onClick={() => handleDeferCallback8pm(cb.id, cb.customerId)}
                          className="inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-medium text-[#5C5A55] transition-colors hover:bg-[#F5F5F0] hover:text-[#141413]"
                        >
                          <Clock className="size-3.5" aria-hidden />
                          <span>Move to 8 PM list</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleMissedCallbackReply(cb.id, cb.customerId)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E3A2A] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#09281D]"
                        >
                          <Send className="size-3.5" aria-hidden />
                          <span>Send reporting info</span>
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 2: EMPTY SEATS (Editorial Ledger)                           */}
          {/* =============================================================== */}
          {currentTab === 'empty_seats' && (
            <div>
              {satSlotsWithEmptySeats.length === 0 ? (
                <div className="py-16 text-center">
                  <div className="mx-auto mb-3 flex size-10 items-center justify-center rounded-full bg-[#F5F5F0]">
                    <Check className="size-5 text-[#0E3A2A]" aria-hidden />
                  </div>
                  <p className="text-[15px] font-medium text-[#141413]">All Saturday slots full</p>
                  <p className="mt-1 text-[13px] text-[#75736D]">
                    Every open Saturday departure is currently booked or held.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-[#EFECE6] border-t border-b border-[#EFECE6] tabular-nums">
                  {satSlotsWithEmptySeats.map((slot) => {
                    const activity = activityById.get(slot.activityId);
                    if (!activity) return null;

                    const empty = seatsLeft(slot);
                    const deadRevInr = empty * activity.priceInr;

                    const matchingLeads = state.customers.filter((c) => {
                      if (c.seatStatus === 'confirmed') return false;
                      if (c.activeSlotId === slot.id) return false;
                      if (c.activeActivityId === slot.activityId) return true;
                      return !c.activeActivityId && c.stage !== 'rescheduled';
                    });

                    const primaryLead =
                      matchingLeads.find((l) => !sentFollowUpKeys[`${slot.id}:${l.id}`]) ??
                      matchingLeads[0];
                    const primaryFollowUpSent = Boolean(
                      primaryLead && sentFollowUpKeys[`${slot.id}:${primaryLead.id}`],
                    );

                    const seatBlocks = Array.from({ length: slot.capacity }, (_, idx) => {
                      if (idx < slot.bookedSeats) return 'booked' as const;
                      if (idx < slot.bookedSeats + slot.heldSeats) return 'held' as const;
                      return 'empty' as const;
                    });

                    return (
                      <div key={slot.id} className="flex flex-col gap-3.5 py-5">
                        <div className="flex flex-wrap items-baseline justify-between gap-4">
                          <div className="flex flex-wrap items-baseline">
                            <h2 className="text-[14.5px] font-semibold text-[#141413]">
                              {activity.name}
                            </h2>
                            <span className="ml-2.5 text-[13px] text-[#5C5A55]">
                              {slot.dayLabel} {slot.timeLabel}
                            </span>
                            <span className="ml-1.5 text-[12.5px] text-[#8C8A84]">
                              · {formatInr(activity.priceInr)}
                            </span>
                          </div>

                          <span className="text-[13px] font-medium text-[#B45309]">
                            {empty} empty · {formatInr(deadRevInr)} at risk
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div className="flex flex-wrap items-center gap-3">
                            <div
                              className="flex flex-wrap items-center gap-1.5"
                              role="img"
                              aria-label={`Seat map: ${slot.bookedSeats} booked, ${slot.heldSeats} AI provisional holds, ${empty} empty seats at risk out of ${slot.capacity}`}
                            >
                              {seatBlocks.map((kind, idx) => (
                                <span
                                  key={idx}
                                  title={
                                    kind === 'booked'
                                      ? `Seat ${idx + 1}: Booked`
                                      : kind === 'held'
                                        ? `Seat ${idx + 1}: AI Provisional Hold`
                                        : `Seat ${idx + 1}: Empty Seat at Risk`
                                  }
                                  className={`flex size-5 items-center justify-center rounded-[5px] text-[10px] font-medium ${
                                    kind === 'booked'
                                      ? 'bg-[#0E3A2A] text-white'
                                      : kind === 'held'
                                        ? 'bg-[#D8EDE4] text-[#0E3A2A]'
                                        : 'border border-dashed border-[#D6D4CC] bg-[#F7F7F4] text-[#8C8A84]'
                                  }`}
                                >
                                  {idx + 1}
                                </span>
                              ))}
                            </div>

                            <span className="text-[11.5px] text-[#8C8A84]">
                              {slot.bookedSeats} booked · {slot.heldSeats} held · {empty} open
                            </span>
                          </div>

                          <button
                            type="button"
                            disabled={!primaryLead}
                            onClick={() => {
                              if (primaryLead) {
                                handleSendSlotFollowUp(slot, activity, primaryLead);
                              }
                            }}
                            title={
                              primaryLead
                                ? `Send WhatsApp slot alert to ${primaryLead.name}`
                                : 'No open guest thread to alert'
                            }
                            className={`shrink-0 rounded-lg border px-3.5 py-1.5 text-[12.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${
                              primaryFollowUpSent
                                ? 'border-[#0E3A2A]/25 bg-[#F4F8F6] text-[#0E3A2A]'
                                : 'border-[#E6E5E0] bg-white text-[#141413] hover:border-[#141413] hover:bg-[#FAFAF8]'
                            }`}
                          >
                            {primaryFollowUpSent ? 'Slot alert sent' : 'Send slot alert'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 3: WEATHER CANCEL (Authoritative Safety Panel)              */}
          {/* =============================================================== */}
          {currentTab === 'weather_cancel' && (
            <div className="space-y-6 tabular-nums">
              <section className="space-y-5 rounded-2xl border border-[#E6E5E0] bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <h2 className="text-[15.5px] font-semibold text-[#141413]">
                      Weather Cancellation Override
                    </h2>
                    <p className="text-[13px] leading-relaxed text-[#5C5A55]">
                      Pause {selectedWeatherActivityName} ({selectedDateFormatted} ·{' '}
                      {effectiveWeatherTime}) and review drafted reschedule messages before
                      anything is sent.
                    </p>
                  </div>

                  {isSelectedSlotCancelled ? (
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-[#9B1C1C]">
                      <span className="size-1.5 rounded-full bg-[#9B1C1C]" aria-hidden />
                      <span>Cancelled</span>
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1.5 text-[12px] font-medium text-[#0E3A2A]">
                      <span className="size-1.5 rounded-full bg-[#0E3A2A]" aria-hidden />
                      <span>
                        Open · {affectedBooked}/{effectiveWeatherSlot?.capacity ?? 12} booked
                      </span>
                    </span>
                  )}
                </div>

                {/* Date, Time & Slot Selector Grid */}
                <div className="my-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label
                      htmlFor="weather-date-select"
                      className="mb-1.5 block text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#8C8A84]"
                    >
                      Date
                    </label>
                    <input
                      id="weather-date-select"
                      type="date"
                      value={effectiveWeatherDate}
                      onChange={(e) => handleWeatherDateChange(e.target.value)}
                      className="w-full rounded-lg border border-[#E6E5E0] bg-[#FAFAF8] px-3 py-2 text-[13px] text-[#141413] focus:outline-none focus:ring-1 focus:ring-[#141413]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="weather-time-select"
                      className="mb-1.5 block text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#8C8A84]"
                    >
                      Time
                    </label>
                    <select
                      id="weather-time-select"
                      value={effectiveWeatherTime}
                      onChange={(e) => handleWeatherTimeChange(e.target.value)}
                      className="w-full rounded-lg border border-[#E6E5E0] bg-[#FAFAF8] px-3 py-2 text-[13px] text-[#141413] focus:outline-none focus:ring-1 focus:ring-[#141413]"
                    >
                      {uniqueSlotTimes.map((time) => (
                        <option key={time} value={time}>
                          {time}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor="weather-slot-select"
                      className="mb-1.5 block text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#8C8A84]"
                    >
                      Slot
                    </label>
                    <select
                      id="weather-slot-select"
                      value={effectiveWeatherSlot?.id ?? ''}
                      onChange={(e) => handleWeatherSlotChange(e.target.value)}
                      className="w-full rounded-lg border border-[#E6E5E0] bg-[#FAFAF8] px-3 py-2 text-[13px] text-[#141413] focus:outline-none focus:ring-1 focus:ring-[#141413]"
                    >
                      {state.slots.map((slot) => {
                        const actName = activityById.get(slot.activityId)?.name ?? 'Activity';
                        const occupied = slot.bookedSeats + slot.heldSeats;
                        return (
                          <option key={slot.id} value={slot.id}>
                            {actName} · {slot.dayLabel} {slot.timeLabel} ({occupied}/
                            {slot.capacity})
                            {slot.status === 'cancelled_weather' ? ' · Cancelled' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>

                {/* Minimal 3-Column Inline Readout */}
                <div className="flex flex-wrap items-start gap-7 border-t border-b border-[#EFECE6] py-4">
                  <div>
                    <p className="text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#8C8A84]">
                      Batch
                    </p>
                    <p className="mt-1 text-[14px] font-semibold text-[#141413]">
                      {selectedDateFormatted} · {effectiveWeatherTime}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-[#75736D]">
                      {selectedWeatherActivityName} ·{' '}
                      {effectiveWeatherSlot
                        ? `${effectiveWeatherSlot.dayLabel} ${effectiveWeatherSlot.timeLabel}`
                        : 'Sat 3:00 PM'}
                    </p>
                  </div>

                  <span className="mt-1 hidden h-8 w-px bg-[#E6E5E0] sm:inline-block" aria-hidden />

                  <div>
                    <p className="text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#8C8A84]">
                      Affected
                    </p>
                    <p className="mt-1 text-[14px] font-semibold text-[#141413]">
                      {affectedTotal} {affectedTotal === 1 ? 'seat' : 'seats'}
                      <span className="ml-1.5 text-[12px] font-normal text-[#75736D]">
                        ({affectedBooked} booked · {affectedHeld} held)
                      </span>
                    </p>
                  </div>

                  <span className="mt-1 hidden h-8 w-px bg-[#E6E5E0] sm:inline-block" aria-hidden />

                  <div className="min-w-[210px] flex-1">
                    <label
                      htmlFor="weather-target-slot-select"
                      className="block text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#8C8A84]"
                    >
                      Target
                    </label>
                    <p
                      className={`mt-1 text-[14px] font-semibold ${
                        effectiveTargetSlot ? 'text-[#0E3A2A]' : 'text-[#B45309]'
                      }`}
                    >
                      {effectiveTargetSlot
                        ? `${effectiveTargetSlot.dayLabel} ${effectiveTargetSlot.timeLabel}`
                        : 'Full refund / callback'}
                      <span className="ml-1.5 text-[12px] font-normal text-[#75736D]">
                        {effectiveTargetSlot
                          ? `(${seatsLeft(effectiveTargetSlot)} free)`
                          : '(No open target slot)'}
                      </span>
                    </p>
                    <select
                      id="weather-target-slot-select"
                      aria-label="Reschedule Target Slot"
                      value={effectiveTargetSlotId}
                      onChange={(e) => handleTargetSlotChange(e.target.value)}
                      disabled={isSelectedSlotCancelled}
                      className="mt-2 w-full max-w-[270px] rounded-lg border border-[#E6E5E0] bg-[#FAFAF8] px-2.5 py-1.5 text-[12px] text-[#141413] focus:outline-none focus:ring-1 focus:ring-[#141413] disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <option value="">None (Full refund / callback)</option>
                      {openTargetSlotCandidates.map((slot) => {
                        const actName = activityById.get(slot.activityId)?.name ?? 'Activity';
                        return (
                          <option key={slot.id} value={slot.id}>
                            {actName} · {slot.dayLabel} {slot.timeLabel} ({seatsLeft(slot)} free)
                          </option>
                        );
                      })}
                    </select>
                  </div>
                </div>

                {isSelectedSlotCancelled ? (
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="space-y-1 text-[13px]">
                      <p className="inline-flex items-center gap-1.5 font-medium text-[#9B1C1C]">
                        <TriangleAlert className="size-3.5" aria-hidden />
                        <span>
                          {selectedWeatherActivityName} ({selectedDateFormatted} ·{' '}
                          {effectiveWeatherTime}) is marked Cancelled.
                        </span>
                      </p>
                      <p className="text-[#5C5A55]">
                        Affected guests notified on WhatsApp. Pick another open slot above if needed.
                      </p>
                    </div>

                    <button
                      type="button"
                      disabled
                      className="shrink-0 cursor-not-allowed rounded-lg bg-[#9B1C1C]/45 px-4 py-2.5 text-[13px] font-medium text-white"
                    >
                      Slot Already Cancelled
                    </button>
                  </div>
                ) : (
                  !riverPreviewPlan && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handleTriggerRiverRisePreview}
                        className="rounded-lg bg-[#9B1C1C] px-4 py-2.5 text-[13px] font-medium text-white transition-colors hover:bg-[#7F1D1D]"
                      >
                        Trigger {effectiveWeatherTime} Weather Cancellation
                      </button>
                    </div>
                  )
                )}
              </section>

              {/* Structured Hairline Approval Preview */}
              {riverPreviewPlan && !isSelectedSlotCancelled && (
                <section className="overflow-hidden rounded-2xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFECE6] px-6 py-4">
                    <span className="inline-flex items-center gap-2 text-[12.5px] font-medium text-[#B45309]">
                      <span className="size-1.5 rounded-full bg-[#B45309]" aria-hidden />
                      <span>Nothing sent yet — review drafted messages below before approval.</span>
                    </span>
                    <span className="text-[12px] text-[#8C8A84]">
                      {riverPreviewPlan.length}{' '}
                      {riverPreviewPlan.length === 1 ? 'group' : 'groups'}
                    </span>
                  </div>

                  {riverPreviewPlan.length === 0 ? (
                    <p className="px-6 py-5 text-[13px] text-[#5C5A55]">
                      No active customer threads assigned to this slot. Approving will close it for
                      new bookings.
                    </p>
                  ) : (
                    <div className="overflow-x-auto px-6">
                      <table className="w-full border-collapse text-left">
                        <thead>
                          <tr className="border-b border-[#E6E5E0] text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#8C8A84]">
                            <th className="py-3 pr-4">Group</th>
                            <th className="py-3 pr-4">Move</th>
                            <th className="py-3">Drafted WhatsApp Notice</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EFECE6] text-[13px]">
                          {riverPreviewPlan.map((item) => (
                            <tr key={item.customerId} className="align-top">
                              <td className="py-3.5 pr-4 whitespace-nowrap">
                                <p className="font-medium text-[#141413]">{item.customerName}</p>
                                <p className="mt-0.5 text-[11.5px] text-[#8C8A84]">
                                  {item.groupSize} {item.groupSize === 1 ? 'seat' : 'seats'}
                                </p>
                              </td>
                              <td className="py-3.5 pr-4 whitespace-nowrap">
                                <span
                                  className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
                                    item.suggestedSlotId ? 'text-[#0E3A2A]' : 'text-[#B45309]'
                                  }`}
                                >
                                  <span
                                    className={`size-1.5 rounded-full ${
                                      item.suggestedSlotId ? 'bg-[#0E3A2A]' : 'bg-[#B45309]'
                                    }`}
                                    aria-hidden
                                  />
                                  <span>
                                    {effectiveWeatherSlot
                                      ? `${effectiveWeatherSlot.dayLabel} ${effectiveWeatherTime}`
                                      : effectiveWeatherTime}{' '}
                                    → {item.suggestedSlotLabel}
                                  </span>
                                </span>
                              </td>
                              <td className="py-3.5 leading-relaxed text-[#5C5A55]">
                                {item.draftedMessage}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-[#EFECE6] px-6 py-4">
                    <button
                      type="button"
                      onClick={() => setRiverPreviewPlan(null)}
                      className="rounded-lg px-4 py-2 text-[13px] font-medium text-[#5C5A55] transition-colors hover:bg-[#F5F5F0] hover:text-[#141413]"
                    >
                      Cancel
                    </button>

                    <button
                      type="button"
                      onClick={handleApproveRiverRise}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#0E3A2A] px-4 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#09281D]"
                    >
                      <Check className="size-3.5" aria-hidden />
                      <span>Approve &amp; notify all</span>
                    </button>
                  </div>
                </section>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 4: 8 PM SUMMARY (Mercury-Style Minimal Table)               */}
          {/* =============================================================== */}
          {currentTab === 'summary_8pm' && (
            <div className="space-y-5 tabular-nums">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div
                  className="flex flex-wrap items-center gap-1.5"
                  role="group"
                  aria-label="Filter summary"
                >
                  <SummaryFilterChip
                    active={summaryFilter === 'all'}
                    onClick={() => setSummaryFilter('all')}
                    label={`All (${activeEnquiries.length})`}
                  />
                  <SummaryFilterChip
                    active={summaryFilter === 'owner_callback'}
                    onClick={() => setSummaryFilter('owner_callback')}
                    label={`Needs callback (${activeEnquiries.filter(needsOwnerCallbackFn).length})`}
                  />
                  <SummaryFilterChip
                    active={summaryFilter === 'held'}
                    onClick={() => setSummaryFilter('held')}
                    label={`Held (${activeEnquiries.filter(isHeldFn).length})`}
                  />
                  <SummaryFilterChip
                    active={summaryFilter === 'safety_blocked'}
                    onClick={() => setSummaryFilter('safety_blocked')}
                    label={`Safety blocked (${activeEnquiries.filter(isSafetyBlockedFn).length})`}
                  />
                </div>

                <span className="text-[11.5px] text-[#8C8A84]">Click row to inspect chat</span>
              </div>

              {filteredSummaryCustomers.length === 0 ? (
                <div className="border-t border-[#EFECE6] py-14 text-center text-[13px] text-[#75736D]">
                  {activeEnquiries.length === 0
                    ? 'No WhatsApp enquiries logged yet — start a conversation on the left phone.'
                    : 'No guests match this filter.'}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead>
                      <tr className="border-b border-[#E6E5E0] text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#8C8A84]">
                        <th className="pb-3 pr-4">Guest</th>
                        <th className="pb-3 pr-4">Activity &amp; Slot</th>
                        <th className="pb-3 pr-4 text-right">Group &amp; Quote</th>
                        <th className="pb-3 pr-4">Status</th>
                        <th className="pb-3">Follow-up</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFECE6] text-[13px]">
                      {filteredSummaryCustomers.map((customer) => {
                        const activity = customer.activeActivityId
                          ? activityById.get(customer.activeActivityId)
                          : undefined;
                        const slot = customer.activeSlotId
                          ? slotById.get(customer.activeSlotId)
                          : undefined;

                        const ownerFollowUp = needsOwnerCallbackFn(customer);
                        const safetyBlocked = isSafetyBlockedFn(customer);
                        const isSelected = customer.id === activeCustomerId;

                        return (
                          <tr
                            key={customer.id}
                            onClick={() => setActiveCustomerId(customer.id)}
                            className={`cursor-pointer transition-colors hover:bg-[#FAFAF8] ${
                              isSelected ? 'bg-[#F7F7F4]' : ''
                            }`}
                          >
                            <td className="py-3.5 pr-4 align-top whitespace-nowrap">
                              <p className="font-medium text-[#141413]">{customer.name}</p>
                              <p className="mt-0.5 text-[11.5px] text-[#8C8A84]">
                                {customer.mockPhone}
                              </p>
                            </td>

                            <td className="py-3.5 pr-4 align-top whitespace-nowrap">
                              {activity && slot ? (
                                <>
                                  <p className="font-medium text-[#141413]">
                                    {activity.name.replace('River ', '')}
                                  </p>
                                  <p className="mt-0.5 text-[11.5px] text-[#8C8A84]">
                                    {slot.dayLabel} {slot.timeLabel}
                                  </p>
                                </>
                              ) : safetyBlocked ? (
                                <span className="text-[12.5px] font-medium text-[#9B1C1C]">
                                  Blocked pre-booking
                                </span>
                              ) : (
                                <span className="text-[#8C8A84]">—</span>
                              )}
                            </td>

                            <td className="py-3.5 pr-4 text-right align-top whitespace-nowrap">
                              <p className="font-medium text-[#141413]">
                                {customer.groupSize ? `${customer.groupSize} pax` : '—'}
                              </p>
                              {customer.quotedTotalInr ? (
                                <p className="mt-0.5 text-[11.5px] text-[#75736D]">
                                  {formatInr(customer.quotedTotalInr)}
                                </p>
                              ) : null}
                            </td>

                            <td className="max-w-[230px] py-3.5 pr-4 align-top">
                              <QuietStatusDot customer={customer} safetyBlocked={safetyBlocked} />
                              <p className="mt-1 text-[11.5px] leading-snug text-[#75736D]">
                                {summarizePromiseMade(customer, activity, slot)}
                              </p>
                            </td>

                            <td className="py-3.5 align-top whitespace-nowrap">
                              {ownerFollowUp ? (
                                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#B45309]">
                                  <span className="size-1.5 rounded-full bg-[#B45309]" aria-hidden />
                                  <span>Owner callback</span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#0E3A2A]">
                                  <span className="size-1.5 rounded-full bg-[#0E3A2A]" aria-hidden />
                                  <span>Auto-handled</span>
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* TAB 5: RULES (Clean Owner-Approved FAQ Ledger)                  */}
          {/* =============================================================== */}
          {currentTab === 'rules' && (
            <div className="space-y-4">
              <div className="flex items-baseline justify-between gap-4">
                <div>
                  <h2 className="text-[15px] font-medium text-[#141413]">
                    Owner-Approved Rules
                  </h2>
                  <p className="mt-0.5 text-[12.5px] text-[#75736D]">
                    Replies saved via Approve &amp; teach desk automatically answer future guest
                    questions.
                  </p>
                </div>
                <span className="shrink-0 text-[12px] text-[#8C8A84] tabular-nums">
                  {state.approvedFaqs.length} active
                </span>
              </div>

              {state.approvedFaqs.length === 0 ? (
                <div className="border-t border-[#EFECE6] py-14 text-center text-[13px] text-[#75736D]">
                  No owner-approved rules yet.
                </div>
              ) : (
                <ul className="divide-y divide-[#EFECE6] border-t border-b border-[#EFECE6]">
                  {state.approvedFaqs.map((faq) => (
                    <li key={faq.id} className="py-4.5">
                      <div className="flex items-baseline justify-between gap-4">
                        <p className="text-[14px] font-medium text-[#141413]">
                          {faq.questionSummary}
                        </p>
                        <span className="shrink-0 text-[11.5px] text-[#8C8A84] tabular-nums">
                          {faq.approvedAt}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-[#5C5A55]">
                        {faq.approvedAnswer}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Minimalist Subcomponents
// ---------------------------------------------------------------------------

function TelemetryFigure({
  valueText,
  label,
  tone,
  valueAmber = false,
  signature,
}: {
  valueText: string;
  label: string;
  tone: 'amber' | 'neutral';
  valueAmber?: boolean;
  signature: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const prevSigRef = useRef<string>(signature);

  useEffect(() => {
    if (prevSigRef.current !== signature) {
      prevSigRef.current = signature;
      containerRef.current?.animate([{ opacity: 0.45 }, { opacity: 1 }], {
        duration: 900,
        easing: 'ease-out',
      });
    }
  }, [signature]);

  return (
    <div ref={containerRef} className="text-left">
      <p
        className={`text-[18px] font-semibold leading-none tracking-[-0.02em] ${
          valueAmber ? 'text-[#B45309]' : 'text-[#141413]'
        }`}
      >
        {valueText}
      </p>
      <p
        className={`mt-1 text-[11px] leading-none ${
          tone === 'amber' ? 'text-[#B45309]' : 'text-[#75736D]'
        }`}
      >
        {label}
      </p>
    </div>
  );
}

function EditorialTab({
  active,
  onClick,
  label,
  count,
  attentionDot = false,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  count: string;
  attentionDot?: boolean;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={`-mb-px flex shrink-0 cursor-pointer items-center gap-2 rounded-sm border-b-[1.5px] px-0.5 pb-3 text-[13px] whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-zinc-300 tabular-nums ${
        active
          ? 'border-[#141413] font-medium text-[#141413]'
          : 'border-transparent font-normal text-[#75736D] hover:text-[#141413]'
      }`}
    >
      <span>{label}</span>
      {attentionDot && <span className="size-1.5 rounded-full bg-[#D97706]" aria-hidden />}
      <span className="text-[11.5px] text-[#8C8A84]">{count}</span>
    </button>
  );
}

function SummaryFilterChip({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1 text-[12px] transition-colors ${
        active
          ? 'bg-[#141413] font-medium text-white'
          : 'bg-[#F7F7F4] text-[#5C5A55] hover:bg-[#EFEFE9] hover:text-[#141413]'
      }`}
    >
      {label}
    </button>
  );
}

function QuietStatusDot({
  customer,
  safetyBlocked,
}: {
  customer: Customer;
  safetyBlocked: boolean;
}) {
  if (safetyBlocked && !customer.activeSlotId) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#9B1C1C]">
        <span className="size-1.5 rounded-full bg-[#9B1C1C]" aria-hidden />
        <span>Safety blocked</span>
      </span>
    );
  }

  switch (customer.stage) {
    case 'held':
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#0E3A2A]">
          <span className="size-1.5 rounded-full bg-[#0E3A2A]" aria-hidden />
          <span>Seats held</span>
        </span>
      );
    case 'needs_owner':
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#B45309]">
          <span className="size-1.5 rounded-full bg-[#B45309]" aria-hidden />
          <span>Needs owner</span>
        </span>
      );
    case 'callback_8pm':
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#B45309]">
          <span className="size-1.5 rounded-full bg-[#B45309]" aria-hidden />
          <span>8 PM callback</span>
        </span>
      );
    case 'rescheduled':
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#0E3A2A]">
          <span className="size-1.5 rounded-full bg-[#0E3A2A]" aria-hidden />
          <span>Rescheduled</span>
        </span>
      );
    case 'enquiry':
      if (customer.seatStatus === 'confirmed') {
        return (
          <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#0E3A2A]">
            <span className="size-1.5 rounded-full bg-[#0E3A2A]" aria-hidden />
            <span>Confirmed</span>
          </span>
        );
      }
      return (
        <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[#75736D]">
          <span className="size-1.5 rounded-full bg-[#8C8A84]" aria-hidden />
          <span>Enquiry</span>
        </span>
      );
  }
}
