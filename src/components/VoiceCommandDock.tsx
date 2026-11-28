import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Mic,
  MicOff,
  Radio,
  Send,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { CommandLog } from '../shared/types';
import { stripWakeWord } from '../shared/parser';
import { isTtsEchoWindow, playChime } from '../utils/speech';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence?: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort?: () => void;
}

interface VoiceCommandDockProps {
  defaultWakeWord: string;
  aiConfigured: boolean;
  isExecuting: boolean;
  lastResult: {
    log: CommandLog;
    aiNotice?: string;
  } | null;
  voiceReplyEnabled: boolean;
  onToggleVoiceReply: () => void;
  onExecuteCommand: (text: string, options: { useAi: boolean; wakeWords: string[] }) => Promise<void>;
  onReplaySpeech: (text: string, lang: string) => void;
}

const SAMPLE_COMMANDS = [
  {
    label: 'Cash sale (Hinglish)',
    text: 'DukaanDhwani 5 kg atta bech diya',
  },
  {
    label: 'Udhar + stock (Hinglish)',
    text: 'Sharma ji ko 200 ka udhari, 2 kg atta aur 2 kg chawal',
  },
  {
    label: 'Wake word XYZ + Jama',
    text: 'XYZ B ne 100 jama kiye',
  },
  {
    label: 'Hindi sale',
    text: '5 किलो चावल बेच दिया',
  },
  {
    label: 'English sale',
    text: 'Sold 3 packets biscuit and 2 litre oil',
  },
  {
    label: 'Onboard + Udhar',
    text: 'Onboard Priya, 9876543210, address 14 MG Road, 350 ka udhar',
  },
];

const AMBIENT_FILLER_NOISE = new Set([
  'hmm',
  'uh',
  'um',
  'ah',
  'haan',
  'han',
  'ji',
  'ok',
  'okay',
  'hello',
  'hey',
  'yes',
  'no',
]);

