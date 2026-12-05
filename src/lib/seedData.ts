import type { AppState, OperatorId } from './types';

/**
 * 100% fictional demo data for two adventure operators:
 * 1. Ganga Rapid Adventures · Rishikesh
 * 2. Bir Skyflyers Paragliding · Bir Billing
 *
 * Pre-seeded sample user accounts are omitted: each operator starts with a
 * single clean Guest 1 WhatsApp session plus realistic Saturday slot inventory.
 */

export const SEED_SCHEMA_VERSION = 6;

export interface OperatorMeta {
  id: OperatorId;
  name: string;
  shortName: string;
  location: string;
}

export const OPERATORS: readonly OperatorMeta[] = [
  {
    id: 'ganga-rapid',
    name: 'Ganga Rapid Adventures · Rishikesh',
    shortName: 'Ganga Rapid Adventures',
    location: 'Rishikesh',
  },
  {
    id: 'bir-skyflyers',
    name: 'Bir Skyflyers Paragliding · Bir Billing',
    shortName: 'Bir Skyflyers Paragliding',
    location: 'Bir Billing',
  },
] as const;

// ---------------------------------------------------------------------------
// Operator 1: Ganga Rapid Adventures (Rishikesh)
// ---------------------------------------------------------------------------

export const ACTIVITY_IDS = {
  rafting: 'rafting-16km',
  bungee: 'bungee-83m',
  cliff: 'cliff-jump',
} as const;

export const SLOT_IDS = {
  raftSat1000: 'slot-raft-sat-1000',
  raftSat1400: 'slot-raft-sat-1400',
  raftSat1500: 'slot-raft-sat-1500',
  raftSun0900: 'slot-raft-sun-0900',
  bungeeSat1100: 'slot-bungee-sat-1100',
  bungeeSat1430: 'slot-bungee-sat-1430',
  cliffSat1300: 'slot-cliff-sat-1300',
} as const;

// ---------------------------------------------------------------------------
// Operator 2: Bir Skyflyers Paragliding (Bir Billing)
// ---------------------------------------------------------------------------

export const BIR_ACTIVITY_IDS = {
  tandem: 'bir-tandem-fly',
  acro: 'bir-acro-thrill',
  trek: 'bir-ridge-trek',
} as const;

export const BIR_SLOT_IDS = {
  tandemSat1100: 'slot-bir-tandem-sat-1100',
  tandemSat1400: 'slot-bir-tandem-sat-1400',
  tandemSat1530: 'slot-bir-tandem-sat-1530',
  tandemSun0930: 'slot-bir-tandem-sun-0930',
  acroSat1300: 'slot-bir-acro-sat-1300',
  trekSat1630: 'slot-bir-trek-sat-1630',
} as const;

