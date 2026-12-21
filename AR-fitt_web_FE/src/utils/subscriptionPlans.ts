import type { SubscriptionPlanPrice } from "../services/signup.service";

const billingPeriods = [
  { title: "Monthly", months: 1, text: "Billed every month", priceID: process.env.REACT_APP_MONTHLY_PLAN_PRICE_ID },
  { title: "Quarterly", months: 3, text: "Billed every 3 months", priceID: process.env.REACT_APP_QUARTERLY_PLAN_PRICE_ID },
  { title: "Yearly", months: 12, text: "Billed every year", priceID: process.env.REACT_APP_YEARLY_PLAN_PRICE_ID },
] as const;

export type SubscriptionPlanComparison = {
  title: typeof billingPeriods[number]['title'];
  text: string;
  priceID?: string;
  total: string;
  equivalent?: string;
  savings?: number;
};

export const referenceSubscriptionPlans: readonly SubscriptionPlanComparison[] = [
  { title: "Monthly", text: "Billed every month", total: "£7.99" },
  { title: "Quarterly", text: "Billed every 3 months", total: "£21.99", equivalent: "£7.33", savings: 8 },
  { title: "Yearly", text: "Billed every year", total: "£79.99", equivalent: "£6.67", savings: 16 },
];

function billingMonths(price: SubscriptionPlanPrice) {
  if (price.interval === "month") return price.intervalCount;
  if (price.interval === "year") return 12 * (price.intervalCount ?? 1);
}

export function compareSubscriptionPlans(prices: SubscriptionPlanPrice[]): SubscriptionPlanComparison[] {
  const recurring = prices.filter(price => price?.recurring === true &&
    typeof price.priceID === "string" && price.priceID.trim() &&
    Number.isSafeInteger(price.price) && price.price > 0 &&
    typeof price.currency === "string" && /^[a-z]{3}$/i.test(price.currency));
  const plans = billingPeriods.flatMap(period => {
    const configuredID = period.priceID?.trim();
    const matches = recurring.filter(price => {
      const months = billingMonths(price);
      return configuredID ? price.priceID === configuredID && (months === undefined || months === period.months)
        : months === period.months;
    });
    if (matches.length !== 1) return [];
    return [{ ...period, price: matches[0] }];
  });
  const monthly = plans.find(plan => plan.months === 1)?.price;
  return plans.map(({ title, months, text, price }) => {
    const format = new Intl.NumberFormat("en-GB", { style: "currency", currency: price.currency });
    const divisor = 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2);
    const charge = price.price / divisor;
    const savings = monthly && monthly.currency.toLowerCase() === price.currency.toLowerCase()
      ? Math.floor((1 - price.price / (monthly.price * months)) * 100) : 0;
    return {
      title, text, priceID: price.priceID,
      total: format.format(charge),
      equivalent: months > 1 ? format.format(charge / months) : undefined,
      savings: savings > 0 ? savings : undefined,
    };
  });
}
