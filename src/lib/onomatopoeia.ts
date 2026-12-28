export interface CharToken {
  id: string;
  text: string;
}

export interface LabState {
  roundness: number; // 0.0 (尖り/キキ) - 1.0 (丸み/ブーバ)
  mass: number; // 0.0 (軽・細・高音) - 1.0 (重・太・低音)
  taper: number; // 0.0 (均等) - 1.0 (先細り・抜け感)
  motionSpeed: number; // 0.0 (遅い・粘る) - 1.0 (速い・一瞬)
  continuity: number; // 0.0 (単発) - 1.0 (反復・連続)
  isLooping: boolean;
  chars: CharToken[];
  seed: number;
}

export type LabAxisParams = Pick<
  LabState,
  "roundness" | "mass" | "taper" | "motionSpeed" | "continuity"
>;

export interface PresetItem {
  label: string;
  word: string;
  params: LabAxisParams;
  seed: number;
}

export const MAX_CHAR_LENGTH = 10;

export function stringToTokens(word: string, prefix = "tok"): CharToken[] {
  return Array.from(word).map((text, index) => ({
    id: `${prefix}-${index}-${text}`,
    text,
  }));
}

export function tokensToString(chars: CharToken[]): string {
  return chars.map((c) => c.text).join("");
}

export const INITIAL_LAB_STATE: LabState = {
  roundness: 0.72,
  mass: 0.56,
  taper: 0.42,
  motionSpeed: 0.62,
  continuity: 0.22,
  isLooping: false,
  chars: stringToTokens("ぐにっぺ", "init"),
  seed: 1,
};

export const LAB_PRESETS: PresetItem[] = [
  {
    label: "ぐにっぺ",
    word: "ぐにっぺ",
    params: {
      roundness: 0.72,
      mass: 0.56,
      taper: 0.42,
      motionSpeed: 0.62,
      continuity: 0.22,
    },
    seed: 1,
  },
  {
    label: "るぅっと",
    word: "るぅっと",
    params: {
      roundness: 0.68,
      mass: 0.28,
      taper: 0.88,
      motionSpeed: 0.45,
      continuity: 0.34,
    },
    seed: 7,
  },
  {
    label: "きぱっ",
    word: "きぱっ",
    params: {
      roundness: 0.14,
      mass: 0.22,
      taper: 0.52,
      motionSpeed: 0.9,
      continuity: 0.08,
    },
    seed: 19,
  },
  {
    label: "ごぼぉん",
    word: "ごぼぉん",
    params: {
      roundness: 0.86,
      mass: 0.9,
      taper: 0.35,
      motionSpeed: 0.16,
      continuity: 0.58,
    },
    seed: 31,
  },
];

