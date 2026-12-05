import path from 'node:path';
import { fileURLToPath } from 'node:url';
import PptxGenJS from 'pptxgenjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const OUTPUT_PATH = path.resolve(__dirname, '..', 'Team_Vikings_OkGhumo_Pitch.pptx');

// Brand & Workspace Palette (matches okghumo-gatekeeper UI)
const C = {
  stone: 'F7F7F4',
  stoneAlt: 'EFEFE9',
  white: 'FFFFFF',
  border: 'E6E5E0',
  borderDash: 'C9C7BE',
  ink: '141413',
  muted: '5C5A55',
  subtle: '8C8A84',
  pine: '0E3A2A',
  pineSoft: 'E8F1EC',
  pineMid: '174B38',
  pineInkLight: 'D8E4DF',
  amber: 'B45309',
  amberBright: 'F59E0B',
  amberBg: 'FDF4E8',
  crimson: '9B1C1C',
  crimsonBg: 'FBECEC',
};

const FONT = 'Helvetica Neue';

function addHeader(slide, eyebrow, title) {
  slide.background = { color: C.stone };

  slide.addText(eyebrow.toUpperCase(), {
    x: 0.75,
    y: 0.42,
    w: 11.83,
    h: 0.25,
    fontFace: FONT,
    fontSize: 10.5,
    bold: true,
    color: C.subtle,
    charSpacing: 1.8,
  });

  slide.addText(title, {
    x: 0.75,
    y: 0.7,
    w: 11.83,
    h: 0.56,
    fontFace: FONT,
    fontSize: 28,
    bold: true,
    color: C.ink,
    margin: 0,
  });

  slide.addShape('rect', {
    x: 0.75,
    y: 1.38,
    w: 11.83,
    h: 0.015,
    fill: { color: C.border },
    line: { color: C.border, width: 0 },
  });
}

function addFooter(slide, pageNum, dark = false) {
  const color = dark ? 'A8C0B6' : C.subtle;
  slide.addText('Team Vikings · OkGhumo', {
    x: 0.75,
    y: 7.05,
    w: 6,
    h: 0.25,
    fontFace: FONT,
    fontSize: 10,
    color,
  });
  slide.addText(`${pageNum} / 10`, {
    x: 10.58,
    y: 7.05,
    w: 2.0,
    h: 0.25,
    fontFace: FONT,
    fontSize: 10,
    color,
    align: 'right',
  });
}

function addCard(slide, { x, y, w, h, fill = C.white, border = C.border, dash = false }) {
  slide.addShape('roundRect', {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: fill },
    line: {
      color: border,
      width: 1,
      dashType: dash ? 'dash' : 'solid',
    },
  });
}

function addBulletList(slide, items, { x, y, w, h, fontSize = 15.5, color = C.ink, bulletColor = C.pine }) {
  const runs = items.map((text) => ({
    text,
    options: {
      bullet: { code: '2022', color: bulletColor },
      paraSpaceAfter: 10,
      breakLine: true,
    },
  }));

  slide.addText(runs, {
    x,
    y,
    w,
    h,
    fontFace: FONT,
    fontSize,
    color,
    valign: 'top',
    lineSpacingMultiple: 1.25,
  });
}