export const VoiceCommandDock: React.FC<VoiceCommandDockProps> = ({
  defaultWakeWord,
  aiConfigured,
  isExecuting,
  lastResult,
  voiceReplyEnabled,
  onToggleVoiceReply,
  onExecuteCommand,
  onReplaySpeech,
}) => {
  const [commandInput, setCommandInput] = useState('');
  const [wakeWordInput, setWakeWordInput] = useState(defaultWakeWord || 'DukaanDhwani');
  const [lang, setLang] = useState<'en-IN' | 'hi-IN' | 'en-US'>('en-IN');
  const [listenMode, setListenMode] = useState<'wakeword' | 'direct'>('wakeword');
  const [useAiMode, setUseAiMode] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isUserPaused, setIsUserPaused] = useState(false);
  const [awaitingGesture, setAwaitingGesture] = useState(false);
  const [isWakeArmed, setIsWakeArmed] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [ignoredHint, setIgnoredHint] = useState<string | null>(null);
  const [micError, setMicError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const isListeningRef = useRef(false);
  const isStartingRef = useRef(false);
  const isUserPausedRef = useRef(false);
  const awaitingGestureRef = useRef(false);
  const isWakeArmedRef = useRef(false);
  const fatalErrorRef = useRef<string | null>(null);
  const retryCountRef = useRef(0);
  const armTimerRef = useRef<number | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const hintTimerRef = useRef<number | null>(null);
  const listenModeRef = useRef(listenMode);
  const wakeWordRef = useRef(wakeWordInput);
  const useAiRef = useRef(useAiMode);
  const onExecuteCommandRef = useRef(onExecuteCommand);

  listenModeRef.current = listenMode;
  wakeWordRef.current = wakeWordInput;
  useAiRef.current = useAiMode;
  isUserPausedRef.current = isUserPaused;
  onExecuteCommandRef.current = onExecuteCommand;

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    );

  const getWakeWords = () =>
    Array.from(
      new Set([
        ...wakeWordRef.current
          .split(',')
          .map((w) => w.trim())
          .filter(Boolean),
        'DukaanDhwani',
        'XYZ',
      ])
    );

  const clearArmTimer = () => {
    if (armTimerRef.current) {
      window.clearTimeout(armTimerRef.current);
      armTimerRef.current = null;
    }
  };

  const clearRestartTimer = () => {
    if (restartTimerRef.current) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
  };

  const showIgnoredHint = (spoken: string) => {
    if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
    setIgnoredHint(
      `Heard "${spoken}" — waiting for wake word ("${wakeWordRef.current}" or "XYZ"), or switch to Direct Mic Mode.`
    );
    hintTimerRef.current = window.setTimeout(() => setIgnoredHint(null), 5000);
  };

  const armWakeWindow = () => {
    clearArmTimer();
    isWakeArmedRef.current = true;
    setIsWakeArmed(true);
    setIgnoredHint(null);
    playChime('wake');
    armTimerRef.current = window.setTimeout(() => {
      isWakeArmedRef.current = false;
      setIsWakeArmed(false);
    }, 12000);
  };

  const triggerAudioExecution = async (spokenText: string, wakeWords: string[]) => {
    setIgnoredHint(null);
    setCommandInput('');
    await onExecuteCommandRef.current(spokenText, {
      useAi: useAiRef.current,
      wakeWords,
    });
  };

  const stopListening = (userInitiated = false) => {
    clearRestartTimer();
    if (userInitiated) {
      isUserPausedRef.current = true;
      setIsUserPaused(true);
      fatalErrorRef.current = null;
      retryCountRef.current = 0;
    }
    isStartingRef.current = false;
    isListeningRef.current = false;
    setIsListening(false);
    isWakeArmedRef.current = false;
    setIsWakeArmed(false);
    setInterimText('');
    clearArmTimer();
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onstart = null;
        recognitionRef.current.onresult = null;
        recognitionRef.current.onerror = null;
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore
      }
      recognitionRef.current = null;
    }
  };

  const startListening = (fromAutoBoot = false) => {
    if (!speechSupported) {
      if (!fromAutoBoot) {
        setMicError(
          'Browser speech recognition (Web Speech API) is not supported in this browser. Try Chrome/Edge or use the text command bar below.'
        );
      }
      return;
    }

    if (isListeningRef.current || isStartingRef.current) return;

    const Ctor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .webkitSpeechRecognition;

    if (!Ctor) return;

    if (!fromAutoBoot) {
      fatalErrorRef.current = null;
      setMicError(null);
    }

    isStartingRef.current = true;
    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 3;
    rec.lang = lang;

    rec.onstart = () => {
      isStartingRef.current = false;
      isListeningRef.current = true;
      setIsListening(true);
      awaitingGestureRef.current = false;
      setAwaitingGesture(false);
      fatalErrorRef.current = null;
      retryCountRef.current = 0;
      setMicError(null);
    };

    rec.onresult = (event: SpeechRecognitionEventLike) => {
      // Ignore system's own spoken reply to prevent echo feedback loop
      if (isTtsEchoWindow(400)) {
        return;
      }

      let interim = '';
      let finalChunk = '';
      let finalConfidence = 1;
      const wakeWords = getWakeWords();
      let alternativeWakeHit: string | null = null;

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const primary = result[0];
        if (!primary) continue;

        if (result.isFinal) {
          finalChunk += ' ' + primary.transcript;
          if (typeof primary.confidence === 'number' && primary.confidence > 0) {
            finalConfidence = Math.min(finalConfidence, primary.confidence);
          }

          for (let altIdx = 0; altIdx < Math.min(3, result.length || 1); altIdx++) {
            const altText = result[altIdx]?.transcript?.trim();
            if (altText && stripWakeWord(altText, wakeWords).wakeWordMatched) {
              alternativeWakeHit = altText;
              break;
            }
          }
        } else {
          interim += primary.transcript;
        }
      }

      if (interim.trim()) {
        setInterimText(interim.trim());
      }

      const rawSpoken = (alternativeWakeHit || finalChunk).trim();
      if (!rawSpoken) return;

      setInterimText('');

      // Shop ambient chatter filter
      const lowered = rawSpoken.toLowerCase();
      if (AMBIENT_FILLER_NOISE.has(lowered)) {
        return;
      }
      if (finalConfidence > 0 && finalConfidence < 0.3 && rawSpoken.split(/\s+/).length < 3) {
        return;
      }

      if (listenModeRef.current === 'direct') {
        void triggerAudioExecution(rawSpoken, wakeWords);
        return;
      }

      // 24/7 Continuous Wake-Word Mode
      const { cleaned, wakeWordMatched } = stripWakeWord(rawSpoken, wakeWords);
      if (wakeWordMatched) {
        if (cleaned.length >= 2) {
          isWakeArmedRef.current = false;
          setIsWakeArmed(false);
          clearArmTimer();
          void triggerAudioExecution(rawSpoken, wakeWords);
        } else {
          armWakeWindow();
        }
      } else if (isWakeArmedRef.current) {
        isWakeArmedRef.current = false;
        setIsWakeArmed(false);
        clearArmTimer();
        void triggerAudioExecution(rawSpoken, wakeWords);
      } else {
        showIgnoredHint(rawSpoken);
      }
    };

    rec.onerror = (ev: { error: string }) => {
      isStartingRef.current = false;

      if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
        fatalErrorRef.current = 'not-allowed';
        awaitingGestureRef.current = true;
        setAwaitingGesture(true);
        if (!fromAutoBoot) {
          setMicError(
            'Microphone access blocked by browser/site permissions. Allow mic in browser bar or use text input below.'
          );
        }
        stopListening(false);
      } else if (ev.error === 'audio-capture') {
        fatalErrorRef.current = 'audio-capture';
        setMicError('No active microphone detected by browser. Check mic connection or permissions.');
      } else if (ev.error === 'network') {
        fatalErrorRef.current = 'network';
        setMicError(
          'Browser speech service unreachable (network error). Text commands & sample phrases work offline.'
        );
      } else if (ev.error !== 'no-speech' && ev.error !== 'aborted') {
        setMicError(`Voice listener notice: ${ev.error}`);
      }
    };

    rec.onend = () => {
      recognitionRef.current = null;
      isStartingRef.current = false;
      isListeningRef.current = false;
      setIsListening(false);

      if (isUserPausedRef.current) return;

      // Stop tight-looping if blocked by permissions or fatal audio error
      if (fatalErrorRef.current === 'not-allowed') {
        return;
      }
      if (fatalErrorRef.current === 'audio-capture' || fatalErrorRef.current === 'network') {
        if (retryCountRef.current >= 2) {
          return;
        }
        retryCountRef.current += 1;
        clearRestartTimer();
        restartTimerRef.current = window.setTimeout(() => {
          if (!isUserPausedRef.current && !isListeningRef.current) {
            startListening(true);
          }
        }, 1500);
        return;
      }

      // Zero-latency fresh session re-initialization after normal speech/silence end
      clearRestartTimer();
      restartTimerRef.current = window.setTimeout(() => {
        if (!isUserPausedRef.current && !isListeningRef.current) {
          startListening(true);
        }
      }, 40);
    };

    recognitionRef.current = rec;
    isUserPausedRef.current = false;
    setIsUserPaused(false);

    try {
      rec.start();
    } catch {
      recognitionRef.current = null;
      isStartingRef.current = false;
      isListeningRef.current = false;
      setIsListening(false);
      if (fromAutoBoot) {
        awaitingGestureRef.current = true;
        setAwaitingGesture(true);
      } else {
        setMicError('Could not start microphone listener. Click "Enable 24/7 Mic" to retry.');
      }
    }
  };

  // Auto-start 24/7 continuous listening on mount + unlock cleanly on first user interaction
  useEffect(() => {
    if (!speechSupported) return;
    startListening(true);

    const handleUserGesture = (ev: Event) => {
      const target = ev.target as HTMLElement | null;
      if (
        ev.type === 'keydown' &&
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }

      if (
        awaitingGestureRef.current &&
        !isUserPausedRef.current &&
        !isListeningRef.current &&
        !isStartingRef.current
      ) {
        awaitingGestureRef.current = false;
        setAwaitingGesture(false);
        fatalErrorRef.current = null;
        startListening(false);
      }
    };

    const watchdog = window.setInterval(() => {
      if (
        !isUserPausedRef.current &&
        !isListeningRef.current &&
        !isStartingRef.current &&
        !awaitingGestureRef.current &&
        !fatalErrorRef.current
      ) {
        startListening(true);
      }
    }, 2500);

    window.addEventListener('click', handleUserGesture);
    window.addEventListener('keydown', handleUserGesture);

    return () => {
      window.clearInterval(watchdog);
      window.removeEventListener('click', handleUserGesture);
      window.removeEventListener('keydown', handleUserGesture);
      if (hintTimerRef.current) window.clearTimeout(hintTimerRef.current);
      stopListening(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Restart recognition cleanly when language changes
  useEffect(() => {
    if (isListeningRef.current) {
      stopListening(false);
      clearRestartTimer();
      restartTimerRef.current = window.setTimeout(() => startListening(false), 80);
    }
    return undefined;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = commandInput.trim();
    if (!trimmed || isExecuting) return;
    setCommandInput('');
    await onExecuteCommand(trimmed, {
      useAi: useAiMode,
      wakeWords: getWakeWords(),
    });
  };

  const handleRunSample = async (sampleText: string) => {
    if (isExecuting) return;
    setCommandInput('');
    await onExecuteCommand(sampleText, {
      useAi: useAiMode,
      wakeWords: getWakeWords(),
    });
  };

  return (
    <section
      aria-label="24/7 Always-On Voice and Command Desk"
      className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => (isListening ? stopListening(true) : startListening(false))}
            className={`inline-flex items-center gap-2.5 px-4 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isListening
                ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                : 'bg-slate-900 text-white hover:bg-slate-800'
            }`}
          >
            {isListening ? (
              <>
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75" />
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-white" />
                </span>
                <Mic className="w-4 h-4" />
                <span>24/7 Mic Active (Pause)</span>
              </>
            ) : (
              <>
                <MicOff className="w-4 h-4" />
                <span>{isUserPaused ? 'Resume 24/7 Mic' : 'Enable 24/7 Mic'}</span>
              </>
            )}
          </button>

          {/* Interactive segmented mode toggle */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setListenMode('wakeword');
                setIgnoredHint(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                listenMode === 'wakeword'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Wake-Word Mode
            </button>
            <button
              type="button"
              onClick={() => {
                setListenMode('direct');
                setIgnoredHint(null);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                listenMode === 'direct'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Direct Mic Mode
            </button>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Radio className="w-3.5 h-3.5 text-slate-400" />
            <span>
              {isListening
                ? listenMode === 'wakeword'
                  ? isWakeArmed
                    ? 'Wake word heard — speak your command now'
                    : `24/7 Listening for "${wakeWordInput}" or "XYZ"`
                  : '24/7 Direct voice capture active'
                : awaitingGesture
                  ? 'Click anywhere or press Enable 24/7 Mic to grant browser mic access'
                  : speechSupported
                    ? `Paused · Wake words: ${wakeWordInput}, XYZ`
                    : `Web Speech unavailable · Use text input below`}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-xs text-slate-600">
            <span>Wake word:</span>
            <input
              type="text"
              value={wakeWordInput}
              onChange={(e) => setWakeWordInput(e.target.value)}
              aria-label="Custom wake word"
              className="w-32 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-900 focus:outline-none focus:border-slate-400"
            />
          </label>

          <select
            value={lang}
            onChange={(e) => setLang(e.target.value as 'en-IN' | 'hi-IN' | 'en-US')}
            aria-label="Speech recognition language"
            className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-800 focus:outline-none focus:border-slate-400"
          >
            <option value="en-IN">Hinglish / English (IN)</option>
            <option value="hi-IN">Hindi (हिन्दी)</option>
            <option value="en-US">English (US)</option>
          </select>

          <button
            type="button"
            onClick={() => setUseAiMode((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              useAiMode
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {useAiMode
                ? aiConfigured
                  ? 'Gemini AI Parse: On'
                  : 'AI Parse: Key Not Set'
                : 'Local Parser'}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleVoiceReply}
            aria-label={voiceReplyEnabled ? 'Mute spoken replies' : 'Enable spoken replies'}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {voiceReplyEnabled ? (
              <>
                <Volume2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Voice Reply On</span>
              </>
            ) : (
              <>
                <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                <span>Muted</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Graceful notice if Gemini AI toggle is enabled without GEMINI_API_KEY */}
      {useAiMode && !aiConfigured && (
        <div className="flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
          <AlertCircle className="w-4 h-4 text-amber-700 shrink-0" />
          <span>
            Key Not Set: <span className="font-mono">GEMINI_API_KEY</span> is not configured.
            DukaanDhwani continues smoothly using its built-in local English, Hindi, and Hinglish rule parser.
          </span>
        </div>
      )}

      {micError && (
        <div className="flex items-center justify-between gap-3 px-3 py-2 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-700 shrink-0" />
            <span>{micError}</span>
          </div>
          <button
            type="button"
            onClick={() => startListening(false)}
            className="px-2.5 py-1 bg-white border border-rose-200 rounded text-rose-900 font-medium hover:bg-rose-100 whitespace-nowrap cursor-pointer"
          >
            Retry Mic
          </button>
        </div>
      )}

      {ignoredHint && (
        <div className="flex items-center justify-between gap-3 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700">
          <span>{ignoredHint}</span>
          <button
            type="button"
            onClick={() => {
              setListenMode('direct');
              setIgnoredHint(null);
            }}
            className="px-2.5 py-1 bg-white border border-slate-200 rounded text-slate-900 font-medium hover:bg-slate-100 whitespace-nowrap cursor-pointer"
          >
            Switch to Direct Mic
          </button>
        </div>
      )}

      {/* Live interim transcript */}
      {interimText && (
        <div className="px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg text-sm text-amber-900">
          Hearing: <span className="font-medium">{interimText}</span>
        </div>
      )}

      {/* Manual / Text Command Input Fallback */}
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
        <input
          type="text"
          value={commandInput}
          onChange={(e) => setCommandInput(e.target.value)}
          placeholder='Speak "DukaanDhwani ..." or type: "Sharma ji ko 200 ka udhari, 2 kg atta aur 2 kg chawal"'
          className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-slate-400"
        />
        <button
          type="submit"
          disabled={isExecuting || !commandInput.trim()}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 text-white text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Send className="w-4 h-4" />
          <span>{isExecuting ? 'Processing...' : 'Run Command'}</span>
        </button>
      </form>

      {/* Quick Test Sample Phrases */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
        <span className="font-medium text-slate-600">Try sample:</span>
        {SAMPLE_COMMANDS.map((sample) => (
          <button
            key={sample.label}
            type="button"
            onClick={() => handleRunSample(sample.text)}
            disabled={isExecuting}
            className="text-left text-slate-600 hover:text-slate-900 underline decoration-slate-300 underline-offset-4 transition-colors cursor-pointer"
          >
            {sample.label}
          </button>
        ))}
      </div>

      {/* Confirmation Banner ("Done" + spoken reply replay) */}
      {lastResult && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-lg border text-sm ${
            lastResult.log.success
              ? 'bg-emerald-50/70 border-emerald-200 text-slate-900'
              : 'bg-rose-50/70 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-start gap-2.5 min-w-0">
            {lastResult.log.success ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-rose-700 mt-0.5 shrink-0" />
            )}
            <div className="space-y-0.5 min-w-0">
              <p className="font-medium text-slate-900">{lastResult.log.reply}</p>
              <p className="text-xs text-slate-600">
                <span>“{lastResult.log.rawText}”</span>
                <span aria-hidden="true"> · </span>
                <span>{lastResult.log.summary}</span>
                <span aria-hidden="true"> · </span>
                <span>Parser: {lastResult.log.parserUsed === 'gemini' ? 'Gemini AI' : 'Local Rules'}</span>
                {lastResult.aiNotice && (
                  <>
                    <span aria-hidden="true"> · </span>
                    <span className="text-amber-800">{lastResult.aiNotice}</span>
                  </>
                )}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onReplaySpeech(lastResult.log.reply, lang)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>Speak Reply</span>
          </button>
        </div>
      )}
    </section>
  );
};
