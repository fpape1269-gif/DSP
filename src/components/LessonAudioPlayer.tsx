import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pause,
  Play,
  Square,
  Volume2,
  VolumeX,
  SkipBack,
  SkipForward,
} from 'lucide-react';

interface LessonAudioPlayerProps {
  lessonKey: string;
  text: string;
  rate: number;
  onRateChange: (rate: number) => void;
}

const SPEED_OPTIONS = [0.85, 1, 1.25, 1.5];

/** Split lesson text into safe ~220-character sentence chunks for reliable mobile TTS. */
function splitIntoChunks(raw: string): string[] {
  const cleaned = raw
    .replace(/\s+/g, ' ')
    .replace(/([.!?…:;])\s+/g, '$1\n')
    .trim();
  if (!cleaned) return [];

  const lines = cleaned.split('\n').map((s) => s.trim()).filter(Boolean);
  const chunks: string[] = [];

  for (const line of lines) {
    if (line.length <= 220) {
      chunks.push(line);
      continue;
    }
    const parts = line.split(/,\s+/);
    let current = '';
    for (const part of parts) {
      const candidate = current ? `${current}, ${part}` : part;
      if (candidate.length <= 220) {
        current = candidate;
      } else {
        if (current) chunks.push(current);
        if (part.length <= 220) {
          current = part;
        } else {
          // Hard split very long unbroken text by spaces
          const words = part.split(' ');
          let buf = '';
          for (const w of words) {
            const next = buf ? `${buf} ${w}` : w;
            if (next.length <= 220) {
              buf = next;
            } else {
              if (buf) chunks.push(buf);
              buf = w;
            }
          }
          current = buf;
        }
      }
    }
    if (current) chunks.push(current);
  }
  return chunks;
}

function pickBestFrenchVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const frVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('fr'));
  if (!frVoices.length) return null;
  const scored = [...frVoices].sort((a, b) => {
    const score = (v: SpeechSynthesisVoice) => {
      let s = 0;
      const lang = v.lang.toLowerCase();
      const name = v.name.toLowerCase();
      if (lang === 'fr-fr') s += 4;
      if (name.includes('natural') || name.includes('google') || name.includes('enhanced')) s += 3;
      if (name.includes('thomas') || name.includes('amelie') || name.includes('audrey') || name.includes('denise') || name.includes('henri')) s += 2;
      if (v.localService) s += 1;
      return s;
    };
    return score(b) - score(a);
  });
  return scored[0] || null;
}

