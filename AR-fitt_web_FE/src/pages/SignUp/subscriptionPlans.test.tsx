import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from 'react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import SubscriptionPlans from './subscriptionPlans';
import signupService from '../../services/signup.service';
import CONSTANTS from '../../utils/constants/CONSTANTS';

const mockDispatch = jest.fn();
afterEach(() => sessionStorage.clear());
jest.mock('axios', () => ({ isAxiosError: () => false }));
jest.mock('../../redux/signup/SignupActions', () => ({
  setCurrentForm: jest.fn(), setErrorMsg: jest.fn(), setSubscriptionSuccess: jest.fn(),
}));
jest.mock('react-redux', () => ({
  useDispatch: () => mockDispatch,
  useSelector: (select: (state: unknown) => unknown) => select({
    signup: { userDetails: { id: 'test-user', email: 'buyer@example.test' } },
  }),
}));
jest.mock('../../services/signup.service', () => ({
  __esModule: true,
  default: { getSubscriptionPlans: jest.fn(), createSubscription: jest.fn() },
}));

test('shows example prices with checkout disabled when live pricing is unavailable', async () => {
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }));
  localStorage.setItem(CONSTANTS.ACCESS_TOKEN, 'e30.' + payload + '.signature');
  (signupService.getSubscriptionPlans as jest.Mock).mockRejectedValue(new Error('Stripe is offline'));
  const client = new QueryClient({ defaultOptions: { queries: { cacheTime: 0 } } });
  const page = render(<MemoryRouter initialEntries={['/signup']}><QueryClientProvider client={client}>
    <SubscriptionPlans />
  </QueryClientProvider></MemoryRouter>);
  try {
    expect(await screen.findByText(/The cards show example prices/)).toBeInTheDocument();
    expect(screen.getByText('£21.99')).toBeInTheDocument();
    const buttons = screen.getAllByRole('button', { name: /Subscribe to/ });
    expect(buttons).toHaveLength(3);
    buttons.forEach(button => expect(button).toBeDisabled());
  } finally {
    page.unmount();
    client.clear();
    localStorage.removeItem(CONSTANTS.ACCESS_TOKEN);
  }
});

test('shows the server price and sends the same price ID to checkout', async () => {
  const priceID = process.env.REACT_APP_QUARTERLY_PLAN_PRICE_ID?.trim() || 'price_quarterly';
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }));
  localStorage.setItem(CONSTANTS.ACCESS_TOKEN, 'e30.' + payload + '.signature');
  (signupService.getSubscriptionPlans as jest.Mock).mockResolvedValue([
    { priceID, price: 1234, currency: 'gbp', interval: 'month', intervalCount: 3, recurring: true },
  ]);
  (signupService.createSubscription as jest.Mock).mockRejectedValue(new Error('Checkout stub'));
  const client = new QueryClient({ defaultOptions: { queries: { cacheTime: 0 } } });
  const page = render(<MemoryRouter initialEntries={['/signup']}><QueryClientProvider client={client}>
    <SubscriptionPlans />
  </QueryClientProvider></MemoryRouter>);
  try {
    expect(await screen.findByText('£12.34')).toBeInTheDocument();
    expect(screen.getByText('/Quarter')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Subscribe to quarterly' }));
    await waitFor(() => expect(signupService.createSubscription).toHaveBeenCalledWith('buyer@example.test', priceID));
  } finally {
    page.unmount();
    client.clear();
    localStorage.removeItem(CONSTANTS.ACCESS_TOKEN);
  }
});


test('Stripe return restores prices immediately and Back leaves checkout history', async () => {
  const priceID = process.env.REACT_APP_QUARTERLY_PLAN_PRICE_ID?.trim() || 'price_quarterly';
  const payload = btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }));
  localStorage.setItem(CONSTANTS.ACCESS_TOKEN, 'e30.' + payload + '.signature');
  sessionStorage.setItem('arfitt.plans-return-to', '/product/example-shirt');
  sessionStorage.setItem('arfitt.subscription-prices:test-user', JSON.stringify({
    savedAt: Date.now(),
    prices: [{ priceID, price: 1234, currency: 'gbp', interval: 'month', intervalCount: 3, recurring: true }],
  }));
  const load = signupService.getSubscriptionPlans as jest.Mock;
  load.mockClear();
  const client = new QueryClient();
  const page = render(<MemoryRouter initialEntries={['/signup?plans=1']}><QueryClientProvider client={client}>
    <Routes>
      <Route path="/signup" element={<SubscriptionPlans />} />
      <Route path="/product/example-shirt" element={<div>Original product</div>} />
    </Routes>
  </QueryClientProvider></MemoryRouter>);
  try {
    expect(screen.getByRole('button', { name: 'Subscribe to quarterly' })).toBeEnabled();
    expect(load).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(await screen.findByText('Original product')).toBeInTheDocument();
  } finally {
    page.unmount();
    client.clear();
    localStorage.removeItem(CONSTANTS.ACCESS_TOKEN);
  }
});
