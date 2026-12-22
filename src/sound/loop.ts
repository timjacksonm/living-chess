export function looped(pcm: Float32Array, blend: number): Float32Array<ArrayBuffer> {
  const long = pcm.length - blend;
  return Float32Array.from({ length: long }, (_, i) => {
    if (i >= blend) return pcm[i]!;
    const share = i / blend;
    return pcm[i]! * Math.sqrt(share) + pcm[long + i]! * Math.sqrt(1 - share);
  });
}