export const LessonAudioPlayer: React.FC<LessonAudioPlayerProps> = ({
  lessonKey,
  text,
  rate,
  onRateChange,
}) => {
  const supported =
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    'SpeechSynthesisUtterance' in window;

  const chunks = useMemo(() => splitIntoChunks(text), [text]);
  const [status, setStatus] = useState<'idle' | 'playing' | 'paused'>('idle');
  const [chunkIndex, setChunkIndex] = useState(0);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  const statusRef = useRef<'idle' | 'playing' | 'paused'>('idle');
  const chunkIndexRef = useRef(0);
  const rateRef = useRef(rate);
  const sessionIdRef = useRef(0);

  statusRef.current = status;
  chunkIndexRef.current = chunkIndex;
  rateRef.current = rate;

  useEffect(() => {
    if (!supported) return;
    const loadVoices = () => {
      const list = window.speechSynthesis.getVoices();
      if (list.length) setVoices(list);
    };
    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
    };
  }, [supported]);

  const stopSpeech = useCallback(() => {
    sessionIdRef.current += 1;
    if (supported) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancellation errors
      }
    }
    setStatus('idle');
    setChunkIndex(0);
  }, [supported]);

  // Cancel speech cleanly when switching lessons or unmounting
  useEffect(() => {
    return () => {
      sessionIdRef.current += 1;
      if (supported) {
        try {
          window.speechSynthesis.cancel();
        } catch {
          // Ignore
        }
      }
    };
  }, [lessonKey, supported]);

  useEffect(() => {
    setStatus('idle');
    setChunkIndex(0);
  }, [lessonKey]);

  const speakFrom = useCallback(
    (startIndex: number) => {
      if (!supported || chunks.length === 0) return;
      const clamped = Math.max(0, Math.min(chunks.length - 1, startIndex));
      const mySession = ++sessionIdRef.current;

      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }

      setStatus('playing');
      setChunkIndex(clamped);

      const selectedVoice = pickBestFrenchVoice(
        voices.length ? voices : window.speechSynthesis.getVoices(),
      );

      const runChunk = (idx: number) => {
        if (sessionIdRef.current !== mySession) return;
        if (idx >= chunks.length) {
          setStatus('idle');
          setChunkIndex(0);
          return;
        }
        setChunkIndex(idx);
        const utter = new SpeechSynthesisUtterance(chunks[idx]);
        utter.lang = selectedVoice?.lang || 'fr-FR';
        if (selectedVoice) utter.voice = selectedVoice;
        utter.rate = rateRef.current;
        utter.pitch = 1;

        utter.onend = () => {
          if (sessionIdRef.current !== mySession) return;
          runChunk(idx + 1);
        };
        utter.onerror = (e) => {
          if (sessionIdRef.current !== mySession) return;
          if (e.error === 'interrupted' || e.error === 'canceled') return;
          runChunk(idx + 1);
        };

        window.speechSynthesis.speak(utter);
      };

      runChunk(clamped);
    },
    [chunks, supported, voices],
  );

  const handleTogglePlay = () => {
    if (!supported || chunks.length === 0) return;
    if (status === 'playing') {
      sessionIdRef.current += 1;
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
      setStatus('paused');
      return;
    }
    speakFrom(status === 'paused' ? chunkIndex : 0);
  };

  const handleCycleSpeed = () => {
    const curIdx = SPEED_OPTIONS.findIndex((r) => Math.abs(r - rate) < 0.01);
    const next = SPEED_OPTIONS[(curIdx + 1) % SPEED_OPTIONS.length];
    onRateChange(next);
    rateRef.current = next;
    if (statusRef.current === 'playing') {
      speakFrom(chunkIndexRef.current);
    }
  };

  const handleStep = (delta: number) => {
    if (!supported || chunks.length === 0) return;
    const target = Math.max(0, Math.min(chunks.length - 1, chunkIndex + delta));
    if (status === 'playing') {
      speakFrom(target);
    } else {
      setChunkIndex(target);
      setStatus(target > 0 ? 'paused' : 'idle');
    }
  };

  if (!supported) {
    return (
      <div className="no-print mb-5 px-3.5 py-2.5 rounded-xl border border-[#e3e9e5] dark:border-zinc-800 bg-[#f7faf8] dark:bg-zinc-900 flex items-center gap-2.5 text-xs text-[#5d6964] dark:text-zinc-400">
        <VolumeX className="w-4 h-4 shrink-0" />
        <span>La lecture audio n&apos;est pas disponible sur ce navigateur.</span>
      </div>
    );
  }

  if (chunks.length === 0) return null;

  const progress =
    status === 'idle' && chunkIndex === 0
      ? 0
      : Math.round(((chunkIndex + 1) / chunks.length) * 100);

  return (
    <div className="no-print mb-6 rounded-xl border border-[#dbe4df] dark:border-zinc-800 bg-[#f7faf8] dark:bg-[#141416] px-3.5 py-2.5">
      <div className="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          onClick={handleTogglePlay}
          aria-label={status === 'playing' ? 'Mettre en pause la lecture audio' : 'Écouter la leçon à haute voix'}
          className="h-9 px-3.5 rounded-full bg-[#047857] hover:bg-[#065f46] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors shrink-0"
        >
          {status === 'playing' ? (
            <>
              <Pause className="w-3.5 h-3.5 fill-current" />
              <span>Pause</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{status === 'paused' ? 'Reprendre' : 'Écouter la leçon'}</span>
            </>
          )}
        </button>

        {(status !== 'idle' || chunkIndex > 0) && (
          <>
            <button
              type="button"
              onClick={() => handleStep(-1)}
              disabled={chunkIndex <= 0}
              aria-label="Passage précédent"
              className="w-8 h-8 rounded-full border border-[#d4ddd8] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#33403a] dark:text-zinc-200 disabled:opacity-35 inline-flex items-center justify-center hover:bg-[#eef3f0] dark:hover:bg-zinc-800 cursor-pointer shrink-0"
            >
              <SkipBack className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleStep(1)}
              disabled={chunkIndex >= chunks.length - 1}
              aria-label="Passage suivant"
              className="w-8 h-8 rounded-full border border-[#d4ddd8] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#33403a] dark:text-zinc-200 disabled:opacity-35 inline-flex items-center justify-center hover:bg-[#eef3f0] dark:hover:bg-zinc-800 cursor-pointer shrink-0"
            >
              <SkipForward className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={stopSpeech}
              aria-label="Arrêter la lecture audio"
              className="w-8 h-8 rounded-full border border-[#d4ddd8] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#991b1b] dark:text-red-300 inline-flex items-center justify-center hover:bg-[#fdf2f2] dark:hover:bg-red-950/40 cursor-pointer shrink-0"
            >
              <Square className="w-3 h-3 fill-current" />
            </button>
          </>
        )}

        <div className="flex-1 min-w-[100px] hidden sm:flex items-center gap-2.5 px-1">
          <Volume2 className="w-3.5 h-3.5 text-[#047857] dark:text-emerald-400 shrink-0" />
          <div className="flex-1 h-1.5 rounded-full bg-[#e2e8e4] dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-[#047857] dark:bg-emerald-500 transition-all duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="text-[11px] font-medium text-[#5c6863] dark:text-zinc-400 tabular-nums whitespace-nowrap">
            {status === 'idle' && chunkIndex === 0
              ? `${chunks.length} passages`
              : `${chunkIndex + 1}/${chunks.length}`}
          </span>
        </div>

        <button
          type="button"
          onClick={handleCycleSpeed}
          title="Changer la vitesse de lecture"
          className="h-8 px-2.5 rounded-full border border-[#d4ddd8] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#33403a] dark:text-zinc-200 text-xs font-semibold tabular-nums hover:bg-[#eef3f0] dark:hover:bg-zinc-800 cursor-pointer whitespace-nowrap ml-auto sm:ml-0 shrink-0"
        >
          {rate}×
        </button>
      </div>

      {/* Compact mobile progress */}
      {(status !== 'idle' || chunkIndex > 0) && (
        <div className="mt-2 flex sm:hidden items-center gap-2">
          <div className="flex-1 h-1.5 rounded-full bg-[#e2e8e4] dark:bg-zinc-800 overflow-hidden">
            <div
              className="h-full bg-[#047857] dark:bg-emerald-500 transition-all duration-200"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="text-[11px] font-medium text-[#5c6863] dark:text-zinc-400 tabular-nums">
            {chunkIndex + 1}/{chunks.length}
          </span>
        </div>
      )}
    </div>
  );
};
