'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  Check,
  CheckCheck,
  CircleAlert,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  Send,
  Signal,
  Store,
  UserPlus,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { WhatsAppMarketplace } from '@/components/WhatsAppMarketplace';
import { useOps } from '@/context/OpsContext';
import { formatInr } from '@/lib/format';
import type { AppState, Customer, Message, MessageTag, OperatorId, VoiceNoteMeta } from '@/lib/types';
import {
  isSpeechSynthesisSupported,
  speakNaturalReply,
  stopSpeech,
  subscribeToVoices,
} from '@/lib/voiceUtils';

// ---------------------------------------------------------------------------
// Minimal Web Speech API Type Definitions (Zero `any`)
// ---------------------------------------------------------------------------

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
  length: number;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstance {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionInstance;

interface WindowWithSpeech {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

// ---------------------------------------------------------------------------
// Helpers, Memory Formatting, & Starter Prompts
// ---------------------------------------------------------------------------

function operatorInitials(operatorName: string): string {
  return (
    operatorName
      .split('·')[0]
      ?.trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || 'OK'
  );
}

function buildActiveMemoryText(
  customer: Customer,
  state: AppState,
): { text: string; tone: 'held' | 'pending' } | null {
  const hasTrackedState = Boolean(
    customer.activeActivityId || customer.activeSlotId || customer.groupSize,
  );
  if (!hasTrackedState) return null;

  const activity = customer.activeActivityId
    ? state.activities.find((a) => a.id === customer.activeActivityId)
    : undefined;
  const slot = customer.activeSlotId
    ? state.slots.find((s) => s.id === customer.activeSlotId)
    : undefined;

  if (activity && slot && customer.groupSize) {
    const shortActName = activity.name.replace('River ', '');
    const slotText = `${slot.dayLabel} ${slot.timeLabel}`;
    const totalText = customer.quotedTotalInr ? ` · ${formatInr(customer.quotedTotalInr)}` : '';

    let statusLabel = 'held';
    if (customer.stage === 'rescheduled') {
      statusLabel = 'rescheduled';
    } else if (customer.seatStatus === 'confirmed') {
      statusLabel = 'confirmed';
    }

    const ownerSuffix = customer.stage === 'needs_owner' ? ' · Flagged' : '';
    return {
      text: `${shortActName} · ${slotText} · ${customer.groupSize} ${statusLabel}${totalText}${ownerSuffix}`,
      tone: customer.stage === 'needs_owner' ? 'pending' : 'held',
    };
  }

  return {
    text: `${activity?.name ?? 'Enquiry'} · ${customer.groupSize ? `${customer.groupSize} pax` : 'Active session'}`,
    tone: customer.stage === 'needs_owner' ? 'pending' : 'held',
  };
}

function formatDurationSeconds(seconds: number): string {
  const clamped = Math.max(2, Math.min(59, Math.round(seconds)));
  return `0:${String(clamped).padStart(2, '0')}`;
}

const STARTER_PROMPTS_BY_OPERATOR: Record<OperatorId, readonly string[]> = {
  'ganga-rapid': [
    'Do we get life jackets and dry bags?',
    "Can my 14yo son do bungee? He's 65kg",
    'Bhaiya 6 log hain, ₹300 kam kar do',
  ],
  'bir-skyflyers': [
    'Is jeep transfer from Chougan to takeoff included?',
    'Hi, I weigh 102kg — can I book 11 AM Tandem Paragliding?',
    'Hold 3 seats for Sat 11 AM Tandem Paragliding',
  ],
};

const TAG_LINK_CONFIG: Record<
  MessageTag,
  { label: string; className: string }
> = {
  rule_verified: {
    label: 'Rule checked',
    className: 'text-[#0E3A2A] hover:text-[#09281D]',
  },
  safety_block: {
    label: 'Safety enforced',
    className: 'text-[#9B1C1C] hover:text-[#7F1D1D]',
  },
  escalated: {
    label: 'Flagged',
    className: 'text-[#B45309] hover:text-[#92400E]',
  },
  weather_update: {
    label: 'Weather update',
    className: 'text-[#9B1C1C] hover:text-[#7F1D1D]',
  },
};

const WAVEFORM_BAR_HEIGHTS = [
  32, 58, 76, 44, 88, 64, 95, 52, 70, 84, 40, 62, 90, 74, 48, 82, 60, 46, 68, 36,
] as const;

interface ChatApiSuccessPayload {
  reply?: string;
  updatedState?: AppState;
}

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------

export function CustomerWhatsAppPanel() {
  const {
    state,
    activeOperatorId,
    activeCustomerId,
    setActiveCustomerId,
    chatDraft,
    setChatDraft,
    addMockCustomer,
    updateState,
  } = useOps();

  const [isSending, setIsSending] = useState(false);
  const [optimisticBubble, setOptimisticBubble] = useState<{
    customerId: string;
    text: string;
    voiceNote?: VoiceNoteMeta;
  } | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [catalogOpen, setCatalogOpen] = useState(false);

  // Voice recognition & speech synthesis state
  const [voiceMode, setVoiceMode] = useState<'hinglish' | 'en'>('hinglish');
  const [isListening, setIsListening] = useState(false);
  const [pendingVoiceDuration, setPendingVoiceDuration] = useState<string | null>(null);
  const [voiceTooltip, setVoiceTooltip] = useState<string | null>(null);
  const [readRepliesAloud, setReadRepliesAloud] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const voiceStartedAtMsRef = useRef<number>(0);
  const didCaptureVoiceRef = useRef<boolean>(false);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const readRepliesAloudRef = useRef<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const sessionPopoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    readRepliesAloudRef.current = readRepliesAloud;
  }, [readRepliesAloud]);

  const activeCustomer =
    state.customers.find((c) => c.id === activeCustomerId) ?? state.customers[0];

  // Auto-scroll chat thread when messages or active guest change
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeCustomer?.id, activeCustomer?.messages.length, isSending]);

  // Close guest session popover on outside click
  useEffect(() => {
    if (!sessionMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (
        sessionPopoverRef.current &&
        !sessionPopoverRef.current.contains(event.target as Node)
      ) {
        setSessionMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    return () => document.removeEventListener('mousedown', handlePointerDown);
  }, [sessionMenuOpen]);

  // Subscribe to browser SpeechSynthesis voices and clean up voice/speech on unmount
  useEffect(() => {
    const unsubscribeVoices = subscribeToVoices((voices) => {
      voicesRef.current = voices;
    });

    return () => {
      unsubscribeVoices();
      recognitionRef.current?.abort();
      stopSpeech();
    };
  }, []);

  const speakAssistantReply = useCallback((text: string) => {
    if (!readRepliesAloudRef.current || typeof window === 'undefined') return;
    if (!isSpeechSynthesisSupported()) {
      setVoiceTooltip('Speech playback unsupported.');
      return;
    }
    speakNaturalReply(text, {
      voices: voicesRef.current,
      onSpeakingChange: setIsSpeaking,
      onUnsupported: () => setVoiceTooltip('Speech playback unsupported.'),
    });
  }, []);

  const submitMessage = useCallback(
    async (rawText: string, overrideCustomerId?: string, explicitVoiceLabel?: string | null) => {
      const trimmed = rawText.trim();
      if (!trimmed || isSending) return;

      const targetCustomerId = overrideCustomerId ?? activeCustomer?.id;
      if (!targetCustomerId) return;

      if (overrideCustomerId && overrideCustomerId !== activeCustomerId) {
        setActiveCustomerId(overrideCustomerId);
      }

      if (isListening) {
        recognitionRef.current?.stop();
        setIsListening(false);
      }

      stopSpeech();
      setIsSpeaking(false);

      const voiceDurationLabel =
        explicitVoiceLabel !== undefined ? explicitVoiceLabel : pendingVoiceDuration;
      const voiceNote: VoiceNoteMeta | undefined = voiceDurationLabel
        ? { durationLabel: voiceDurationLabel }
        : undefined;

      setSendError(null);
      setChatDraft('');
      setPendingVoiceDuration(null);
      setIsSending(true);
      setOptimisticBubble({
        customerId: targetCustomerId,
        text: trimmed,
        ...(voiceNote ? { voiceNote } : {}),
      });

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customerId: targetCustomerId,
            message: trimmed,
            state,
            ...(voiceDurationLabel ? { voiceDurationLabel } : {}),
          }),
        });

        if (!response.ok) {
          throw new Error(`Desk returned status ${response.status}`);
        }

        const payload = (await response.json()) as ChatApiSuccessPayload;
        if (payload.updatedState) {
          const nextState = payload.updatedState;
          updateState(() => nextState);
        }
        if (payload.reply) {
          speakAssistantReply(payload.reply);
        }
      } catch {
        setSendError('Desk unreachable. Please retry.');
        setChatDraft(trimmed);
        if (voiceDurationLabel) {
          setPendingVoiceDuration(voiceDurationLabel);
        }
      } finally {
        setOptimisticBubble(null);
        setIsSending(false);
      }
    },
    [
      activeCustomer?.id,
      activeCustomerId,
      isListening,
      isSending,
      pendingVoiceDuration,
      setActiveCustomerId,
      setChatDraft,
      speakAssistantReply,
      state,
      updateState,
    ],
  );

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitMessage(chatDraft);
  };

  const handleInsertSampleVoiceNote = () => {
    const sampleText =
      activeOperatorId === 'bir-skyflyers'
        ? voiceMode === 'hinglish'
          ? 'Bhaiya 4 log fly karenge, thoda discount milega kya?'
          : 'Hi, can we hold 3 seats on Saturday 11 AM Tandem Paragliding?'
        : voiceMode === 'hinglish'
          ? 'Bhaiya hum 6 log hain Saturday rafting ke liye, thoda discount milega kya?'
          : 'Hi, can we hold 3 seats on the Saturday 10 AM rafting slot?';
    setChatDraft(sampleText);
    setPendingVoiceDuration('0:06');
    setVoiceTooltip(null);
    inputRef.current?.focus();
  };

  const handleToggleMic = () => {
    if (typeof window === 'undefined') return;

    if (isListening) {
      recognitionRef.current?.stop();
      setIsListening(false);
      return;
    }

    const speechWindow = window as unknown as WindowWithSpeech;
    const SpeechRecognitionCtor =
      speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;

    if (!SpeechRecognitionCtor) {
      setVoiceTooltip('Voice API unsupported.');
      return;
    }

    try {
      setVoiceTooltip(null);
      const recognition = new SpeechRecognitionCtor();
      recognition.lang = 'en-IN';
      recognition.continuous = false;
      recognition.interimResults = true;

      const startingDraft = chatDraft.trim();
      voiceStartedAtMsRef.current = Date.now();
      didCaptureVoiceRef.current = false;

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event: SpeechRecognitionEventLike) => {
        let combined = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const item = event.results[i];
          if (item?.[0]?.transcript) {
            combined += item[0].transcript;
          }
        }
        if (combined.trim()) {
          didCaptureVoiceRef.current = true;
          const merged = startingDraft ? `${startingDraft} ${combined.trim()}` : combined.trim();
          setChatDraft(merged);
        }
      };

      recognition.onerror = (event: SpeechRecognitionErrorEventLike) => {
        setIsListening(false);
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setVoiceTooltip('Mic blocked.');
        } else if (event.error !== 'aborted' && event.error !== 'no-speech') {
          setVoiceTooltip(`Voice error (${event.error}).`);
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        if (didCaptureVoiceRef.current) {
          const elapsedSec = (Date.now() - voiceStartedAtMsRef.current) / 1000;
          setPendingVoiceDuration(formatDurationSeconds(elapsedSec || 5));
        }
        inputRef.current?.focus();
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceTooltip('Mic failed to start.');
    }
  };

  const handleToggleSpeaker = () => {
    if (typeof window !== 'undefined' && !isSpeechSynthesisSupported()) {
      setVoiceTooltip('Speech unsupported.');
      return;
    }
    if (isSpeaking || readRepliesAloud) {
      stopSpeech();
      setIsSpeaking(false);
      setReadRepliesAloud(false);
      return;
    }
    setReadRepliesAloud(true);
  };

  if (!activeCustomer) {
    return null;
  }

  const memoryInfo = buildActiveMemoryText(activeCustomer, state);
  const showOptimistic =
    isSending && optimisticBubble && optimisticBubble.customerId === activeCustomer.id;
  const operatorTitle = state.operatorName.split('·')[0]?.trim() || state.operatorName;
  const starterPrompts = STARTER_PROMPTS_BY_OPERATOR[activeOperatorId];

  return (
    <div className="relative mx-auto h-[min(650px,calc(100dvh-116px))] max-h-full min-h-[440px] aspect-[9/19.5] shrink-0 select-none">
      {/* Subtle Thin Physical Side Hardware Buttons */}
      <span
        className="pointer-events-none absolute top-[88px] -left-[2.5px] h-4 w-[2.5px] rounded-l-sm bg-[#3A383D]"
        aria-hidden
      />
      <span
        className="pointer-events-none absolute top-[120px] -left-[2.5px] h-8 w-[2.5px] rounded-l-sm bg-[#3A383D]"
        aria-hidden
      />
      <span
        className="pointer-events-none absolute top-[160px] -left-[2.5px] h-8 w-[2.5px] rounded-l-sm bg-[#3A383D]"
        aria-hidden
      />
      <span
        className="pointer-events-none absolute top-[134px] -right-[2.5px] h-12 w-[2.5px] rounded-r-sm bg-[#3A383D]"
        aria-hidden
      />

      {/* Matte Dark Titanium Rim */}
      <div className="h-full w-full rounded-[44px] bg-[#1C1B1E] p-[2.5px] ring-1 ring-black/15 shadow-[0_1px_2px_rgba(0,0,0,0.06),0_24px_48px_-16px_rgba(20,20,19,0.22)]">
        {/* Thin Matte Black Bezel */}
        <div className="h-full w-full rounded-[42px] bg-[#0B0B0D] p-[7px]">
          {/* Inner Phone Display */}
          <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[36px] bg-[#F7F6F2] select-text">
            {/* Light iOS Status Bar with Contrasting Black Dynamic Island */}
            <div className="flex shrink-0 items-center justify-between bg-[#F7F7F5] px-4 pt-2 pb-1 text-[#141413] select-none">
              <span className="w-9 text-[10.5px] font-semibold tracking-tight tabular-nums">
                9:41
              </span>

              {/* Sleek Proportional Dynamic Island */}
              <div
                className="flex h-[20px] w-[72px] items-center justify-end rounded-full bg-black pr-1.5"
                aria-hidden
              >
                <span className="size-[6px] rounded-full bg-[#181B26] ring-1 ring-white/10" />
              </div>

              <div className="flex w-9 items-center justify-end gap-1 text-[#141413]">
                <Signal className="size-2.5" aria-hidden />
                <Wifi className="size-2.5" aria-hidden />
                <span
                  className="inline-flex h-[9px] w-[15px] items-center rounded-[2px] border border-[#141413]/60 p-[1px]"
                  aria-hidden
                >
                  <span className="h-full w-[82%] rounded-[1px] bg-[#141413]" />
                </span>
              </div>
            </div>

            {/* WhatsApp Screen Area Below Status Bar */}
            <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
              {/* Airy Modern Minimalist iOS WhatsApp Header */}
              <div
                ref={sessionPopoverRef}
                className="relative flex shrink-0 items-center justify-between gap-2 border-b border-[#E6E5E0] bg-[#F7F7F5]/95 px-3 py-2"
              >
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[#0E3A2A] text-[10.5px] font-semibold tracking-tight text-white">
                  {operatorInitials(state.operatorName)}
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-[12.5px] font-semibold leading-tight text-[#141413]">
                    {operatorTitle}
                  </h2>
                  <p className="flex items-center gap-1 text-[10px] leading-tight text-[#75736D]">
                    <span className="size-1.5 rounded-full bg-[#16A34A]" aria-hidden />
                    <span>Online</span>
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  onClick={handleToggleSpeaker}
                  aria-pressed={readRepliesAloud}
                  aria-label={
                    isSpeaking
                      ? 'Stop speaking and mute replies'
                      : readRepliesAloud
                        ? 'Mute spoken replies'
                        : 'Read desk replies aloud'
                  }
                  title={
                    isSpeaking
                      ? 'Speaking… tap to stop'
                      : readRepliesAloud
                        ? 'Mute spoken replies'
                        : 'Read desk replies aloud (English & Hinglish)'
                  }
                  className={`relative flex size-7 items-center justify-center rounded-full transition-colors ${
                    isSpeaking
                      ? 'bg-[#0E3A2A] text-white ring-2 ring-[#16A34A]/40'
                      : readRepliesAloud
                        ? 'bg-[#0E3A2A] text-white'
                        : 'text-[#75736D] hover:bg-black/5 hover:text-[#141413]'
                  }`}
                >
                  {isSpeaking ? (
                    <span className="flex h-3 items-end gap-[2px]" aria-hidden>
                      <span className="h-2 w-[2px] animate-pulse rounded-full bg-white" />
                      <span className="h-3 w-[2px] animate-pulse rounded-full bg-white [animation-delay:150ms]" />
                      <span className="h-1.5 w-[2px] animate-pulse rounded-full bg-white [animation-delay:300ms]" />
                    </span>
                  ) : readRepliesAloud ? (
                    <Volume2 className="size-3.5" aria-hidden />
                  ) : (
                    <VolumeX className="size-3.5" aria-hidden />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSessionMenuOpen(false);
                    setCatalogOpen(true);
                  }}
                  aria-label="Browse Catalog"
                  title="Browse Catalog"
                  className="flex size-7 items-center justify-center rounded-full text-[#75736D] transition-colors hover:bg-black/5 hover:text-[#141413]"
                >
                  <Store className="size-4" aria-hidden />
                </button>

                <button
                  type="button"
                  onClick={() => setSessionMenuOpen((prev) => !prev)}
                  aria-expanded={sessionMenuOpen}
                  aria-label="Guest phone sessions"
                  title={`Active: ${activeCustomer.name} · Switch or start guest session`}
                  className={`flex size-7 items-center justify-center rounded-full transition-colors ${
                    sessionMenuOpen
                      ? 'bg-zinc-900 text-white'
                      : 'text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900'
                  }`}
                >
                  <UserPlus className="size-3.5" aria-hidden />
                </button>
              </div>

              {/* Discreet Guest Session Switcher Popover */}
              {sessionMenuOpen && (
                <div className="absolute top-[calc(100%+4px)] right-2.5 z-30 w-52 overflow-hidden rounded-xl border border-zinc-200/90 bg-white py-1 shadow-[0_12px_28px_-8px_rgba(24,24,27,0.18)]">
                  <p className="px-3 py-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                    Guest Sessions
                  </p>

                  <div className="max-h-40 overflow-y-auto">
                    {state.customers.map((c) => {
                      const isCurrent = c.id === activeCustomer.id;
                      return (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => {
                            stopSpeech();
                            setIsSpeaking(false);
                            setSendError(null);
                            setPendingVoiceDuration(null);
                            setActiveCustomerId(c.id);
                            setSessionMenuOpen(false);
                          }}
                          className={`flex w-full items-center justify-between gap-2 px-3 py-1.5 text-left text-[11.5px] transition-colors ${
                            isCurrent
                              ? 'bg-[#E8F1EC]/70 font-semibold text-[#0F5132]'
                              : 'text-zinc-700 hover:bg-zinc-50'
                          }`}
                        >
                          <span className="truncate">
                            {c.name}{' '}
                            <span className="text-[10px] font-normal text-zinc-400 tabular-nums">
                              · {c.messages.length} msg
                            </span>
                          </span>
                          {isCurrent && <Check className="size-3 shrink-0" aria-hidden />}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-1 border-t border-zinc-100 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        stopSpeech();
                        setIsSpeaking(false);
                        setSendError(null);
                        setPendingVoiceDuration(null);
                        addMockCustomer();
                        setSessionMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-1.5 px-3 py-1.5 text-left text-[11.5px] font-medium text-[#0F5132] hover:bg-[#E8F1EC]/50"
                    >
                      <Plus className="size-3.5" aria-hidden />
                      <span>New Guest Session</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Slim 1-Line Memory Strip (Hidden when guest has no tracked activity/slot/group) */}
            {memoryInfo && (
              <div className="shrink-0 border-b border-zinc-200/60 bg-white px-3 py-1 text-[10.5px] tabular-nums">
                <p
                  className={`truncate font-medium ${
                    memoryInfo.tone === 'pending' ? 'text-[#B45309]' : 'text-[#0F5132]'
                  }`}
                >
                  {memoryInfo.text}
                </p>
              </div>
            )}

            {/* Chat Area (#EFEAE2 matte canvas) */}
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto bg-[#EFEAE2] px-2.5 py-3">
              {activeCustomer.messages.length === 0 && !showOptimistic && (
                <div className="flex flex-col items-center gap-2.5 pt-2">
                  <div className="max-w-[245px] rounded-2xl bg-white/85 px-3 py-2 text-center text-[10.5px] leading-relaxed text-[#75736D] shadow-[0_1px_1px_rgba(0,0,0,0.03)]">
                    Messages are handled by OkGhumo&apos;s rule-locked booking desk · Mock Concept
                  </div>

                  <div className="flex w-full flex-col gap-1.5 px-1">
                    {starterPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        disabled={isSending}
                        onClick={() => void submitMessage(prompt)}
                        className="rounded-2xl border border-[#E6E5E0] bg-white/95 px-3 py-2 text-left text-[11.5px] leading-snug text-[#5C5A55] transition-colors hover:border-[#0E3A2A]/35 hover:bg-white hover:text-[#141413] disabled:opacity-50"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSessionMenuOpen(false);
                      setCatalogOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#0E3A2A]/20 bg-[#E8F1EC]/90 px-3 py-1.5 text-[11px] font-medium text-[#0E3A2A] transition-colors hover:bg-[#E8F1EC]"
                  >
                    <Store className="size-3" aria-hidden />
                    <span>Explore Saturday Catalog</span>
                  </button>
                </div>
              )}

              {activeCustomer.messages.map((msg) => (
                <WhatsAppMessageBubble key={msg.id} message={msg} />
              ))}

              {showOptimistic && (
                <WhatsAppMessageBubble
                  message={{
                    id: 'optimistic-outgoing',
                    sender: 'customer',
                    text: optimisticBubble.text,
                    timestamp: 'Sending...',
                    ...(optimisticBubble.voiceNote
                      ? { voiceNote: optimisticBubble.voiceNote }
                      : {}),
                  }}
                />
              )}

              {isSending && (
                <div className="flex justify-start" role="status" aria-live="polite">
                  <div className="inline-flex items-center gap-1.5 rounded-2xl rounded-tl-sm bg-white px-3 py-2 text-[11px] text-zinc-500 shadow-[0_1px_1px_rgba(0,0,0,0.04)]">
                    <span className="inline-flex items-center gap-1" aria-hidden>
                      <span className="size-1.5 animate-pulse rounded-full bg-[#0F5132]" />
                      <span className="size-1.5 animate-pulse rounded-full bg-[#0F5132] [animation-delay:150ms]" />
                      <span className="size-1.5 animate-pulse rounded-full bg-[#0F5132] [animation-delay:300ms]" />
                    </span>
                    <span>Checking rules...</span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Pending Voice Note Ready Strip */}
            {pendingVoiceDuration && chatDraft.trim() && (
              <div className="flex shrink-0 items-center justify-between gap-2 border-t border-[#0F5132]/15 bg-[#E8F1EC] px-3 py-1 text-[10px] text-[#0F5132] tabular-nums">
                <span className="truncate font-medium">
                  Voice note ({pendingVoiceDuration}) attached
                </span>
                <button
                  type="button"
                  onClick={() => setPendingVoiceDuration(null)}
                  className="text-zinc-500 hover:text-zinc-900"
                  aria-label="Clear voice attachment"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </div>
            )}

            {/* Inline Voice / Network Notice */}
            {(voiceTooltip || sendError) && (
              <div className="flex shrink-0 items-center justify-between gap-1.5 border-t border-zinc-200/70 bg-[#FDF4E8] px-2.5 py-1 text-[10.5px] text-[#B45309]">
                <div className="flex min-w-0 flex-wrap items-center gap-1">
                  <CircleAlert className="size-3 shrink-0" aria-hidden />
                  <span className="truncate">{sendError ?? voiceTooltip}</span>
                  {voiceTooltip && !sendError && (
                    <button
                      type="button"
                      onClick={handleInsertSampleVoiceNote}
                      className="font-semibold text-[#0F5132] underline"
                    >
                      Sample voice (0:06)
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setVoiceTooltip(null);
                    setSendError(null);
                  }}
                  aria-label="Dismiss notice"
                  className="rounded p-0.5 hover:bg-black/5"
                >
                  <X className="size-3" aria-hidden />
                </button>
              </div>
            )}

            {/* Modern iOS Rounded-Full Pill Input Bar + Home Indicator */}
            <div className="shrink-0 border-t border-zinc-200/75 bg-[#F7F7F5] px-2.5 pt-2 pb-1">
              <form
                onSubmit={handleFormSubmit}
                className="flex items-center gap-1 rounded-full border border-zinc-200/80 bg-white px-2 py-1"
              >
                <button
                  type="button"
                  onClick={() => setVoiceMode((prev) => (prev === 'hinglish' ? 'en' : 'hinglish'))}
                  title="Toggle voice recognition mode (uses en-IN Web Speech)"
                  className="shrink-0 rounded-full bg-zinc-100 px-1.5 py-0.5 text-[9.5px] font-semibold tracking-wide text-zinc-600 transition-colors hover:bg-zinc-200 hover:text-zinc-900"
                >
                  {voiceMode === 'hinglish' ? 'HI' : 'EN'}
                </button>

                <input
                  ref={inputRef}
                  type="text"
                  value={chatDraft}
                  onChange={(e) => {
                    setChatDraft(e.target.value);
                    if (!e.target.value.trim()) {
                      setPendingVoiceDuration(null);
                    }
                  }}
                  disabled={isSending}
                  placeholder={isListening ? 'Listening...' : 'Message...'}
                  aria-label="WhatsApp customer message"
                  className="min-w-0 flex-1 border-0 bg-transparent px-1 py-0.5 text-[12px] text-zinc-900 placeholder:text-zinc-400 focus:outline-none disabled:opacity-60"
                />

                <button
                  type="button"
                  onClick={handleToggleMic}
                  aria-pressed={isListening}
                  aria-label={isListening ? 'Stop voice input' : 'Start Hinglish voice input'}
                  title={
                    isListening
                      ? 'Listening (en-IN)... click to stop'
                      : 'Dictate in English or Hinglish (en-IN)'
                  }
                  className={`relative flex size-7 shrink-0 items-center justify-center rounded-full transition-colors ${
                    isListening
                      ? 'bg-[#FBECEC] text-[#B91C1C]'
                      : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900'
                  }`}
                >
                  {isListening ? (
                    <MicOff className="size-3.5" aria-hidden />
                  ) : (
                    <Mic className="size-3.5" aria-hidden />
                  )}
                  {isListening && (
                    <span
                      className="absolute top-0.5 right-0.5 size-1.5 animate-ping rounded-full bg-[#B91C1C]"
                      aria-hidden
                    />
                  )}
                </button>

                <button
                  type="submit"
                  disabled={isSending || !chatDraft.trim()}
                  aria-label="Send message"
                  className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#0E3A2A] text-white transition-colors hover:bg-[#09281D] disabled:cursor-not-allowed disabled:opacity-35"
                >
                  <Send className="size-3" aria-hidden />
                </button>
              </form>

              {/* Thin iOS Home Indicator */}
              <div
                className="mx-auto mt-1.5 mb-1 h-[3.5px] w-24 rounded-full bg-zinc-900/20"
                aria-hidden
              />
            </div>

              {/* Native In-Phone WhatsApp Business Catalog */}
              <AnimatePresence>
                {catalogOpen && (
                  <WhatsAppMarketplace
                    state={state}
                    isSending={isSending}
                    onClose={() => setCatalogOpen(false)}
                    onSend={(msg) => void submitMessage(msg)}
                  />
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Minimalist WhatsApp Message Bubble (Voice Waveform + Clickable Trust Receipt)
// ---------------------------------------------------------------------------

function WhatsAppMessageBubble({ message }: { message: Message }) {
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [isPlayingVoice, setIsPlayingVoice] = useState(false);
  const playTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isPlayingVoiceRef = useRef(false);

  useEffect(() => {
    isPlayingVoiceRef.current = isPlayingVoice;
  }, [isPlayingVoice]);

  useEffect(() => {
    return () => {
      if (playTimerRef.current) {
        clearTimeout(playTimerRef.current);
      }
      if (isPlayingVoiceRef.current) {
        stopSpeech();
      }
    };
  }, []);

  const handleToggleVoicePlay = () => {
    if (isPlayingVoice) {
      setIsPlayingVoice(false);
      if (playTimerRef.current) clearTimeout(playTimerRef.current);
      stopSpeech();
      return;
    }

    if (isSpeechSynthesisSupported()) {
      const started = speakNaturalReply(message.text, {
        onSpeakingChange: setIsPlayingVoice,
      });
      if (started) return;
    }

    setIsPlayingVoice(true);
    playTimerRef.current = setTimeout(() => {
      setIsPlayingVoice(false);
    }, 3500);
  };

  if (message.sender === 'customer') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-[18px] rounded-tr-[5px] bg-[#D9FDD3] px-3 py-2 text-[#141413] shadow-[0_1px_1px_rgba(0,0,0,0.04)]">
          {/* Compact WhatsApp Voice-Note Audio Bar when sent via Mic */}
          {message.voiceNote && (
            <div className="mb-1.5 flex items-center gap-2 rounded-xl bg-black/[0.045] px-2 py-1">
              <button
                type="button"
                onClick={handleToggleVoicePlay}
                aria-label={isPlayingVoice ? 'Pause voice note' : 'Play voice note'}
                className="flex size-5.5 shrink-0 items-center justify-center rounded-full bg-[#0E3A2A] text-white"
              >
                {isPlayingVoice ? (
                  <Pause className="size-2.5" aria-hidden />
                ) : (
                  <Play className="ml-0.5 size-2.5" aria-hidden />
                )}
              </button>

              <div className="flex h-3.5 flex-1 items-center gap-[1.5px]" aria-hidden>
                {WAVEFORM_BAR_HEIGHTS.map((pct, idx) => (
                  <span
                    key={idx}
                    style={{ height: `${pct}%` }}
                    className={`w-[2px] rounded-full transition-colors ${
                      isPlayingVoice ? 'animate-pulse bg-[#0E3A2A]' : 'bg-[#0E3A2A]/65'
                    }`}
                  />
                ))}
              </div>

              <span className="shrink-0 text-[9.5px] font-medium text-[#5C5A55] tabular-nums">
                {message.voiceNote.durationLabel}
              </span>
            </div>
          )}

          <p className="whitespace-pre-line text-[12px] leading-[1.42]">{message.text}</p>
          <div className="mt-1 flex items-center justify-end gap-1 text-[9.5px] text-[#5C5A55] tabular-nums">
            <span>{message.timestamp}</span>
            <CheckCheck className="size-3 text-[#0E3A2A]" aria-hidden />
          </div>
        </div>
      </div>
    );
  }

  const tagCfg = message.tag ? TAG_LINK_CONFIG[message.tag] : null;
  const hasReceipt = Boolean(message.receipt);

  return (
    <div className="flex justify-start">
      <div className="max-w-[85%] rounded-[18px] rounded-tl-[5px] bg-white px-3 py-2 text-[#141413] shadow-[0_1px_1px_rgba(0,0,0,0.04)]">
        {message.sender === 'owner' && (
          <p className="mb-1 text-[10px] font-semibold text-[#0E3A2A]">Owner reply</p>
        )}

        <p className="whitespace-pre-line text-[12px] leading-[1.42] tabular-nums">
          {message.text}
        </p>

        <div className="mt-1.5 flex items-center justify-between gap-2">
          {tagCfg ? (
            hasReceipt ? (
              <button
                type="button"
                onClick={() => setReceiptOpen((prev) => !prev)}
                aria-expanded={receiptOpen}
                title="Click to inspect deterministic rule receipt"
                className={`font-mono text-[9.5px] font-medium tracking-tight underline decoration-dotted underline-offset-2 transition-colors ${tagCfg.className}`}
              >
                {tagCfg.label}
              </button>
            ) : (
              <span className={`font-mono text-[9.5px] font-medium tracking-tight ${tagCfg.className}`}>
                {tagCfg.label}
              </span>
            )
          ) : (
            <span />
          )}

          <span className="ml-auto text-[9.5px] text-[#8C8A84] tabular-nums">
            {message.timestamp}
          </span>
        </div>

        {/* Editorial Monospace Footnote Trust Receipt */}
        {receiptOpen && message.receipt && (
          <div className="mt-2 space-y-1 border-t border-[#E6E5E0]/85 pt-1.5 font-mono text-[9px] leading-[1.45] text-[#5C5A55]">
            <div className="flex gap-1.5">
              <span className="shrink-0 font-semibold text-[#8C8A84]">CHK</span>
              <span className="min-w-0 break-words">{message.receipt.checked.join(' · ')}</span>
            </div>
            <div className="flex gap-1.5">
              <span className="shrink-0 font-semibold text-[#0E3A2A]">DEC</span>
              <span className="min-w-0 break-words text-[#141413]">{message.receipt.decision}</span>
            </div>
            <div className="flex gap-1.5">
              <span className="shrink-0 font-semibold text-[#8C8A84]">BND</span>
              <span className="min-w-0 break-words text-[#75736D]">{message.receipt.boundary}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
