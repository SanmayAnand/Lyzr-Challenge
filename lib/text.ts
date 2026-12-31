/** Every number in a text. Understands commas and "9.6 million". */
export const numbersIn = (s: string) =>
  [...s.matchAll(/(\d[\d,]*(?:\.\d+)?)(\s*million)?/gi)].map((m) => Math.round(Number(m[1].replaceAll(",", "")) * (m[2] ? 1e6 : 1) * 100) / 100);
