import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from 'react-query';
import ItemCard from '../../components/atomicComponents/ItemCard';
import rootReducer from '../../redux/rootReducer';
import { setSelectedItem } from '../../redux/main/mainActions';
import { setUserDetails } from '../../redux/signup/SignupActions';
import { getPublicProduct } from '../../services/product.service';
import { getPersonalTryOnAccess, startTryOn } from '../../services/tryOn.service';
import { isolatePersonalGarment } from '../../utils/personalGarmentCutout';
import { inspectTryOnPhotos } from '../../utils/tryOnPhotoQuality';
import ItemDescription from './itemDescription';
import { defaultFabric, writeFabricSettings } from '../../utils/fabricSettings';

jest.mock('../../components/HomePage/homeNavbar', () => () => <div>Navigation</div>);
jest.mock('axios', () => ({ __esModule: true, default: {} }));
jest.mock('../../components/cameraPopUp', () => ({ onClose, cloudProductId, fit, photos, bottomPhotos }: {
  onClose: () => void; cloudProductId?: string; fit?: string; photos: string[]; bottomPhotos?: string[];
}) => <button onClick={onClose} data-cloud-product={cloudProductId} data-fit={fit}
  data-photo={photos[0]} data-bottom={bottomPhotos?.[0]}>Close lens</button>);
jest.mock('../../utils/personalGarmentCutout', () => ({ isolatePersonalGarment: jest.fn() }));
jest.mock('../../utils/tryOnPhotoQuality', () => ({ inspectTryOnPhotos: jest.fn() }));
jest.mock('../../services/product.service', () => ({
  ...jest.requireActual('../../services/product.service'), getPublicProduct: jest.fn(),
}));
jest.mock('../../services/tryOn.service', () => ({ startTryOn: jest.fn(), getPersonalTryOnAccess: jest.fn() }));
const product = { id: 'wanted-product', name: 'Shared Product', price: '12.34', currency: 'GBP', brand: 'ARFitt', lensId: '', itemSizes: [{ id: 'size-m', size: 'M' }] };

beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); jest.clearAllMocks();
  (inspectTryOnPhotos as jest.Mock).mockImplementation(async (photos: string[]) => ({ usable: photos, rejected: [] }));
  (isolatePersonalGarment as jest.Mock).mockResolvedValue(undefined);
  (getPublicProduct as jest.Mock).mockResolvedValue(product);
  (getPersonalTryOnAccess as jest.Mock).mockResolvedValue({ outcome: 'allowed' });
  (startTryOn as jest.Mock).mockResolvedValue({ outcome: 'allowed', remaining: 2 });
});