function main() {
  const pptx = new PptxGenJS();
  pptx.layout = 'LAYOUT_WIDE'; // 13.333" x 7.5"
  pptx.author = 'Team Vikings';
  pptx.company = 'OkGhumo Gatekeeper';
  pptx.title = 'Bucketlistt fills the slots. OkGhumo runs the show.';

  // -------------------------------------------------------------------------
  // SLIDE 1 — Title Slide (Deep Pine dark ground)
  // -------------------------------------------------------------------------
  {
    const slide = pptx.addSlide();
    slide.background = { color: C.pine };

    slide.addText('TEAM VIKINGS  ·  BUCKETLISTT  ·  THE SATURDAY RUSH', {
      x: 1.0,
      y: 1.55,
      w: 11.3,
      h: 0.35,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: C.amberBright,
      charSpacing: 2.2,
    });

    slide.addText('Bucketlistt fills the slots.\nOkGhumo runs the show.', {
      x: 1.0,
      y: 2.1,
      w: 11.3,
      h: 2.0,
      fontFace: FONT,
      fontSize: 44,
      bold: true,
      color: C.white,
      lineSpacingMultiple: 1.15,
      margin: 0,
    });

    slide.addShape('rect', {
      x: 1.0,
      y: 4.35,
      w: 1.4,
      h: 0.05,
      fill: { color: C.amberBright },
      line: { color: C.amberBright, width: 0 },
    });

    slide.addText('Rule-Locked WhatsApp Enquiry Gatekeeper & 8 PM Owner Desk', {
      x: 1.0,
      y: 4.68,
      w: 11.3,
      h: 0.5,
      fontFace: FONT,
      fontSize: 19,
      color: C.pineInkLight,
      margin: 0,
    });

    slide.addText('Concept Simulation · Ganga Rapid Adventures, Rishikesh', {
      x: 1.0,
      y: 6.45,
      w: 9.0,
      h: 0.3,
      fontFace: FONT,
      fontSize: 12,
      color: '9AB8AC',
    });

    addFooter(slide, 1, true);
  }

  // -------------------------------------------------------------------------
  // SLIDE 2 — The Operator & The Pain
  // -------------------------------------------------------------------------
  {
    const slide = pptx.addSlide();
    addHeader(slide, 'THE PROBLEM', 'The Empty Seat That Dies Forever');

    // Left Column: Who + Pain
    addCard(slide, { x: 0.75, y: 1.75, w: 6.95, h: 4.9 });

    slide.addText('THE OPERATOR', {
      x: 1.1,
      y: 2.05,
      w: 6.2,
      h: 0.28,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.pine,
      charSpacing: 1.5,
    });
    slide.addText(
      'Small Rishikesh adventure operator — 4 guides, 2 river batches a day, fitting life jackets while 40+ calls and WhatsApp pings hit one phone.',
      {
        x: 1.1,
        y: 2.4,
        w: 6.25,
        h: 1.2,
        fontFace: FONT,
        fontSize: 16.5,
        color: C.ink,
        lineSpacingMultiple: 1.3,
      },
    );

    slide.addShape('rect', {
      x: 1.1,
      y: 3.85,
      w: 6.25,
      h: 0.015,
      fill: { color: C.border },
      line: { color: C.border, width: 0 },
    });

    slide.addText('THE SATURDAY RUSH PAIN', {
      x: 1.1,
      y: 4.15,
      w: 6.2,
      h: 0.28,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.amber,
      charSpacing: 1.5,
    });
    slide.addText(
      'A 2 PM raft leaves with 3 empty seats even though 5 tourists asked for prices at 11 AM and nobody replied. You cannot sell Saturday’s 2 PM seat on Monday.',
      {
        x: 1.1,
        y: 4.5,
        w: 6.25,
        h: 1.5,
        fontFace: FONT,
        fontSize: 16.5,
        color: C.ink,
        lineSpacingMultiple: 1.3,
      },
    );

    // Right Column: Hero Stat Card
    addCard(slide, { x: 8.0, y: 1.75, w: 4.58, h: 4.9, fill: C.white });
    slide.addShape('rect', {
      x: 8.0,
      y: 1.75,
      w: 0.08,
      h: 4.9,
      fill: { color: C.amber },
      line: { color: C.amber, width: 0 },
    });

    slide.addText('PERISHABLE CAPACITY', {
      x: 8.4,
      y: 2.25,
      w: 3.8,
      h: 0.3,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.amber,
      charSpacing: 1.5,
    });

    slide.addText('₹4,000 – ₹10,000', {
      x: 8.4,
      y: 2.75,
      w: 3.9,
      h: 1.4,
      fontFace: FONT,
      fontSize: 44,
      bold: true,
      color: C.amber,
      lineSpacingMultiple: 1.05,
    });

    slide.addText('Dead revenue per half-empty Saturday slot', {
      x: 8.4,
      y: 4.2,
      w: 3.8,
      h: 0.85,
      fontFace: FONT,
      fontSize: 18,
      bold: true,
      color: C.ink,
      lineSpacingMultiple: 1.25,
    });

    slide.addText('Once the raft pushes off at 2:00 PM, unsold seats expire permanently.', {
      x: 8.4,
      y: 5.25,
      w: 3.8,
      h: 0.9,
      fontFace: FONT,
      fontSize: 14.5,
      color: C.muted,
      lineSpacingMultiple: 1.3,
    });

    addFooter(slide, 2);
  }

  // -------------------------------------------------------------------------
  // SLIDE 3 — Our Bet: Go Differently
  // -------------------------------------------------------------------------
  {
    const slide = pptx.addSlide();
    addHeader(slide, 'OUR BET · GO DIFFERENTLY', 'Rule-Locked Gatekeeper, Not a Sales Chatbot');

    // Core verdict strip
    addCard(slide, { x: 0.75, y: 1.65, w: 11.83, h: 0.82 });
    slide.addShape('rect', {
      x: 0.75,
      y: 1.65,
      w: 0.08,
      h: 0.82,
      fill: { color: C.pine },
      line: { color: C.pine, width: 0 },
    });
    slide.addText(
      'Ship a strict, rule-locked enquiry gatekeeper + 8 PM Owner Desk — NOT a free-talking sales bot.',
      {
        x: 1.05,
        y: 1.82,
        w: 11.2,
        h: 0.48,
        fontFace: FONT,
        fontSize: 16.5,
        bold: true,
        color: C.ink,
      },
    );

    // Left: What AI Handles
    addCard(slide, { x: 0.75, y: 2.75, w: 5.75, h: 3.95 });
    slide.addText('WHAT AI HANDLES (ruleEngine.ts)', {
      x: 1.1,
      y: 3.05,
      w: 5.05,
      h: 0.3,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.pine,
      charSpacing: 1.4,
    });
    addBulletList(
      slide,
      [
        'Replies in English or Hinglish using fixed tariffs, slots, and safety limits',
        'Tracks returning group size changes (e.g. 6 -> 9 seats) with zero overbooking',
        'Answers owner-approved FAQs directly from saved Rules',
        'Compiles one clean 8 PM Summary of every guest interaction',
      ],
      { x: 1.1, y: 3.55, w: 5.05, h: 2.9, fontSize: 15.5, bulletColor: C.pine },
    );

    // Right: Where Human Stays in Charge
    addCard(slide, { x: 6.83, y: 2.75, w: 5.75, h: 3.95 });
    slide.addText('WHERE HUMAN STAYS IN CHARGE', {
      x: 7.18,
      y: 3.05,
      w: 5.05,
      h: 0.3,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.amber,
      charSpacing: 1.4,
    });
    addBulletList(
      slide,
      [
        '3 PM river-rise weather cancellations and guest notifications',
        'Age, weight, and medical safety override requests',
        'Custom discounts and group tariff exceptions',
        'Approving answers to new guest policy questions',
      ],
      { x: 7.18, y: 3.55, w: 5.05, h: 2.9, fontSize: 15.5, bulletColor: C.amber },
    );

    addFooter(slide, 3);
  }

  // -------------------------------------------------------------------------
  // SLIDE 4 — Product Walkthrough (35% Guest Phone + 65% Owner Desk)
  // -------------------------------------------------------------------------
  {
    const slide = pptx.addSlide();
    addHeader(slide, 'PRODUCT WALKTHROUGH', 'Split Screen: 35% Guest Phone + 65% Owner Desk');

    // Left 35% Schematic
    addCard(slide, { x: 0.75, y: 1.72, w: 4.15, h: 4.95, fill: C.stoneAlt });
    slide.addText('35% · GUEST WHATSAPP', {
      x: 1.05,
      y: 2.02,
      w: 3.55,
      h: 0.28,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.pine,
      charSpacing: 1.5,
    });
    slide.addText('9:19.5 iPhone Simulation', {
      x: 1.05,
      y: 2.34,
      w: 3.55,
      h: 0.35,
      fontFace: FONT,
      fontSize: 17,
      bold: true,
      color: C.ink,
    });
    addBulletList(
      slide,
      [
        'Hinglish / English voice mic (en-IN)',
        'Live 1-line slot & group memory strip',
        'Clickable Trust Receipt: Rule checked, Safety enforced, Flagged',
        'Multi-guest session switcher (+ New)',
      ],
      { x: 1.05, y: 2.9, w: 3.55, h: 3.4, fontSize: 14.5, bulletColor: C.pine },
    );

    // Right 65% Schematic
    addCard(slide, { x: 5.15, y: 1.72, w: 7.43, h: 4.95, fill: C.white });
    slide.addText('65% · OKGHUMO OWNER DESK', {
      x: 5.45,
      y: 2.02,
      w: 6.8,
      h: 0.28,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.ink,
      charSpacing: 1.5,
    });

    // Exact 5 Tabs Strip
    const tabs = ['Needs Decision', '8 PM Summary', 'Empty Seats', 'Weather Cancel', 'Rules'];
    let tabX = 5.45;
    tabs.forEach((tabLabel, idx) => {
      const tabW = idx === 0 || idx === 3 ? 1.38 : 1.24;
      addCard(slide, {
        x: tabX,
        y: 2.42,
        w: tabW,
        h: 0.38,
        fill: idx === 0 ? C.pineSoft : C.stone,
        border: idx === 0 ? C.pine : C.border,
      });
      slide.addText(tabLabel, {
        x: tabX,
        y: 2.42,
        w: tabW,
        h: 0.38,
        fontFace: FONT,
        fontSize: 10.5,
        bold: idx === 0,
        color: idx === 0 ? C.pine : C.ink,
        align: 'center',
        valign: 'middle',
      });
      tabX += tabW + 0.12;
    });

    // Screenshot Placeholder Box
    addCard(slide, {
      x: 5.45,
      y: 3.05,
      w: 6.83,
      h: 3.3,
      fill: C.stone,
      border: C.borderDash,
      dash: true,
    });
    slide.addText('[INSERT LIVE APP SCREENSHOT HERE]', {
      x: 5.65,
      y: 4.35,
      w: 6.43,
      h: 0.6,
      fontFace: FONT,
      fontSize: 15,
      bold: true,
      color: C.subtle,
      align: 'center',
      valign: 'middle',
    });

    addFooter(slide, 4);
  }

  // -------------------------------------------------------------------------
  // SLIDE 5 — Inside the Engine: Why Operators Can Trust It
  // -------------------------------------------------------------------------
  {
    const slide = pptx.addSlide();
    addHeader(slide, 'ARCHITECTURE', 'Inside the Engine: Zero-Hallucination Rule Lock');

    const steps = [
      {
        num: 'STEP 1',
        title: 'Gemini Server Proxy',
        tag: '/api/chat',
        color: C.pine,
        body: 'GEMINI_API_KEY stays strictly server-side with zero frontend exposure. Extracts structured intent from English/Hinglish and inherits persistent guest memory.',
      },
      {
        num: 'STEP 2',
        title: 'Deterministic Rule Engine',
        tag: 'ruleEngine.ts',
        color: C.amber,
        body: 'Pure TypeScript runs hard checks on seedData.ts age, weight, and medical rules, computes exact seat deltas (never overbooks), and escalates discounts or unknowns.',
      },
      {
        num: 'STEP 3',
        title: 'Grounded Reply + Receipt',
        tag: 'CHK · DEC · BND',
        color: C.pine,
        body: 'AI may ONLY state prices, availability, and verdicts returned by code. Every WhatsApp bubble carries a clickable monospace Trust Receipt.',
      },
    ];

    steps.forEach((step, idx) => {
      const cardX = 0.75 + idx * 4.05;
      addCard(slide, { x: cardX, y: 1.85, w: 3.72, h: 4.6 });

      slide.addText(step.num, {
        x: cardX + 0.3,
        y: 2.15,
        w: 2.0,
        h: 0.25,
        fontFace: FONT,
        fontSize: 11,
        bold: true,
        color: step.color,
        charSpacing: 1.5,
      });

      slide.addText(step.title, {
        x: cardX + 0.3,
        y: 2.5,
        w: 3.12,
        h: 0.45,
        fontFace: FONT,
        fontSize: 19,
        bold: true,
        color: C.ink,
      });

      addCard(slide, {
        x: cardX + 0.3,
        y: 3.05,
        w: 1.65,
        h: 0.34,
        fill: C.stone,
        border: C.border,
      });
      slide.addText(step.tag, {
        x: cardX + 0.3,
        y: 3.05,
        w: 1.65,
        h: 0.34,
        fontFace: 'Courier New',
        fontSize: 10.5,
        bold: true,
        color: C.muted,
        align: 'center',
        valign: 'middle',
      });

      slide.addText(step.body, {
        x: cardX + 0.3,
        y: 3.65,
        w: 3.12,
        h: 2.45,
        fontFace: FONT,
        fontSize: 15,
        color: C.muted,
        lineSpacingMultiple: 1.32,
      });

      if (idx < 2) {
        slide.addText('→', {
          x: cardX + 3.72,
          y: 3.85,
          w: 0.33,
          h: 0.45,
          fontFace: FONT,
          fontSize: 22,
          bold: true,
          color: C.subtle,
          align: 'center',
          valign: 'middle',
        });
      }
    });

    addFooter(slide, 5);
  }

  // -------------------------------------------------------------------------
  // SLIDE 6 — Live Scenarios Proven in Code
  // -------------------------------------------------------------------------
  {
    const slide = pptx.addSlide();
    addHeader(slide, 'VERIFIED WORKFLOWS', 'Four Live Saturday Scenarios Proven in Code');

    const rows = [
      [
        {
          text: 'SCENARIO',
          options: { bold: true, color: C.subtle, fontSize: 10.5, fill: { color: C.stone } },
        },
        {
          text: 'GUEST / TRIGGER',
          options: { bold: true, color: C.subtle, fontSize: 10.5, fill: { color: C.stone } },
        },
        {
          text: 'DETERMINISTIC OUTCOME',
          options: { bold: true, color: C.subtle, fontSize: 10.5, fill: { color: C.stone } },
        },
      ],
      [
        { text: '11 AM Safety Block', options: { bold: true, color: C.crimson } },
        { text: '14yo (65kg) asks for 83m Bungee (₹3,700, minAge 15)', options: { color: C.ink } },
        {
          text: 'Blocked immediately; offers 16km River Rafting (₹1,500, minAge 14).',
          options: { color: C.muted },
        },
      ],
      [
        { text: '1 PM Group Flip', options: { bold: true, color: C.pine } },
        { text: 'Returning group expands 6 -> 9 seats', options: { color: C.ink } },
        {
          text: 'Computes exact +3 seat delta; prevents overbooking when slot lacks 3 free seats.',
          options: { color: C.muted },
        },
      ],
      [
        { text: 'Discount / Unknown', options: { bold: true, color: C.amber } },
        { text: 'Hinglish bargaining or new policy question', options: { color: C.ink } },
        {
          text: 'Escalates to Needs Decision; Approve & Teach Desk saves answer to Rules.',
          options: { color: C.muted },
        },
      ],
      [
        { text: '3 PM River Rise', options: { bold: true, color: C.crimson } },
        { text: 'Owner triggers Sat 3:00 PM weather override', options: { color: C.ink } },
        {
          text: 'Previews Sun 9:00 AM reschedule drafts; zero sent until Approve & Notify All.',
          options: { color: C.muted },
        },
      ],
    ];

    addCard(slide, { x: 0.75, y: 1.72, w: 11.83, h: 4.9 });
    slide.addTable(rows, {
      x: 0.85,
      y: 1.82,
      w: 11.63,
      colW: [2.35, 4.18, 5.1],
      rowH: [0.55, 1.0, 1.0, 1.0, 1.0],
      fontFace: FONT,
      fontSize: 14.5,
      valign: 'middle',
      border: { pt: 0.75, color: C.border },
      margin: [8, 12, 8, 12],
    });

    addFooter(slide, 6);
  }

  // -------------------------------------------------------------------------
  // SLIDE 7 — The Money & Unit Economics
  // -------------------------------------------------------------------------
  {
    const slide = pptx.addSlide();
    addHeader(slide, 'UNIT ECONOMICS', 'Simple Cashflow Pricing Built for Seasonal Operators');

    const kpis = [
      {
        value: '₹1,500',
        label: 'Monthly Subscription',
        sub: 'Billed per operator with 0% commission per seat',
        color: C.pine,
      },
      {
        value: '9 Months',
        label: 'Active Season Billing',
        sub: 'Paused free during the 3-month monsoon off-season',
        color: C.ink,
      },
      {
        value: '~3 Months',
        label: 'Payback From 1 Rescue',
        sub: 'Filling 1 missed group (~₹4,000) pays for nearly a quarter',
        color: C.amber,
      },
    ];

    kpis.forEach((item, idx) => {
      const cardX = 0.75 + idx * 4.05;
      addCard(slide, { x: cardX, y: 1.8, w: 3.72, h: 3.1 });

      slide.addText(item.value, {
        x: cardX + 0.35,
        y: 2.15,
        w: 3.0,
        h: 0.85,
        fontFace: FONT,
        fontSize: 44,
        bold: true,
        color: item.color,
      });

      slide.addText(item.label, {
        x: cardX + 0.35,
        y: 3.1,
        w: 3.0,
        h: 0.4,
        fontFace: FONT,
        fontSize: 16.5,
        bold: true,
        color: C.ink,
      });

      slide.addText(item.sub, {
        x: cardX + 0.35,
        y: 3.58,
        w: 3.0,
        h: 0.95,
        fontFace: FONT,
        fontSize: 14,
        color: C.muted,
        lineSpacingMultiple: 1.3,
      });
    });

    // Bottom Highlighted Scale Formula Card
    addCard(slide, { x: 0.75, y: 5.2, w: 11.83, h: 1.4, fill: C.pine, border: C.pine });
    slide.addText('INITIAL RISHIKESH SCALE MATH', {
      x: 1.15,
      y: 5.42,
      w: 5.0,
      h: 0.28,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.amberBright,
      charSpacing: 1.6,
    });
    slide.addText('150 operators  ×  ₹1,500/mo  ×  9 active months  =  ₹20.25 Lakh / year', {
      x: 1.15,
      y: 5.8,
      w: 11.0,
      h: 0.52,
      fontFace: FONT,
      fontSize: 23,
      bold: true,
      color: C.white,
    });

    addFooter(slide, 7);
  }

  // -------------------------------------------------------------------------
  // SLIDE 8 — Go-To-Market: First 20 Operators + Field Validation
  // -------------------------------------------------------------------------
  {
    const slide = pptx.addSlide();
    addHeader(slide, 'GO-TO-MARKET', 'First 20 Operators & Local Field Validation');

    // Left Card: First 20 Operators
    addCard(slide, { x: 0.75, y: 1.8, w: 5.75, h: 4.8 });
    slide.addText('FIRST 20 OPERATORS', {
      x: 1.1,
      y: 2.12,
      w: 5.05,
      h: 0.28,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.pine,
      charSpacing: 1.5,
    });
    slide.addText('Zero-Risk 2-Saturday Trial', {
      x: 1.1,
      y: 2.48,
      w: 5.05,
      h: 0.45,
      fontFace: FONT,
      fontSize: 20,
      bold: true,
      color: C.ink,
    });
    addBulletList(
      slide,
      [
        'Target 20 high-volume Rishikesh operators already using OkGhumo',
        'Offer a 2-Saturday trial guarantee: "Rescue 1 empty slot or pay ₹0"',
        'Pre-seed each operator’s safety rules and slot inventory in 15 minutes',
      ],
      { x: 1.1, y: 3.15, w: 5.05, h: 3.0, fontSize: 15.5, bulletColor: C.pine },
    );

    // Right Card: Fieldwork Evidence Placeholder
    addCard(slide, { x: 6.83, y: 1.8, w: 5.75, h: 4.8 });
    slide.addText('FIELDWORK EVIDENCE', {
      x: 7.18,
      y: 2.12,
      w: 5.05,
      h: 0.28,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.amber,
      charSpacing: 1.5,
    });
    slide.addText('Local Operator Conversations', {
      x: 7.18,
      y: 2.48,
      w: 5.05,
      h: 0.45,
      fontFace: FONT,
      fontSize: 20,
      bold: true,
      color: C.ink,
    });

    addCard(slide, {
      x: 7.18,
      y: 3.2,
      w: 5.05,
      h: 2.95,
      fill: C.stone,
      border: C.borderDash,
      dash: true,
    });
    slide.addText('[INSERT QUOTES FROM OUR 2 LOCAL BUSINESS INTERVIEWS HERE]', {
      x: 7.43,
      y: 4.2,
      w: 4.55,
      h: 0.95,
      fontFace: FONT,
      fontSize: 15,
      bold: true,
      color: C.subtle,
      align: 'center',
      valign: 'middle',
      lineSpacingMultiple: 1.3,
    });

    addFooter(slide, 8);
  }

  // -------------------------------------------------------------------------
  // SLIDE 9 — Key Risk & What Proves Us Wrong
  // -------------------------------------------------------------------------
  {
    const slide = pptx.addSlide();
    addHeader(slide, 'RISK & FALSIFICATION', 'Key Risk & What Proves Us Wrong');

    // Left Card: Biggest Risk
    addCard(slide, { x: 0.75, y: 1.8, w: 5.75, h: 4.8 });
    slide.addShape('rect', {
      x: 0.75,
      y: 1.8,
      w: 0.08,
      h: 4.8,
      fill: { color: C.crimson },
      line: { color: C.crimson, width: 0 },
    });
    slide.addText('BIGGEST RISK · LIABILITY & HALLUCINATION', {
      x: 1.15,
      y: 2.15,
      w: 5.0,
      h: 0.3,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.crimson,
      charSpacing: 1.4,
    });
    slide.addText('One wrong promise breaks operator trust', {
      x: 1.15,
      y: 2.55,
      w: 5.0,
      h: 0.5,
      fontFace: FONT,
      fontSize: 19,
      bold: true,
      color: C.ink,
    });
    addBulletList(
      slide,
      [
        'Failure mode: AI approving an underage 83m bungee jump or quoting a wrong discount',
        'Mitigation: TypeScript ruleEngine.ts holds sole authority on safety, pricing, and capacity',
        'Human gate: Discounts, exceptions, and river-rise broadcasts require explicit owner sign-off',
      ],
      { x: 1.15, y: 3.25, w: 4.95, h: 3.0, fontSize: 15, bulletColor: C.crimson },
    );

    // Right Card: What Proves Us Wrong
    addCard(slide, { x: 6.83, y: 1.8, w: 5.75, h: 4.8 });
    slide.addShape('rect', {
      x: 6.83,
      y: 1.8,
      w: 0.08,
      h: 4.8,
      fill: { color: C.amber },
      line: { color: C.amber, width: 0 },
    });
    slide.addText('WHAT PROVES US WRONG · BET CARD', {
      x: 7.23,
      y: 2.15,
      w: 5.0,
      h: 0.3,
      fontFace: FONT,
      fontSize: 11,
      bold: true,
      color: C.amber,
      charSpacing: 1.4,
    });
    slide.addText('Hypothesis invalidation test', {
      x: 7.23,
      y: 2.55,
      w: 5.0,
      h: 0.5,
      fontFace: FONT,
      fontSize: 19,
      bold: true,
      color: C.ink,
    });
    slide.addText(
      'If owners refuse to let AI quote prices or slots directly — and only trust it to log missed calls and draft replies for manual sending — our automated gatekeeper bet fails.',
      {
        x: 7.23,
        y: 3.3,
        w: 4.95,
        h: 2.3,
        fontFace: FONT,
        fontSize: 16.5,
        color: C.ink,
        lineSpacingMultiple: 1.35,
      },
    );

    addFooter(slide, 9);
  }

  // -------------------------------------------------------------------------
  // SLIDE 10 — Live Demo & Closing (Deep Pine dark ground)
  // -------------------------------------------------------------------------
  {
    const slide = pptx.addSlide();
    slide.background = { color: C.pine };

    slide.addText('LIVE DEMO', {
      x: 1.0,
      y: 1.65,
      w: 11.33,
      h: 0.3,
      fontFace: FONT,
      fontSize: 12,
      bold: true,
      color: C.amberBright,
      charSpacing: 2.2,
      align: 'center',
    });

    slide.addText('Ready for Live Judge Testing', {
      x: 1.0,
      y: 2.15,
      w: 11.33,
      h: 0.9,
      fontFace: FONT,
      fontSize: 40,
      bold: true,
      color: C.white,
      align: 'center',
    });

    const proofs = [
      {
        title: 'Server-Side Secured',
        sub: 'GEMINI_API_KEY isolated in /api/chat',
      },
      {
        title: 'Mock Data Concept',
        sub: 'Fictional operator · zero real PII',
      },
      {
        title: 'Zero-Hallucination Rule Lock',
        sub: 'Deterministic verdicts + Trust Receipt',
      },
    ];

    proofs.forEach((proof, idx) => {
      const boxX = 1.0 + idx * 3.85;
      addCard(slide, {
        x: boxX,
        y: 3.45,
        w: 3.55,
        h: 1.65,
        fill: C.pineMid,
        border: '2A6550',
      });
      slide.addText(proof.title, {
        x: boxX + 0.25,
        y: 3.75,
        w: 3.05,
        h: 0.45,
        fontFace: FONT,
        fontSize: 16,
        bold: true,
        color: C.white,
        align: 'center',
      });
      slide.addText(proof.sub, {
        x: boxX + 0.25,
        y: 4.3,
        w: 3.05,
        h: 0.55,
        fontFace: FONT,
        fontSize: 13.5,
        color: C.pineInkLight,
        align: 'center',
        lineSpacingMultiple: 1.25,
      });
    });

    slide.addText('Team Vikings · OkGhumo Enquiry Gatekeeper', {
      x: 1.0,
      y: 5.85,
      w: 11.33,
      h: 0.4,
      fontFace: FONT,
      fontSize: 15,
      bold: true,
      color: C.amberBright,
      align: 'center',
    });

    addFooter(slide, 10, true);
  }

  return pptx.writeFile({ fileName: OUTPUT_PATH });
}

main()
  .then(() => {
    console.log(`Generated ${OUTPUT_PATH}`);
  })
  .catch((err) => {
    console.error('Failed to generate pitch deck:', err);
    process.exit(1);
  });