function createGangaRapidSeedState(): AppState {
  return {
    schemaVersion: SEED_SCHEMA_VERSION,
    operatorId: 'ganga-rapid',
    operatorName: 'Ganga Rapid Adventures · Rishikesh',
    shortOperatorLabel: 'Ganga Rapid · Rishikesh',
    weatherConfig: {
      slotId: SLOT_IDS.raftSat1500,
      targetSlotId: SLOT_IDS.raftSun0900,
      activityTitle: '16km River Rafting · Saturday 3:00 PM',
      slotSubtitle: 'Shivpuri → Rishikesh stretch · Afternoon water-release safety control',
      reasonPhrase: 'rising water level on the Ganga',
      triggerButtonLabel: 'Trigger 3 PM River Rise Cancellation',
      closedBadgeLabel: 'Cancelled · River Closed',
      closedNoticeTitle: 'Saturday 3:00 PM Rafting is marked Cancelled (High Water Level).',
    },

    activities: [
      {
        id: ACTIVITY_IDS.rafting,
        name: '16km River Rafting',
        priceInr: 1500,
        minAge: 14,
        minWeightKg: 35,
        maxWeightKg: 110,
        safetyNotes:
          'Shivpuri to Rishikesh stretch, Grade III rapids. Life jacket and helmet are mandatory. Non-swimmers allowed with a guide briefing.',
        medicalRestrictions: ['pregnancy', 'severe heart condition', 'recent fracture'],
      },
      {
        id: ACTIVITY_IDS.bungee,
        name: '83m Bungee Jump',
        priceInr: 3700,
        minAge: 15,
        minWeightKg: 40,
        maxWeightKg: 110,
        safetyNotes:
          'Weight is checked on the scale at the jump site. Under-18 jumpers need a parent or guardian present to sign the consent form.',
        medicalRestrictions: [
          'pregnancy',
          'heart condition',
          'back/neck injury',
          'epilepsy',
          'high blood pressure',
        ],
      },
      {
        id: ACTIVITY_IDS.cliff,
        name: 'Cliff Jumping + Body Surfing',
        priceInr: 800,
        minAge: 12,
        minWeightKg: 30,
        maxWeightKg: 115,
        safetyNotes:
          'Jump height is chosen by the guide based on the day’s water level. Body surfing only in marked calm stretches.',
        medicalRestrictions: ['pregnancy', 'recent fracture'],
      },
    ],

    slots: [
      {
        id: SLOT_IDS.raftSat1000,
        activityId: ACTIVITY_IDS.rafting,
        dayLabel: 'Sat',
        timeLabel: '10:00 AM',
        capacity: 12,
        bookedSeats: 9,
        heldSeats: 0,
        status: 'open',
      },
      {
        id: SLOT_IDS.raftSat1400,
        activityId: ACTIVITY_IDS.rafting,
        dayLabel: 'Sat',
        timeLabel: '2:00 PM',
        capacity: 12,
        bookedSeats: 11,
        heldSeats: 0,
        status: 'open',
      },
      {
        id: SLOT_IDS.raftSat1500,
        activityId: ACTIVITY_IDS.rafting,
        dayLabel: 'Sat',
        timeLabel: '3:00 PM',
        capacity: 12,
        bookedSeats: 8,
        heldSeats: 0,
        status: 'open',
      },
      {
        id: SLOT_IDS.raftSun0900,
        activityId: ACTIVITY_IDS.rafting,
        dayLabel: 'Sun',
        timeLabel: '9:00 AM',
        capacity: 16,
        bookedSeats: 4,
        heldSeats: 0,
        status: 'open',
      },
      {
        id: SLOT_IDS.bungeeSat1100,
        activityId: ACTIVITY_IDS.bungee,
        dayLabel: 'Sat',
        timeLabel: '11:00 AM',
        capacity: 10,
        bookedSeats: 7,
        heldSeats: 0,
        status: 'open',
      },
      {
        id: SLOT_IDS.bungeeSat1430,
        activityId: ACTIVITY_IDS.bungee,
        dayLabel: 'Sat',
        timeLabel: '2:30 PM',
        capacity: 10,
        bookedSeats: 6,
        heldSeats: 0,
        status: 'open',
      },
      {
        id: SLOT_IDS.cliffSat1300,
        activityId: ACTIVITY_IDS.cliff,
        dayLabel: 'Sat',
        timeLabel: '1:00 PM',
        capacity: 15,
        bookedSeats: 10,
        heldSeats: 0,
        status: 'open',
      },
    ],

    customers: [
      {
        id: 'guest-1',
        name: 'Guest 1',
        mockPhone: '+91 90000 00001',
        notes: '',
        stage: 'enquiry',
        messages: [],
      },
    ],

    escalations: [],

    approvedFaqs: [
      {
        id: 'faq-safety-gear',
        keywords: [
          'life jacket',
          'life jackets',
          'jacket',
          'dry bag',
          'dry bags',
          'helmet',
          'safety gear',
        ],
        questionSummary: 'Do we get life jackets and dry bags?',
        approvedAnswer:
          'Yes, ISI-certified life jackets, helmets, and dry bags are included at no extra charge.',
        approvedAt: 'Fri 5:30 PM',
      },
    ],

    callbacks: [],
  };
}

