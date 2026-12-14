/** What the paywall shows before a purchase: the store's own localized price and period. */
export interface PremiumOffer {
  /** Localized by the store, e.g. "29,00 kr." or "$3.99". */
  priceString: string;
  /** ISO 8601 subscription period ("P1M", "P1Y"); null for a one-time purchase. */
  period: string | null;
  /** Introductory offer or free trial, if the store has one for this user. */
  intro: { price: number; priceString: string; period: string; cycles: number } | null;
}

const UNITS: Record<string, [string, string]> = {
  D: ['day', 'days'],
  W: ['week', 'weeks'],
  M: ['month', 'months'],
  Y: ['year', 'years'],
};

/** "P1M" → "month", "P3M" → "3 months", "P7D" → "week". Unknown → null. */
export function periodLabel(iso: string | null | undefined): string | null {
  const m = /^P(\d+)([DWMY])$/.exec(iso ?? '');
  if (!m) return null;
  let n = Number(m[1]);
  let unit = m[2];
  if (unit === 'D' && n % 7 === 0) {
    n /= 7;
    unit = 'W';
  }
  const [one, many] = UNITS[unit];
  return n === 1 ? one : `${n} ${many}`;
}

/** "29,00 kr. / month", or just the price for a one-time purchase. */
export function priceLine(offer: PremiumOffer): string {
  const period = periodLabel(offer.period);
  return period ? `${offer.priceString} / ${period}` : offer.priceString;
}

/** "1 week free, then …" / "29,00 kr. for the first month, then …" — null without an intro offer. */
export function introLine(offer: PremiumOffer): string | null {
  const i = offer.intro;
  if (!i) return null;
  const unit = periodLabel(i.period);
  if (!unit) return null;
  const span = i.cycles > 1 ? periodLabel(i.period.replace(/\d+/, (d) => String(Number(d) * i.cycles)))! : unit;
  const lead =
    i.price === 0
      ? `${/^\d/.test(span) ? span : `1 ${span}`} free` // "1 week free", "3 months free"
      : `${i.priceString} per ${unit} for the first ${span}`;
  return `${lead}, then ${priceLine(offer)}`;
}
