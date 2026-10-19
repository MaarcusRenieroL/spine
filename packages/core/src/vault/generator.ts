import { randomBytes } from "@spine/crypto";

const UPPER_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LOWER_CHARS = "abcdefghijklmnopqrstuvwxyz";
const DIGIT_CHARS = "0123456789";
const SYMBOL_CHARS = "!@#$%^&*()-_=+[]{}|;:,.<>?";
const AMBIGUOUS_RE = /[Il1O0]/g;

export interface PasswordGeneratorOptions {
  length?: number;
  uppercase?: boolean;
  lowercase?: boolean;
  digits?: boolean;
  symbols?: boolean;
  excludeAmbiguous?: boolean;
}

export interface PassphraseGeneratorOptions {
  wordCount?: number;
  separator?: string;
  capitalize?: boolean;
  includeNumber?: boolean;
}

/**
 * Unbiased random integer in `[0, max)` using rejection sampling over CSPRNG bytes.
 */
function randomIndex(max: number): number {
  if (max <= 1) return 0;
  const limit = Math.floor(256 / max) * max;
  while (true) {
    const buf = randomBytes(16);
    for (let i = 0; i < buf.length; i++) {
      const byte = buf[i] ?? 0;
      if (byte < limit) {
        return byte % max;
      }
    }
  }
}

function shuffleChars(chars: string[]): string {
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j] ?? "";
    chars[j] = tmp ?? "";
  }
  return chars.join("");
}

export function generatePassword(options: PasswordGeneratorOptions = {}): string {
  const length = Math.max(8, Math.min(64, Math.floor(options.length ?? 20)));
  const useUpper = options.uppercase ?? true;
  const useLower = options.lowercase ?? true;
  const useDigits = options.digits ?? true;
  const useSymbols = options.symbols ?? true;
  const excludeAmbiguous = options.excludeAmbiguous ?? false;

  const strip = (s: string) => (excludeAmbiguous ? s.replace(AMBIGUOUS_RE, "") : s);
  const pools: string[] = [];
  if (useUpper) pools.push(strip(UPPER_CHARS));
  if (useLower) pools.push(strip(LOWER_CHARS));
  if (useDigits) pools.push(strip(DIGIT_CHARS));
  if (useSymbols) pools.push(SYMBOL_CHARS);

  const validPools = pools.filter((p) => p.length > 0);
  if (validPools.length === 0) {
    validPools.push(strip(LOWER_CHARS));
  }

  const combined = validPools.join("");
  const chars: string[] = [];

  for (const pool of validPools) {
    if (chars.length < length) {
      chars.push(pool[randomIndex(pool.length)] ?? "");
    }
  }

  while (chars.length < length) {
    chars.push(combined[randomIndex(combined.length)] ?? "");
  }

  return shuffleChars(chars);
}

// 256 clean, distinct English words (8 bits of entropy per word).
const WORDLIST: readonly string[] = [
  "acorn",
  "adobe",
  "agate",
  "alder",
  "amber",
  "anchor",
  "angel",
  "anvil",
  "apple",
  "apron",
  "arbor",
  "arrow",
  "aspen",
  "atlas",
  "attic",
  "audio",
  "autumn",
  "badge",
  "baker",
  "bamboo",
  "banjo",
  "barge",
  "baron",
  "basil",
  "basin",
  "beacon",
  "beaver",
  "beech",
  "berry",
  "birch",
  "bison",
  "blade",
  "blank",
  "blaze",
  "bloom",
  "board",
  "boulder",
  "brace",
  "braid",
  "brass",
  "bread",
  "breeze",
  "brick",
  "bridge",
  "brook",
  "broom",
  "brush",
  "bucket",
  "bugle",
  "cabin",
  "cable",
  "cactus",
  "cairn",
  "camel",
  "canal",
  "candle",
  "canon",
  "canyon",
  "caper",
  "carbon",
  "cargo",
  "carve",
  "castle",
  "cedar",
  "cello",
  "chalk",
  "champ",
  "charm",
  "chart",
  "chase",
  "chest",
  "chime",
  "cider",
  "cinder",
  "cipher",
  "circle",
  "citrus",
  "clamp",
  "clasp",
  "cliff",
  "cloak",
  "clock",
  "cloud",
  "clover",
  "coach",
  "coast",
  "cobra",
  "cocoa",
  "comet",
  "coral",
  "cornet",
  "cotton",
  "couch",
  "cover",
  "craft",
  "crane",
  "crate",
  "creek",
  "crest",
  "crisp",
  "crown",
  "crumb",
  "crust",
  "crypt",
  "cubic",
  "cupid",
  "curve",
  "cycle",
  "cypress",
  "dagger",
  "daisy",
  "dance",
  "delta",
  "denim",
  "depot",
  "desert",
  "diary",
  "digit",
  "diner",
  "dingo",
  "disco",
  "ditch",
  "diver",
  "donut",
  "draft",
  "drain",
  "drake",
  "drama",
  "dream",
  "drift",
  "drill",
  "drink",
  "drive",
  "drone",
  "druid",
  "eagle",
  "earth",
  "easel",
  "ebony",
  "echo",
  "elder",
  "ember",
  "emerald",
  "engine",
  "entry",
  "epoch",
  "equal",
  "equip",
  "essay",
  "ether",
  "event",
  "fable",
  "facet",
  "falcon",
  "fancy",
  "feast",
  "fence",
  "ferry",
  "fiber",
  "field",
  "fjord",
  "flame",
  "flash",
  "fleet",
  "flint",
  "float",
  "flock",
  "flood",
  "flora",
  "flour",
  "flute",
  "focus",
  "foggy",
  "forge",
  "forum",
  "fossil",
  "frame",
  "frank",
  "frost",
  "fruit",
  "fudge",
  "gamma",
  "garden",
  "garlic",
  "gavel",
  "gecko",
  "genre",
  "ghost",
  "giant",
  "ginger",
  "glade",
  "glare",
  "glass",
  "gleam",
  "glide",
  "globe",
  "gloom",
  "glory",
  "glove",
  "gnome",
  "goose",
  "gorge",
  "grace",
  "grade",
  "grain",
  "grand",
  "grape",
  "graph",
  "grasp",
  "grass",
  "gravel",
  "gravy",
  "green",
  "greet",
  "grief",
  "grill",
  "grind",
  "groan",
  "groom",
  "grove",
  "guard",
  "guava",
  "guide",
  "guild",
  "guitar",
  "gully",
  "habit",
  "halibut",
  "hammer",
  "harbor",
  "harvest",
  "haven",
  "hazel",
  "hearth",
  "heather",
  "helmet",
  "heron",
  "hiker",
  "hinge",
  "hippo",
  "hobby",
  "holly",
  "honey",
  "honor",
  "horizon",
  "hornet",
  "hotel",
  "hound",
  "house",
  "hover",
  "human",
  "humor",
  "husky",
  "hydra",
  "icicle",
  "ideal",
];

