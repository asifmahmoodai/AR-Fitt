import CONSTANTS from "../utils/constants/CONSTANTS";
import { isGuestSession } from "../utils/helpers/auth";
import type { CatalogFit } from '../utils/catalogFit';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createCloudTryOnSession, getPersonalTryOnAccess } from '../services/tryOn.service';
import { tryOnPrompt, getIKawnReference, makeOutfitReference, prepareIKawn } from '../utils/ikawnMirror';


export default function IKawnGarmentCamera({ productId, photos, preparedPhoto, cleanedGarment, cleanedBottom, bottomPhotos, fit, productName, productCategory }: {
  productId?: string;
  photos: string[];
  preparedPhoto?: HTMLCanvasElement;
  cleanedGarment?: Blob;
  cleanedBottom?: Blob;
  bottomPhotos?: string[];
  fit?: CatalogFit;
  productName?: string;
  productCategory?: string;
}) {
  const guest = Boolean(productId && isGuestSession(localStorage.getItem(CONSTANTS.ACCESS_TOKEN)));
  const outfit = Boolean(cleanedBottom || bottomPhotos?.length);
  const fullBody = outfit || ['pants', 'shorts', 'skirt', 'dress', 'shoes'].includes(fit ?? '') || !productId;
  const videoRef = useRef<HTMLVideoElement>(null);
  const cancel = useRef<(message?: string) => void>();
  const retryKey = useRef<string>();
  const [attempt, setAttempt] = useState(0);
  const [retry, setRetry] = useState(false);
  const remotePlaying = useRef<() => void>();
  const [active, setActive] = useState(false);
  const [remote, setRemote] = useState(false);
  const [status, setStatus] = useState('Checking Cloud Try On access...');
  const [needsPlay, setNeedsPlay] = useState(false);

  const play = useCallback(() => {
    const video = videoRef.current;
    if (!video) return;
    const source = video.srcObject;
    void video.play().then(() => {
      if (video.srcObject === source) setNeedsPlay(false);
    }).catch(() => {
      if (video.srcObject === source) setNeedsPlay(true);
    });
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof globalThis.crypto?.randomUUID !== 'function') {
      setStatus('Cloud Try On requires a camera-enabled browser on HTTPS or localhost.');
      return;
    }

    const controller = new AbortController();
    let disposed = false;
    let generatedStream: MediaStream | undefined;
    setActive(false);
    setRetry(false);
    let camera: MediaStream | undefined;
    let connection: { disconnect(): Promise<unknown> } | undefined;
    let stopped = false;
    let liveTimer: number | undefined;
    let sessionMessage: string | undefined;
    const stop = (message?: string) => {
      if (stopped) return;
      stopped = true;
      window.clearTimeout(startupTimer);
      window.clearTimeout(liveTimer);
      if (!connection) controller.abort();
      remotePlaying.current = undefined;
      camera?.getTracks().forEach(track => track.stop());
      video.srcObject = null;
      cancel.current = undefined;
      if (message) {
        setActive(false);
        setRemote(false);
        setNeedsPlay(false);
        setStatus(message);
        setRetry(true);
      }
      if (connection) {
        void connection.disconnect().then(receipt => {
          if (message && !disposed && !cancel.current && receipt && typeof receipt === 'object' &&
            'status' in receipt && receipt.status === 'ending') {
            setStatus('Camera stopped. iKawn is still confirming session shutdown.');
          }
        }).catch(() => {
          if (message && !disposed && !cancel.current) setStatus('Camera stopped. Cloud session shutdown could not be confirmed.');
        });
      }
    };
    const finish = (message: string) => stop(message);
    const startupTimer = window.setTimeout(() => finish('Cloud Try On took too long to start. Please try again.'), 330_000);
    let remainingMs: number | undefined;
    const startLimit = () => {
      window.clearTimeout(startupTimer);
      if (remainingMs !== undefined) {
        liveTimer ??= window.setTimeout(() => finish(guest ? 'Your free Try On time has ended. Sign in to continue.' : 'Your available Try On time has ended.'), remainingMs);
      }
    };
    remotePlaying.current = () => {
      if (!stopped && generatedStream && video.srcObject === generatedStream && video.videoWidth > 0) {
        startLimit();
        setStatus('Cloud Try On is live.');
      }
    };
    cancel.current = stop;

    const start = async () => {
      setStatus('Checking Cloud Try On access...');
      try {
        const access = await getPersonalTryOnAccess(controller.signal, true, Boolean(productId));
        if (stopped) return;
        if (access.outcome !== 'allowed') {
          stop();
          setStatus(access.outcome === 'cloud_not_configured'
            ? 'Cloud Try On is unavailable until the website administrator configures iKawn.'
            : access.outcome === 'verify' ? access.message
              : access.outcome === 'sign_in' ? 'Sign in to use iKawn Try On.'
                : 'iKawn Try On requires an active subscription.');
          return;
        }
      } catch {
        finish('Could not verify your subscription. Please try again.');
        return;
      }
      const requestKey = retryKey.current ?? globalThis.crypto.randomUUID();
      retryKey.current = requestKey;
      setActive(true);
      setRemote(false);
      setNeedsPlay(false);
      setStatus('Starting camera...');

      try {
        camera = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: fullBody ? 480 : 640 }, height: { ideal: fullBody ? 640 : 480 } }, audio: false,
        });
        if (stopped) { camera.getTracks().forEach(track => track.stop()); return; }
        video.srcObject = camera;
        play();
      } catch {
        finish('Could not start the camera. Check browser permissions and try again.');
        return;
      }

      try {
        setStatus('Loading product photo and iKawn...');
        const [sdk, mainReference, bottomReference] = await Promise.all([
          prepareIKawn().catch(() => {
            throw new Error('Could not load iKawn. Check your network connection and retry.');
          }),
          Promise.resolve(cleanedGarment ?? getIKawnReference(photos, controller.signal, preparedPhoto)).catch(() => {
            throw new Error('Could not load a supported product photo for iKawn.');
          }),
          cleanedBottom ?? (bottomPhotos?.length ? getIKawnReference(bottomPhotos, controller.signal).catch(() => {
            throw new Error('Could not load the saved bottoms photo for iKawn.');
          }) : undefined),
        ]);
        const referenceImage = bottomReference
          ? await makeOutfitReference(mainReference, bottomReference, controller.signal) : mainReference;
        if (stopped) return;
        const mirror = sdk.createMirrorClient({
          sessionProvider: async ({ queue = true }) => {
            try {
              const result = await createCloudTryOnSession(productId, requestKey, queue, controller.signal);
              if (result && typeof result === 'object' && 'arfitt_remaining_ms' in result &&
                typeof result.arfitt_remaining_ms === 'number' && result.arfitt_remaining_ms > 0) {
                remainingMs = result.arfitt_remaining_ms;
              }
              // A later deliberate start must use a new connection key.
              if (!stopped) retryKey.current = undefined;
              return result;
            } catch (error) {
              if (!stopped && error instanceof Error && error.name === 'CloudSessionEnded') retryKey.current = undefined;
              sessionMessage = error instanceof Error ? error.message : undefined;
              throw error;
            }
          },
          onError: () => finish(sessionMessage ?? 'The cloud connection stopped. You can try again.'),
          onQueue: ({ position, status: queueStatus }) => {
            if (!stopped) setStatus(queueStatus === 'admitted' ? 'Connecting to iKawn?' : `Waiting for cloud capacity (position ${position})?`);
          },
        });
        setStatus('Connecting to iKawn...');
        const live = await mirror.connect(camera, {
          capability: 'tryon',
          referenceImage,
          prompt: tryOnPrompt(fit, outfit, productId ? productName : undefined, productCategory),
          signal: controller.signal,
          onRemoteStream: stream => {
            if (stopped) return;
            generatedStream = stream;
            setRemote(true);
            setStatus('Waiting for the generated video...');
            video.srcObject = stream;
            play();
          },
        });
        if (stopped) { void live.disconnect().catch(() => {}); return; }
        connection = live;
      } catch (error) {
        const preparationError = error instanceof Error && /^(Could not load|Could not prepare|Could not encode)/.test(error.message)
          ? error.message : undefined;
        finish(sessionMessage ?? preparationError ?? 'iKawn could not start the live stream. Please try again.');
      }
    };

    void start();
    return () => {
      disposed = true;
      stop();
    };
  }, [attempt, guest, bottomPhotos, cleanedBottom, cleanedGarment, fit, fullBody, outfit, photos, play, preparedPhoto, productCategory, productId, productName]);

  return (
    <div id="camera-pop-up-for-try-on" className="space-y-3 text-white">
      {fullBody && <p>Step back until your whole outfit is visible, including the hem and ankles.</p>}
      <div className="relative w-full overflow-hidden bg-black" style={{ height: 'min(60dvh, 580px)' }}>
        <video ref={videoRef} className="absolute inset-0 h-full w-full object-contain"
          muted autoPlay playsInline controls={needsPlay}
          style={{ visibility: active ? 'visible' : 'hidden', transform: remote ? undefined : 'scaleX(-1)' }}
          onPlaying={() => remotePlaying.current?.()} />
      </div>
      <div role="status" className="text-sm">{status}</div>
      {active && needsPlay && <button type="button" className="rounded border px-3 py-1" onClick={play}>Play preview</button>}
      {active && <button type="button" className="rounded border px-3 py-1"
        onClick={() => cancel.current?.('Cloud preview stopped.')}>Stop preview</button>}
      {!active && retry && guest && <a href="/login" className="inline-block rounded border px-3 py-1">Sign in</a>}
      {!active && retry && <button type="button" className="rounded border px-3 py-1"
        onClick={() => setAttempt(value => value + 1)}>Try again</button>}
    </div>
  );
}
