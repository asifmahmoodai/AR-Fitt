import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { createStore } from 'redux';
import { QueryClient, QueryClientProvider } from 'react-query';
import rootReducer from '../redux/rootReducer';
import { setUserDetails } from '../redux/signup/SignupActions';
import signupService from '../services/signup.service';
import SignUpCamera from './signUpCamera';
import { interestCataloguePath } from '../utils/catalogueInterests';
const mockNavigate = jest.fn();
jest.mock('axios', () => ({ __esModule: true, default: {} }));
jest.mock('../services/ai.service', () => ({ __esModule: true, default: {} }));
jest.mock('react-router-dom', () => ({ ...jest.requireActual('react-router-dom'), useNavigate: () => mockNavigate }));
jest.mock('../services/signup.service', () => ({ __esModule: true, default: { storeImage: jest.fn() } }));
jest.mock('react-camera-pro', () => {
  const React = require('react');
  return { Camera: React.forwardRef((props: any, ref: any) => { React.useImperativeHandle(ref, () => ({ takePhoto: () => 'data:image/png;base64,aGVsbG8=' })); return <div>Camera preview</div>; }) };
});
jest.mock('./cameraTools', () => (props: any) => <><button onClick={props.onCapture}>Capture photo</button><button onClick={props.onConfirm}>Confirm photo</button></>);

test('a failed scan clears the spinner, keeps the photo and allows a successful retry', async () => {
  const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
  const store = createStore(rootReducer);
  store.dispatch(setUserDetails({ id: 'scan-user', email: 'scan@example.com', isBodyScanned: false }));
  const query = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  let rejectUpload: (error: any) => void = () => {};
  (signupService.storeImage as jest.Mock).mockImplementationOnce(() => new Promise((_, reject) => { rejectUpload = reject; }));
  render(<Provider store={store}><QueryClientProvider client={query}><SignUpCamera type="body" /></QueryClientProvider></Provider>);
  fireEvent.click(screen.getByText('Capture photo'));
  fireEvent.click(screen.getByText('Capture photo'));
  fireEvent.click(screen.getByText('Confirm photo'));
  expect(await screen.findByRole('progressbar')).toBeTruthy();
  await waitFor(() => expect(signupService.storeImage).toHaveBeenCalledTimes(1));
  await act(async () => { rejectUpload({ response: { data: { message: 'Please try another photo.' } } }); });
  await waitFor(() => expect(screen.queryByRole('progressbar')).toBeNull());
  expect(screen.getByAltText('captured scan')).toBeTruthy();
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(store.getState().signup.errorMessage).toBe('Please try another photo.');
  (signupService.storeImage as jest.Mock).mockResolvedValueOnce({ data: { id: 'scan-user', email: 'scan@example.com', isBodyScanned: true, recommendedCategory: { id: 'shirts', name: 'Casual Shirts' } } });
  fireEvent.click(screen.getByText('Confirm photo'));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/home/suggestion?type=Apparel&categoryId=shirts&categoryName=Casual+Shirts'));
  query.clear(); errors.mockRestore();
});

test.each([
  ['apparels-Jeans', '/home/suggestion?type=Apparel&interest=apparels-Jeans'],
  ['cosmetics-Lipstick', '/home/suggestion?type=Cosmetics&interest=cosmetics-Lipstick'],
])('a completed scan returns to %s even when the scan recommends another category', async (interest, expectedPath) => {
  mockNavigate.mockClear();
  const store = createStore(rootReducer);
  store.dispatch(setUserDetails({ id: 'scan-user', email: 'scan@example.com', isBodyScanned: false }));
  const query = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  (signupService.storeImage as jest.Mock).mockResolvedValueOnce({ data: {
    recommendedCategory: { id: 'jackets', name: 'Jackets' },
  } });
  const resultsPath = interestCataloguePath(interest);
  render(<Provider store={store}><QueryClientProvider client={query}>
    <SignUpCamera type="body" cataloguePath={resultsPath} />
  </QueryClientProvider></Provider>);

  fireEvent.click(screen.getByText('Capture photo'));
  fireEvent.click(screen.getByText('Capture photo'));
  fireEvent.click(screen.getByText('Confirm photo'));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith(
    expectedPath, { replace: true },
  ));
  query.clear();
});

test('a body scan saved elsewhere opens Apparel picks instead of displaying the duplicate-scan error', async () => {
  mockNavigate.mockClear();
  const errors = jest.spyOn(console, 'error').mockImplementation(() => {});
  const store = createStore(rootReducer);
  store.dispatch(setUserDetails({ id: 'scan-user', email: 'scan@example.com', isBodyScanned: false }));
  const query = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  (signupService.storeImage as jest.Mock).mockRejectedValueOnce({ response: {
    status: 409, data: { message: 'You already have a saved body scan.' },
  } });
  render(<Provider store={store}><QueryClientProvider client={query}>
    <SignUpCamera type="body" />
  </QueryClientProvider></Provider>);

  fireEvent.click(screen.getByText('Capture photo'));
  fireEvent.click(screen.getByText('Capture photo'));
  fireEvent.click(screen.getByText('Confirm photo'));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith('/home/suggestion?type=Apparel', { replace: true }));
  expect(store.getState().signup.errorMessage).toBeNull();
  query.clear(); errors.mockRestore();
});