async function findEnabledTryOn() {
  return waitFor(() => {
    const button = screen.getByRole('button', { name: 'Try on!' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    return button;
  });
}

function TryOnDestination() {
  const { pathname, state } = useLocation();
  return <div>{pathname} {state?.tryOnProductId} {state?.guestTrialEnded ? 'guest trial ended' : ''} {state?.showSubscriptionPlans ? 'Subscription plans' : ''}</div>;
}

function setup(url: string, tryOn = false, scanSize?: string) {
  const store = createStore(rootReducer);
  if (scanSize) store.dispatch(setUserDetails({ id: "scan-user", recommendedSize: scanSize }));
  store.dispatch(setSelectedItem({ id: 'stale-product', name: 'Wrong browser product' }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } });
  const entry = tryOn ? { pathname: url, state: { tryOn } } : url;
  render(<StrictMode><Provider store={store}><QueryClientProvider client={client}><MemoryRouter initialEntries={[entry]}><Routes>
    <Route path="/home/suggestion" element={<ItemCard item={{ ...product, lensId: 'local-accessory:earring-combination' }} />} />
    <Route path="/product/:productId" element={<ItemDescription />} />
    <Route path="/home/item" element={<ItemDescription />} />
    <Route path="/login" element={<TryOnDestination />} />
    <Route path="/signup" element={<TryOnDestination />} />
  </Routes></MemoryRouter></QueryClientProvider></Provider></StrictMode>);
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

test('a jewelry card opens details and waits for the Try On button', async () => {
  (getPublicProduct as jest.Mock).mockResolvedValue({
    ...product,
    name: 'Pearl Drop Earring Pair',
    itemImagesURLs: [{ imageURL: 'https://example.test/earrings.jpg' }],
    lensId: 'local-accessory:earring-combination',
  });
  const store = setup('/home/suggestion');
  fireEvent.click(screen.getByText(product.name));
  await screen.findByRole('heading', { name: 'Pearl Drop Earring Pair' });
  expect(startTryOn).not.toHaveBeenCalled();
  expect(screen.queryByRole('button', { name: 'Close lens' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Try on!' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Close lens' }));
  expect(screen.getByText('12.34 GBP')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Add to Cart' }));
  expect(store.getState().cart.items).toEqual([
    { id: 'wanted-product', name: 'Pearl Drop Earring Pair', price: 12.34, quantity: 1 },
  ]);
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

test('ignores old automatic Try On state and lets the user open, close, and reopen the lens', async () => {
  (getPublicProduct as jest.Mock).mockResolvedValue({ ...product, name: 'Matte Black Rectangle Frames', categoryName: 'Glasses',
    itemImagesURLs: [{ imageURL: 'https://example.test/glasses.jpg' }] });
  setup('/product/wanted-product', true);
  await findEnabledTryOn();
  expect(startTryOn).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Try on!' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Close lens' }));
  expect(startTryOn).not.toHaveBeenCalled();
  await waitFor(() => expect(screen.queryByRole('button', { name: 'Close lens' })).toBeNull());
  fireEvent.click(screen.getByRole('button', { name: 'Try on!' }));
  expect(await screen.findByRole('button', { name: 'Close lens' })).toBeTruthy();
  expect(startTryOn).not.toHaveBeenCalled();
});

test.each([undefined, 'https://example.test/shirt.glb'])(
  'shirt opens iKawn with a product reference regardless of local model %s',
  async garmentModelUrl => {
    (getPublicProduct as jest.Mock).mockResolvedValue({
      ...product, categoryName: 'Shirts', garmentModelUrl,
      itemImagesURLs: [{ id: 'front', imageURL: 'https://example.test/garment.png' }],
    });
    setup('/product/wanted-product');
    fireEvent.click(await findEnabledTryOn());
    const preview = await screen.findByRole('button', { name: 'Close lens' });
    expect(preview.getAttribute('data-cloud-product')).toBe('wanted-product');
    expect(startTryOn).not.toHaveBeenCalled();
  },
);

test.each([
  ['Caps', 'hat', 'Cap'], ['Shoes', 'shoes', 'Shoes'],
  ['Jeans', 'shorts', 'Round-up Jeans'], ['Shorts', 'shorts', 'Denim Cutoffs'],
  ['Jackets', 'top', 'Jeans Jacket'], ['Apparel', 'top', 'Jeans Jacket'],
])('a %s product uses its own photo and tracking target', async (categoryName, fit, name) => {
  (getPublicProduct as jest.Mock).mockResolvedValue({
    ...product, name, categoryName, itemImagesURLs: [{ id: 'front', imageURL: 'https://example.test/selected.png' }],
  });
  setup('/product/wanted-product');
  fireEvent.click(await findEnabledTryOn());
  const preview = await screen.findByRole('button', { name: 'Close lens' });
  expect(preview.getAttribute('data-fit')).toBe(fit);
  expect(preview.getAttribute('data-photo')).toBe('https://example.test/selected.png');
  expect(startTryOn).not.toHaveBeenCalled();
});

test.each([
  ['Pants', 'Tailored Trousers', 'pants'],
  ['Skirts', 'Pleated Skirt', 'skirt'],
  ['Apparel', 'Embroidered Abaya', 'dress'],
  ['Shirts', 'Long Kurta', 'dress'],
  ['Shirts', 'V-Neck Frock', 'dress'],
  ['Shirts', 'Lines Dress Shirt', 'top'],
])('%s product %s uses the expected fit', async (categoryName, name, fit) => {
  (getPublicProduct as jest.Mock).mockResolvedValue({
    ...product, categoryName, name, itemImagesURLs: [{ id: 'front', imageURL: 'https://example.test/garment.png' }],
  });
  setup('/product/wanted-product');
  fireEvent.click(await findEnabledTryOn());
  expect((await screen.findByRole('button', { name: 'Close lens' })).getAttribute('data-fit')).toBe(fit);
});

test.each(['Blue Fainted Jeans', 'Black Jeans', 'Dark Jeans'])('%s opens the tracked pants preview without charging a preview', async name => {
  (getPublicProduct as jest.Mock).mockResolvedValue({
    ...product, name, categoryName: 'Pants',
    itemImagesURLs: [{ id: 'front', imageURL: 'https://example.test/jeans.jpg' }],
  });
  setup('/product/wanted-product');
  fireEvent.click(await findEnabledTryOn());
  expect((await screen.findByRole('button', { name: 'Close lens' })).getAttribute('data-fit')).toBe('pants');
  expect(startTryOn).not.toHaveBeenCalled();
});

test('a product with no photo or lens shows availability even when an old link asks to open Try On', async () => {
  setup('/product/wanted-product', true);
  expect(await screen.findByText('Try On needs a saved product photo.')).toBeTruthy();
  expect((screen.getByRole('button', { name: 'Try on!' }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.queryByRole('button', { name: 'Close lens' })).toBeNull();
  expect(startTryOn).not.toHaveBeenCalled();
});

test.each([
  ['Hats', 'Los Angeles Hat'],
  ['Glasses', 'Matte Black Rectangle Frames'],
  ['Jewelry', 'Heart Locket'],
  ['Jewelry', 'Pearl Drop Earrings'],
  ['Bags', 'Shoulder Bag'],
  ['Shoes', 'Running Shoes'],
  ['Cosmetics', 'Red Lipstick'],
  ['Custom Category', 'Custom Item'],
])('%s product %s opens iKawn with its saved photo', async (categoryName, name) => {
  const imageURL = 'https://example.test/accessory.jpg';
  (getPublicProduct as jest.Mock).mockResolvedValue({
    ...product, categoryName, name, lensId: undefined, itemImagesURLs: [{ imageURL }],
  });
  setup('/product/wanted-product');
  fireEvent.click(await findEnabledTryOn());
  const preview = await screen.findByRole('button', { name: 'Close lens' });
  expect(preview.getAttribute('data-cloud-product')).toBe('wanted-product');
  expect(preview.getAttribute('data-photo')).toBe(imageURL);
  expect(startTryOn).not.toHaveBeenCalled();
});

test('catalogue jacket can start immediately with its saved photo without local image preparation', async () => {
  const photo = 'https://example.test/parachute-jacket.jpg';
  (getPublicProduct as jest.Mock).mockResolvedValue({
    ...product, name: 'Parachute Jacket', categoryName: 'Jackets',
    itemImagesURLs: [{ id: 'front', imageURL: photo }],
  });
  (inspectTryOnPhotos as jest.Mock).mockImplementation(() => new Promise(() => {}));
  setup('/product/wanted-product');

  fireEvent.click(await findEnabledTryOn());
  const camera = await screen.findByRole('button', { name: 'Close lens' });
  expect(camera.getAttribute('data-fit')).toBe('top');
  expect(camera.getAttribute('data-photo')).toBe(photo);
  expect(inspectTryOnPhotos).not.toHaveBeenCalled();
  expect(isolatePersonalGarment).not.toHaveBeenCalled();
});

test('saved fabric settings still require an iKawn reference photo', async () => {
  (getPublicProduct as jest.Mock).mockResolvedValue({
    ...product, name: 'Striped Tee', categoryName: 'T-Shirts',
    lensId: writeFabricSettings({ ...defaultFabric, pattern: 'vertical' }),
  });
  setup('/product/wanted-product');
  expect(await screen.findByText('Try On needs a saved product photo.')).toBeTruthy();
  expect((screen.getByRole('button', { name: 'Try on!' }) as HTMLButtonElement).disabled).toBe(true);
});

test('saves catalog trousers and passes their reference when trying on a shirt outfit', async () => {
  const shirt = { ...product, name: 'Oxford Shirt', categoryName: 'Apparel',
    itemImagesURLs: [{ imageURL: 'https://example.test/top.png' }] };
  const trousers = { ...product, id: 'bottom', name: 'Tailored Trousers', categoryName: 'Apparel',
    itemImagesURLs: [{ imageURL: 'https://example.test/bottom.png' }] };
  (getPublicProduct as jest.Mock).mockImplementation(async id => id === 'bottom' ? trousers : shirt);
  setup('/product/bottom');
  await findEnabledTryOn();
  fireEvent.click(screen.getByRole('button', { name: 'Save for outfit' }));
  expect(sessionStorage.getItem('arfitt.outfitBottomId')).toBe('bottom');
  setup('/product/wanted-product');
  const outfit = await screen.findByRole('button', { name: 'Try on outfit' }) as HTMLButtonElement;
  await waitFor(() => expect(outfit.disabled).toBe(false));
  fireEvent.click(outfit);
  expect((await screen.findByRole('button', { name: 'Close lens' })).getAttribute('data-bottom'))
    .toBe('https://example.test/bottom.png');
});


test('an unsubscribed customer goes straight to subscription plans without opening the camera', async () => {
  (getPublicProduct as jest.Mock).mockResolvedValue({
    ...product, name: 'Checkered Shirt', categoryName: 'Shirts',
    itemImagesURLs: [{ imageURL: 'https://example.test/shirt.jpg' }],
  });
  (getPersonalTryOnAccess as jest.Mock).mockResolvedValue({ outcome: 'subscribe' });
  setup('/product/wanted-product');
  fireEvent.click(await findEnabledTryOn());
  expect(await screen.findByText(/Subscription plans/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Close lens' })).toBeNull();
});

test.each([
  ['M', /Estimated size: Medium/],
  ['S', /Your estimated size is S. This product does not list that size/],
])('shows a saved scan size of %s against the shirt options', async (size, message) => {
  (getPublicProduct as jest.Mock).mockResolvedValue({
    ...product, name: 'Desginer Casual Shirt', categoryName: 'Casual Shirts',
    itemSizes: [{ id: 'medium', size: 'Medium' }, { id: 'large', size: 'Large' }],
  });
  setup('/product/wanted-product', false, size);
  expect(await screen.findByText(message)).toBeTruthy();
});
