"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildShapeVisual,
  cycleCharSize,
  cycleCharVoicing,
  describeSoundTraits,
  generateCandidateWords,
  getNextSizeChar,
  getNextVoicingChar,
  INITIAL_LAB_STATE,
  insertCharAfter,
  LAB_PRESETS,
  MAX_CHAR_LENGTH,
  removeCharAt,
  stringToTokens,
  tokensToString,
  type LabAxisParams,
  type LabState,
  type PresetItem,
} from "@/lib/onomatopoeia";
import {
  exportCardAsPng,
  playOnomatopoeiaSound,
} from "@/lib/audio-and-export";

interface AxisConfig {
  key: keyof LabAxisParams;
  label: string;
  leftLabel: string;
  rightLabel: string;
}

const AXES: readonly AxisConfig[] = [
  {
    key: "roundness",
    label: "丸み・鋭さ",
    leftLabel: "尖り (キキ)",
    rightLabel: "丸み (ブーバ)",
  },
  {
    key: "mass",
    label: "重み・太さ",
    leftLabel: "軽・細・高音",
    rightLabel: "重・太・低音",
  },
  {
    key: "taper",
    label: "先細り・抜け感",
    leftLabel: "均等",
    rightLabel: "先細り (るぅっと)",
  },
  {
    key: "motionSpeed",
    label: "速度・余韻",
    leftLabel: "遅い・粘る",
    rightLabel: "速い・一瞬",
  },
  {
    key: "continuity",
    label: "連続性",
    leftLabel: "単発",
    rightLabel: "反復・連続 (さらさら)",
  },
];

