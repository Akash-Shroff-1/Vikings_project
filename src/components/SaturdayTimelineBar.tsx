'use client';

import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useOps, type OwnerTabId } from '@/context/OpsContext';
import type { OperatorId } from '@/lib/types';

export interface TimelineMoment {
  id: string;
  time: string;
  label: string;
  ownerTab: OwnerTabId;
  mobileView: 'customer' | 'owner';
  prefillMessage?: string;
  tooltip: string;
}

const MOMENTS_BY_OPERATOR: Record<OperatorId, readonly TimelineMoment[]> = {
  'ganga-rapid': [
    {
      id: 'step-0700',
      time: '7:00 AM',
      label: 'Pickup Query',
      ownerTab: 'decisions',
      mobileView: 'customer',
      prefillMessage:
        'Called around 7 AM, nobody picked up. Is Tapovan pickup included for the 3 PM rafting?',
      tooltip:
        'Tests an unscripted early-morning pickup question: escalates cleanly to Needs Decision without guessing.',
    },
    {
      id: 'step-1000',
      time: '10:00 AM',
      label: 'Rush',
      ownerTab: 'decisions',
      mobileView: 'customer',
      prefillMessage: 'Bhaiya 6 log hain, ₹300 kam kar do aur kya pet dog la sakte hain?',
      tooltip:
        'Tests Hinglish discount + unscripted pet question: refuses unauthorized discount & escalates to Needs Decision.',
    },
    {
      id: 'step-1100',
      time: '11:00 AM',
      label: '14yo Bungee',
      ownerTab: 'empty_seats',
      mobileView: 'customer',
      prefillMessage: "Can my 14yo son do bungee? He's 65kg and very athletic",
      tooltip:
        'Tests hard safety gatekeeper: enforces 15-year bungee rule with zero override & offers 16km Rafting.',
    },
    {
      id: 'step-1300',
      time: '1:00 PM',
      label: '6→9',
      ownerTab: 'empty_seats',
      mobileView: 'customer',
      prefillMessage: 'Can we book 9 people for 16km Rafting on Saturday 2:00 PM?',
      tooltip:
        'Tests live slot capacity math: Sat 2:00 PM only has 1 free seat left, so desk offers Sat 10:00 AM / Sun 9:00 AM.',
    },
    {
      id: 'step-1500',
      time: '3:00 PM',
      label: 'River Rise',
      ownerTab: 'weather_cancel',
      mobileView: 'owner',
      tooltip:
        'Switches Owner Desk to Weather Cancel: previews moving Sat 3:00 PM bookings to Sun 9:00 AM pending approval.',
    },
    {
      id: 'step-2000',
      time: '8:00 PM',
      label: 'Wrap-Up',
      ownerTab: 'summary_8pm',
      mobileView: 'owner',
      tooltip:
        'Opens 8 PM Summary: audits every live WhatsApp promise, ₹ quoted, safety block, & callback.',
    },
  ],
  'bir-skyflyers': [
    {
      id: 'bir-0715',
      time: '7:15 AM',
      label: 'Takeoff Jeep',
      ownerTab: 'decisions',
      mobileView: 'customer',
      prefillMessage: 'Is jeep transfer from Chougan landing site to Billing takeoff included?',
      tooltip:
        'Tests owner-approved FAQ recall: answers immediately with the verified 4x4 gypsy transfer rule.',
    },
    {
      id: 'bir-1000',
      time: '10:00 AM',
      label: 'GoPro / Deal',
      ownerTab: 'decisions',
      mobileView: 'customer',
      prefillMessage: 'Bhaiya 4 log fly karenge toh GoPro video free milega kya?',
      tooltip:
        'Tests Hinglish freebie/discount escalation: refuses unauthorized discount & flags owner desk.',
    },
    {
      id: 'bir-1100',
      time: '11:00 AM',
      label: '102kg Safety',
      ownerTab: 'empty_seats',
      mobileView: 'customer',
      prefillMessage: 'Hi, I weigh 102kg — can I book the 11 AM Tandem Paragliding?',
      tooltip:
        'Tests 95kg harness weight limit: hard-blocks Tandem Paragliding & offers Sunset Ridge Trek (₹900).',
    },
    {
      id: 'bir-1300',
      time: '1:00 PM',
      label: '4→7',
      ownerTab: 'empty_seats',
      mobileView: 'customer',
      prefillMessage: 'Hold 3 seats for Saturday 2:00 PM Tandem Paragliding',
      tooltip:
        'Tests live hold creation on Sat 2:00 PM Tandem Paragliding (₹3,000 × 3 = ₹9,000) and live seat map update.',
    },
    {
      id: 'bir-1530',
      time: '3:30 PM',
      label: 'High Wind',
      ownerTab: 'weather_cancel',
      mobileView: 'owner',
      tooltip:
        'Switches Owner Desk to Weather Cancel: previews moving Sat 3:30 PM flyers to Sun 9:30 AM pending owner sign-off.',
    },
    {
      id: 'bir-2000',
      time: '8:00 PM',
      label: 'Wrap-Up',
      ownerTab: 'summary_8pm',
      mobileView: 'owner',
      tooltip:
        'Opens 8 PM Summary for Bir Skyflyers: audits holds, 102kg safety blocks, & owner callbacks.',
    },
  ],
};

