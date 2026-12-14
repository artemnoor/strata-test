// Seeded randomness for the town. A seed string is hashed (xmur3) and feeds a mulberry32 generator,
// so ?seed=12345 or ?seed=stonebridge always grows the same streets, houses and heraldry.

export function hashString(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

export class Rng {
  constructor(seed) {
    this.seed = String(seed);
    this.s = hashString(this.seed) || 1;
  }
  next() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) { return a + (b - a) * this.next(); }
  int(a, b) { return Math.floor(this.range(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.next() * arr.length) % arr.length]; }
  chance(p) { return this.next() < p; }
  sign() { return this.next() < 0.5 ? -1 : 1; }
  shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  /** An independent stream, so adding one more random call in a later pass never reshuffles earlier ones. */
  fork(tag) { return new Rng(`${this.seed}:${tag}:${Math.floor(this.next() * 1e9)}`); }
}

const NAME_A = ["Ash", "Bram", "Dun", "Elder", "Fern", "Gray", "Hollow", "Iron", "Kings", "Lark", "Mor", "Oak", "Raven", "Stone", "Thorn", "Wyn", "Amber", "Crow", "Frost", "Hearth"];
const NAME_B = ["mere", "wick", "ford", "haven", "bridge", "stead", "holm", "gate", "bury", "fell", "moor", "crest", "cote", "thorpe", "shire", "dun"];
const NAME_C = ["on-Tyne", "on-Wold", "under-Hill", "by-the-Weir", "on-Marsh", "super-Mare", "on-Dale", "by-the-Ford"];

export function townName(rng) {
  const a = rng.pick(NAME_A);
  const b = rng.pick(NAME_B);
  let name = a + b;
  if (rng.chance(0.35)) name += " " + rng.pick(NAME_C);
  return name.replace(/\s+/g, " ").replace(/^([a-z])/, (m) => m.toUpperCase());
}

export function randomSeed() {
  return String(Math.floor(100000 + Math.random() * 900000));
}
