import { compareSubscriptionPlans } from './subscriptionPlans';

const price = (priceID: string, amount: number, interval: string, intervalCount: number, currency = 'gbp') => ({
  priceID, price: amount, interval, intervalCount, currency, recurring: true,
});

test('sorts plans by billing period and compares the actual amount per month', () => {
  const plans = compareSubscriptionPlans([
    price('quarter', 1000, 'month', 3),
    price('annual', 3000, 'year', 1),
    price('monthly', 500, 'month', 1),
  ]);
  expect(plans.map(plan => plan.title)).toEqual(['Monthly', 'Quarterly', 'Yearly']);
  expect(plans[1]).toMatchObject({ priceID: 'quarter', total: '£10.00', equivalent: '£3.33', savings: 33 });
  expect(plans[2]).toMatchObject({ priceID: 'annual', total: '£30.00', equivalent: '£2.50', savings: 50 });
});

test('does not compare savings across currencies or pick between ambiguous prices', () => {
  const plans = compareSubscriptionPlans([
    price('monthly', 500, 'month', 1),
    price('quarter', 1000, 'month', 3, 'usd'),
    price('year-a', 3000, 'year', 1),
    price('year-b', 3500, 'year', 1),
  ]);
  expect(plans.map(plan => plan.title)).toEqual(['Monthly', 'Quarterly']);
  expect(plans[1].savings).toBeUndefined();
});
