const UP: Record<string, string> = {
  "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻", "−": "⁻", "+": "⁺", "(": "⁽", ")": "⁾", "×": "ˣ",
  a: "ᵃ", b: "ᵇ", c: "ᶜ", d: "ᵈ", k: "ᵏ", m: "ᵐ", n: "ⁿ", p: "ᵖ", r: "ʳ", t: "ᵗ", x: "ˣ", y: "ʸ",
};

const raise = (s: string) => ([...s].every((ch) => ch === " " || UP[ch]) ? [...s].map((ch) => UP[ch] ?? "").join("") : null);

/** The bank writes powers as 3^4, 2^-3 and a^(m+n); on screen they are raised: 3⁴, 2⁻³, aᵐ⁺ⁿ. */
export function pretty(text: string): string {
  return text
    .replace(/\^\(([^()]*)\)/g, (all, inner: string) => raise(inner) ?? all)
    .replace(/\^([-−]?(?:\d+|[a-z](?![a-z])))/g, (all, power: string) => raise(power) ?? all);
}

/** "today", "yesterday", "5 days ago", "18 Dec". */
export function ago(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  return shortDate(iso);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function shortDate(iso: string): string {
  const d = new Date(iso);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

export const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
