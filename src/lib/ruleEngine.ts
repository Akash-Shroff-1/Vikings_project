import { ACTIVITY_IDS, SLOT_IDS } from './seedData';
import type {
  Activity,
  AppState,
  ApprovedFaq,
  Customer,
  Escalation,
  EscalationType,
  Message,
  Slot,
} from './types';

/**
 * Pure, deterministic business rule engine for Ganga Rapid Adventures.
 *
 * Every function in this module:
 * - Never mutates its input arguments (returns new state copies).
 * - Uses zero randomness, zero wall-clock calls, and zero LLM arithmetic.
 * - Enforces safety constraints, hold delta math, FAQ recall, escalations,
 *   and human-approved river-rise rescheduling deterministically.
 */

// ---------------------------------------------------------------------------
// 1. Safety Gatekeeper
// ---------------------------------------------------------------------------

export interface SafetyProfileInput {
  age?: number;
  weightKg?: number;
  medicalCondition?: string;
}

export interface SafetyEvaluationResult {
  allowed: boolean;
  reasons: string[];
  safeAlternativeActivityId?: string;
}

interface MedicalRuleGroup {
  /** Canonical label used in safety rejection reasons. */
  label: string;
  /** Restriction strings in `Activity.medicalRestrictions` this group maps to. */
  restrictionKeys: string[];
  /** Customer-facing synonyms / keywords that trigger this group. */
  synonyms: string[];
  /** If true, blocks all high-impact river/jump activities even if omitted from array. */
  universalBlock: boolean;
}

const MEDICAL_RULE_GROUPS: readonly MedicalRuleGroup[] = [
  {
    label: 'pregnancy',
    restrictionKeys: ['pregnancy'],
    synonyms: ['pregnancy', 'pregnant', 'expecting', 'trimester', 'maternity'],
    universalBlock: true,
  },
  {
    label: 'heart condition',
    restrictionKeys: ['heart condition', 'severe heart condition'],
    synonyms: [
      'heart',
      'cardiac',
      'pacemaker',
      'bypass',
      'angina',
      'coronary',
      'chest pain',
    ],
    universalBlock: true,
  },
  {
    label: 'back, neck, or spinal injury',
    restrictionKeys: ['back/neck injury'],
    synonyms: [
      'back/neck injury',
      'back injury',
      'neck injury',
      'slip disc',
      'slipped disc',
      'herniated',
      'disc bulge',
      'spinal',
      'spine',
      'spondylitis',
      'sciatica',
      'vertebra',
    ],
    universalBlock: true,
  },
  {
    label: 'asthma or respiratory condition',
    restrictionKeys: ['asthma'],
    synonyms: ['asthma', 'asthmatic', 'inhaler', 'severe breathing', 'respiratory'],
    universalBlock: true,
  },
  {
    label: 'recent surgery',
    restrictionKeys: ['recent surgery', 'surgery'],
    synonyms: ['surgery', 'surgical', 'post-op', 'post op', 'recent operation', 'operation', 'stitches'],
    universalBlock: true,
  },
  {
    label: 'recent fracture or dislocation',
    restrictionKeys: ['recent fracture'],
    synonyms: [
      'fracture',
      'fractured',
      'broken bone',
      'broken arm',
      'broken leg',
      'hairline crack',
      'cast',
      'dislocation',
      'dislocated',
    ],
    universalBlock: true,
  },
  {
    label: 'epilepsy or seizure history',
    restrictionKeys: ['epilepsy'],
    synonyms: ['epilepsy', 'epileptic', 'seizure', 'seizures', 'fits', 'convulsion'],
    universalBlock: true,
  },
  {
    label: 'high blood pressure',
    restrictionKeys: ['high blood pressure'],
    synonyms: ['high blood pressure', 'hypertension', 'high bp', 'bp issue', 'uncontrolled bp'],
    universalBlock: false,
  },
];

const BENIGN_MEDICAL_INPUTS = new Set([
  '',
  'none',
  'no',
  'nil',
  'na',
  'n/a',
  'nothing',
  'healthy',
  'fit',
  'all good',
  'no issues',
  'no medical issues',
  'no medical condition',
  'no conditions',
]);

interface SafeAlternativeSpec {
  id: string;
  minAge: number;
  minWeightKg: number;
  maxWeightKg: number;
}

