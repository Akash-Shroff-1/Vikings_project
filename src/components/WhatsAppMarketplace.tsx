'use client';

import { useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDownCircle,
  ArrowLeft,
  Camera,
  Car,
  Compass,
  Minus,
  Mountain,
  Plus,
  Waves,
  X,
} from 'lucide-react';
import { formatInr, seatsLeft } from '@/lib/format';
import type { Activity, AppState, Slot } from '@/lib/types';

type CatalogFilter = 'all' | 'slots' | 'addons';

interface AddonItem {
  id: string;
  imageSrc: string;
  title: string;
  metaLabel: string;
  prompt: string;
  kind: 'camera' | 'pickup';
}

const RISHIKESH_ADDONS: readonly AddonItem[] = [
  {
    id: 'addon-gopro',
    imageSrc: '/marketplace/gopro-reel.jpg',
    title: 'GoPro Action Reel',
    metaLabel: '₹500 · Helmet mount',
    prompt: 'Can we add the GoPro Action Reel (₹500) to our booking?',
    kind: 'camera',
  },
  {
    id: 'addon-pickup',
    imageSrc: '/marketplace/hotel-pickup.jpg',
    title: 'Riverside Hotel Pickup',
    metaLabel: 'Custom · Ask owner',
    prompt: 'Do you offer riverside hotel pickup from Tapovan and what does it cost?',
    kind: 'pickup',
  },
];

const ACTIVITY_IMAGE_BY_ID: Record<string, string> = {
  'rafting-16km': '/marketplace/rafting.jpg',
  'bungee-83m': '/marketplace/bungee.jpg',
  'cliff-jump': '/marketplace/cliff-jumping.jpg',
};

function getActivityImageSrc(activity: Activity): string {
  const normalizedId = activity.id.trim().toLowerCase();
  if (ACTIVITY_IMAGE_BY_ID[normalizedId]) {
    return ACTIVITY_IMAGE_BY_ID[normalizedId];
  }

  const key = `${normalizedId} ${activity.name.toLowerCase()}`;
  if (key.includes('raft')) return '/marketplace/rafting.jpg';
  if (key.includes('bungee')) return '/marketplace/bungee.jpg';
  if (key.includes('cliff')) return '/marketplace/cliff-jumping.jpg';
  return `/marketplace/${normalizedId}.jpg`;
}

function ActivityGlyph({ activity, className = 'size-4' }: { activity: Activity; className?: string }) {
  const key = `${activity.id} ${activity.name}`.toLowerCase();
  if (key.includes('raft')) {
    return <Waves className={className} aria-hidden />;
  }
  if (key.includes('bungee')) {
    return <ArrowDownCircle className={className} aria-hidden />;
  }
  if (key.includes('cliff')) {
    return <Compass className={className} aria-hidden />;
  }
  return <Mountain className={className} aria-hidden />;
}

function MarketplacePhoto({
  imageSrc,
  alt,
  imgClassName,
  fallback,
  showScrim = false,
}: {
  imageSrc: string;
  alt: string;
  imgClassName: string;
  fallback: ReactNode;
  showScrim?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (failedSrc === imageSrc) {
    return (
      <div className="flex h-full w-full items-center justify-center bg-[#F3F5F2] text-[#0E3A2A]">
        {fallback}
      </div>
    );
  }

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        key={imageSrc}
        src={imageSrc}
        alt={alt}
        onError={() => setFailedSrc(imageSrc)}
        className={imgClassName}
      />
      {showScrim && (
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent"
          aria-hidden
        />
      )}
    </>
  );
}

interface WhatsAppMarketplaceProps {
  state: AppState;
  isSending: boolean;
  onClose: () => void;
  onSend: (message: string) => void;
}