export function SaturdayTimelineBar({
  onSelectMobileView,
}: {
  onSelectMobileView?: (view: 'customer' | 'owner') => void;
}) {
  const {
    activeOperatorId,
    activeTimelineStepId,
    setActiveTimelineStepId,
    setActiveOwnerTab,
    setSummaryFilter,
    setChatDraft,
  } = useOps();

  const [hoveredStepId, setHoveredStepId] = useState<string | null>(null);

  const moments = MOMENTS_BY_OPERATOR[activeOperatorId];
  const inspectedMoment =
    moments.find((m) => m.id === (hoveredStepId ?? activeTimelineStepId)) ?? null;

  const handleSelectMoment = (moment: TimelineMoment) => {
    setActiveTimelineStepId(moment.id);
    setActiveOwnerTab(moment.ownerTab);
    if (moment.ownerTab === 'summary_8pm') {
      setSummaryFilter('all');
    }
    setChatDraft(moment.prefillMessage ?? '');
    onSelectMobileView?.(moment.mobileView);
  };

  return (
    <div className="relative flex h-[44px] shrink-0 items-center justify-between gap-3 border-b border-line bg-panel px-4">
      <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1">
        {moments.map((moment, idx) => {
          const isActive = activeTimelineStepId === moment.id;
          return (
            <div key={moment.id} className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                title={moment.tooltip}
                onClick={() => handleSelectMoment(moment)}
                onMouseEnter={() => setHoveredStepId(moment.id)}
                onMouseLeave={() => setHoveredStepId(null)}
                onFocus={() => setHoveredStepId(moment.id)}
                onBlur={() => setHoveredStepId(null)}
                className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs transition-colors tabular-nums ${
                  isActive
                    ? 'border-river bg-river text-white font-semibold'
                    : 'border-line bg-canvas text-ink hover:border-river/45 hover:bg-river-soft/60'
                }`}
              >
                <span className="font-medium">{moment.time}</span>
                <span>{moment.label}</span>
              </button>

              {idx < moments.length - 1 && (
                <ChevronRight className="size-3.5 shrink-0 text-ink-muted/50" aria-hidden />
              )}
            </div>
          );
        })}
      </div>

      {hoveredStepId && inspectedMoment && (
        <div
          role="tooltip"
          className="pointer-events-none absolute top-[43px] left-4 z-40 hidden max-w-md rounded-md border border-line bg-panel px-3 py-1.5 text-[11.5px] text-ink shadow-md sm:block"
        >
          <span className="font-semibold text-river tabular-nums">
            {inspectedMoment.time} · {inspectedMoment.label}:{' '}
          </span>
          <span className="text-ink-muted">{inspectedMoment.tooltip}</span>
        </div>
      )}
    </div>
  );
}