const SAFE_ALTERNATIVE_CANDIDATES: readonly SafeAlternativeSpec[] = [
  { id: ACTIVITY_IDS.rafting, minAge: 14, minWeightKg: 35, maxWeightKg: 110 },
  { id: ACTIVITY_IDS.cliff, minAge: 12, minWeightKg: 30, maxWeightKg: 115 },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Checks whether `term` appears as a phrase/word in `normalizedCondition`
 * without an immediate negation prefix ("no ", "not ", "without ", "never ").
 */
function hasUnnegatedTerm(normalizedCondition: string, term: string): boolean {
  const cleanTerm = term.trim().toLowerCase();
  if (!cleanTerm) return false;
  const pattern = new RegExp(
    `(?<!\\b(?:no|not|without|never)\\s+)\\b${escapeRegExp(cleanTerm)}\\b`,
    'i',
  );
  return pattern.test(normalizedCondition);
}

function matchMedicalRestrictions(activity: Activity, rawCondition?: string): string[] {
  if (!rawCondition) return [];

  const normalized = rawCondition
    .toLowerCase()
    .replace(/[_/]+/g, ' ')
    .replace(/[^\w\s-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (BENIGN_MEDICAL_INPUTS.has(normalized)) {
    return [];
  }

  const matchedReasons: string[] = [];
  const lowerRestrictions = activity.medicalRestrictions.map((r) => r.toLowerCase());
  const coveredRestrictions = new Set<string>();

  for (const group of MEDICAL_RULE_GROUPS) {
    const appliesToActivity =
      group.universalBlock ||
      group.restrictionKeys.some((key) =>
        lowerRestrictions.some((r) => r.includes(key) || key.includes(r)),
      );

    if (!appliesToActivity) continue;

    const triggered = group.synonyms.some(
      (synonym) =>
        hasUnnegatedTerm(normalized, synonym.replace(/[_/]+/g, ' ')) ||
        (synonym.includes('/') && rawCondition.toLowerCase().includes(synonym)),
    );

    if (triggered) {
      matchedReasons.push(
        `Medical safety restriction for ${activity.name}: ${group.label} is not permitted — strict operator safety rule`,
      );
      for (const key of group.restrictionKeys) {
        coveredRestrictions.add(key);
      }
    }
  }

  // Direct fallback check against any custom entries in activity.medicalRestrictions.
  for (const restriction of activity.medicalRestrictions) {
    const rLower = restriction.toLowerCase();
    const alreadyCovered = Array.from(coveredRestrictions).some(
      (key) => rLower.includes(key) || key.includes(rLower),
    );
    if (alreadyCovered) continue;

    if (hasUnnegatedTerm(normalized, rLower.replace(/[_/]+/g, ' '))) {
      matchedReasons.push(
        `Medical safety restriction for ${activity.name}: ${restriction} is not permitted — strict operator safety rule`,
      );
    }
  }

  return matchedReasons;
}

export function evaluateSafety(
  activity: Activity,
  profile: SafetyProfileInput = {},
  allActivities?: Activity[],
): SafetyEvaluationResult {
  const { age, weightKg, medicalCondition } = profile;
  const reasons: string[] = [];
  const isBungee =
    activity.id === ACTIVITY_IDS.bungee || activity.name.toLowerCase().includes('bungee');

  if (typeof age === 'number' && Number.isFinite(age) && age < activity.minAge) {
    if (isBungee && activity.minAge === 15) {
      reasons.push('Bungee minimum age is 15 years — strict operator safety rule');
    } else {
      reasons.push(
        `${activity.name} minimum age is ${activity.minAge} years — strict operator safety rule`,
      );
    }
  }

  if (typeof weightKg === 'number' && Number.isFinite(weightKg)) {
    if (weightKg < activity.minWeightKg) {
      reasons.push(
        `${activity.name} minimum weight is ${activity.minWeightKg} kg (guest weight: ${weightKg} kg) — strict operator safety rule`,
      );
    } else if (weightKg > activity.maxWeightKg) {
      reasons.push(
        `${activity.name} maximum weight limit is ${activity.maxWeightKg} kg (guest weight: ${weightKg} kg) — strict operator safety rule`,
      );
    }
  }

  const medicalReasons = matchMedicalRestrictions(activity, medicalCondition);
  reasons.push(...medicalReasons);

  if (reasons.length === 0) {
    return { allowed: true, reasons: [] };
  }

  // Only recommend a physical alternative when there are NO medical blocks
  // and the guest's known age/weight satisfy the alternative's hard limits.
  let safeAlternativeActivityId: string | undefined;
  if (medicalReasons.length === 0) {
    const candidatePool: readonly SafeAlternativeSpec[] =
      allActivities && allActivities.length > 0
        ? allActivities
            .filter((a) => a.id !== activity.id)
            .sort((a, b) => a.priceInr - b.priceInr)
        : SAFE_ALTERNATIVE_CANDIDATES;

    // Prefer higher-value safe activity first when Rishikesh default pool is used,
    // or match any eligible alternative in the operator's live catalog.
    const orderedPool =
      allActivities && allActivities.length > 0
        ? [...candidatePool].sort((a, b) => b.minAge - a.minAge)
        : SAFE_ALTERNATIVE_CANDIDATES;

    const match = orderedPool.find((candidate) => {
      if (candidate.id === activity.id) return false;
      const ageOk = age === undefined || !Number.isFinite(age) || age >= candidate.minAge;
      const weightOk =
        weightKg === undefined ||
        !Number.isFinite(weightKg) ||
        (weightKg >= candidate.minWeightKg && weightKg <= candidate.maxWeightKg);
      return ageOk && weightOk;
    });
    safeAlternativeActivityId = match?.id;
  }

  return {
    allowed: false,
    reasons,
    ...(safeAlternativeActivityId ? { safeAlternativeActivityId } : {}),
  };
}

// ---------------------------------------------------------------------------
// 2. Slot Availability & Delta Hold Math
// ---------------------------------------------------------------------------

export interface AlternativeSlot extends Slot {
  freeSeats: number;
  canFitFullGroup: boolean;
}

export interface SplitSlotLeg {
  slotId: string;
  dayLabel: string;
  timeLabel: string;
  seats: number;
  includesExistingHold: boolean;
}

export interface SplitSlotOption {
  description: string;
  legs: SplitSlotLeg[];
}

export type SlotHoldResult =
  | {
      status: 'HELD';
      state: AppState;
      slot: Slot;
      remainingAfterHold: number;
      quotedTotalInr: number;
    }
  | {
      status: 'SLOT_CANCELLED';
      state: AppState;
      slot: Slot;
      alternativeSlots: AlternativeSlot[];
    }
  | {
      status: 'INSUFFICIENT_SEATS';
      state: AppState;
      slot: Slot;
      freeSeats: number;
      requestedGroupSize: number;
      existingHoldOnSlot: number;
      alternativeSlots: AlternativeSlot[];
      splitOptions: SplitSlotOption[];
    };

function computeFreeSeats(slot: Slot): number {
  if (slot.status !== 'open') return 0;
  return Math.max(0, slot.capacity - slot.bookedSeats - slot.heldSeats);
}

function customerHasProvisionalHold(customer: Customer): boolean {
  if (customer.seatStatus === 'confirmed') return false;
  return (
    (customer.seatStatus === 'held' || customer.stage === 'held') &&
    Boolean(customer.activeSlotId) &&
    (customer.groupSize ?? 0) > 0
  );
}

function buildAlternativeSlots(
  slots: Slot[],
  activityId: string,
  excludedSlotId: string,
  requestedGroupSize: number,
  additionalSeatsNeeded: number,
): AlternativeSlot[] {
  const candidates: AlternativeSlot[] = slots
    .filter((s) => s.activityId === activityId && s.id !== excludedSlotId && s.status === 'open')
    .map((s) => {
      const free = computeFreeSeats(s);
      return {
        ...s,
        freeSeats: free,
        canFitFullGroup: free >= requestedGroupSize,
      };
    })
    .filter((s) => s.freeSeats > 0 && (s.canFitFullGroup || s.freeSeats >= additionalSeatsNeeded));

  // If no single slot fits either full group or additional delta, return any open slots with seats > 0.
  const pool =
    candidates.length > 0
      ? candidates
      : slots
          .filter(
            (s) => s.activityId === activityId && s.id !== excludedSlotId && s.status === 'open',
          )
          .map((s) => ({
            ...s,
            freeSeats: computeFreeSeats(s),
            canFitFullGroup: computeFreeSeats(s) >= requestedGroupSize,
          }))
          .filter((s) => s.freeSeats > 0);

  return pool.sort((a, b) => {
    if (a.canFitFullGroup !== b.canFitFullGroup) {
      return a.canFitFullGroup ? -1 : 1;
    }
    return b.freeSeats - a.freeSeats;
  });
}

function buildSplitOptions(
  preferredSlot: Slot,
  freeSeatsOnPreferred: number,
  existingHoldOnSlot: number,
  requestedGroupSize: number,
  openPeerSlots: Slot[],
): SplitSlotOption[] {
  const options: SplitSlotOption[] = [];
  const preferredLabel = `${preferredSlot.dayLabel} ${preferredSlot.timeLabel}`;

  // Option A: Keep the guest's existing hold untouched on preferredSlot and place only the delta on another open slot.
  if (existingHoldOnSlot > 0) {
    const delta = requestedGroupSize - existingHoldOnSlot;
    for (const peer of openPeerSlots) {
      const peerFree = computeFreeSeats(peer);
      if (delta > 0 && peerFree >= delta) {
        const peerLabel = `${peer.dayLabel} ${peer.timeLabel}`;
        options.push({
          description: `Keep ${existingHoldOnSlot} held seats on ${preferredLabel} + hold ${delta} seats on ${peerLabel}`,
          legs: [
            {
              slotId: preferredSlot.id,
              dayLabel: preferredSlot.dayLabel,
              timeLabel: preferredSlot.timeLabel,
              seats: existingHoldOnSlot,
              includesExistingHold: true,
            },
            {
              slotId: peer.id,
              dayLabel: peer.dayLabel,
              timeLabel: peer.timeLabel,
              seats: delta,
              includesExistingHold: false,
            },
          ],
        });
      }
    }
  }

  // Option B: Max out preferredSlot (existingHold + freeSeats) and put the remainder on a peer open slot.
  const maxOnPreferred = existingHoldOnSlot + freeSeatsOnPreferred;
  const remainderAfterMax = requestedGroupSize - maxOnPreferred;
  if (
    maxOnPreferred > 0 &&
    maxOnPreferred > existingHoldOnSlot &&
    remainderAfterMax > 0
  ) {
    for (const peer of openPeerSlots) {
      const peerFree = computeFreeSeats(peer);
      if (peerFree >= remainderAfterMax) {
        const peerLabel = `${peer.dayLabel} ${peer.timeLabel}`;
        options.push({
          description: `Hold ${maxOnPreferred} seats on ${preferredLabel} + ${remainderAfterMax} seats on ${peerLabel}`,
          legs: [
            {
              slotId: preferredSlot.id,
              dayLabel: preferredSlot.dayLabel,
              timeLabel: preferredSlot.timeLabel,
              seats: maxOnPreferred,
              includesExistingHold: existingHoldOnSlot > 0,
            },
            {
              slotId: peer.id,
              dayLabel: peer.dayLabel,
              timeLabel: peer.timeLabel,
              seats: remainderAfterMax,
              includesExistingHold: false,
            },
          ],
        });
      }
    }
  }

  return options;
}

export function evaluateSlotAndUpdateHold(
  state: AppState,
  customerId: string,
  activityId: string,
  preferredSlotId: string,
  requestedGroupSize: number,
): SlotHoldResult {
  const activity = state.activities.find((a) => a.id === activityId);
  if (!activity) {
    throw new Error(`Activity not found: ${activityId}`);
  }

  const slot = state.slots.find((s) => s.id === preferredSlotId);
  if (!slot) {
    throw new Error(`Slot not found: ${preferredSlotId}`);
  }

  const customer = state.customers.find((c) => c.id === customerId);
  if (!customer) {
    throw new Error(`Customer not found: ${customerId}`);
  }

  const normalizedGroupSize = Math.max(1, Math.floor(requestedGroupSize));
  const hasHold = customerHasProvisionalHold(customer);
  const existingHoldOnSlot =
    hasHold && customer.activeSlotId === preferredSlotId ? (customer.groupSize ?? 0) : 0;

  if (slot.status === 'cancelled_weather') {
    const alternativeSlots = buildAlternativeSlots(
      state.slots,
      activityId,
      preferredSlotId,
      normalizedGroupSize,
      normalizedGroupSize,
    );
    return {
      status: 'SLOT_CANCELLED',
      state,
      slot,
      alternativeSlots,
    };
  }

  const freeSeats = computeFreeSeats(slot);
  const additionalSeatsNeeded = normalizedGroupSize - existingHoldOnSlot;

  if (additionalSeatsNeeded <= freeSeats) {
    const previousHeldSlotId =
      hasHold && customer.activeSlotId !== preferredSlotId ? customer.activeSlotId : undefined;
    const previousHeldSeats = previousHeldSlotId ? (customer.groupSize ?? 0) : 0;

    let updatedTargetSlot: Slot = slot;
    const nextSlots = state.slots.map((s) => {
      if (previousHeldSlotId && s.id === previousHeldSlotId) {
        return {
          ...s,
          heldSeats: Math.max(0, s.heldSeats - previousHeldSeats),
        };
      }
      if (s.id === preferredSlotId) {
        const nextHeldSeats = Math.max(0, s.heldSeats + additionalSeatsNeeded);
        updatedTargetSlot = {
          ...s,
          heldSeats: nextHeldSeats,
        };
        return updatedTargetSlot;
      }
      return s;
    });

    const quotedTotalInr = normalizedGroupSize * activity.priceInr;
    const nextCustomers = state.customers.map((c) => {
      if (c.id !== customerId) return c;
      return {
        ...c,
        activeActivityId: activityId,
        activeSlotId: preferredSlotId,
        groupSize: normalizedGroupSize,
        quotedTotalInr,
        seatStatus: 'held' as const,
        stage: 'held' as const,
      };
    });

    const remainingAfterHold = computeFreeSeats(updatedTargetSlot);

    return {
      status: 'HELD',
      state: {
        ...state,
        slots: nextSlots,
        customers: nextCustomers,
      },
      slot: updatedTargetSlot,
      remainingAfterHold,
      quotedTotalInr,
    };
  }

  // Insufficient seats: keep existing hold untouched and surface clean alternatives + split options.
  const alternativeSlots = buildAlternativeSlots(
    state.slots,
    activityId,
    preferredSlotId,
    normalizedGroupSize,
    additionalSeatsNeeded,
  );

  const openPeerSlots = state.slots
    .filter((s) => s.activityId === activityId && s.id !== preferredSlotId && s.status === 'open')
    .sort((a, b) => {
      // Prefer same-day split companions (e.g. Saturday morning 3 empty seats) first.
      const aSameDay = a.dayLabel === slot.dayLabel ? 0 : 1;
      const bSameDay = b.dayLabel === slot.dayLabel ? 0 : 1;
      if (aSameDay !== bSameDay) return aSameDay - bSameDay;
      return computeFreeSeats(a) - computeFreeSeats(b);
    });

  const splitOptions = buildSplitOptions(
    slot,
    freeSeats,
    existingHoldOnSlot,
    normalizedGroupSize,
    openPeerSlots,
  );

  return {
    status: 'INSUFFICIENT_SEATS',
    state,
    slot,
    freeSeats,
    requestedGroupSize: normalizedGroupSize,
    existingHoldOnSlot,
    alternativeSlots,
    splitOptions,
  };
}

// ---------------------------------------------------------------------------
// 3. Owner-Approved FAQ Matcher
// ---------------------------------------------------------------------------

const FAQ_STOPWORDS = new Set([
  'a',
  'an',
  'and',
  'any',
  'are',
  'at',
  'be',
  'bring',
  'can',
  'do',
  'does',
  'for',
  'get',
  'give',
  'have',
  'how',
  'i',
  'in',
  'is',
  'it',
  'me',
  'my',
  'of',
  'on',
  'or',
  'our',
  'please',
  'provide',
  'the',
  'there',
  'they',
  'this',
  'to',
  'us',
  'we',
  'what',
  'where',
  'will',
  'with',
  'you',
  'your',
  'allowed',
  'available',
]);

function singularizeWord(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith('ies') && word.length > 4) {
    return `${word.slice(0, -3)}y`;
  }
  if (word.endsWith('es') && /(?:ches|shes|xes|zes|ses)$/.test(word)) {
    return word.slice(0, -2);
  }
  if (word.endsWith('s') && !word.endsWith('ss')) {
    return word.slice(0, -1);
  }
  return word;
}

function tokenizeNormalized(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\w\s]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(singularizeWord);
}

/** Extracts meaningful lowercase keywords from a question when creating an ApprovedFaq. */
export function extractFaqKeywords(question: string): string[] {
  const rawWords = question
    .toLowerCase()
    .replace(/[^\w\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !FAQ_STOPWORDS.has(w));

  const unique = new Set<string>();
  for (const word of rawWords) {
    unique.add(word);
    unique.add(singularizeWord(word));
  }
  return Array.from(unique);
}

export function findApprovedFaqMatch(
  approvedFaqs: ApprovedFaq[],
  userMessage: string,
): ApprovedFaq | null {
  if (!userMessage.trim() || approvedFaqs.length === 0) {
    return null;
  }

  const messageTokens = tokenizeNormalized(userMessage);
  if (messageTokens.length === 0) return null;

  const messageTokenSet = new Set(messageTokens);
  const normalizedMessageJoined = messageTokens.join(' ');

  let bestMatch: ApprovedFaq | null = null;
  let bestScore = 0;

  for (const faq of approvedFaqs) {
    const candidateKeywords =
      faq.keywords.length > 0 ? faq.keywords : extractFaqKeywords(faq.questionSummary);

    let score = 0;
    for (const rawKeyword of candidateKeywords) {
      const kwTokens = tokenizeNormalized(rawKeyword);
      if (kwTokens.length === 0) continue;

      if (kwTokens.length === 1) {
        const token = kwTokens[0];
        if (token && !FAQ_STOPWORDS.has(token) && messageTokenSet.has(token)) {
          score += 1;
        }
      } else {
        // Multi-word phrase check on singularized token stream (e.g. "life jacket", "vegetarian food").
        const phrase = kwTokens.join(' ');
        const phraseRegex = new RegExp(`\\b${escapeRegExp(phrase)}\\b`);
        if (phraseRegex.test(normalizedMessageJoined)) {
          score += kwTokens.length + 1;
        }
      }
    }

    // Prefer higher overlap; tie-break in favor of newer approved FAQs (later in list).
    if (score > 0 && score >= bestScore) {
      bestScore = score;
      bestMatch = faq;
    }
  }

  return bestMatch;
}

// ---------------------------------------------------------------------------
// 4. Escalation Creator
// ---------------------------------------------------------------------------

export function createEscalation(
  state: AppState,
  customerId: string,
  type: EscalationType,
  question: string,
  createdAt = 'Sat · Pending',
): AppState {
  const customer = state.customers.find((c) => c.id === customerId);
  if (!customer) {
    throw new Error(`Customer not found: ${customerId}`);
  }

  const trimmedQuestion = question.trim();
  const duplicatePending = state.escalations.some(
    (esc) =>
      esc.customerId === customerId &&
      esc.type === type &&
      esc.status === 'pending' &&
      esc.question.trim().toLowerCase() === trimmedQuestion.toLowerCase(),
  );

  const nextCustomers = state.customers.map((c) =>
    c.id === customerId ? { ...c, stage: 'needs_owner' as const } : c,
  );

  if (duplicatePending) {
    return {
      ...state,
      customers: nextCustomers,
    };
  }

  let seq = state.escalations.length + 1;
  let id = `esc-${customerId}-${seq}`;
  const existingIds = new Set(state.escalations.map((e) => e.id));
  while (existingIds.has(id)) {
    seq += 1;
    id = `esc-${customerId}-${seq}`;
  }

  const newEscalation: Escalation = {
    id,
    customerId,
    customerName: customer.name,
    type,
    question: trimmedQuestion,
    status: 'pending',
    createdAt,
  };

  return {
    ...state,
    customers: nextCustomers,
    escalations: [...state.escalations, newEscalation],
  };
}

// ---------------------------------------------------------------------------
// 5 & 6. River-Rise Preview Plan & Human-Approved Batch Reschedule
// ---------------------------------------------------------------------------

export interface WeatherCancelOptions {
  slotId?: string;
  targetSlotId?: string;
  date?: string;
  time?: string;
}

export interface RiverRisePlanItem {
  customerId: string;
  customerName: string;
  groupSize: number;
  suggestedSlotId: string;
  suggestedSlotLabel: string;
  draftedMessage: string;
}

const DAY_ORDER: Record<string, number> = {
  Fri: 0,
  Sat: 1,
  Sun: 2,
  Mon: 3,
};

function slotChronologicalMinutes(slot: Slot): number {
  const dayOffset = (DAY_ORDER[slot.dayLabel] ?? 9) * 24 * 60;
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(slot.timeLabel.trim());
  if (!match) return dayOffset;

  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (meridiem === 'PM' && hours !== 12) hours += 12;
  if (meridiem === 'AM' && hours === 12) hours = 0;

  return dayOffset + hours * 60 + minutes;
}

/** Formats an ISO date string (YYYY-MM-DD) deterministically in UTC, e.g. "Sat, Dec 5". */
export function formatWeatherDateLabel(dateValue: string): string {
  const trimmed = dateValue.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return trimmed;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  try {
    const utcDate = new Date(Date.UTC(year, month - 1, day));
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(utcDate);
  } catch {
    return trimmed;
  }
}

function resolveCancelledDateTimeLabel(slot: Slot, date?: string, time?: string): string {
  const chosenTime = time?.trim() || slot.timeLabel;
  if (date?.trim()) {
    return `${formatWeatherDateLabel(date)} · ${chosenTime}`;
  }
  if (time?.trim()) {
    return `${slot.dayLabel} ${chosenTime}`;
  }
  return `${slot.dayLabel} ${slot.timeLabel}`;
}

function resolveWeatherReasonPhrase(state: AppState, cancelledSlot: Slot): string {
  if (cancelledSlot.id === state.weatherConfig?.slotId) {
    return state.weatherConfig.reasonPhrase;
  }
  if (state.operatorId === 'ganga-rapid' && cancelledSlot.activityId === ACTIVITY_IDS.bungee) {
    return 'adverse weather & wind conditions';
  }
  return state.weatherConfig?.reasonPhrase ?? 'rising water level on the Ganga';
}

function findAffectedCustomersOnSlot(customers: Customer[], slotId: string): Customer[] {
  return customers.filter(
    (c) =>
      c.activeSlotId === slotId &&
      (c.groupSize ?? 0) > 0 &&
      c.stage !== 'rescheduled',
  );
}

/** Picks the best open same-activity reschedule target slot for a cancelled slot. */
export function getBestRescheduleTargetSlot(
  slots: Slot[],
  cancelledSlot: Slot,
  totalSeatsNeeded: number = cancelledSlot.bookedSeats + cancelledSlot.heldSeats,
): Slot | undefined {
  const cancelledMinutes = slotChronologicalMinutes(cancelledSlot);
  const openSameActivity = slots.filter(
    (s) =>
      s.activityId === cancelledSlot.activityId &&
      s.id !== cancelledSlot.id &&
      s.status === 'open' &&
      computeFreeSeats(s) > 0,
  );

  // Prefer future slots (after the cancelled slot) that can hold all affected guests cleanly.
  const futureFitting = openSameActivity
    .filter(
      (s) =>
        slotChronologicalMinutes(s) > cancelledMinutes &&
        computeFreeSeats(s) >= Math.max(1, totalSeatsNeeded),
    )
    .sort((a, b) => slotChronologicalMinutes(a) - slotChronologicalMinutes(b));

  if (futureFitting.length > 0) {
    return futureFitting[0];
  }

  // Fallback: any open slot for the same activity with the highest free seat count.
  const anyFitting = [...openSameActivity].sort(
    (a, b) => computeFreeSeats(b) - computeFreeSeats(a),
  );

  return anyFitting[0];
}

function resolveTargetSlot(
  state: AppState,
  cancelledSlot: Slot,
  defaultSlotId: string,
  totalAffectedSeats: number,
  hasExplicitTarget: boolean,
  explicitTargetSlotId?: string,
): Slot | undefined {
  if (hasExplicitTarget) {
    if (!explicitTargetSlotId) return undefined;
    return state.slots.find(
      (s) =>
        s.id === explicitTargetSlotId &&
        s.id !== cancelledSlot.id &&
        s.status === 'open',
    );
  }

  if (cancelledSlot.id === defaultSlotId && state.weatherConfig?.targetSlotId) {
    const configuredTarget = state.slots.find(
      (s) =>
        s.id === state.weatherConfig.targetSlotId &&
        s.id !== cancelledSlot.id &&
        s.status === 'open',
    );
    if (configuredTarget && computeFreeSeats(configuredTarget) > 0) {
      return configuredTarget;
    }
  }

  return getBestRescheduleTargetSlot(state.slots, cancelledSlot, totalAffectedSeats);
}

function formatWeatherRescheduleMessage(
  operatorLabel: string,
  reasonPhrase: string,
  activityName: string,
  cancelledDateTimeLabel: string,
  targetSlotLabel: string,
  groupSize: number,
  hasCustomDate: boolean,
): string {
  const seatWord = groupSize === 1 ? '1 seat has' : `${groupSize} seats have`;
  const prefix = hasCustomDate ? 'The' : "Today's";
  return `Weather & safety update from ${operatorLabel}: ${prefix} ${cancelledDateTimeLabel} ${activityName} slot is suspended due to ${reasonPhrase}. Your ${seatWord} been moved to ${targetSlotLabel} at no extra charge. Reply YES to confirm ${targetSlotLabel}, or message us if you prefer a full refund.`;
}

function formatWeatherOverflowMessage(
  operatorLabel: string,
  reasonPhrase: string,
  activityName: string,
  cancelledDateTimeLabel: string,
  groupSize: number,
  hasCustomDate: boolean,
): string {
  const seatWord = groupSize === 1 ? '1 seat' : `${groupSize} seats`;
  const prefix = hasCustomDate ? 'The' : "Today's";
  return `Weather & safety update from ${operatorLabel}: ${prefix} ${cancelledDateTimeLabel} ${activityName} slot is suspended due to ${reasonPhrase}. Our desk is calling you directly to reschedule your ${seatWord} or process an immediate full refund.`;
}

/**
 * Pure preview generator: computes who is affected and drafts exact reschedule
 * messages WITHOUT mutating or returning modified AppState.
 */
export function generateRiverRisePlan(
  state: AppState,
  slotIdOrConfig?: string | WeatherCancelOptions,
): RiverRisePlanItem[] {
  const config: WeatherCancelOptions =
    typeof slotIdOrConfig === 'string'
      ? { slotId: slotIdOrConfig }
      : (slotIdOrConfig ?? {});

  const defaultSlotId = state.weatherConfig?.slotId ?? SLOT_IDS.raftSat1500;
  const slotId = config.slotId || defaultSlotId;
  const cancelledSlot = state.slots.find((s) => s.id === slotId);
  if (!cancelledSlot) return [];

  const activity = state.activities.find((a) => a.id === cancelledSlot.activityId);
  const activityName = activity?.name ?? 'Activity';
  const operatorLabel = state.operatorName.split('·')[0]?.trim() || state.operatorName;
  const reasonPhrase = resolveWeatherReasonPhrase(state, cancelledSlot);
  const hasCustomDate = Boolean(config.date?.trim());
  const cancelledDateTimeLabel = resolveCancelledDateTimeLabel(
    cancelledSlot,
    config.date,
    config.time,
  );

  const affectedCustomers = findAffectedCustomersOnSlot(state.customers, slotId);
  const whatsappBookedSeats = affectedCustomers
    .filter((c) => c.seatStatus === 'confirmed')
    .reduce((sum, c) => sum + (c.groupSize ?? 0), 0);
  const whatsappHeldSeats = affectedCustomers
    .filter((c) => c.seatStatus !== 'confirmed')
    .reduce((sum, c) => sum + (c.groupSize ?? 0), 0);

  const affectedBooked = cancelledSlot.bookedSeats;
  const affectedHeld = cancelledSlot.heldSeats;
  const totalAffectedSeats = affectedBooked + affectedHeld;

  const unlinkedBatchSeats = Math.max(
    0,
    totalAffectedSeats - (whatsappBookedSeats + whatsappHeldSeats),
  );

  const hasExplicitTarget = typeof slotIdOrConfig === 'object' && 'targetSlotId' in config && config.targetSlotId !== undefined;
  const bestTargetSlot = resolveTargetSlot(
    state,
    cancelledSlot,
    defaultSlotId,
    totalAffectedSeats,
    hasExplicitTarget,
    config.targetSlotId,
  );

  let remainingTargetSeats = bestTargetSlot ? computeFreeSeats(bestTargetSlot) : 0;

  const items: RiverRisePlanItem[] = affectedCustomers.map((customer) => {
    const groupSize = customer.groupSize ?? 1;

    if (bestTargetSlot && remainingTargetSeats >= groupSize) {
      remainingTargetSeats -= groupSize;
      const suggestedSlotLabel = `${bestTargetSlot.dayLabel} ${bestTargetSlot.timeLabel}`;
      return {
        customerId: customer.id,
        customerName: customer.name,
        groupSize,
        suggestedSlotId: bestTargetSlot.id,
        suggestedSlotLabel,
        draftedMessage: formatWeatherRescheduleMessage(
          operatorLabel,
          reasonPhrase,
          activityName,
          cancelledDateTimeLabel,
          suggestedSlotLabel,
          groupSize,
          hasCustomDate,
        ),
      };
    }

    return {
      customerId: customer.id,
      customerName: customer.name,
      groupSize,
      suggestedSlotId: '',
      suggestedSlotLabel: 'Manual callback / full refund offer',
      draftedMessage: formatWeatherOverflowMessage(
        operatorLabel,
        reasonPhrase,
        activityName,
        cancelledDateTimeLabel,
        groupSize,
        hasCustomDate,
      ),
    };
  });

  // Include existing OkGhumo batch manifest seats even when 0 WhatsApp threads booked this slot.
  if (unlinkedBatchSeats > 0) {
    if (bestTargetSlot && remainingTargetSeats >= unlinkedBatchSeats) {
      remainingTargetSeats -= unlinkedBatchSeats;
      const suggestedSlotLabel = `${bestTargetSlot.dayLabel} ${bestTargetSlot.timeLabel}`;
      items.push({
        customerId: 'okghumo-batch-manifest',
        customerName: 'OkGhumo Batch Bookings (Pre-Confirmed)',
        groupSize: unlinkedBatchSeats,
        suggestedSlotId: bestTargetSlot.id,
        suggestedSlotLabel,
        draftedMessage: formatWeatherRescheduleMessage(
          operatorLabel,
          reasonPhrase,
          activityName,
          cancelledDateTimeLabel,
          suggestedSlotLabel,
          unlinkedBatchSeats,
          hasCustomDate,
        ),
      });
    } else {
      items.push({
        customerId: 'okghumo-batch-manifest',
        customerName: 'OkGhumo Batch Bookings (Pre-Confirmed)',
        groupSize: unlinkedBatchSeats,
        suggestedSlotId: '',
        suggestedSlotLabel: 'Manual callback / full refund offer',
        draftedMessage: formatWeatherOverflowMessage(
          operatorLabel,
          reasonPhrase,
          activityName,
          cancelledDateTimeLabel,
          unlinkedBatchSeats,
          hasCustomDate,
        ),
      });
    }
  }

  return items;
}

/**
 * Commits the weather cancellation ONLY after explicit owner approval.
 */
export function applyRiverRiseApproval(
  state: AppState,
  slotIdOrConfig?: string | WeatherCancelOptions,
  targetSlotIdOrApprovedAt?: string,
  approvedAtArg?: string,
): AppState {
  const isConfigObject = typeof slotIdOrConfig === 'object' && slotIdOrConfig !== null;
  const config: WeatherCancelOptions = isConfigObject
    ? slotIdOrConfig
    : { slotId: slotIdOrConfig };

  const defaultSlotId = state.weatherConfig?.slotId ?? SLOT_IDS.raftSat1500;
  const slotId = config.slotId || defaultSlotId;
  const cancelledSlot = state.slots.find((s) => s.id === slotId);
  if (!cancelledSlot) {
    return state;
  }

  const approvedAt = isConfigObject
    ? (targetSlotIdOrApprovedAt ?? approvedAtArg ?? 'Sat 3:02 PM')
    : (approvedAtArg ?? 'Sat 3:02 PM');

  const hasExplicitTarget = isConfigObject
    ? 'targetSlotId' in config && config.targetSlotId !== undefined
    : targetSlotIdOrApprovedAt !== undefined;

  const explicitTargetSlotId = isConfigObject
    ? config.targetSlotId
    : targetSlotIdOrApprovedAt;

  const totalAffectedSeats = cancelledSlot.bookedSeats + cancelledSlot.heldSeats;
  const targetSlot = resolveTargetSlot(
    state,
    cancelledSlot,
    defaultSlotId,
    totalAffectedSeats,
    hasExplicitTarget,
    explicitTargetSlotId,
  );

  const activity = state.activities.find((a) => a.id === cancelledSlot.activityId);
  const activityName = activity?.name ?? 'Activity';
  const operatorLabel = state.operatorName.split('·')[0]?.trim() || state.operatorName;
  const reasonPhrase = resolveWeatherReasonPhrase(state, cancelledSlot);
  const hasCustomDate = Boolean(config.date?.trim());
  const cancelledDateTimeLabel = resolveCancelledDateTimeLabel(
    cancelledSlot,
    config.date,
    config.time,
  );
  const targetSlotLabel = targetSlot ? `${targetSlot.dayLabel} ${targetSlot.timeLabel}` : '';

  let remainingTargetFree = targetSlot ? computeFreeSeats(targetSlot) : 0;
  let movedBookedSeats = 0;
  let movedHeldSeats = 0;

  const nextCustomers: Customer[] = state.customers.map((customer) => {
    const groupSize = customer.groupSize ?? 0;
    const isAffected =
      customer.activeSlotId === slotId &&
      groupSize > 0 &&
      customer.stage !== 'rescheduled';

    if (!isAffected) {
      return customer;
    }

    const msgId = `msg-weather-${customer.id}-${customer.messages.length + 1}`;
    const isConfirmedBooking = customer.seatStatus === 'confirmed';

    if (targetSlot && targetSlot.status === 'open' && remainingTargetFree >= groupSize) {
      remainingTargetFree -= groupSize;
      if (isConfirmedBooking) {
        movedBookedSeats += groupSize;
      } else {
        movedHeldSeats += groupSize;
      }

      const weatherMsg: Message = {
        id: msgId,
        sender: 'owner',
        text: formatWeatherRescheduleMessage(
          operatorLabel,
          reasonPhrase,
          activityName,
          cancelledDateTimeLabel,
          targetSlotLabel,
          groupSize,
          hasCustomDate,
        ),
        timestamp: approvedAt,
        tag: 'weather_update',
        receipt: {
          checked: [
            `${cancelledDateTimeLabel} closed (${reasonPhrase})`,
            `${targetSlotLabel} capacity check for ${groupSize} pax`,
          ],
          decision: `WEATHER_RESCHEDULED → Moved ${groupSize} seats to ${targetSlotLabel}`,
          boundary: 'Sent only after explicit human owner sign-off',
        },
      };

      return {
        ...customer,
        activeSlotId: targetSlot.id,
        stage: 'rescheduled',
        messages: [...customer.messages, weatherMsg],
      };
    }

    // Target slot absent or lacks room for this group: never overbook; send polite refund/callback offer.
    const overflowMsg: Message = {
      id: msgId,
      sender: 'owner',
      text: formatWeatherOverflowMessage(
        operatorLabel,
        reasonPhrase,
        activityName,
        cancelledDateTimeLabel,
        groupSize,
        hasCustomDate,
      ),
      timestamp: approvedAt,
      tag: 'weather_update',
      receipt: {
        checked: [
          `${cancelledDateTimeLabel} closed (${reasonPhrase})`,
          targetSlot
            ? `${targetSlotLabel} has insufficient capacity for ${groupSize} pax`
            : 'No open reschedule slot available for this activity',
        ],
        decision: 'WEATHER_REFUND_OR_CALLBACK → Flagged for direct reschedule or full refund',
        boundary: 'Sent only after explicit human owner sign-off',
      },
    };

    return {
      ...customer,
      stage: 'needs_owner',
      messages: [...customer.messages, overflowMsg],
    };
  });

  // Also move remaining pre-booked OkGhumo batch seats (when target has capacity)
  if (targetSlot && targetSlot.status === 'open' && remainingTargetFree > 0) {
    const unlinkedBooked = Math.max(0, cancelledSlot.bookedSeats - movedBookedSeats);
    const batchBookedToMove = Math.min(unlinkedBooked, remainingTargetFree);
    movedBookedSeats += batchBookedToMove;
    remainingTargetFree -= batchBookedToMove;

    const unlinkedHeld = Math.max(0, cancelledSlot.heldSeats - movedHeldSeats);
    const batchHeldToMove = Math.min(unlinkedHeld, remainingTargetFree);
    movedHeldSeats += batchHeldToMove;
    remainingTargetFree -= batchHeldToMove;
  }

  const nextSlots: Slot[] = state.slots.map((s) => {
    if (s.id === slotId) {
      return {
        ...s,
        bookedSeats: Math.max(0, s.bookedSeats - movedBookedSeats),
        heldSeats: Math.max(0, s.heldSeats - movedHeldSeats),
        status: 'cancelled_weather',
      };
    }
    if (targetSlot && s.id === targetSlot.id) {
      const nextBooked = s.bookedSeats + movedBookedSeats;
      const nextHeld = s.heldSeats + movedHeldSeats;
      return {
        ...s,
        bookedSeats: nextBooked,
        heldSeats: nextHeld,
        status: nextBooked >= s.capacity ? 'full' : s.status,
      };
    }
    return s;
  });

  return {
    ...state,
    slots: nextSlots,
    customers: nextCustomers,
  };
}
