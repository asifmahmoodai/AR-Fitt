import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from 'react-query';
import { AdminProvider } from '../../context/adminContext';
import { adminService } from '../../services/admin.service';
import { analyzeEyewearPhoto } from '../../utils/eyewearPhoto';
import ProductManagement from './ProductManagement';

jest.mock('../../services/admin.service', () => ({
  adminService: {
    getProducts: jest.fn(async () => []), getCategories: jest.fn(async () => []), getStores: jest.fn(async () => []),
    createProduct: jest.fn(async () => ({ id: 'new-glasses' })), uploadProductImage: jest.fn(async () => ({})),
  },
}));
jest.mock('../../utils/eyewearPhoto', () => ({ analyzeEyewearPhoto: jest.fn() }));
test('a selected glasses photo supplies the saved try-on settings', async () => {
  (adminService.getProducts as jest.Mock).mockResolvedValue([]);
  (adminService.getCategories as jest.Mock).mockResolvedValue([]);
  (adminService.getStores as jest.Mock).mockResolvedValue([]);
  (adminService.createProduct as jest.Mock).mockResolvedValue({ id: 'new-glasses', name: 'Demo Glasses' });
  (adminService.uploadProductImage as jest.Mock).mockResolvedValue({});
  const createObjectURL = jest.fn(() => 'blob:glasses');
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = jest.fn();
  (analyzeEyewearPhoto as jest.Mock).mockResolvedValue({
    frame: 'rectangle', color: '#50192a', lens: 'dark', tint: '#20232a',
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } });
  const { container } = render(<QueryClientProvider client={queryClient}>
    <AdminProvider><ProductManagement /></AdminProvider>
  </QueryClientProvider>);
  fireEvent.click(await screen.findByRole('button', { name: 'Add product' }));
  fireEvent.change(screen.getByRole('textbox', { name: /product name/i }), { target: { value: 'Demo Glasses' } });
  const image = new File(['photo'], 'glasses.jpg', { type: 'image/jpeg' });
  const input = container.ownerDocument.querySelector('input#image-upload')!;
  fireEvent.change(input, { target: { files: [image] } });
  await waitFor(() => expect(queryClient.getQueryState(
    ['admin-eyewear-photo', 'blob:glasses', 'Demo Glasses'],
  )?.status).toBe('success'));
  expect(screen.queryByLabelText('Frame style')).toBeNull();
  expect(screen.queryByLabelText('Lens finish')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Preview try-on' })).toBeNull();
  expect(screen.queryByText('Photo settings are available to apply.')).toBeNull();
  expect(screen.queryByLabelText('Frame color')).toBeNull();
  expect(screen.queryByLabelText('Lens tint')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Create Product' }));
  await waitFor(() => expect(adminService.uploadProductImage).toHaveBeenCalledWith('new-glasses', image));
  expect(adminService.createProduct).toHaveBeenCalledWith(expect.objectContaining({
    lensId: 'arfitt-eyewear:rectangle,#50192a,dark,#20232a',
  }));
});
