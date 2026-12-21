import '@testing-library/jest-dom';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from 'react-query';
import { MemoryRouter } from 'react-router-dom';
import PersonalTryOn from './PersonalTryOn';
import { cleanPersonalGarment, getPersonalTryOnAccess } from '../../services/tryOn.service';

jest.mock('react-redux', () => ({ useSelector: () => 'subscriber' }));
jest.mock('../../services/tryOn.service', () => ({ getPersonalTryOnAccess: jest.fn(), cleanPersonalGarment: jest.fn() }));
jest.mock('../../components/cameraPopUp', () => ({
  __esModule: true,
  default: ({ fit, cleanedGarment, cleanedBottom, autoGarmentFit, onClose }: {
    fit: string; cleanedGarment?: Blob; cleanedBottom?: Blob; autoGarmentFit?: boolean;
    onClose(): void;
  }) => (
    <div role="dialog" aria-label="Try On" data-auto-fit={autoGarmentFit}
      data-cleaned-garment={cleanedGarment?.type} data-cleaned-bottom={cleanedBottom?.type}>{fit}
      <button onClick={onClose}>Finish preview</button>
    </div>
  ),
}));

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, cacheTime: 0 } } });
  return render(<MemoryRouter><QueryClientProvider client={client}><PersonalTryOn /></QueryClientProvider></MemoryRouter>);
}

const getAccess = getPersonalTryOnAccess as jest.MockedFunction<typeof getPersonalTryOnAccess>;

test('checks subscription again before previewing the selected local photo', async () => {
  getAccess.mockResolvedValue({ outcome: 'allowed' });
  (cleanPersonalGarment as jest.Mock).mockResolvedValue(new Blob(['clean'], { type: 'image/webp' }));
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.createObjectURL = jest.fn(() => 'blob:personal-photo');
  URL.revokeObjectURL = jest.fn();
  const page = renderPage();
  try {
    const input = await screen.findByLabelText('Item photo');
    const file = new File(['photo'], 'shirt.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [file] } });
    expect(await screen.findByAltText('Selected item')).toHaveAttribute('src', 'blob:personal-photo');
    const start = screen.getByRole('button', { name: 'Start live try-on' });
    await waitFor(() => expect(start).toBeEnabled());
    fireEvent.click(start);
    expect(await screen.findByRole('dialog', { name: 'Try On' })).toHaveTextContent(/^top/);
    expect(getAccess).toHaveBeenCalledTimes(2);
  } finally {
    page.unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:personal-photo');
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  }
});


test('cleans two uploaded garments and shows the spinner over the source while waiting', async () => {
  getAccess.mockResolvedValue({ outcome: 'allowed' });
  const clean = cleanPersonalGarment as jest.Mock;
  let finishTop!: (value: Blob) => void;
  clean.mockImplementationOnce(() => new Promise<Blob>(resolve => { finishTop = resolve; }));
  clean.mockResolvedValueOnce(new Blob(['bottom'], { type: 'image/png' }));
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  let nextUrl = 0;
  URL.createObjectURL = jest.fn(() => 'blob:garment-' + ++nextUrl);
  URL.revokeObjectURL = jest.fn();
  const page = renderPage();
  try {
    const input = await screen.findByLabelText('Item photo');
    expect(screen.queryByLabelText('Item type')).toBeNull();
    fireEvent.change(input, { target: { files: [new File(['top'], 'shirt.png', { type: 'image/png' })] } });
    const preview = await screen.findByAltText('Selected item');
    expect(preview.parentElement).toContainElement(await screen.findByRole('progressbar', { name: 'Cleaning garment photo' }));
    fireEvent.change(screen.getByLabelText('Bottoms photo'), {
      target: { files: [new File(['bottom'], 'pants.png', { type: 'image/png' })] },
    });
    const start = screen.getByRole('button', { name: 'Start live try-on' });
    expect(start).toBeDisabled();
    finishTop(new Blob(['top'], { type: 'image/webp' }));
    await waitFor(() => expect(start).toBeEnabled());
    fireEvent.click(start);
    const camera = await screen.findByRole('dialog', { name: 'Try On' });
    expect(camera).toHaveAttribute('data-auto-fit', 'true');
    expect(camera).toHaveAttribute('data-cleaned-garment', 'image/webp');
    expect(camera).toHaveAttribute('data-cleaned-bottom', 'image/png');
    expect(clean).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('link', { name: 'Download video' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Finish preview' }));
    expect(screen.queryByRole('dialog', { name: 'Try On' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Download video' })).toBeNull();
  } finally {
    page.unmount();
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
  }
});
