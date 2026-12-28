import {
  buildShapeVisual,
  describeSoundTraits,
  tokensToString,
  type CharToken,
  type LabState,
} from "@/lib/onomatopoeia";

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ??
    (window as Window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioContext) {
    sharedAudioContext = new AudioCtx();
  }
  return sharedAudioContext;
}

const VOICED_SET = new Set([
  "が", "ぎ", "ぐ", "げ", "ご",
  "ざ", "じ", "ず", "ぜ", "ぞ",
  "だ", "ぢ", "づ", "で", "ど",
  "ば", "び", "ぶ", "べ", "ぼ",
  "ゔ",
]);

const HANDAKUON_SET = new Set(["ぱ", "ぴ", "ぷ", "ぺ", "ぽ"]);
const SMALL_GLIDE_SET = new Set(["ゃ", "ゅ", "ょ", "ゎ"]);
const SMALL_VOWEL_SET = new Set(["ぁ", "ぃ", "ぅ", "ぇ", "ぉ"]);

function vowelPitchMultiplier(char: string): number {
  if ("あかさたなはまやらわがざだばぱぁゃゎ".includes(char)) return 1.0;
  if ("いきしちにひみりぎじぢびぴぃ".includes(char)) return 1.24;
  if ("うくすつぬふむゆるぐずづぶぷぅゅゔ".includes(char)) return 0.92;
  if ("えけせてねへめれげぜでべぺぇ".includes(char)) return 1.12;
  if ("おこそとのほもよろをごぞどぼぽぉょ".includes(char)) return 0.85;
  return 0.96;
}

interface PauseEvent {
  kind: "pause";
}

interface NoteEvent {
  kind: "note";
  baseChar: string;
  glideVowelChar: string | null;
  prolongCount: number;
  softExtendCount: number;
  isNasal: boolean;
  isVoiced: boolean;
  isPop: boolean;
  isStandaloneProlong: boolean;
  clippedBySokuon: boolean;
}

type SoundEvent = PauseEvent | NoteEvent;

/**
 * Groups raw character tokens into playable mora events so prolongation marks ("ー"),
 * palatal glides ("ゃ/ゅ/ょ/ゎ"), and trailing small vowels ("ぁ/ぃ/ぅ/ぇ/ぉ")
 * extend/inflect the preceding mora instead of re-triggering a new consonant attack.
 * Nasal coda ("ん") is kept as its own distinct mora event.
 */
function groupCharsToEvents(chars: CharToken[]): SoundEvent[] {
  const events: SoundEvent[] = [];

  for (const token of chars) {
    const ch = token.text;

    if (ch === "っ") {
      const prev = events[events.length - 1];
      if (prev && prev.kind === "note") {
        prev.clippedBySokuon = true;
      }
      events.push({ kind: "pause" });
      continue;
    }

    if (ch === "ー") {
      const prev = events[events.length - 1];
      if (prev && prev.kind === "note") {
        prev.prolongCount += 1;
      } else {
        events.push({
          kind: "note",
          baseChar: ch,
          glideVowelChar: null,
          prolongCount: 1,
          softExtendCount: 0,
          isNasal: false,
          isVoiced: false,
          isPop: false,
          isStandaloneProlong: true,
          clippedBySokuon: false,
        });
      }
      continue;
    }

    if (SMALL_GLIDE_SET.has(ch)) {
      const prev = events[events.length - 1];
      if (prev && prev.kind === "note" && !prev.isNasal) {
        prev.glideVowelChar = ch;
        continue;
      }
    }

    if (SMALL_VOWEL_SET.has(ch)) {
      const prev = events[events.length - 1];
      if (prev && prev.kind === "note" && !prev.isNasal) {
        prev.softExtendCount += 1;
        prev.glideVowelChar = ch;
        continue;
      }
    }

    const isNasal = ch === "ん";
    events.push({
      kind: "note",
      baseChar: ch,
      glideVowelChar: null,
      prolongCount: 0,
      softExtendCount: 0,
      isNasal,
      isVoiced: VOICED_SET.has(ch),
      isPop: HANDAKUON_SET.has(ch),
      isStandaloneProlong: false,
      clippedBySokuon: false,
    });
  }

  return events;
}

