// Subscription plan config. Edit if you switch tiers.
export type Plan = {
  name: string;
  monthlyUSD: number;
};

export const PLAN: Plan = {
  name: "Claude Max 20×",
  monthlyUSD: 200,
};

export function monthToDateValue(daily: { date: string; cost: number }[]): number {
  const now = new Date();
  const ymPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  return daily
    .filter((d) => d.date.startsWith(ymPrefix))
    .reduce((acc, d) => acc + d.cost, 0);
}
