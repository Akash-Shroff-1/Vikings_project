/**
 * Domain model for the OkGhumo operator desk.
 *
 * Time values (`timeLabel`, `timestamp`, `createdAt`, ...) are pre-formatted
 * IST display labels such as "Sat 7:04 AM". They are plain strings on purpose:
 * formatting real Dates differs between the Node server and the browser, which
 * would cause hydration mismatches.
 */

export type SlotStatus = 'open' | 'full' | 'cancelled_weather';

export type MessageSender = 'customer' | 'assistant' | 'owner';

export type MessageTag =
  | 'safety_block'
  | 'escalated'
  | 'rule_verified'
  | 'weather_update';

export type CustomerStage =
  | 'enquiry'
  | 'held'
  | 'needs_owner'
  | 'callback_8pm'
  | 'rescheduled';

export type EscalationType = 'discount' | 'safety_exception' | 'unknown_question';

export type EscalationStatus = 'pending' | 'approved';

export type CallbackStatus = 'pending' | 'done';

export type SeatStatus = 'held' | 'confirmed';

export interface Activity {
  id: string;
  name: string;
  /** Price per person in whole rupees. */
  priceInr: number;
  minAge: number;
  minWeightKg: number;
  maxWeightKg: number;
  safetyNotes: string;
  medicalRestrictions: string[];
}

export interface Slot {
  id: string;
  activityId: string;
  /** e.g. "Sat", "Sun" */
  dayLabel: string;
  /** e.g. "10:00 AM" */
  timeLabel: string;
  capacity: number;
  /** Paid / confirmed seats. */
  bookedSeats: number;
  /** Provisional holds awaiting payment. */
  heldSeats: number;
  status: SlotStatus;
}

export interface TrustReceipt {
  checked: string[];
  decision: string;
  boundary: string;
}

export interface VoiceNoteMeta {
  /** Formatted duration, e.g. "0:06". */
  durationLabel: string;
}

export interface Message {
  id: string;
  sender: MessageSender;
  text: string;
  /** IST display label, e.g. "Sat 7:04 AM". */
  timestamp: string;
  tag?: MessageTag;
  receipt?: TrustReceipt;
  voiceNote?: VoiceNoteMeta;
}

export interface Customer {
  id: string;
  name: string;
  mockPhone: string;
  notes: string;
  activeActivityId?: string;
  activeSlotId?: string;
  groupSize?: number;
  quotedTotalInr?: number;
  seatStatus?: SeatStatus;
  stage: CustomerStage;
  messages: Message[];
}

export interface Escalation {
  id: string;
  customerId: string;
  customerName: string;
  type: EscalationType;
  question: string;
  status: EscalationStatus;
  ownerAnswer?: string;
  /** IST display label. */
  createdAt: string;
}

export interface ApprovedFaq {
  id: string;
  /** Lower-case match terms. */
  keywords: string[];
  questionSummary: string;
  approvedAnswer: string;
  /** IST display label. */
  approvedAt: string;
}

/** A phone call nobody answered (e.g. before the office opened). */
export interface MissedCallback {
  id: string;
  customerId: string;
  customerName: string;
  mockPhone: string;
  /** IST display label, e.g. "Sat 7:00 AM". */
  missedAt: string;
  note: string;
  status: CallbackStatus;
}

export type OperatorId = 'ganga-rapid' | 'bir-skyflyers';

export interface WeatherCancelConfig {
  slotId: string;
  targetSlotId: string;
  activityTitle: string;
  slotSubtitle: string;
  reasonPhrase: string;
  triggerButtonLabel: string;
  closedBadgeLabel: string;
  closedNoticeTitle: string;
}

export interface AppState {
  /** Bump when the shape changes so stale localStorage is discarded. */
  schemaVersion: number;
  operatorId: OperatorId;
  operatorName: string;
  shortOperatorLabel: string;
  weatherConfig: WeatherCancelConfig;
  activities: Activity[];
  slots: Slot[];
  customers: Customer[];
  escalations: Escalation[];
  approvedFaqs: ApprovedFaq[];
  callbacks: MissedCallback[];
}