// Deterministic PRNG (Mulberry32) to keep SSR/hydration pure and seeds reproducible.
function mulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(value: number): number {
  if (Number.isNaN(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function pick<T>(rng: () => number, list: readonly T[]): T {
  const index = Math.floor(rng() * list.length);
  return list[Math.min(index, list.length - 1)];
}

// Phoneme pools grouped by Bouba/Kiki (roundness) x Mass (light/heavy)
const ONSET_POOLS = {
  boubaLight: ["む", "も", "ま", "ふ", "ほ", "る", "ろ", "ぬ", "の", "ぽ", "ぷ", "み"],
  boubaHeavy: ["ぐ", "ご", "ぶ", "ぼ", "ど", "む", "も", "ぬ", "ば", "ぼ", "ご", "ぐ"],
  midLight: ["に", "ね", "ら", "り", "ぱ", "ぺ", "ぴ", "ふ", "す", "し", "と", "こ"],
  midHeavy: ["ぐ", "だ", "ば", "じ", "ず", "ど", "び", "べ", "げ", "ご", "ざ", "ぶ"],
  kikiLight: ["き", "け", "ち", "て", "ぴ", "ぺ", "し", "せ", "つ", "か", "た", "さ"],
  kikiHeavy: ["ぎ", "げ", "ざ", "ぜ", "び", "べ", "じ", "ぞ", "が", "だ", "ぎ", "ぜ"],
} as const;

const NUCLEUS_POOLS = {
  boubaLight: ["に", "ぬ", "る", "ふ", "わ", "ぽ", "ぷ", "も", "ろ", "ゆ"],
  boubaHeavy: ["ぼ", "ぐ", "ぬ", "ご", "ぶ", "も", "ど", "の", "ば", "ろ"],
  kikiLight: ["き", "ぴ", "ち", "り", "ぱ", "て", "し", "け", "つ", "ぺ"],
  kikiHeavy: ["ぎ", "び", "ざ", "じ", "げ", "べ", "だ", "ぜ", "が", "ず"],
} as const;

const CODA_POOLS = {
  boubaLight: ["ぺ", "ぽ", "ぷ", "ろ", "る", "も", "わ", "と", "ん"],
  boubaHeavy: ["ぼ", "ご", "ど", "ぶ", "ぐ", "も", "ん", "ろ", "ば"],
  kikiLight: ["っ", "ぴ", "ぺ", "ぱ", "き", "ち", "と", "つ", "り"],
  kikiHeavy: ["っ", "ぎ", "び", "げ", "べ", "ざ", "だ", "ぞ", "ぐ"],
} as const;

// 2-mora base stems for repetitive / fluid (ABAB) onomatopoeia when continuity is high
const FLUID_STEM_POOLS = {
  boubaLight: [
    "ふら", "ゆら", "ふわ", "もこ", "ぽよ", "ぷに", "むに", "ころ", "ほわ", "ぬる", "るる", "まろ",
  ],
  boubaHeavy: [
    "ごぼ", "ぐぬ", "どろ", "ぼよ", "ぶく", "もご", "ぬめ", "ごろ", "ぶよ", "ぐに", "どぼ", "むく",
  ],
  midLight: [
    "さら", "ぴちゃ", "ひら", "しゅわ", "とろ", "そよ", "ぱら", "ふり", "ゆり", "くる", "ちゃぷ", "ぽた",
  ],
  midHeavy: [
    "ざら", "じわ", "ぐら", "ばしゃ", "ずず", "だぶ", "びちゃ", "ごそ", "じゃぶ", "ぼそ", "どた", "ずる",
  ],
  kikiLight: [
    "きら", "ちか", "ぴち", "しゃら", "ぱち", "ちり", "さく", "てか", "ぴり", "しゅる", "かり", "きし",
  ],
  kikiHeavy: [
    "ぎら", "ざく", "びり", "じり", "げし", "ばり", "ぎし", "ざり", "ぜい", "がさ", "じょり", "ばち",
  ],
} as const;

const TAPER_GLIDES = ["ぅ", "ぉ", "ぁ", "ぃ"] as const;
const TAPER_ENDINGS = ["と", "す", "ん", "っ", "る", "ふ"] as const;
const FLUID_TAPER_ENDINGS = ["り", "ら", "る", "ー", "ん"] as const;

function quantize(v: number, steps = 10): number {
  return Math.round(clamp01(v) * steps);
}

export function generateOnomatopoeiaWord(
  params: LabAxisParams,
  seed: number,
  variantIndex = 0
): string {
  const roundness = clamp01(params.roundness);
  const mass = clamp01(params.mass);
  const taper = clamp01(params.taper);
  const motionSpeed = clamp01(params.motionSpeed);
  const continuity = clamp01(params.continuity);

  const hashSeed =
    ((seed * 73856093) ^
      (variantIndex * 19349663) ^
      (quantize(roundness, 20) * 83492791) ^
      (quantize(mass, 20) * 2654435761) ^
      (quantize(taper, 20) * 1597334677) ^
      (quantize(motionSpeed, 20) * 3266489917) ^
      (quantize(continuity, 20) * 668265263)) >>>
    0;

  const rng = mulberry32(hashSeed || 1);

  const isHeavy = mass > 0.52 || (mass > 0.35 && rng() < mass);
  const isBouba = roundness > 0.58;
  const isKiki = roundness < 0.42;

  // High continuity -> repetitive (ABAB) or flowing fluid onomatopoeia (e.g. さらさら / ぴちゃぴちゃ / ふらふら)
  const useRepetitive =
    continuity >= 0.62 || (continuity >= 0.44 && rng() < (continuity - 0.35) * 1.4);

  if (useRepetitive) {
    const fluidPool = isBouba
      ? isHeavy
        ? FLUID_STEM_POOLS.boubaHeavy
        : FLUID_STEM_POOLS.boubaLight
      : isKiki
        ? isHeavy
          ? FLUID_STEM_POOLS.kikiHeavy
          : FLUID_STEM_POOLS.kikiLight
        : isHeavy
          ? FLUID_STEM_POOLS.midHeavy
          : FLUID_STEM_POOLS.midLight;

    const stem = pick(rng, fluidPool);

    // Very high continuity favors pure reduplication (ABAB),
    // while strong taper or slow motion can add a trailing flow or gentle bridge.
    if (continuity >= 0.72 || rng() < 0.72) {
      if (motionSpeed < 0.25 && stem.length <= 2 && rng() < 0.35) {
        return `${stem}ー${stem}`;
      }
      return `${stem}${stem}`;
    }

    // Medium-high continuity: flowing glide (e.g. さらり / ふわぁ / ころりん)
    const suffix =
      taper > 0.55
        ? pick(rng, FLUID_TAPER_ENDINGS)
        : motionSpeed > 0.68
          ? "っ"
          : "ん";
    const combined = `${stem}${suffix}`;
    return combined.slice(0, 6);
  }

  const onsetPool = isBouba
    ? isHeavy
      ? ONSET_POOLS.boubaHeavy
      : ONSET_POOLS.boubaLight
    : isKiki
      ? isHeavy
        ? ONSET_POOLS.kikiHeavy
        : ONSET_POOLS.kikiLight
      : isHeavy
        ? ONSET_POOLS.midHeavy
        : ONSET_POOLS.midLight;

  const nucleusPool =
    roundness >= 0.5
      ? isHeavy
        ? NUCLEUS_POOLS.boubaHeavy
        : NUCLEUS_POOLS.boubaLight
      : isHeavy
        ? NUCLEUS_POOLS.kikiHeavy
        : NUCLEUS_POOLS.kikiLight;

  const codaPool =
    roundness >= 0.5
      ? isHeavy
        ? CODA_POOLS.boubaHeavy
        : CODA_POOLS.boubaLight
      : isHeavy
        ? CODA_POOLS.kikiHeavy
        : CODA_POOLS.kikiLight;

  const chars: string[] = [];
  const first = pick(rng, onsetPool);
  chars.push(first);

  // Tapered glide (e.g. るぅっと / ふぅん) when taper is prominent
  const useTaperGlide = taper > 0.62 && rng() < 0.45 + taper * 0.4;

  if (useTaperGlide) {
    const glide =
      roundness > 0.5
        ? rng() < 0.65
          ? "ぅ"
          : "ぉ"
        : pick(rng, TAPER_GLIDES);
    chars.push(glide);
    if (motionSpeed > 0.42 && continuity < 0.45) {
      chars.push("っ");
    } else if (rng() < 0.55) {
      chars.push("ー");
    }
    chars.push(pick(rng, TAPER_ENDINGS));
  } else {
    // Standard 2-to-4 mora synthesis shaped by speed, taper & continuity
    const second = pick(rng, nucleusPool);
    if (second !== first || rng() < 0.25) {
      chars.push(second);
    } else {
      chars.push(pick(rng, codaPool));
    }

    if (motionSpeed > 0.65) {
      // Fast / snappy: sokuon + crisp burst
      chars.push("っ");
      if (rng() < 0.72) {
        const tail = pick(rng, codaPool);
        if (tail !== "っ") {
          chars.push(tail);
        }
      }
    } else if (motionSpeed < 0.35 || continuity > 0.36) {
      // Slow / sticky or semi-continuous: prolonged or lingering ending
      if (taper > 0.55) {
        chars.push(roundness > 0.5 ? "ぅ" : "ぃ");
      } else {
        chars.push("ー");
      }
      chars.push(rng() < 0.55 ? "ん" : pick(rng, codaPool));
    } else {
      // Balanced tempo
      if (rng() < 0.55) {
        chars.push("っ");
      } else if (taper > 0.55) {
        chars.push("ぅ");
      }
      const tail = pick(rng, codaPool);
      if (tail !== chars[chars.length - 1]) {
        chars.push(tail);
      }
    }
  }

  // Clean up duplicate adjacent sokuon/prolongation marks
  const cleaned: string[] = [];
  for (const ch of chars) {
    const prev = cleaned[cleaned.length - 1];
    if ((ch === "っ" || ch === "ー") && prev === ch) continue;
    cleaned.push(ch);
  }

  return cleaned.slice(0, 6).join("");
}

export function generateCandidateWords(
  params: LabAxisParams,
  seed: number,
  count = 4
): string[] {
  const results: string[] = [];
  let attempt = 0;
  while (results.length < count && attempt < count * 8) {
    const word = generateOnomatopoeiaWord(params, seed, attempt);
    if (word.length >= 2 && !results.includes(word)) {
      results.push(word);
    }
    attempt += 1;
  }
  return results;
}

// --- Character "こね" (Kneading) transformations ---

const VOICING_GROUPS: readonly (readonly string[])[] = [
  ["か", "が"],
  ["き", "ぎ"],
  ["く", "ぐ"],
  ["け", "げ"],
  ["こ", "ご"],
  ["さ", "ざ"],
  ["し", "じ"],
  ["す", "ず"],
  ["せ", "ぜ"],
  ["そ", "ぞ"],
  ["た", "だ"],
  ["ち", "ぢ"],
  ["つ", "づ"],
  ["て", "で"],
  ["と", "ど"],
  ["は", "ば", "ぱ"],
  ["ひ", "び", "ぴ"],
  ["ふ", "ぶ", "ぷ"],
  ["へ", "べ", "ぺ"],
  ["ほ", "ぼ", "ぽ"],
  ["う", "ゔ"],
];

const SIZE_PAIRS: readonly (readonly [string, string])[] = [
  ["あ", "ぁ"],
  ["い", "ぃ"],
  ["う", "ぅ"],
  ["え", "ぇ"],
  ["お", "ぉ"],
  ["つ", "っ"],
  ["や", "ゃ"],
  ["ゆ", "ゅ"],
  ["よ", "ょ"],
  ["わ", "ゎ"],
];

const VOICING_NEXT_MAP = new Map<string, string>();
for (const group of VOICING_GROUPS) {
  for (let i = 0; i < group.length; i += 1) {
    VOICING_NEXT_MAP.set(group[i], group[(i + 1) % group.length]);
  }
}

const SIZE_NEXT_MAP = new Map<string, string>();
for (const [large, small] of SIZE_PAIRS) {
  SIZE_NEXT_MAP.set(large, small);
  SIZE_NEXT_MAP.set(small, large);
}

export function getNextVoicingChar(char: string): string | null {
  return VOICING_NEXT_MAP.get(char) ?? null;
}

export function getNextSizeChar(char: string): string | null {
  return SIZE_NEXT_MAP.get(char) ?? null;
}

export function cycleCharVoicing(
  chars: CharToken[],
  index: number
): CharToken[] {
  const target = chars[index];
  if (!target) return chars;
  const next = getNextVoicingChar(target.text);
  if (!next) return chars;
  return chars.map((item, i) =>
    i === index ? { ...item, text: next } : item
  );
}

export function cycleCharSize(chars: CharToken[], index: number): CharToken[] {
  const target = chars[index];
  if (!target) return chars;
  const next = getNextSizeChar(target.text);
  if (!next) return chars;
  return chars.map((item, i) =>
    i === index ? { ...item, text: next } : item
  );
}

export function insertCharAfter(
  chars: CharToken[],
  index: number,
  text: string,
  uniqueId: string
): CharToken[] {
  if (chars.length >= MAX_CHAR_LENGTH) return chars;
  const next = [...chars];
  next.splice(index + 1, 0, { id: uniqueId, text });
  return next;
}

export function removeCharAt(chars: CharToken[], index: number): CharToken[] {
  if (chars.length <= 1) return chars;
  return chars.filter((_, i) => i !== index);
}

// --- SVG Closed-Curve Geometry & Visual Styling ---

export interface ShapeVisual {
  pathD: string;
  fillStart: string;
  fillEnd: string;
  strokeColor: string;
  strokeWidth: number;
  glowColor: string;
}

interface Point {
  x: number;
  y: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function hsl(h: number, s: number, l: number): string {
  const hue = ((h % 360) + 360) % 360;
  return `hsl(${Math.round(hue)} ${Math.round(s)}% ${Math.round(l)}%)`;
}

export function buildShapeVisual(
  params: LabAxisParams,
  seed: number,
  phase = 0,
  pulse = 0
): ShapeVisual {
  const roundness = clamp01(params.roundness);
  const mass = clamp01(params.mass);
  const taper = clamp01(params.taper);
  const motionSpeed = clamp01(params.motionSpeed);
  const continuity = clamp01(params.continuity);

  const cx = 160;
  const cy = 120;

  // Higher continuity adds rhythmic repeating lobes / wave crests along the contour
  const baseLobes = Math.round(lerp(9, 5, roundness));
  const lobeCount = baseLobes + Math.round(continuity * 4);
  const vertexCount = lobeCount * 2;

  // Scale influenced by mass + subtle pulse when playing sound
  const baseRadius = lerp(52, 78, mass) * (1 + pulse * 0.08);
  const spikeDepth = lerp(0.46, 0.14, roundness) * (1 - continuity * 0.18);

  // Subtle seed-based organic angle offset
  const rng = mulberry32((seed * 2654435761) >>> 0 || 13);
  const angleOffset = (rng() - 0.5) * 0.5;
  const jitterAngles: number[] = [];
  for (let i = 0; i < vertexCount; i += 1) {
    jitterAngles.push((rng() - 0.5) * 0.16);
  }

  const points: Point[] = [];
  for (let i = 0; i < vertexCount; i += 1) {
    const isPeak = i % 2 === 0;
    const baseAngle = (i / vertexCount) * Math.PI * 2 + angleOffset;
    const wobble =
      Math.sin(phase * (1.2 + motionSpeed * 2.2) + i * 0.9) *
      (0.05 + motionSpeed * 0.06) *
      (isPeak ? 1 : -0.6);

    // Continuity introduces a traveling harmonic ripple along the perimeter
    const ripple =
      continuity *
      0.13 *
      Math.sin(baseAngle * (3 + Math.round(continuity * 3)) - phase * (2.4 + motionSpeed * 1.6));

    const angle =
      baseAngle +
      jitterAngles[i] * (0.4 + (1 - roundness) * 0.6) * (1 - continuity * 0.45);
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);

    // Peak vs valley radial modulation
    let r = isPeak
      ? baseRadius * (1 + spikeDepth)
      : baseRadius * (1 - spikeDepth * lerp(0.95, 0.45, roundness));

    // Taper axis: stretches toward right (+x) into a sleek tip while narrowing top/bottom
    const rightness = (cosA + 1) * 0.5; // 0 (left) -> 1 (right)
    const taperStretch = 1 + taper * (rightness * 0.62 - 0.16);
    const taperPinch = 1 - taper * rightness * Math.abs(sinA) * 0.46;

    // Mass adds gentle bottom-heavy squish
    const gravityBulge = 1 + mass * Math.max(0, sinA) * 0.14;

    // Continuity elongates slightly into a flowing horizontal stream ribbon
    const streamX = 1 + continuity * 0.22;
    const streamY = 1 - continuity * 0.14;

    // MotionSpeed adds forward kinetic lean & dynamic pulse
    r *= taperStretch * taperPinch * gravityBulge * (1 + wobble + ripple);

    const leanX =
      -sinA * motionSpeed * (10 + pulse * 12) * (0.35 + taper * 0.65);
    const waveY =
      continuity * Math.sin(cosA * 4 - phase * 2.4) * (5 + pulse * 6);
    const shiftX = -taper * 14;

    points.push({
      x: cx + cosA * r * streamX + leanX + shiftX,
      y: cy + sinA * r * lerp(0.92, 1.04, mass) * streamY + waveY,
    });
  }

  // Convert closed point ring to cubic Bezier path.
  // Smoothness tension scales from 0 (sharp Kiki corners) to 0.24 (plump Bouba curves),
  // with continuity gently softening harsh corners into a flowing wave.
  const effectiveRoundness = Math.min(1, roundness + continuity * 0.12);
  const smoothness = Math.pow(effectiveRoundness, 1.25) * 0.24;
  const parts: string[] = [];
  const n = points.length;

  const fmt = (v: number) => v.toFixed(1);

  parts.push(`M ${fmt(points[0].x)} ${fmt(points[0].y)}`);
  for (let i = 0; i < n; i += 1) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];

    if (smoothness < 0.015) {
      parts.push(`L ${fmt(p2.x)} ${fmt(p2.y)}`);
    } else {
      const cp1x = p1.x + (p2.x - p0.x) * smoothness;
      const cp1y = p1.y + (p2.y - p0.y) * smoothness;
      const cp2x = p2.x - (p3.x - p1.x) * smoothness;
      const cp2y = p2.y - (p3.y - p1.y) * smoothness;
      parts.push(
        `C ${fmt(cp1x)} ${fmt(cp1y)}, ${fmt(cp2x)} ${fmt(cp2y)}, ${fmt(p2.x)} ${fmt(p2.y)}`
      );
    }
  }
  parts.push("Z");

  // Palette shifts organically: Kiki (electric cyan/indigo/amber) -> Bouba (warm coral/peach/plum)
  const hueStart = lerp(196, 16, roundness) + (mass - 0.5) * 26 - continuity * 14;
  const hueEnd = hueStart + lerp(48, 28, roundness) + continuity * 18;
  const saturation = lerp(82, 76, mass * 0.4);
  const lightnessStart = lerp(64, 48, mass);
  const lightnessEnd = lerp(52, 34, mass);

  return {
    pathD: parts.join(" "),
    fillStart: hsl(hueStart, saturation, lightnessStart),
    fillEnd: hsl(hueEnd, saturation, lightnessEnd),
    strokeColor: hsl(
      hueEnd,
      Math.min(90, saturation + 6),
      Math.max(22, lightnessEnd - 14)
    ),
    strokeWidth: Number(lerp(2.2, 6.2, mass).toFixed(1)),
    glowColor: hsl(hueStart, 85, 62),
  };
}

export function describeSoundTraits(params: LabAxisParams): string[] {
  const tags: string[] = [];
  if (params.roundness >= 0.62) {
    tags.push("丸み・ブーバ");
  } else if (params.roundness <= 0.38) {
    tags.push("鋭さ・キキ");
  } else {
    tags.push("中間フォルム");
  }

  if (params.mass >= 0.62) {
    tags.push("重・低音");
  } else if (params.mass <= 0.38) {
    tags.push("軽・高音");
  }

  if (params.taper >= 0.6) {
    tags.push("先細り・抜け感");
  }

  if (params.motionSpeed >= 0.65) {
    tags.push("速い・一瞬");
  } else if (params.motionSpeed <= 0.35) {
    tags.push("遅い・余韻");
  }

  if (params.continuity >= 0.62) {
    tags.push("反復・連続");
  } else if (params.continuity <= 0.25) {
    tags.push("単発");
  }

  return tags;
}
