import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from 'react-query';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { createStore } from 'redux';
import CatalogueScanGate from './CatalogueScanGate';
import HomeNavbar from './HomePage/homeNavbar';
import HomePage from '../pages/Home page';
import rootReducer from '../redux/rootReducer';
import dashboardService from '../services/dashboard.service';
import { interestCataloguePath } from '../utils/catalogueInterests';

jest.mock('axios', () => ({ __esModule: true, default: {} }));
jest.mock('./atomicComponents/svgIcon', () => () => null);
jest.mock('../services/dashboard.service', () => ({
  __esModule: true,
  default: { hasSavedBodyScan: jest.fn() },
}));

const hasSavedBodyScan = dashboardService.hasSavedBodyScan as jest.Mock;

function ScanRoute() {
  return <div>Body Scanning {useLocation().state.cataloguePath}</div>;
}

function ChooserRoute() {
  return <div>Choose Your Interests {useLocation().search}</div>;
}

function renderSelection(path: string, hasSavedScan: boolean | Promise<boolean>) {
  hasSavedBodyScan.mockResolvedValueOnce(hasSavedScan);
  const client = new QueryClient();
  const results = <CatalogueScanGate><div>Category results</div></CatalogueScanGate>;
  return render(
    <Provider store={createStore(rootReducer)}>
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/home" element={<><HomeNavbar /><HomePage /></>} />
            <Route path="/home/catalogue" element={<><HomeNavbar />{results}</>} />
            <Route path="/home/suggestion" element={results} />
            <Route path="/signup" element={<ScanRoute />} />
            <Route path="/categoryPage" element={<ChooserRoute />} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </Provider>
  );
}

const catalogueTypes = ['Apparel', 'Cosmetics', 'Jewelry', 'Glasses'];

beforeEach(() => {
  hasSavedBodyScan.mockReset();
});

test.each(catalogueTypes)('opening the %s catalogue URL directly shows the scanner prompt over that catalogue', async (type) => {
  const path = `/home/catalogue?type=${type}`;
  renderSelection(path, false);

  const dialog = await screen.findByRole('dialog', { name: 'Attention Required' });
  expect(screen.getByText('Category results')).toBeTruthy();
  expect(screen.queryByText(/Body Scanning/)).toBeNull();
  fireEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));

  expect(await screen.findByText(`Body Scanning ${path}`)).toBeTruthy();
});

test.each(catalogueTypes)('a saved scan opens the %s catalogue directly', async (type) => {
  renderSelection(`/home/catalogue?type=${type}`, true);

  expect(await screen.findByText('Category results')).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('closing a direct Cosmetics prompt keeps that catalogue visible', async () => {
  renderSelection('/home/catalogue?type=Cosmetics', false);

  const dialog = await screen.findByRole('dialog', { name: 'Attention Required' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));

  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByText('Category results')).toBeTruthy();
});

test('the Cosmetics menu prompt stays over the open Apparel catalogue', async () => {
  renderSelection('/home/catalogue?type=Apparel', true);
  const apparel = await screen.findByText('Category results');
  hasSavedBodyScan.mockResolvedValueOnce(false);
  fireEvent.click(screen.getByRole('link', { name: 'Cosmetics' }));

  const prompt = await screen.findByRole('dialog', { name: 'Attention Required' });
  expect(screen.getByText('Category results')).toBe(apparel);
  expect(screen.queryByText('AR-FITT')).toBeNull();
  fireEvent.click(within(prompt).getByRole('button', { name: 'Close' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(screen.getByText('Category results')).toBe(apparel);

  hasSavedBodyScan.mockResolvedValueOnce(false);
  fireEvent.click(screen.getByRole('link', { name: 'Cosmetics' }));
  const reopenedPrompt = await screen.findByRole('dialog', { name: 'Attention Required' });
  fireEvent.click(within(reopenedPrompt).getByRole('button', { name: 'Continue' }));
  expect(await screen.findByText('Body Scanning /home/catalogue?type=Cosmetics')).toBeTruthy();
});

test.each(['apparels-Jeans', 'cosmetics-Lipstick', 'accessories-Glasses'])('a selected %s interest opens without checking for a scan', async (interest) => {
  const path = interestCataloguePath(interest)!;
  renderSelection(path, false);

  expect(await screen.findByText('Category results')).toBeTruthy();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(hasSavedBodyScan).not.toHaveBeenCalled();
});

test.each(['apparels-Jeans', 'cosmetics-Lipstick', 'accessories-Glasses'])('a saved scan opens %s interest results', async (interest) => {
  renderSelection(interestCataloguePath(interest)!, true);
  expect(await screen.findByText('Category results')).toBeTruthy();
  expect(screen.queryByText(/Body Scanning/)).toBeNull();
});

test('the Jewelry interest still opens its try-on catalogue', async () => {
  renderSelection(interestCataloguePath('accessories-Jewelry')!, false);
  expect(await screen.findByText('Category results')).toBeTruthy();
  expect(hasSavedBodyScan).not.toHaveBeenCalled();
});

test.each(catalogueTypes)('clicking %s keeps the Dashboard visible throughout the scan check', async (type) => {
  let finishCheck: (saved: boolean) => void = () => {};
  const pendingCheck = new Promise<boolean>((resolve) => { finishCheck = resolve; });
  renderSelection('/home', pendingCheck);
  const models = screen.getByAltText('hero-img');

  fireEvent.click(screen.getByRole('link', { name: type }));
  await waitFor(() => expect(hasSavedBodyScan).toHaveBeenCalledTimes(1));
  expect(screen.getByAltText('hero-img')).toBe(models);
  expect(screen.queryByRole('dialog')).toBeNull();

  await act(async () => { finishCheck(false); });
  const prompt = await screen.findByRole('dialog', { name: 'Attention Required' });
  expect(screen.getByAltText('hero-img')).toBe(models);
  fireEvent.click(within(prompt).getByRole('button', { name: 'Continue' }));
  expect(await screen.findByText(`Body Scanning /home/catalogue?type=${type}`)).toBeTruthy();
});

test('a saved scan opens Glasses with one status check', async () => {
  renderSelection('/home', true);
  fireEvent.click(screen.getByRole('link', { name: 'Glasses' }));
  expect(await screen.findByText('Category results')).toBeTruthy();
  expect(hasSavedBodyScan).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('the dashboard suggestions link still opens Choose Your Interests', async () => {
  renderSelection('/home/suggestion?type=Apparel', false);
  expect(await screen.findByText('Choose Your Interests ?type=Apparel')).toBeTruthy();
});