export function generatePassphrase(options: PassphraseGeneratorOptions = {}): string {
  const wordCount = Math.max(3, Math.min(10, Math.floor(options.wordCount ?? 5)));
  const separator = options.separator ?? "-";
  const capitalize = options.capitalize ?? true;
  const includeNumber = options.includeNumber ?? true;

  const words: string[] = [];
  for (let i = 0; i < wordCount; i++) {
    const raw = WORDLIST[randomIndex(WORDLIST.length)] ?? "spine";
    words.push(capitalize ? raw.charAt(0).toUpperCase() + raw.slice(1) : raw);
  }

  if (includeNumber && words.length > 0) {
    const targetIdx = randomIndex(words.length);
    const num = randomIndex(90) + 10;
    words[targetIdx] = `${words[targetIdx]}${num}`;
  }

  return words.join(separator);
}

export function generatePin(length = 6): string {
  const clamped = Math.max(4, Math.min(12, Math.floor(length)));
  let pin = "";
  for (let i = 0; i < clamped; i++) {
    pin += DIGIT_CHARS[randomIndex(DIGIT_CHARS.length)] ?? "0";
  }
  return pin;
}

function shannonEntropyBits(value: string): number {
  if (!value) return 0;

  const counts = new Map<string, number>();
  for (const character of value) {
    counts.set(character, (counts.get(character) ?? 0) + 1);
  }

  let entropy = 0;
  for (const count of counts.values()) {
    const probability = count / value.length;
    entropy -= probability * Math.log2(probability);
  }
  return entropy;
}

function exactPeriodicEntropy(password: string): number | null {
  const length = password.length;
  if (length < 2) return null;

  // A repeated block has far less freedom than the same characters in a
  // random order. Detect the shortest exact period, including a final
  // partial block (for example "abababa").
  for (let period = 1; period <= Math.floor(length / 2); period++) {
    let matches = true;
    for (let index = period; index < length; index++) {
      if (password[index] !== password[index - period]) {
        matches = false;
        break;
      }
    }
    if (matches) {
      const block = password.slice(0, period);
      return period * shannonEntropyBits(block);
    }
  }
  return null;
}

function isConsecutiveSequence(password: string): boolean {
  if (password.length < 4) return false;

  let ascending = true;
  let descending = true;
  for (let index = 1; index < password.length; index++) {
    const previous = password.charCodeAt(index - 1);
    const current = password.charCodeAt(index);
    if (current !== previous + 1) ascending = false;
    if (current !== previous - 1) descending = false;
  }
  return ascending || descending;
}

/**
 * Estimates password entropy using the observed character distribution.
 * The old length-times-alphabet-size estimate treated `aaaaaaaa` and a
 * random 24-character password as equally strong. Shannon entropy naturally
 * penalizes repeated characters; exact periodic patterns and consecutive
 * sequences receive an additional conservative cap.
 */
export function estimatePasswordEntropyBits(password: string): number {
  if (!password) return 0;

  const length = password.length;
  let bits = length * shannonEntropyBits(password);

  const periodicBits = exactPeriodicEntropy(password);
  if (periodicBits !== null) {
    bits = Math.min(bits, periodicBits);
  }

  // Consecutive runs such as "abcdefgh" are predictable even though every
  // character is otherwise distinct.
  if (isConsecutiveSequence(password)) {
    bits = Math.min(bits, 2 * Math.log2(Math.max(2, length)));
  }

  return Math.max(0, Math.round(bits));
}

export type PasswordStrengthLabel = "Weak" | "Fair" | "Strong" | "Very Strong";

export function classifyPasswordStrength(password: string): {
  bits: number;
  label: PasswordStrengthLabel;
} {
  const bits = estimatePasswordEntropyBits(password);
  if (bits < 40) return { bits, label: "Weak" };
  if (bits < 60) return { bits, label: "Fair" };
  if (bits < 80) return { bits, label: "Strong" };
  return { bits, label: "Very Strong" };
}
