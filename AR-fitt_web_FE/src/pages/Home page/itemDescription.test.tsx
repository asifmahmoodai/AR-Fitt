import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from 'react-query';
import rootReducer from '../../redux/rootReducer';
import { setSelectedItem } from '../../redux/main/mainActions';
import { getPublicProduct } from '../../services/product.service';
import ItemDescription from './itemDescription';

jest.mock('../../components/HomePage/homeNavbar', () => () => <div>Navigation</div>);
jest.mock('../../components/cameraPopUp', () => () => null);
jest.mock('../../services/product.service', () => ({ getPublicProduct: jest.fn() }));
const product = { id: 'wanted-product', name: 'Shared Product', price: '12.34', currency: 'GBP', brand: 'ARFitt', lensId: '', itemSizes: [{ id: 'size-m', size: 'M' }] };

beforeEach(() => {
  localStorage.clear(); jest.clearAllMocks();
  (getPublicProduct as jest.Mock).mockResolvedValue(product);
});

function setup(url: string) {
  const store = createStore(rootReducer);
  store.dispatch(setSelectedItem({ id: 'stale-product', name: 'Wrong browser product' }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } });
  render(<Provider store={store}><QueryClientProvider client={client}><MemoryRouter initialEntries={[url]}><Routes>
    <Route path="/product/:productId" element={<ItemDescription />} />
    <Route path="/home/item" element={<ItemDescription />} />
  </Routes></MemoryRouter></QueryClientProvider></Provider>);
  return store;
}

test.each(['/product/wanted-product', '/home/item?itemId=wanted-product&type=Apparel'])('shared URL %s loads its own product without login or saved browser state', async url => {
  const store = setup(url);
  expect(await screen.findByRole('heading', { name: 'Shared Product' })).toBeTruthy();
  expect(getPublicProduct).toHaveBeenCalledWith('wanted-product');
  expect(screen.queryByText('Wrong browser product')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Add to Cart' }));
  expect(store.getState().cart.items).toEqual([{ id: 'wanted-product', name: 'Shared Product', price: 12.34, quantity: 1 }]);
  expect(screen.getByRole('link', { name: 'Checkout' }).getAttribute('href')).toBe('/checkout');
});

test('copying an old-style product URL shares the canonical public link', async () => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  setup('/home/item?itemId=wanted-product');
  await screen.findByRole('heading', { name: 'Shared Product' });
  fireEvent.click(screen.getByRole('button', { name: 'Copy link' }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith('http://localhost/product/wanted-product'));
  expect(await screen.findByText('Product link copied.')).toBeTruthy();
});

test('a removed product displays an error rather than stale details or an Add to Cart button', async () => {
  (getPublicProduct as jest.Mock).mockRejectedValue(new Error('This product is no longer available.'));
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  setup('/product/deleted-product');
  expect(await screen.findByText('This product is no longer available.')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Add to Cart' })).toBeNull();
  expect(screen.queryByText('Wrong browser product')).toBeNull();
  log.mockRestore();
});