/**
 * Synthesizes an expressive procedural sound matching the 5 sound-symbolism axes
 * and the grouped mora events of the current character array.
 * Must be called from a user gesture handler so AudioContext can initialize/resume cleanly.
 */
export async function playOnomatopoeiaSound(state: LabState): Promise<number> {
  const ctx = getAudioContext();
  if (!ctx) return 0;

  if (ctx.state === "suspended") {
    await ctx.resume();
  }

  const { roundness, mass, taper, motionSpeed, continuity, chars } = state;
  const now = ctx.currentTime + 0.02;

  // Base frequency: heavy mass -> deep pitch (~140Hz), light mass -> bright pitch (~460Hz)
  const baseFreq = 460 - mass * 320;
  // Base mora duration: fast -> ~85ms, slow -> ~230ms
  const baseStep = 0.23 - motionSpeed * 0.145;

  // Restored initial Loop 1 base volume (master gain 0.32)
  const targetMasterGain = 0.32;
  const master = ctx.createGain();
  master.gain.setValueAtTime(0.0001, now);
  master.gain.linearRampToValueAtTime(targetMasterGain, now + 0.015);

  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  // Bouba -> warm dark lowpass, Kiki -> bright resonant edge
  const startCutoff = 650 + (1 - roundness) * 3200 + (1 - mass) * 900;
  filter.frequency.setValueAtTime(startCutoff, now);
  filter.Q.setValueAtTime(1.2 + (1 - roundness) * 6.5, now);

  filter.connect(master);
  master.connect(ctx.destination);

  // Continuity adds a gentle fluid filter undulation across the phrase
  let flowLfo: OscillatorNode | null = null;
  if (continuity > 0.18) {
    flowLfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    flowLfo.type = "sine";
    flowLfo.frequency.setValueAtTime(4.2 + motionSpeed * 6.5, now);
    lfoGain.gain.setValueAtTime(
      Math.min(720, startCutoff * 0.26) * continuity,
      now
    );
    flowLfo.connect(lfoGain);
    lfoGain.connect(filter.frequency);
    flowLfo.start(now);
  }

  const events = groupCharsToEvents(chars);
  const noteCount = Math.max(
    1,
    events.filter((ev) => ev.kind === "note").length
  );

  let cursor = now;
  let noteIndex = 0;

  for (const event of events) {
    if (event.kind === "pause") {
      cursor += baseStep * (0.48 + (1 - motionSpeed) * 0.14);
      continue;
    }

    const progress = noteCount > 1 ? noteIndex / (noteCount - 1) : 0;
    noteIndex += 1;

    const sustainUnits =
      (event.isNasal ? 1.05 : 1.0) +
      event.prolongCount * (1.05 + (1 - motionSpeed) * 0.32) +
      event.softExtendCount * 0.72;
    const holdDur = baseStep * sustainUnits;

    // Taper smoothly scales amplitude & pitch trajectory toward the end
    const taperAmp = 1 - taper * progress * 0.45;
    const taperPitch = 1 + taper * progress * (roundness > 0.5 ? -0.16 : 0.2);

    const osc = ctx.createOscillator();
    const subOsc = ctx.createOscillator();
    const noteGain = ctx.createGain();
    const subGain = ctx.createGain();

    // Waveform choice driven by Bouba/Kiki + consonant voicing; nasal "ん" stays warm
    if (event.isNasal) {
      osc.type = "sine";
    } else if (roundness >= 0.65) {
      osc.type = event.isVoiced ? "triangle" : "sine";
    } else if (roundness <= 0.35) {
      osc.type = event.isPop ? "square" : "sawtooth";
    } else {
      osc.type = event.isVoiced ? "sawtooth" : "triangle";
    }
    subOsc.type = "sine";

    const voicingScale = event.isNasal
      ? 0.86
      : event.isVoiced
        ? 0.84
        : event.isPop
          ? 1.16
          : 1.0;

    const charFreq =
      baseFreq *
      vowelPitchMultiplier(event.baseChar) *
      voicingScale *
      taperPitch;

    const targetVowelFreq = event.glideVowelChar
      ? baseFreq *
        vowelPitchMultiplier(event.glideVowelChar) *
        voicingScale *
        taperPitch
      : charFreq;

    // Continuity smooths the attack slightly for a flowing legato texture
    const attackBase =
      0.008 + roundness * 0.024 + continuity * 0.018;
    const attack = event.isStandaloneProlong
      ? Math.max(0.04, attackBase * 1.6)
      : event.isNasal
        ? Math.max(0.022, attackBase * 1.2)
        : event.isPop
          ? Math.max(0.005, attackBase * 0.38)
          : attackBase;

    const release = event.clippedBySokuon
      ? Math.min(0.035, baseStep * 0.22)
      : baseStep * (0.28 + (1 - motionSpeed) * 0.3 + continuity * 0.22);

    const onsetFactor = event.isNasal || event.isStandaloneProlong
      ? 1.0
      : event.isPop
        ? 1.32
        : event.isVoiced
          ? 0.9
          : 1.04;

    osc.frequency.setValueAtTime(Math.max(55, charFreq * onsetFactor), cursor);
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(55, charFreq),
      cursor + Math.min(0.045, holdDur * 0.35)
    );

    if (event.glideVowelChar) {
      const glideEnd =
        event.softExtendCount > 0
          ? cursor + holdDur * 0.85
          : cursor + Math.min(0.075, holdDur * 0.55);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(55, targetVowelFreq),
        glideEnd
      );
    }

    if (taper > 0.35 || event.prolongCount > 0) {
      const tailRatio = 1 - taper * 0.22 - (event.prolongCount > 0 ? 0.04 : 0);
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(50, targetVowelFreq * tailRatio),
        cursor + holdDur + release * 0.6
      );
    }

    subOsc.frequency.setValueAtTime(Math.max(40, charFreq * 0.5), cursor);
    if (event.glideVowelChar) {
      subOsc.frequency.exponentialRampToValueAtTime(
        Math.max(40, targetVowelFreq * 0.5),
        cursor + holdDur * 0.85
      );
    }
    subGain.gain.setValueAtTime(
      event.isNasal ? 0.25 + mass * 0.35 : 0.15 + mass * 0.45,
      cursor
    );

    // Clear sustain body without re-attack across prolonged morae ("ー")
    const peakGain = Math.max(
      0.08,
      (event.isNasal ? 0.62 : 0.72) * taperAmp
    );
    const sustainEndGain = Math.max(
      0.08,
      peakGain * (event.prolongCount > 0 ? 0.82 - taper * 0.24 : 0.72)
    );

    noteGain.gain.setValueAtTime(0.0001, cursor);
    noteGain.gain.linearRampToValueAtTime(peakGain, cursor + attack);
    if (holdDur > attack + 0.015) {
      noteGain.gain.linearRampToValueAtTime(sustainEndGain, cursor + holdDur);
    }
    noteGain.gain.exponentialRampToValueAtTime(
      0.0001,
      cursor + holdDur + release
    );

    osc.connect(noteGain);
    subOsc.connect(subGain);
    subGain.connect(noteGain);
    noteGain.connect(filter);

    osc.start(cursor);
    subOsc.start(cursor);
    osc.stop(cursor + holdDur + release + 0.02);
    subOsc.stop(cursor + holdDur + release + 0.02);

    // Advance cursor cleanly: crisp separation for low continuity, fluid legato for high continuity
    const stepAdvanceRatio = event.clippedBySokuon
      ? 0.94
      : 0.96 - continuity * 0.14;
    cursor += holdDur * stepAdvanceRatio;
  }

  const totalDuration = Math.max(0.28, cursor - now + 0.24);

  if (flowLfo) {
    flowLfo.stop(now + totalDuration + 0.04);
  }

  // Taper closes the filter slightly near the end for a trailing breathy release
  filter.frequency.exponentialRampToValueAtTime(
    Math.max(240, startCutoff * (1 - taper * 0.62)),
    now + totalDuration
  );

  master.gain.setValueAtTime(
    targetMasterGain,
    now + Math.max(0.04, totalDuration - 0.07)
  );
  master.gain.exponentialRampToValueAtTime(0.0001, now + totalDuration + 0.02);

  return Math.round(totalDuration * 1000);
}

