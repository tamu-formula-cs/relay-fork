export const YOGURT_IMG = '/wrapped/greek-yogurt.png';

export const money = (n: number) =>
  `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const int = (n: number) => Math.round(n).toLocaleString('en-US');
