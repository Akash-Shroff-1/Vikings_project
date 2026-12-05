/**
 * Natural Text-to-Speech (TTS) utilities for OkGhumo WhatsApp replies.
 *
 * - Sanitizes emojis, markdown, currency (₹), units, arrows, and day abbreviations.
 * - Detects English vs. Hinglish/Hindi for voice & cadence selection.
 * - Ranks natural/enhanced Indian & conversational voices over harsh OS defaults.
 * - Splits replies into sentences and manages an SSR-safe, cancellable playback queue.
 */

const HINGLISH_HINT_REGEX =
  /[\u0900-\u097F]|\b(?:aap|aapke|aapki|aapko|hai|hain|bhaiya|bhai|kar|kardo|karo|karna|karein|nahi|nhi|mein|toh|liye|kya|hum|log|kitne|kitna|batao|batayein|chahiye|milega|jayega|jaayega|rahe|raha|rahi|waise|aur|lekin|bilkul|abhi|thoda|ekdum|ji|yaar|mast|sawal|saath|poora|poore|wahan|kaunsa|kaunsi|dunga|chalta)\b/i;

// Covers Unicode emoji blocks, pictographs, dingbats, flags, keycaps, ZWJ, and variation selectors.
// Intentionally excludes ₹ (U+20B9) and Devanagari (U+0900–U+097F).
const EMOJI_AND_PICTOGRAPH_REGEX =
  /[0-9#*]\uFE0F?\u20E3|[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{2B00}-\u{2BFF}\u{203C}\u{2049}\u{2122}\u{2139}\u{2194}-\u{21AA}\u{25AA}-\u{25FE}\u{2934}\u{2935}\u{3030}\u{303D}\u{3297}\u{3299}\u{FE0E}\u{FE0F}\u{200D}\u{20E3}]/gu;

const HINGLISH_VOICE_PRIORITY: readonly string[] = [
  'google हिन्दी',
  'google hindi',
  'microsoft neerja',
  'neerja',
  'lekha',
  'rishi',
  'google uk english female',
];

const ENGLISH_VOICE_PRIORITY: readonly string[] = [
  'google uk english female',
  'samantha',
  'karen',
  'moira',
  'microsoft neerja',
  'rishi',
];

const SENTENCE_PAUSE_MS = 130;

let activePlaybackToken = 0;
let pendingPauseTimer: ReturnType<typeof setTimeout> | null = null;
const activeUtterances = new Set<SpeechSynthesisUtterance>();
let activeSpeakingCallback: ((speaking: boolean) => void) | null = null;

export function isSpeechSynthesisSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

/**
 * Detects whether a reply is Hinglish/Hindi (Devanagari or Romanized Hindi markers).
 */
export function isHinglishText(text: string): boolean {
  return HINGLISH_HINT_REGEX.test(text);
}

/**
 * Cleans WhatsApp reply text so Web Speech API pronounces prices, units,
 * days, arrows, and sentences naturally without reading emojis or markdown.
 */
export function sanitizeForSpeech(text: string): string {
  if (!text) return '';

  let cleaned = text;

  // 1. Strip emojis & pictographs first
  cleaned = cleaned.replace(EMOJI_AND_PICTOGRAPH_REGEX, ' ');

  // 2. Strip markdown emphasis & inline code ticks
  cleaned = cleaned.replace(/\*\*([^*]+)\*\*/g, '$1');
  cleaned = cleaned.replace(/[*_`]+/g, '');

  // 3. Convert currency & shorthand into natural spoken words
  cleaned = cleaned.replace(/₹\s*([\d,]+(?:\.\d+)?)/g, (_, rawDigits: string) => {
    const plainDigits = rawDigits.replace(/,/g, '');
    return `${plainDigits} rupees`;
  });
  cleaned = cleaned.replace(/₹/g, 'rupees ');
  cleaned = cleaned.replace(/\s*\/\s*person\b/gi, ' per person');

  // Units: 16km -> 16 kilometer, 83m -> 83 meter, 65kg -> 65 kg
  cleaned = cleaned.replace(/(\d+(?:\.\d+)?)\s*km\b/gi, '$1 kilometer');
  cleaned = cleaned.replace(/(\d+(?:\.\d+)?)\s*m\b/gi, '$1 meter');
  cleaned = cleaned.replace(/(\d+(?:\.\d+)?)\s*kgs?\b/gi, '$1 kg');

  // Arrows & ranges: 6 -> 9 or 6->9 -> 6 to 9
  cleaned = cleaned.replace(/(\d+)\s*(?:->|→)\s*(\d+)/g, '$1 to $2');
  cleaned = cleaned.replace(/\s*(?:->|→)\s*/g, ' to ');

  // Day abbreviations: Sat -> Saturday, Sun -> Sunday
  cleaned = cleaned.replace(/\bSat\b/g, 'Saturday');
  cleaned = cleaned.replace(/\bSun\b/g, 'Sunday');

  // Em-dashes & bullet markers -> conversational pauses
  cleaned = cleaned.replace(/[—–]+/g, ', ');
  cleaned = cleaned.replace(/[•·]+/g, ', ');

  // Convert line breaks into sentence pauses when needed
  cleaned = cleaned
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .map((line) => (/[.!?]$/.test(line) ? line : `${line}.`))
    .join(' ');

  // Collapse excess whitespace and stray punctuation spacing
  cleaned = cleaned
    .replace(/\s+([,.!?])/g, '$1')
    .replace(/,\s*,+/g, ',')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned;
}

/**
 * Splits sanitized text on [.!?]+ boundaries while preserving sentence-ending
 * punctuation for natural rising/falling TTS intonation and breath pauses.
 */
export function splitIntoSpeakableSentences(sanitizedText: string): string[] {
  const trimmed = sanitizedText.trim();
  if (!trimmed) return [];

  const matches = trimmed.match(/(?:[^.!?]|\d\.\d)+[.!?]*/g);
  if (!matches) return [trimmed];

  return matches
    .map((sentence) => sentence.trim())
    .filter((sentence) => /[A-Za-z0-9\u0900-\u097F]/.test(sentence));
}

export function getAvailableVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSynthesisSupported()) return [];
  try {
    return window.speechSynthesis.getVoices();
  } catch {
    return [];
  }
}

/**
 * Subscribes to async browser voice loading (`voiceschanged`) and immediately
 * invokes `onVoices` with whatever voices are currently available.
 */
export function subscribeToVoices(onVoices: (voices: SpeechSynthesisVoice[]) => void): () => void {
  if (!isSpeechSynthesisSupported()) {
    onVoices([]);
    return () => {};
  }

  const synth = window.speechSynthesis;
  const emit = () => {
    try {
      onVoices(synth.getVoices());
    } catch {
      onVoices([]);
    }
  };

  emit();

  if (typeof synth.addEventListener === 'function') {
    synth.addEventListener('voiceschanged', emit);
    return () => {
      synth.removeEventListener('voiceschanged', emit);
    };
  }

  const previousHandler = synth.onvoiceschanged;
  synth.onvoiceschanged = emit;
  return () => {
    if (synth.onvoiceschanged === emit) {
      synth.onvoiceschanged = previousHandler;
    }
  };
}

function isEnhancedQualityName(lowerName: string): boolean {
  return (
    lowerName.includes('natural') ||
    lowerName.includes('enhanced') ||
    lowerName.includes('premium') ||
    lowerName.includes('google')
  );
}

/**
 * Ranks available SpeechSynthesis voices so Hinglish/English replies use warm
 * Indian or enhanced/natural voices instead of harsh OS defaults.
 */
export function selectBestVoice(
  voices: SpeechSynthesisVoice[],
  isHinglish: boolean,
): SpeechSynthesisVoice | null {
  if (voices.length === 0) return null;

  const preferredNames = isHinglish ? HINGLISH_VOICE_PRIORITY : ENGLISH_VOICE_PRIORITY;

  let bestVoice: SpeechSynthesisVoice | null = null;
  let bestScore = -1;

  for (const voice of voices) {
    const lowerName = voice.name.toLowerCase();
    const lowerLang = voice.lang.toLowerCase();
    const qualityBonus = isEnhancedQualityName(lowerName) ? 5 : 0;

    let score = 0;

    // 1. Explicit priority list match (earlier entry = higher score)
    const matchedIdx = preferredNames.findIndex((target) => lowerName.includes(target));
    if (matchedIdx !== -1) {
      score = 1000 - matchedIdx * 20 + qualityBonus;
    } else if (isHinglish) {
      // 2. Fallback ranking for Hinglish/Hindi
      const isIndianLocale = lowerLang.startsWith('en-in') || lowerLang.startsWith('hi-in');
      const isEnglishLocale =
        lowerLang.startsWith('en-gb') || lowerLang.startsWith('en-us') || lowerLang.startsWith('en-au');

      if (isIndianLocale && qualityBonus > 0) {
        score = 500 + qualityBonus;
      } else if (isIndianLocale) {
        score = 400;
      } else if (isEnglishLocale && qualityBonus > 0) {
        score = 250 + qualityBonus;
      } else if (isEnglishLocale) {
        score = 150;
      }
    } else {
      // 2. Fallback ranking for English
      const isPreferredEnLocale =
        lowerLang.startsWith('en-in') ||
        lowerLang.startsWith('en-gb') ||
        lowerLang.startsWith('en-us');
      const isAnyEn = lowerLang.startsWith('en');

      if (isPreferredEnLocale && qualityBonus > 0) {
        score = 500 + (lowerLang.startsWith('en-in') ? 10 : 0) + qualityBonus;
      } else if (isPreferredEnLocale) {
        score = 350 + (lowerLang.startsWith('en-in') ? 10 : 0);
      } else if (isAnyEn && qualityBonus > 0) {
        score = 250 + qualityBonus;
      } else if (isAnyEn) {
        score = 150;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
    }
  }

  return bestVoice;
}

/**
 * Immediately stops any active speech utterance and clears queued sentences.
 */
export function stopSpeech(): void {
  activePlaybackToken += 1;

  if (pendingPauseTimer !== null) {
    clearTimeout(pendingPauseTimer);
    pendingPauseTimer = null;
  }

  activeUtterances.clear();

  if (isSpeechSynthesisSupported()) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore browser speech cancel errors
    }
  }

  if (activeSpeakingCallback) {
    const cb = activeSpeakingCallback;
    activeSpeakingCallback = null;
    cb(false);
  }
}

export interface SpeakReplyOptions {
  voices?: SpeechSynthesisVoice[];
  onSpeakingChange?: (speaking: boolean) => void;
  onUnsupported?: () => void;
}

/**
 * Sanitizes, selects the best voice, and speaks a multi-sentence reply
 * with warm conversational pacing and natural pauses between sentences.
 */
export function speakNaturalReply(rawText: string, options: SpeakReplyOptions = {}): boolean {
  if (!isSpeechSynthesisSupported()) {
    options.onUnsupported?.();
    return false;
  }

  stopSpeech();

  const isHinglish = isHinglishText(rawText);
  const sanitized = sanitizeForSpeech(rawText);
  const sentences = splitIntoSpeakableSentences(sanitized);

  if (sentences.length === 0) {
    options.onSpeakingChange?.(false);
    return false;
  }

  const availableVoices =
    options.voices && options.voices.length > 0 ? options.voices : getAvailableVoices();
  const chosenVoice = selectBestVoice(availableVoices, isHinglish);

  const token = ++activePlaybackToken;
  activeSpeakingCallback = options.onSpeakingChange ?? null;
  activeSpeakingCallback?.(true);

  const finishPlayback = () => {
    if (token !== activePlaybackToken) return;
    activeUtterances.clear();
    const cb = activeSpeakingCallback;
    activeSpeakingCallback = null;
    cb?.(false);
  };

  const speakSentenceAt = (index: number) => {
    if (token !== activePlaybackToken) return;
    if (index >= sentences.length) {
      finishPlayback();
      return;
    }

    try {
      const utterance = new SpeechSynthesisUtterance(sentences[index]);
      if (chosenVoice) {
        utterance.voice = chosenVoice;
        utterance.lang = chosenVoice.lang;
      } else {
        utterance.lang = isHinglish ? 'hi-IN' : 'en-IN';
      }

      utterance.rate = isHinglish ? 0.96 : 1.0;
      utterance.pitch = 1.04;
      utterance.volume = 1.0;

      utterance.onend = () => {
        activeUtterances.delete(utterance);
        if (token !== activePlaybackToken) return;
        if (index + 1 < sentences.length) {
          pendingPauseTimer = setTimeout(() => {
            pendingPauseTimer = null;
            speakSentenceAt(index + 1);
          }, SENTENCE_PAUSE_MS);
        } else {
          finishPlayback();
        }
      };

      utterance.onerror = () => {
        activeUtterances.delete(utterance);
        finishPlayback();
      };

      // Hold reference so browsers don't GC the utterance before `onend` fires.
      activeUtterances.add(utterance);
      window.speechSynthesis.speak(utterance);
    } catch {
      finishPlayback();
    }
  };

  speakSentenceAt(0);
  return true;
}
