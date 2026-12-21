import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import IKawnGarmentCamera from './IKawnGarmentCamera';
import { createCloudTryOnSession, getPersonalTryOnAccess } from '../services/tryOn.service';
import { getIKawnReference, makeOutfitReference, prepareIKawn } from '../utils/ikawnMirror';

jest.mock('../services/tryOn.service', () => ({
  createCloudTryOnSession: jest.fn(),
  getPersonalTryOnAccess: jest.fn(),
}));
jest.mock('../utils/ikawnMirror', () => ({
  ...jest.requireActual('../utils/ikawnMirror'),
  getIKawnReference: jest.fn(),
  makeOutfitReference: jest.fn(),
  prepareIKawn: jest.fn(),
}));

test.each([false, true])('opens and stops iKawn without recording or showing a download (outfit=%s)', async outfit => {
  const stopTrack = jest.fn();
  const camera = { getTracks: () => [{ stop: stopTrack }] };
  const getUserMedia = jest.fn().mockResolvedValue(camera);
  const oldMedia = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  const oldUUID = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { randomUUID: () => 'cloud-test-connection' } });
  const remote = {};
  const capture = jest.fn();
  const oldRecorder = Object.getOwnPropertyDescriptor(globalThis, 'MediaRecorder');
  Object.defineProperty(globalThis, 'MediaRecorder', { configurable: true, value: capture });
  const play = jest.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue();
  const disconnect = jest.fn().mockResolvedValue(undefined);
  const image = new Blob(['garment'], { type: 'image/png' });
  const bottom = new Blob(['trousers'], { type: 'image/png' });
  const composite = new Blob(['outfit'], { type: 'image/jpeg' });
  (makeOutfitReference as jest.Mock).mockClear().mockResolvedValue(composite);
  const queued = { status: 'queued', session_id: 'provider-id' };
  (getPersonalTryOnAccess as jest.Mock).mockResolvedValue({ outcome: 'allowed' });
  (createCloudTryOnSession as jest.Mock).mockResolvedValue(queued);
  const connect = jest.fn().mockResolvedValue({ disconnect });
  (prepareIKawn as jest.Mock).mockResolvedValue({ createMirrorClient: jest.fn(options => ({
    connect: async (source: unknown, opts: { onRemoteStream(stream: unknown): void }) => {
      expect(await options.sessionProvider({ queue: true })).toBe(queued);
      opts.onRemoteStream(remote);
      return connect(source, opts);
    },
  })) });
  const app = render(<IKawnGarmentCamera photos={[]} cleanedGarment={image} cleanedBottom={outfit ? bottom : undefined} />);
  try {
    expect(screen.queryByRole('button', { name: 'Start cloud preview' })).toBeNull();
    await waitFor(() => expect(connect).toHaveBeenCalledWith(camera, expect.objectContaining({
      capability: 'tryon', referenceImage: outfit ? composite : image,
    })));
    if (outfit) {
      expect(makeOutfitReference).toHaveBeenCalledWith(image, bottom, expect.any(AbortSignal));
      expect(connect.mock.calls[0][1].prompt).toMatch(/replace both/i);
    } else {
      expect(makeOutfitReference).not.toHaveBeenCalled();
    }
    expect(getIKawnReference).not.toHaveBeenCalled();
    expect(createCloudTryOnSession).toHaveBeenCalledWith(undefined, 'cloud-test-connection', true, expect.any(AbortSignal));
    const video = app.container.querySelector('video')!;
    Object.defineProperty(video, 'videoWidth', { value: 640 });
    fireEvent.playing(video);
    expect(video.srcObject).toBe(remote);
    fireEvent.click(screen.getByRole('button', { name: 'Stop preview' }));
    expect(screen.queryByRole('link', { name: 'Download video' })).toBeNull();
    expect(capture).not.toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalledTimes(1);
    expect(stopTrack).toHaveBeenCalledTimes(1);
  } finally {
    app.unmount();
    play.mockRestore();
    if (oldRecorder) Object.defineProperty(globalThis, 'MediaRecorder', oldRecorder);
    else Reflect.deleteProperty(globalThis, 'MediaRecorder');
    if (oldMedia) Object.defineProperty(navigator, 'mediaDevices', oldMedia);
    else Reflect.deleteProperty(navigator, 'mediaDevices');
    if (oldUUID) Object.defineProperty(globalThis, 'crypto', oldUUID);
    else Reflect.deleteProperty(globalThis, 'crypto');
  }
});


test('outfit reference keeps both pieces centered with a small gap between them', async () => {
  const actual = jest.requireActual<typeof import('../utils/ikawnMirror')>('../utils/ikawnMirror');
  const image = { width: 256, height: 256, close: jest.fn() };
  const oldBitmap = Object.getOwnPropertyDescriptor(globalThis, 'createImageBitmap');
  const decode = jest.fn().mockResolvedValue(image);
  Object.defineProperty(globalThis, 'createImageBitmap', { configurable: true, value: decode });
  const pixels = new Uint8ClampedArray(256 * 256 * 4).fill(255);
  for (let y = 48; y < 208; y += 1) {
    for (let x = 64; x < 192; x += 1) pixels[(y * 256 + x) * 4] = 30;
  }
  const drawImage = jest.fn();
  const context = {
    drawImage, fillRect: jest.fn(), getImageData: () => ({ data: pixels }),
  } as unknown as CanvasRenderingContext2D;
  const getContext = jest.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context);
  const jpeg = new Blob(['outfit'], { type: 'image/jpeg' });
  const toBlob = jest.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(jpeg));
  const top = new Blob(['shirt']);
  const bottom = new Blob(['pants']);
  try {
    expect(await actual.makeOutfitReference(top, bottom, new AbortController().signal)).toBe(jpeg);
    expect(decode.mock.calls).toEqual([[top], [bottom]]);
    const [upper, lower] = drawImage.mock.calls.filter(args => args.length === 9);
    expect(upper[1]).toBeGreaterThan(0);
    expect(upper[2]).toBeGreaterThan(0);
    expect(lower[6]).toBe(upper[6] + upper[8] + 8);
    expect(image.close).toHaveBeenCalledTimes(2);
  } finally {
    getContext.mockRestore();
    toBlob.mockRestore();
    if (oldBitmap) Object.defineProperty(globalThis, 'createImageBitmap', oldBitmap);
    else Reflect.deleteProperty(globalThis, 'createImageBitmap');
  }
});