export function WhatsAppMarketplace({
  state,
  isSending,
  onClose,
  onSend,
}: WhatsAppMarketplaceProps) {
  const [filter, setFilter] = useState<CatalogFilter>('all');
  const [selectedActivity, setSelectedActivity] = useState<Activity | null>(null);
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null);
  const [guestCount, setGuestCount] = useState<number>(2);

  const operatorShortName =
    state.operatorName.split('·')[0]?.trim() || 'Ganga Rapid Adventures';

  const totalEmptySeats = state.slots.reduce((sum, slot) => sum + seatsLeft(slot), 0);

  const openQuickHold = (activity: Activity, preferredSlotId?: string) => {
    const actSlots = state.slots.filter((s) => s.activityId === activity.id);
    const firstOpen = actSlots.find((s) => seatsLeft(s) > 0);
    const chosenSlot =
      (preferredSlotId
        ? actSlots.find((s) => s.id === preferredSlotId && seatsLeft(s) > 0)
        : undefined) ?? firstOpen;

    setSelectedActivity(activity);
    setSelectedSlotId(chosenSlot?.id ?? null);
    setGuestCount(2);
  };

  const closeQuickHold = () => {
    setSelectedActivity(null);
    setSelectedSlotId(null);
  };

  const handleAskAi = (activity: Activity) => {
    onClose();
    onSend(`Tell me about ${activity.name} safety rules and open slots`);
  };

  const handleAskAddon = (prompt: string) => {
    onClose();
    onSend(prompt);
  };

  const activeActivitySlots: Slot[] = selectedActivity
    ? state.slots.filter((s) => s.activityId === selectedActivity.id)
    : [];
  const chosenSlot = activeActivitySlots.find(
    (s) => s.id === selectedSlotId && seatsLeft(s) > 0,
  );

  const handleSendBookingRequest = () => {
    if (!selectedActivity || !chosenSlot || isSending) return;
    const slotLabel = `${chosenSlot.dayLabel} ${chosenSlot.timeLabel}`;
    const requestText = `Hold ${guestCount} seats for ${selectedActivity.name} at ${slotLabel}`;
    closeQuickHold();
    onClose();
    onSend(requestText);
  };

  const showActivities = filter === 'all' || filter === 'slots';
  const showAddons = filter === 'all' || filter === 'addons';

  return (
    <motion.div
      initial={{ x: '100%' }}
      animate={{ x: 0 }}
      exit={{ x: '100%' }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="absolute inset-0 z-20 flex flex-col overflow-hidden bg-[#EFEFE9]"
      role="region"
      aria-label="WhatsApp Business Catalog"
    >
      {/* Catalog Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-200/75 bg-[#F7F7F5] px-3 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back to chat"
            className="flex size-7 shrink-0 items-center justify-center rounded-full text-[#141413] transition-colors hover:bg-black/5"
          >
            <ArrowLeft className="size-4" aria-hidden />
          </button>
          <div className="min-w-0">
            <h3 className="truncate text-[13px] font-semibold leading-tight text-[#141413]">
              Catalog
            </h3>
            <p className="truncate text-[10px] leading-tight text-[#75736D]">
              {operatorShortName}
            </p>
          </div>
        </div>

        <span className="shrink-0 rounded-full bg-[#E8F1EC] px-2 py-0.5 text-[10.5px] font-medium text-[#0E3A2A] tabular-nums">
          {totalEmptySeats} seats open
        </span>
      </div>

      {/* Category Filter Pills */}
      <div className="flex shrink-0 gap-1.5 px-3 pt-2.5 pb-1">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'slots', label: 'Adventure Slots' },
            { id: 'addons', label: 'Add-ons' },
          ] as const
        ).map((tab) => {
          const isActive = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-medium transition-colors ${
                isActive
                  ? 'bg-[#0E3A2A] text-white'
                  : 'bg-[#F3F2EE] text-[#5C5A55] hover:bg-[#E7E5DE] hover:text-[#141413]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Scrollable Catalog Feed */}
      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3 py-2">
        {showActivities &&
          state.activities.map((activity) => {
            const actSlots = state.slots.filter((s) => s.activityId === activity.id);
            const openSeatsCount = actSlots.reduce((sum, s) => sum + seatsLeft(s), 0);
            const hasOpenSlot = openSeatsCount > 0;
            const imageSrc = getActivityImageSrc(activity);

            return (
              <div
                key={activity.id}
                className="group overflow-hidden rounded-xl border border-[#E6E5E0] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
              >
                {/* Top Photo Banner */}
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#EFEFE9]">
                  <MarketplacePhoto
                    imageSrc={imageSrc}
                    alt={activity.name}
                    showScrim
                    imgClassName="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                    fallback={<ActivityGlyph activity={activity} className="size-7 opacity-80" />}
                  />

                  {/* Top-left Live Open Seats Pill */}
                  <span className="absolute top-2 left-2 rounded-full bg-black/55 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm tabular-nums">
                    {hasOpenSlot ? `${openSeatsCount} open` : 'Sold out'}
                  </span>

                  {/* Bottom-right Floating Price Pill */}
                  <span className="absolute right-2 bottom-2 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-semibold text-[#141413] shadow-sm backdrop-blur-sm tabular-nums">
                    {formatInr(activity.priceInr)} / person
                  </span>
                </div>

                {/* Card Body */}
                <div className="space-y-2.5 p-3">
                  <div>
                    <h4 className="text-[12.5px] font-semibold leading-snug text-[#141413]">
                      {activity.name}
                    </h4>
                    <p className="mt-0.5 text-[10.5px] text-[#75736D] tabular-nums">
                      Min age {activity.minAge} · {activity.minWeightKg}–{activity.maxWeightKg} kg
                    </p>
                  </div>

                  {/* Live Slot Chips */}
                  <div className="flex flex-wrap gap-1.5">
                    {actSlots.map((slot) => {
                      const remaining = seatsLeft(slot);
                      const isCancelled = slot.status === 'cancelled_weather';
                      const isFull = !isCancelled && (slot.status === 'full' || remaining <= 0);
                      const isDisabled = isCancelled || isFull;

                      return (
                        <button
                          key={slot.id}
                          type="button"
                          disabled={isDisabled}
                          onClick={() => openQuickHold(activity, slot.id)}
                          className={`rounded-md border px-2 py-0.5 text-[10px] font-medium tabular-nums transition-colors ${
                            isDisabled
                              ? 'cursor-not-allowed border-[#E6E5E0]/70 bg-[#F7F6F2] text-[#9A9891] line-through decoration-[#9A9891]/60'
                              : 'border-[#DCE5DF] bg-[#F6FAF7] text-[#0E3A2A] hover:border-[#0E3A2A]/45 hover:bg-[#E8F1EC]'
                          }`}
                        >
                          {slot.dayLabel} {slot.timeLabel} ·{' '}
                          {isCancelled ? 'Cancelled' : isFull ? 'Full' : `${remaining} left`}
                        </button>
                      );
                    })}
                  </div>

                  {/* Bottom Action Row */}
                  <div className="flex items-center justify-between gap-2 border-t border-[#F2F1EC] pt-2">
                    <button
                      type="button"
                      disabled={isSending}
                      onClick={() => handleAskAi(activity)}
                      className="text-[11px] font-medium text-[#5C5A55] transition-colors hover:text-[#0E3A2A] disabled:opacity-40"
                    >
                      Ask AI
                    </button>

                    <button
                      type="button"
                      disabled={!hasOpenSlot || isSending}
                      onClick={() => openQuickHold(activity)}
                      className="rounded-lg bg-[#0E3A2A] px-3 py-1.5 text-[11px] font-medium text-white transition-colors hover:bg-[#09281D] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {hasOpenSlot ? 'Select Slot' : 'Sold Out'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}

        {showAddons && (
          <div className="space-y-2 pt-0.5">
            {filter === 'all' && (
              <p className="px-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#75736D]">
                Add-ons & Transfers
              </p>
            )}

            {RISHIKESH_ADDONS.map((addon) => (
              <div
                key={addon.id}
                className="flex items-center gap-3 rounded-xl border border-[#E6E5E0] bg-white p-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
              >
                <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-[#EFEFE9]">
                  <MarketplacePhoto
                    imageSrc={addon.imageSrc}
                    alt={addon.title}
                    imgClassName="h-full w-full object-cover"
                    fallback={
                      addon.kind === 'camera' ? (
                        <Camera className="size-5" aria-hidden />
                      ) : (
                        <Car className="size-5" aria-hidden />
                      )
                    }
                  />
                </div>

                <div className="min-w-0 flex-1">
                  <h4 className="truncate text-[12px] font-semibold leading-snug text-[#141413]">
                    {addon.title}
                  </h4>
                  <p className="mt-0.5 text-[10.5px] text-[#75736D] tabular-nums">
                    {addon.metaLabel}
                  </p>
                  <button
                    type="button"
                    disabled={isSending}
                    onClick={() => handleAskAddon(addon.prompt)}
                    className="mt-1.5 inline-flex rounded-lg border border-[#0E3A2A]/25 bg-[#F6FAF7] px-2.5 py-1 text-[10.5px] font-medium text-[#0E3A2A] transition-colors hover:bg-[#E8F1EC] disabled:opacity-40"
                  >
                    Ask on Chat
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Thin iOS Home Indicator */}
      <div className="shrink-0 bg-[#EFEFE9] py-1">
        <div className="mx-auto h-[3.5px] w-24 rounded-full bg-zinc-900/20" aria-hidden />
      </div>

      {/* In-Phone Quick-Hold Slide-Up Sheet */}
      <AnimatePresence>
        {selectedActivity && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            className="absolute inset-0 z-30 flex flex-col justify-end bg-black/35"
            onClick={closeQuickHold}
          >
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="space-y-3 rounded-t-2xl border-t border-[#E6E5E0] bg-white px-3.5 pt-3 pb-4 shadow-[0_-12px_28px_-12px_rgba(0,0,0,0.22)]"
            >
              {/* Sheet Handle & Header with Thumbnail */}
              <div className="space-y-2">
                <div className="mx-auto h-1 w-9 rounded-full bg-zinc-300" aria-hidden />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-lg bg-[#EFEFE9]">
                      <MarketplacePhoto
                        imageSrc={getActivityImageSrc(selectedActivity)}
                        alt={selectedActivity.name}
                        imgClassName="h-full w-full object-cover"
                        fallback={<ActivityGlyph activity={selectedActivity} className="size-5" />}
                      />
                    </div>
                    <div className="min-w-0">
                      <h4 className="truncate text-[13px] font-semibold text-[#141413]">
                        {selectedActivity.name}
                      </h4>
                      <p className="text-[11px] text-[#75736D] tabular-nums">
                        {formatInr(selectedActivity.priceInr)} / person
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={closeQuickHold}
                    aria-label="Close slot selector"
                    className="flex size-6 shrink-0 items-center justify-center rounded-full text-[#75736D] hover:bg-zinc-100 hover:text-[#141413]"
                  >
                    <X className="size-3.5" aria-hidden />
                  </button>
                </div>
              </div>

              {/* Selectable Live Slot Pills */}
              <div className="space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#75736D]">
                  Choose Slot
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {activeActivitySlots.map((slot) => {
                    const remaining = seatsLeft(slot);
                    const isCancelled = slot.status === 'cancelled_weather';
                    const isFull = !isCancelled && (slot.status === 'full' || remaining <= 0);
                    const isDisabled = isCancelled || isFull;
                    const isSelected = slot.id === chosenSlot?.id;

                    return (
                      <button
                        key={slot.id}
                        type="button"
                        disabled={isDisabled}
                        onClick={() => setSelectedSlotId(slot.id)}
                        className={`rounded-lg border px-2.5 py-1 text-[10.5px] font-medium tabular-nums transition-colors ${
                          isDisabled
                            ? 'cursor-not-allowed border-[#E6E5E0] bg-[#F7F6F2] text-[#9A9891] line-through'
                            : isSelected
                              ? 'border-[#0E3A2A] bg-[#0E3A2A] text-white'
                              : 'border-[#E6E5E0] bg-[#F7F6F2] text-[#141413] hover:border-[#0E3A2A]/40'
                        }`}
                      >
                        {slot.dayLabel} {slot.timeLabel} ·{' '}
                        {isCancelled ? 'Cancelled' : isFull ? 'Full' : `${remaining} left`}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Group Size Stepper + Live Subtotal */}
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E6E5E0] bg-[#F7F6F2] px-3 py-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={guestCount <= 1}
                    onClick={() => setGuestCount((prev) => Math.max(1, prev - 1))}
                    aria-label="Decrease guests"
                    className="flex size-6 items-center justify-center rounded-full border border-[#D8D6CF] bg-white text-[#141413] transition-colors hover:bg-zinc-100 disabled:opacity-35"
                  >
                    <Minus className="size-3" aria-hidden />
                  </button>
                  <span className="min-w-[60px] text-center text-[11.5px] font-semibold text-[#141413] tabular-nums">
                    {guestCount} {guestCount === 1 ? 'guest' : 'guests'}
                  </span>
                  <button
                    type="button"
                    disabled={guestCount >= 15}
                    onClick={() => setGuestCount((prev) => Math.min(15, prev + 1))}
                    aria-label="Increase guests"
                    className="flex size-6 items-center justify-center rounded-full border border-[#D8D6CF] bg-white text-[#141413] transition-colors hover:bg-zinc-100 disabled:opacity-35"
                  >
                    <Plus className="size-3" aria-hidden />
                  </button>
                </div>

                <div className="text-right tabular-nums">
                  <p className="text-[12px] font-bold text-[#0E3A2A]">
                    {formatInr(selectedActivity.priceInr * guestCount)} total
                  </p>
                </div>
              </div>

              {/* Primary CTA */}
              <button
                type="button"
                disabled={!chosenSlot || isSending}
                onClick={handleSendBookingRequest}
                className="w-full rounded-xl bg-[#0E3A2A] py-2.5 text-[12px] font-semibold text-white transition-colors hover:bg-[#09281D] disabled:cursor-not-allowed disabled:opacity-40"
              >
                Send Booking Request to Chat
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
