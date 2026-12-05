'use client';

import { MessageCircle } from 'lucide-react';
import { useOps } from '@/context/OpsContext';
import type { CustomerStage } from '@/lib/types';

const STAGE_LABEL: Record<CustomerStage, string> = {
  enquiry: 'Enquiry',
  held: 'Seats held',
  needs_owner: 'Needs owner',
  callback_8pm: 'Callback 8 PM',
  rescheduled: 'Rescheduled',
};

const STAGE_STYLE: Record<CustomerStage, string> = {
  enquiry: 'border-line bg-panel text-ink-muted',
  held: 'border-river/20 bg-river-soft text-river',
  needs_owner: 'border-pending/25 bg-pending-soft text-pending',
  callback_8pm: 'border-pending/25 bg-pending-soft text-pending',
  rescheduled: 'border-line bg-canvas text-ink',
};

function initials(name: string): string {
  return name
    .replace(/\(.*?\)/g, '')
    .split(/[\s&]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

/** Left column placeholder: WhatsApp-style customer side. */
export function CustomerViewPanel() {
  const { state } = useOps();

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-line bg-panel px-4">
        <div className="flex items-center gap-2">
          <MessageCircle className="size-4 text-river" aria-hidden />
          <h2 className="text-sm font-semibold">Customer View</h2>
          <span className="text-xs text-ink-muted">WhatsApp</span>
        </div>
        <span className="text-xs text-ink-muted tabular-nums">
          {state.customers.length} chats
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        <ul className="divide-y divide-line overflow-hidden rounded-md border border-line bg-panel">
          {state.customers.map((customer) => {
            const last = customer.messages.at(-1);
            return (
              <li key={customer.id} className="flex items-start gap-3 px-3 py-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-line bg-canvas text-xs font-semibold text-ink">
                  {initials(customer.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="truncate text-sm font-medium">{customer.name}</p>
                    {last && (
                      <span className="shrink-0 text-[11px] text-ink-muted tabular-nums">
                        {last.timestamp}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink-muted tabular-nums">{customer.mockPhone}</p>
                  <p className="mt-1 truncate text-xs text-ink-muted">
                    {last ? last.text : 'No messages yet'}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded border px-1.5 py-0.5 text-[11px] font-medium ${STAGE_STYLE[customer.stage]}`}
                >
                  {STAGE_LABEL[customer.stage]}
                </span>
              </li>
            );
          })}
        </ul>

        <div className="mt-4 flex h-40 items-center justify-center rounded-md border border-dashed border-line text-xs text-ink-muted">
          Chat thread placeholder
        </div>
      </div>
    </div>
  );
}
