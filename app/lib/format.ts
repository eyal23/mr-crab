const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

// ₪1,234 or ₪1,234.50 (decimals only when there are any). signed adds + for money in.
export function money(n: number, opts: { signed?: boolean; whole?: boolean } = {}): string {
  const abs = Math.abs(n);
  const cents = Math.round(abs * 100) % 100;
  const body = opts.whole || cents === 0 ? nf0.format(Math.round(abs)) : nf2.format(abs);
  const sign = n < 0 ? '−' : opts.signed && n > 0 ? '+' : '';
  return `${sign}₪${body}`;
}

// 1.2k style for tight spaces (calendar cells).
export function compact(n: number): string {
  const a = Math.abs(n);
  if (a >= 10000) return `${Math.round(a / 1000)}k`;
  if (a >= 1000) return `${(a / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return nf0.format(Math.round(a));
}

export const pct = (n: number) => `${Math.round(n * 100)}%`;

const CURRENCY: Record<string, string> = { ILS: '₪', USD: '$', EUR: '€', GBP: '£' };
export function foreign(amount: number, currency: string): string {
  const sym = CURRENCY[currency];
  const body = nf2.format(Math.abs(amount));
  return sym ? `${sym}${body}` : `${body} ${currency}`;
}

export const COMPANY: Record<string, string> = {
  hapoalim: 'Hapoalim', leumi: 'Leumi', discount: 'Discount', mizrahi: 'Mizrahi', mercantile: 'Mercantile',
  otsarHahayal: 'Otsar Hahayal', beinleumi: 'Beinleumi', massad: 'Massad', yahav: 'Yahav', union: 'Union',
  oneZero: 'One Zero', pagi: 'Pagi', isracard: 'Isracard', amex: 'Amex', max: 'Max', visaCal: 'Cal',
  behatsdaa: 'Behatsdaa', beyahadBishvilha: 'Beyahad Bishvilha',
};
export const accountName = (a: { company: string; label: string | null; account_last4: string }) =>
  a.label || `${COMPANY[a.company] ?? a.company} ••${a.account_last4}`;
