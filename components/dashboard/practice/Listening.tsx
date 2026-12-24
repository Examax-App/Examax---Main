"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { INK_DARK } from "@/components/dashboard/ui";
import { cn } from "@/lib/cn";

/*
 * Rozumienie ze słuchu: dub-style audio row — play/pause, the progress, and
 * what is left of the exam's plays. A CKE task plays CKE's own recording
 * (`src`), which already reads every text twice, so it plays once, as in the
 * exam room; a sample task has no recording, so the browser reads the script
 * aloud, twice at most. The script itself is never shown.
 */

const PLAYS = 2;
/** About how long the voice takes to read a character, to draw the progress. */
const MS_PER_CHAR = 62;

export function ListeningPlayer({ transcript, lang, src }: { transcript: string; lang: string; src?: string }) {
  if (src) return <RecordingPlayer src={src} />;
  return <SpokenPlayer transcript={transcript} lang={lang} />;
}

/** CKE's recording, once: the same row, its bar following the audio; it can be paused, not started again. */
function RecordingPlayer({ src }: { src: string }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [stage, setStage] = useState<"ready" | "playing" | "paused" | "done">("ready");
  const [progress, setProgress] = useState(0);
  const play = () => {
    const element = audio.current;
    if (!element || stage === "done") return;
    if (stage === "playing") {
      element.pause();
      setStage("paused");
      return;
    }
    void element.play().then(
      () => setStage("playing"),
      () => setStage(stage),
    );
  };
  return (
    <Row onPlay={play} disabled={stage === "done"} active={stage === "playing"} status={stage === "ready" ? "Pozostałe odtworzenia: 1" : stage === "done" ? "Nagranie odtworzone" : "Pozostałe odtworzenia: 0"} quiet={stage === "done"} progress={progress}>
      <audio
        ref={audio}
        src={src}
        preload="metadata"
        onTimeUpdate={(event) => setProgress(event.currentTarget.duration ? event.currentTarget.currentTime / event.currentTarget.duration : 0)}
        onEnded={() => {
          setStage("done");
          setProgress(1);
        }}
      />
    </Row>
  );
}

function SpokenPlayer({ transcript, lang }: { transcript: string; lang: string }) {
  const [played, setPlayed] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [progress, setProgress] = useState(0);
  const started = useRef(0);
  const elapsed = useRef(0);
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const length = transcript.length * MS_PER_CHAR;

  // The bar follows the reading; it holds while paused.
  useEffect(() => {
    if (!playing || paused) return;
    started.current = performance.now() - elapsed.current;
    const timer = window.setInterval(() => {
      elapsed.current = performance.now() - started.current;
      setProgress(Math.min(1, elapsed.current / length));
    }, 100);
    return () => window.clearInterval(timer);
  }, [playing, paused, length]);
  useEffect(() => () => window.speechSynthesis?.cancel(), []);

  const play = () => {
    if (!supported) return;
    if (playing) {
      if (paused) window.speechSynthesis.resume();
      else window.speechSynthesis.pause();
      setPaused(!paused);
      return;
    }
    if (played >= PLAYS) return;
    const voice = new SpeechSynthesisUtterance(transcript);
    voice.lang = lang;
    voice.rate = 0.95;
    voice.onend = () => {
      setPlaying(false);
      setPaused(false);
      setProgress(1);
    };
    elapsed.current = 0;
    setProgress(0);
    setPlaying(true);
    setPlayed((count) => count + 1);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(voice);
  };

  const left = PLAYS - played;
  return (
    <Row
      onPlay={play}
      disabled={!supported || (!playing && left <= 0)}
      active={playing && !paused}
      status={supported ? (left ? `Pozostałe odtworzenia: ${left}` : "Nagranie odtworzone 2 razy") : "Przeglądarka nie odczyta nagrania"}
      quiet={!left}
      progress={progress}
    />
  );
}

/** The player's one row: the round button, "Nagranie", the plays left and the bar. */
function Row({ onPlay, disabled, active, status, quiet, progress, children }: { onPlay: () => void; disabled: boolean; active: boolean; status: string; quiet: boolean; progress: number; children?: React.ReactNode }) {
  return (
    <div className="mt-4 flex items-center gap-3 rounded-xl border border-ash bg-white px-3 py-2.5">
      {children}
      <button
        type="button"
        onClick={onPlay}
        disabled={disabled}
        aria-label={active ? "Wstrzymaj nagranie" : "Odtwórz nagranie"}
        className={cn("grid size-9 shrink-0 place-items-center rounded-full border border-charcoal bg-charcoal text-white outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-electric-blue/50 disabled:opacity-30", INK_DARK)}
      >
        {active ? <Pause className="size-4" strokeWidth={2} aria-hidden /> : <Play className="ml-0.5 size-4" strokeWidth={2} aria-hidden />}
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-charcoal">Nagranie</span>
          <span className={cn("text-xs tabular-nums", quiet ? "text-fog" : "text-steel")}>{status}</span>
        </div>
        <span aria-hidden className="mt-2 block h-1 overflow-hidden rounded-full bg-paper-mist">
          <span className="block h-full rounded-full bg-electric-blue transition-[width] duration-100" style={{ width: `${progress * 100}%` }} />
        </span>
      </div>
    </div>
  );
}