/**
 * Renders the current SVG closed curve + dynamic heading + metadata into a crisp PNG card
 * and triggers a browser file download.
 */
export function exportCardAsPng(state: LabState): void {
  if (typeof document === "undefined") return;

  const width = 1080;
  const height = 1080;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const word = tokensToString(state.chars) || "ぐにっぺ";
  const visual = buildShapeVisual(state, state.seed, 0, 0);
  const traits = describeSoundTraits(state);

  // Warm paper card background
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, "#fdfbf7");
  bg.addColorStop(1, "#f3efe6");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle inner card border
  ctx.strokeStyle = "#e4ddd0";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(42, 42, width - 84, height - 84, 44);
  ctx.stroke();

  // Top eyebrow
  ctx.fillStyle = "#78716c";
  ctx.font =
    '600 26px "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';
  ctx.textAlign = "center";
  ctx.fillText("新しいオノマトペ「ぐにっぺ」", width / 2, 126);

  // Dynamic heading matching SPEC.md
  ctx.fillStyle = "#1c1917";
  ctx.font =
    '700 58px "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';
  ctx.fillText(`新しいオノマトペ『${word}』`, width / 2, 206);

  // Center SVG shape rendered cleanly via Path2D (viewBox 320x240 scaled 2.3x)
  ctx.save();
  const scale = 2.35;
  const offsetX = width / 2 - 160 * scale;
  const offsetY = 525 - 120 * scale;
  ctx.translate(offsetX, offsetY);
  ctx.scale(scale, scale);

  const shapePath = new Path2D(visual.pathD);
  const shapeGrad = ctx.createLinearGradient(60, 40, 260, 210);
  shapeGrad.addColorStop(0, visual.fillStart);
  shapeGrad.addColorStop(1, visual.fillEnd);

  ctx.shadowColor = "rgba(28, 25, 23, 0.14)";
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 12;
  ctx.fillStyle = shapeGrad;
  ctx.fill(shapePath);

  ctx.shadowColor = "transparent";
  ctx.strokeStyle = visual.strokeColor;
  ctx.lineWidth = visual.strokeWidth;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke(shapePath);
  ctx.restore();

  // Traits summary
  ctx.fillStyle = "#44403c";
  ctx.font =
    '600 28px "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';
  ctx.fillText(traits.join("  ・  "), width / 2, 868);

  // Compact parameter readout
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  ctx.fillStyle = "#78716c";
  ctx.font =
    '500 21px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.fillText(
    `round ${pct(state.roundness)} | mass ${pct(state.mass)} | taper ${pct(state.taper)} | speed ${pct(state.motionSpeed)} | cont ${pct(state.continuity)}`,
    width / 2,
    924
  );

  // Footer matching SPEC.md
  ctx.fillStyle = "#a8a29e";
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    "Based on sound symbolism (Bouba/Kiki effect)",
    width / 2,
    992
  );

  const dataUrl = canvas.toDataURL("image/png");
  const link = document.createElement("a");
  const safeName = word.replace(/[\\/:*?"<>|]/g, "") || "onomatopoeia";
  link.download = `onomatopoeia-${safeName}.png`;
  link.href = dataUrl;
  link.click();
}
