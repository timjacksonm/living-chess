export type Random = () => number;

export function seededBits(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x9e3779b9) | 0;
    let mixed = state ^ (state >>> 16);
    mixed = Math.imul(mixed, 0x21f0aaad);
    mixed ^= mixed >>> 15;
    mixed = Math.imul(mixed, 0x735a2d97);
    return mixed ^ (mixed >>> 15);
  };
}

export function seededRandom(seed: number): Random {
  const bits = seededBits(seed);
  return () => (bits() >>> 0) / 4294967296;
}

export function bellCurve(random: Random): number {
  let total = 0;
  for (let draw = 0; draw < 6; draw++) total += random();
  return (total - 3) * Math.SQRT2;
}
