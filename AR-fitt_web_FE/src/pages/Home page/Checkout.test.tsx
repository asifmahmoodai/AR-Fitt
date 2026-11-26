import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import rootReducer from '../../redux/rootReducer';
import { addToCart } from '../../redux/cart/cartActions';
import CONSTANTS from '../../utils/constants/CONSTANTS';
import { orderService } from '../../services/order.service';
import Checkout from './Checkout';

const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({ ...jest.requireActual('react-router-dom'), useNavigate: () => mockNavigate }));
jest.mock('../../components/HomePage/homeNavbar', () => () => <div>Navigation</div>);
jest.mock('../../services/order.service', () => ({ orderService: { create: jest.fn() } }));

beforeEach(() => { localStorage.clear(); jest.clearAllMocks(); });

function setup() {
  const store = createStore(rootReducer);
  store.dispatch(addToCart({ id: 'shirt', name: 'Shirt', price: 12.34, quantity: 2 }));
  render(<Provider store={store}><Checkout /></Provider>);
  for (const [label, value] of Object.entries({ Name: 'Guest Shopper', Email: 'guest@example.com', Address: '12 Test Road', Phone: '+441234567890' })) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  return store;
}

test.each([false, true])('guest checkout submits successfully with an existing guest login: %s', async existingGuest => {
  if (existingGuest) localStorage.setItem(CONSTANTS.ACCESS_TOKEN, 'guest-login-token');
  (orderService.create as jest.Mock).mockResolvedValue({ id: 'new-order' });
  const store = setup();
  fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/order-details/new-order', { state: { orderPlaced: true } }));
  expect(orderService.create).toHaveBeenCalledWith({ name: 'Guest Shopper', email: 'guest@example.com', address: '12 Test Road', phone: '+441234567890', items: [{ id: 'shirt', quantity: 2 }] });
  expect(store.getState().cart.items).toEqual([]);
});

test('a rejected guest order keeps the cart and allows a retry without forcing sign-in', async () => {
  (orderService.create as jest.Mock).mockRejectedValue({ response: { data: { message: 'A product is no longer available.' } } });
  const store = setup();
  fireEvent.click(screen.getByRole('button', { name: 'Place Order' }));
  expect(await screen.findByText('A product is no longer available.')).toBeTruthy();
  expect(store.getState().cart.items).toHaveLength(1);
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Sign in' })).toBeNull();
  expect((screen.getByRole('button', { name: 'Place Order' }) as HTMLButtonElement).disabled).toBe(false);
});
