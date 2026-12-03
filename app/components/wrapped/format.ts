export const YOGURT_IMG = '/wrapped/greek-yogurt.png';

export const money = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const int = (n: number) => Math.round(n).toLocaleString('en-US');

/** Rounded to the dollar, for tight spots like the summary grid: $1,234,568 */
export const wholeDollars = (n: number) => `$${Math.round(n).toLocaleString('en-US')}`;