export default function OnomatopoeiaLab() {
  const [state, setState] = useState<LabState>(INITIAL_LAB_STATE);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [animFrame, setAnimFrame] = useState<{ phase: number; pulse: number }>({
    phase: 0,
    pulse: 0,
  });
  const [pulseRequest, setPulseRequest] = useState<{
    id: number;
    durationMs: number;
  } | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const tokenCounterRef = useRef(0);
  const savedTimerRef = useRef<number | null>(null);

  const currentWord = useMemo(
    () => tokensToString(state.chars),
    [state.chars]
  );

  const axisParams = useMemo<LabAxisParams>(
    () => ({
      roundness: state.roundness,
      mass: state.mass,
      taper: state.taper,
      motionSpeed: state.motionSpeed,
      continuity: state.continuity,
    }),
    [
      state.roundness,
      state.mass,
      state.taper,
      state.motionSpeed,
      state.continuity,
    ]
  );

  const candidates = useMemo(
    () => generateCandidateWords(axisParams, state.seed, 4),
    [axisParams, state.seed]
  );

  const traits = useMemo(() => describeSoundTraits(axisParams), [axisParams]);

  const shape = useMemo(
    () => buildShapeVisual(axisParams, state.seed, animFrame.phase, animFrame.pulse),
    [axisParams, state.seed, animFrame.phase, animFrame.pulse]
  );

  // Run rAF only while looping or during a triggered sound/tap pulse.
  useEffect(() => {
    if (!state.isLooping && !pulseRequest) return;

    let rafId = 0;
    let firstFrame: number | null = null;
    const pulseDuration = pulseRequest?.durationMs ?? 0;

    const tick = (now: number) => {
      if (firstFrame === null) {
        firstFrame = now;
      }
      const elapsedMs = now - firstFrame;
      let nextPulse = 0;
      let pulseActive = false;

      if (pulseDuration > 0 && elapsedMs < pulseDuration) {
        const progress = elapsedMs / pulseDuration;
        nextPulse = Math.sin(progress * Math.PI);
        pulseActive = true;
      } else if (pulseRequest !== null) {
        setPulseRequest(null);
      }

      const nextPhase = state.isLooping
        ? (elapsedMs / 1000) * (2.0 + state.continuity * 1.4)
        : (elapsedMs / Math.max(180, pulseDuration)) *
          Math.PI *
          (1.6 + state.continuity * 2.4);

      setAnimFrame({ phase: nextPhase, pulse: nextPulse });

      if (state.isLooping || pulseActive) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [state.isLooping, state.continuity, pulseRequest]);

  useEffect(() => {
    return () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    };
  }, []);

  const triggerPulse = (durationMs: number) => {
    const clamped = Math.max(240, Math.min(1200, durationMs));
    setPulseRequest((prev) => ({
      id: (prev?.id ?? 0) + 1,
      durationMs: clamped,
    }));
  };

  const handleAxisChange = (key: keyof LabAxisParams, value: number) => {
    if (key === "continuity" && value < 0.62) {
      setAnimFrame({ phase: 0, pulse: 0 });
    }
    setState((prev) => {
      const nextParams: LabAxisParams = {
        roundness: prev.roundness,
        mass: prev.mass,
        taper: prev.taper,
        motionSpeed: prev.motionSpeed,
        continuity: prev.continuity,
        [key]: value,
      };
      const nextCandidates = generateCandidateWords(nextParams, prev.seed, 4);
      const nextWord = nextCandidates[0] ?? tokensToString(prev.chars);
      tokenCounterRef.current += 1;
      const nextLooping =
        key === "continuity" ? value >= 0.62 : prev.isLooping;
      return {
        ...prev,
        [key]: value,
        isLooping: nextLooping,
        chars: stringToTokens(nextWord, `axis-${tokenCounterRef.current}`),
      };
    });
    setSelectedIndex(null);
  };

  const handleRegenerate = () => {
    setState((prev) => {
      const nextSeed = prev.seed + 1;
      const nextParams: LabAxisParams = {
        roundness: prev.roundness,
        mass: prev.mass,
        taper: prev.taper,
        motionSpeed: prev.motionSpeed,
        continuity: prev.continuity,
      };
      const nextCandidates = generateCandidateWords(nextParams, nextSeed, 4);
      const nextWord = nextCandidates[0] ?? tokensToString(prev.chars);
      tokenCounterRef.current += 1;
      return {
        ...prev,
        seed: nextSeed,
        chars: stringToTokens(nextWord, `regen-${tokenCounterRef.current}`),
      };
    });
    setSelectedIndex(null);
    triggerPulse(320);
  };

  const handleSelectCandidate = (word: string) => {
    tokenCounterRef.current += 1;
    setState((prev) => ({
      ...prev,
      chars: stringToTokens(word, `cand-${tokenCounterRef.current}`),
    }));
    setSelectedIndex(null);
    triggerPulse(280);
  };

  const handleApplyPreset = (preset: PresetItem) => {
    tokenCounterRef.current += 1;
    const nextLooping = preset.params.continuity >= 0.62;
    if (!nextLooping) {
      setAnimFrame({ phase: 0, pulse: 0 });
    }
    setState((prev) => ({
      ...prev,
      ...preset.params,
      isLooping: nextLooping,
      seed: preset.seed,
      chars: stringToTokens(preset.word, `preset-${tokenCounterRef.current}`),
    }));
    setSelectedIndex(null);
    triggerPulse(360);
  };

  const handleToggleLoop = () => {
    setState((prev) => {
      const nextLoop = !prev.isLooping;
      if (!nextLoop) {
        setAnimFrame({ phase: 0, pulse: 0 });
      }
      return { ...prev, isLooping: nextLoop };
    });
  };

  const handlePlaySound = async () => {
    const duration = await playOnomatopoeiaSound(state);
    triggerPulse(duration || 360);
  };

  const handleExportPng = () => {
    exportCardAsPng(state);
    setSavedNotice(true);
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
    }
    savedTimerRef.current = window.setTimeout(() => {
      setSavedNotice(false);
    }, 1800);
  };

  // Character kneading actions
  const activeIndex =
    selectedIndex !== null && selectedIndex < state.chars.length
      ? selectedIndex
      : null;
  const activeChar = activeIndex !== null ? state.chars[activeIndex] : null;
  const nextVoicing = activeChar ? getNextVoicingChar(activeChar.text) : null;
  const nextSize = activeChar ? getNextSizeChar(activeChar.text) : null;

  const handleCycleVoicing = () => {
    if (activeIndex === null) return;
    setState((prev) => ({
      ...prev,
      chars: cycleCharVoicing(prev.chars, activeIndex),
    }));
  };

  const handleCycleSize = () => {
    if (activeIndex === null) return;
    setState((prev) => ({
      ...prev,
      chars: cycleCharSize(prev.chars, activeIndex),
    }));
  };

  const handleInsertAfter = (symbol: "っ" | "ー" | "ん") => {
    if (activeIndex === null || state.chars.length >= MAX_CHAR_LENGTH) return;
    tokenCounterRef.current += 1;
    const newId = `ins-${tokenCounterRef.current}-${symbol}`;
    setState((prev) => ({
      ...prev,
      chars: insertCharAfter(prev.chars, activeIndex, symbol, newId),
    }));
    setSelectedIndex(activeIndex + 1);
  };

  const handleRemoveChar = () => {
    if (activeIndex === null || state.chars.length <= 1) return;
    const nextLength = state.chars.length - 1;
    setState((prev) => ({
      ...prev,
      chars: removeCharAt(prev.chars, activeIndex),
    }));
    setSelectedIndex(Math.min(activeIndex, nextLength - 1));
  };

  return (
    <div className="min-h-dvh bg-[var(--lab-bg)] text-[var(--lab-ink)] flex flex-col">
      <main className="w-full max-w-lg mx-auto flex-1 px-4 pt-5 pb-8 flex flex-col gap-4">
        {/* Header */}
        <header className="text-center space-y-1">
          <p className="text-[11px] font-semibold tracking-[0.18em] uppercase text-[var(--lab-muted)]">
            Bouba / Kiki Sound Lab
          </p>
          <h1 className="text-2xl sm:text-[1.7rem] font-bold tracking-tight text-[var(--lab-ink)]">
            新しいオノマトペ『{currentWord}』
          </h1>
        </header>

        {/* Visual Preview Stage */}
        <section
          aria-label="図形プレビュー"
          className="relative rounded-3xl border border-[var(--lab-border)] bg-[var(--lab-surface)] shadow-sm overflow-hidden"
        >
          <div className="flex items-center justify-between gap-2 px-4 pt-3 pb-1">
            <div className="flex flex-wrap gap-1.5">
              {traits.map((tag) => (
                <span
                  key={tag}
                  className="inline-flex items-center rounded-full bg-[var(--lab-chip)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--lab-muted)]"
                >
                  {tag}
                </span>
              ))}
            </div>
            <button
              type="button"
              onClick={handleToggleLoop}
              aria-pressed={state.isLooping}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold transition-colors border ${
                state.isLooping
                  ? "bg-[var(--lab-ink)] text-[var(--lab-surface)] border-[var(--lab-ink)]"
                  : "bg-transparent text-[var(--lab-muted)] border-[var(--lab-border)] hover:text-[var(--lab-ink)]"
              }`}
            >
              {state.isLooping
                ? "揺れループ ON"
                : state.continuity >= 0.62
                  ? "揺れループ OFF"
                  : "単発"}
            </button>
          </div>

          <button
            type="button"
            onClick={handlePlaySound}
            aria-label={`「${currentWord}」の音を再生`}
            className="lab-grid-bg block w-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--lab-ink)] cursor-pointer active:scale-[0.99] transition-transform"
          >
            <svg
              viewBox="0 0 320 240"
              className="w-full h-52 sm:h-56 mx-auto"
              role="img"
              aria-label={`オノマトペ「${currentWord}」を表す有機的な閉曲線`}
            >
              <defs>
                <linearGradient
                  id="onomatopoeia-shape-grad"
                  x1="15%"
                  y1="10%"
                  x2="85%"
                  y2="90%"
                >
                  <stop offset="0%" stopColor={shape.fillStart} />
                  <stop offset="100%" stopColor={shape.fillEnd} />
                </linearGradient>
                <filter
                  id="onomatopoeia-shape-shadow"
                  x="-20%"
                  y="-20%"
                  width="140%"
                  height="140%"
                >
                  <feDropShadow
                    dx="0"
                    dy="8"
                    stdDeviation="8"
                    floodColor="#1c1917"
                    floodOpacity="0.14"
                  />
                </filter>
              </defs>
              <path
                d={shape.pathD}
                fill="url(#onomatopoeia-shape-grad)"
                stroke={shape.strokeColor}
                strokeWidth={shape.strokeWidth}
                strokeLinejoin="round"
                strokeLinecap="round"
                filter="url(#onomatopoeia-shape-shadow)"
              />
            </svg>
          </button>

          {/* Primary Action Row */}
          <div className="grid grid-cols-3 gap-2 p-3 border-t border-[var(--lab-border)] bg-[var(--lab-surface)]">
            <button
              type="button"
              onClick={handlePlaySound}
              className="h-11 rounded-2xl bg-[var(--lab-ink)] text-[var(--lab-surface)] text-sm font-semibold hover:opacity-90 active:scale-[0.98] transition cursor-pointer"
            >
              ▶ 音を聴く
            </button>
            <button
              type="button"
              onClick={handleRegenerate}
              className="h-11 rounded-2xl border border-[var(--lab-border)] bg-[var(--lab-chip)] text-[var(--lab-ink)] text-xs sm:text-sm font-semibold hover:bg-[var(--lab-chip-hover)] active:scale-[0.98] transition cursor-pointer"
            >
              ↻ 別の案をこねる
            </button>
            <button
              type="button"
              onClick={handleExportPng}
              className="h-11 rounded-2xl border border-[var(--lab-border)] bg-[var(--lab-surface)] text-[var(--lab-ink)] text-xs sm:text-sm font-semibold hover:bg-[var(--lab-chip)] active:scale-[0.98] transition cursor-pointer"
            >
              {savedNotice ? "✓ 保存完了" : "↓ PNG保存"}
            </button>
          </div>
        </section>

        {/* Character Display + Kneading ("こね") Controls */}
        <section
          aria-label="文字のこね操作と候補"
          className="rounded-3xl border border-[var(--lab-border)] bg-[var(--lab-surface)] p-4 shadow-sm space-y-3"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[var(--lab-muted)]">
              文字をタップして「こね」る
            </h2>
            <span className="text-[11px] font-mono text-[var(--lab-muted)]">
              {state.chars.length}/{MAX_CHAR_LENGTH}文字
            </span>
          </div>

          <div
            className="flex flex-wrap items-center justify-center gap-2 py-1"
            role="group"
            aria-label="オノマトペの文字配列"
          >
            {state.chars.map((token, index) => {
              const isSelected = activeIndex === index;
              return (
                <button
                  key={token.id}
                  type="button"
                  onClick={() =>
                    setSelectedIndex(isSelected ? null : index)
                  }
                  aria-pressed={isSelected}
                  className={`min-w-12 h-13 px-2 rounded-2xl text-2xl font-bold transition-all cursor-pointer border-2 ${
                    isSelected
                      ? "bg-[var(--lab-ink)] text-[var(--lab-surface)] border-[var(--lab-ink)] -translate-y-0.5 shadow-sm"
                      : "bg-[var(--lab-chip)] text-[var(--lab-ink)] border-transparent hover:border-[var(--lab-border)]"
                  }`}
                >
                  {token.text}
                </button>
              );
            })}
          </div>

          {/* Inline Knead Menu when a char is selected */}
          {activeChar && (
            <div className="rounded-2xl bg-[var(--lab-chip)] p-2.5 space-y-2 border border-[var(--lab-border)]">
              <div className="flex items-center justify-between px-1">
                <span className="text-xs font-semibold text-[var(--lab-ink)]">
                  「{activeChar.text}」をこねる
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedIndex(null)}
                  className="text-[11px] text-[var(--lab-muted)] hover:text-[var(--lab-ink)] cursor-pointer"
                >
                  閉じる
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={handleCycleVoicing}
                  disabled={!nextVoicing}
                  className="h-9 rounded-xl bg-[var(--lab-surface)] border border-[var(--lab-border)] text-xs font-semibold text-[var(--lab-ink)] disabled:opacity-40 hover:bg-[var(--lab-chip-hover)] cursor-pointer disabled:cursor-not-allowed"
                >
                  {nextVoicing ? `濁・半濁 → ${nextVoicing}` : "濁音なし"}
                </button>
                <button
                  type="button"
                  onClick={handleCycleSize}
                  disabled={!nextSize}
                  className="h-9 rounded-xl bg-[var(--lab-surface)] border border-[var(--lab-border)] text-xs font-semibold text-[var(--lab-ink)] disabled:opacity-40 hover:bg-[var(--lab-chip-hover)] cursor-pointer disabled:cursor-not-allowed"
                >
                  {nextSize ? `大 / 小 → ${nextSize}` : "大小なし"}
                </button>
                <button
                  type="button"
                  onClick={handleRemoveChar}
                  disabled={state.chars.length <= 1}
                  className="h-9 rounded-xl bg-[var(--lab-surface)] border border-[var(--lab-border)] text-xs font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-40 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer disabled:cursor-not-allowed col-span-2 sm:col-span-1"
                >
                  削除
                </button>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {(["っ", "ー", "ん"] as const).map((sym) => (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => handleInsertAfter(sym)}
                    disabled={state.chars.length >= MAX_CHAR_LENGTH}
                    className="h-9 rounded-xl bg-[var(--lab-surface)] border border-[var(--lab-border)] text-xs font-semibold text-[var(--lab-ink)] disabled:opacity-40 hover:bg-[var(--lab-chip-hover)] cursor-pointer disabled:cursor-not-allowed"
                  >
                    直後に「{sym}」
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Candidate chips synced with current sound-symbolism sliders */}
          <div className="pt-1 border-t border-[var(--lab-border)] space-y-2">
            <div className="space-y-0.5">
              <p className="text-[11px] font-semibold text-[var(--lab-muted)]">
                現在のパラメータからの候補
              </p>
              <p className="text-[11px] text-[var(--lab-muted)]/80">
                生成されたイメージに合う候補を選んでね。
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {candidates.map((word) => {
                const isActive = word === currentWord;
                return (
                  <button
                    key={word}
                    type="button"
                    onClick={() => handleSelectCandidate(word)}
                    className={`px-3 py-1.5 rounded-full text-sm font-medium transition cursor-pointer border ${
                      isActive
                        ? "bg-[var(--lab-ink)] text-[var(--lab-surface)] border-[var(--lab-ink)]"
                        : "bg-[var(--lab-chip)] text-[var(--lab-ink)] border-transparent hover:border-[var(--lab-border)]"
                    }`}
                  >
                    {word}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* Sound Symbolism Sliders */}
        <section
          aria-label="音象徴パラメータ"
          className="rounded-3xl border border-[var(--lab-border)] bg-[var(--lab-surface)] p-4 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[var(--lab-muted)]">
              音象徴パラメータ
            </h2>
            <div className="flex flex-wrap gap-1">
              {LAB_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => handleApplyPreset(preset)}
                  className="rounded-full px-2 py-0.5 text-[11px] font-medium bg-[var(--lab-chip)] text-[var(--lab-muted)] hover:text-[var(--lab-ink)] hover:bg-[var(--lab-chip-hover)] transition cursor-pointer"
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3.5">
            {AXES.map((axis) => {
              const value = state[axis.key];
              const pct = Math.round(value * 100);
              return (
                <div key={axis.key} className="space-y-1">
                  <div className="flex items-baseline justify-between text-xs">
                    <label
                      htmlFor={`axis-${axis.key}`}
                      className="font-semibold text-[var(--lab-ink)]"
                    >
                      {axis.label}
                    </label>
                    <span className="font-mono text-[11px] text-[var(--lab-muted)]">
                      {pct}%
                    </span>
                  </div>
                  <input
                    id={`axis-${axis.key}`}
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={value}
                    onChange={(e) =>
                      handleAxisChange(axis.key, Number(e.target.value))
                    }
                    className="lab-slider w-full"
                  />
                  <div className="flex justify-between text-[11px] text-[var(--lab-muted)]">
                    <span>{axis.leftLabel}</span>
                    <span>{axis.rightLabel}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="py-4 px-4 text-center text-xs text-[var(--lab-muted)]">
        Based on sound symbolism (Bouba/Kiki effect)
      </footer>
    </div>
  );
}