function createBirSkyflyersSeedState(): AppState {
  return {
    schemaVersion: SEED_SCHEMA_VERSION,
    operatorId: 'bir-skyflyers',
    operatorName: 'Bir Skyflyers Paragliding · Bir Billing',
    shortOperatorLabel: 'Bir Skyflyers · Bir Billing',
    weatherConfig: {
      slotId: BIR_SLOT_IDS.tandemSat1530,
      targetSlotId: BIR_SLOT_IDS.tandemSun0930,
      activityTitle: 'Tandem Paragliding · Saturday 3:30 PM',
      slotSubtitle: 'Billing takeoff (2,400m) → Chougan landing · Afternoon valley wind control',
      reasonPhrase: 'high crosswinds at Billing takeoff',
      triggerButtonLabel: 'Trigger 3:30 PM High-Wind Cancellation',
      closedBadgeLabel: 'Cancelled · High Wind',
      closedNoticeTitle:
        'Saturday 3:30 PM Tandem Paragliding is marked Cancelled (High Wind Advisory).',
    },

    activities: [
      {
        id: BIR_ACTIVITY_IDS.tandem,
        name: 'Tandem Paragliding',
        priceInr: 3000,
        minAge: 14,
        minWeightKg: 30,
        maxWeightKg: 95,
        safetyNotes:
          'Billing takeoff (2,400m) to Chougan landing site, 20–25 min flight with certified pilot. Harness & helmet mandatory; scale weight checked at takeoff.',
        medicalRestrictions: ['pregnancy', 'heart condition', 'recent fracture', 'epilepsy'],
      },
      {
        id: BIR_ACTIVITY_IDS.acro,
        name: 'Acro Thrill Flight',
        priceInr: 4500,
        minAge: 18,
        minWeightKg: 45,
        maxWeightKg: 90,
        safetyNotes:
          'High-G spirals and wingovers over Bir valley. Strict 45–90 kg harness load limit and 18+ age check.',
        medicalRestrictions: [
          'pregnancy',
          'heart condition',
          'back/neck injury',
          'epilepsy',
          'high blood pressure',
        ],
      },
      {
        id: BIR_ACTIVITY_IDS.trek,
        name: 'Sunset Ridge Trek',
        priceInr: 900,
        minAge: 10,
        minWeightKg: 25,
        maxWeightKg: 120,
        safetyNotes:
          'Guided 4km golden-hour ridge walk near Billing meadow with chai stop. Suitable for guests above tandem flight weight limits.',
        medicalRestrictions: ['pregnancy', 'recent fracture'],
      },
    ],

    slots: [
      {
        id: BIR_SLOT_IDS.tandemSat1100,
        activityId: BIR_ACTIVITY_IDS.tandem,
        dayLabel: 'Sat',
        timeLabel: '11:00 AM',
        capacity: 10,
        bookedSeats: 7,
        heldSeats: 0,
        status: 'open',
      },
      {
        id: BIR_SLOT_IDS.tandemSat1400,
        activityId: BIR_ACTIVITY_IDS.tandem,
        dayLabel: 'Sat',
        timeLabel: '2:00 PM',
        capacity: 10,
        bookedSeats: 3,
        heldSeats: 0,
        status: 'open',
      },
      {
        id: BIR_SLOT_IDS.tandemSat1530,
        activityId: BIR_ACTIVITY_IDS.tandem,
        dayLabel: 'Sat',
        timeLabel: '3:30 PM',
        capacity: 10,
        bookedSeats: 6,
        heldSeats: 0,
        status: 'open',
      },
      {
        id: BIR_SLOT_IDS.tandemSun0930,
        activityId: BIR_ACTIVITY_IDS.tandem,
        dayLabel: 'Sun',
        timeLabel: '9:30 AM',
        capacity: 12,
        bookedSeats: 3,
        heldSeats: 0,
        status: 'open',
      },
      {
        id: BIR_SLOT_IDS.acroSat1300,
        activityId: BIR_ACTIVITY_IDS.acro,
        dayLabel: 'Sat',
        timeLabel: '1:00 PM',
        capacity: 6,
        bookedSeats: 4,
        heldSeats: 0,
        status: 'open',
      },
      {
        id: BIR_SLOT_IDS.trekSat1630,
        activityId: BIR_ACTIVITY_IDS.trek,
        dayLabel: 'Sat',
        timeLabel: '4:30 PM',
        capacity: 12,
        bookedSeats: 8,
        heldSeats: 0,
        status: 'open',
      },
    ],

    customers: [
      {
        id: 'guest-1',
        name: 'Guest 1',
        mockPhone: '+91 90000 00001',
        notes: '',
        stage: 'enquiry',
        messages: [],
      },
    ],

    escalations: [],

    approvedFaqs: [
      {
        id: 'faq-bir-takeoff-jeep',
        keywords: ['jeep', 'shuttle', 'transfer', 'chougan', 'takeoff', 'landing'],
        questionSummary: 'Is jeep transfer from Chougan landing site to Billing takeoff included?',
        approvedAnswer:
          'Yes, shared 4x4 gypsy transfer from our Chougan landing office up to Billing takeoff is included in your flight tariff.',
        approvedAt: 'Fri 6:00 PM',
      },
    ],

    callbacks: [],
  };
}

/** Returns a fresh, independent copy of the requested operator's seed state. */
export function createSeedState(operatorId: OperatorId = 'ganga-rapid'): AppState {
  if (operatorId === 'bir-skyflyers') {
    return createBirSkyflyersSeedState();
  }
  return createGangaRapidSeedState();
}

/** Returns fresh seed states for all registered mock operators. */
export function createAllOperatorSeedStates(): Record<OperatorId, AppState> {
  return {
    'ganga-rapid': createGangaRapidSeedState(),
    'bir-skyflyers': createBirSkyflyersSeedState(),
  };
}
