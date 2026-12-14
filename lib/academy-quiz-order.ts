/** Shuffle the display order only. The original option IDs remain the grading keys. */
export function shuffleQuizOptions<T>(
  options: readonly T[],
  random: () => number = Math.random,
): T[] {
  const shuffled = [...options];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}
