import { useEffect, useRef, useState } from 'react';
import type { Landmark, NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { CatalogFit } from '../utils/catalogFit';
import { loadShoePhoto } from '../utils/shoePhoto';
import { loadCatalogPhoto } from '../utils/catalogPhoto';
import { loadOutlinedGarmentPhoto, loadCollaredShirtOverlay } from '../utils/garmentPhotoReference';

const wasm = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';
const model = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

type PhotoFit = Extract<CatalogFit, 'shoes' | 'bag' | 'top' | 'dress' | 'skirt' | 'pants' | 'shorts'>;

export function pantsPhotoFacesCamera(pose: Landmark[] | undefined, wasFacing: boolean) {
  const left = pose?.[23], right = pose?.[24];
  if (!left || !right) return false;
  const x = left.x - right.x, z = left.z - right.z;
  const span = Math.hypot(x, z);
  return span > .1 && x / span > (wasFacing ? .48 : .65);
}

type ShoePhoto = NonNullable<Awaited<ReturnType<typeof loadShoePhoto>>>;

export function drawCatalogPhoto(ctx: CanvasRenderingContext2D, image: HTMLCanvasElement, kind: PhotoFit, pose: NormalizedLandmark[], shoe?: ShoePhoto, preservePhoto = false) {
  const { width, height } = ctx.canvas;
  const point = (i: number) => {
    const p = pose[i];
    return p && p.visibility >= 0.35 && Number.isFinite(p.x) && Number.isFinite(p.y)
      ? { x: p.x * width, y: p.y * height } : undefined;
  };
  const left = point(23), right = point(24);
  const span = (a: {x: number; y: number}, b: {x: number; y: number}) => Math.hypot(a.x - b.x, a.y - b.y);
  const stamp = (x: number, y: number, w: number, h: number, rotation: number, offset: number,
    sx = 0, sy = 0, sw = image.width, sh = image.height, center = .5) => {
    if (w < 4 || h < 4) return false;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    // Counter the camera mirror so printed artwork keeps its original orientation.
    if (kind === 'top' || preservePhoto) ctx.scale(-1, 1);
    ctx.drawImage(image, sx, sy, sw, sh, -w * center, offset * h, w, h);
    ctx.restore();
    return true;
  };
  if (kind === 'bag') {
    const hand = point(16) ?? point(15);
    if (!hand) return false;
    const w = left && right ? span(left, right) * 0.88 : width * 0.19;
    return stamp(hand.x, hand.y, w, w * image.height / image.width, 0, -0.08);
  }
  if (kind === 'shoes') {
    return [[25, 27, 29, 31], [26, 28, 30, 32]].map(([knee, ankle, heel, toe], index) => {
      const foot = point(ankle), tip = point(toe);
      if (!foot || !tip) return false;
      if (!shoe) {
        const w = span(foot, tip) * 1.7;
        return stamp((foot.x + tip.x) / 2, (foot.y + tip.y) / 2, w, w * image.height / image.width, 0, -.55);
      }
      const back = point(heel) ?? foot;
      const shin = point(knee);
      const length = span(back, tip);
      const shinLength = shin ? span(shin, foot) : length;
      const projected = Math.max(length, shinLength * .38);
      if (projected < 4) return false;
      // MediaPipe marks points inside the heel and toes. Extend beyond them
      // and use the ankle's offset to cover the upper in a three-quarter view.
      const direction = length >= 2
        ? { x: (tip.x - back.x) / length, y: (tip.y - back.y) / length }
        : { x: 0, y: 1 };
      const across = { x: direction.y, y: -direction.x };
      const ankleOffset = (foot.x - back.x) * across.x + (foot.y - back.y) * across.y;
      const upper = Math.max(-projected * .42, Math.min(projected * .42, ankleOffset));
      const rear = projected * .10;
      const height = projected * 1.20 / shoe.footLength;
      const width = Math.max(height * image.width / image.height * 1.10, shinLength * .34) + Math.abs(upper) * .85;
      ctx.save();
      ctx.translate(back.x - direction.x * rear + across.x * upper * .40,
        back.y - direction.y * rear + across.y * upper * .40);
      ctx.rotate(Math.atan2(-direction.x, direction.y));
      if (index === 1) ctx.scale(-1, 1);
      ctx.drawImage(image, -width / 2, -height * shoe.heelY, width, height);
      ctx.restore();
      return true;
    }).some(Boolean);
  }
  const upper = kind === 'top' || kind === 'dress';
  const a = upper ? point(11) : left;
  const b = upper ? point(12) : right;
  if (!a || !b) return false;
  const [first, second] = a.x < b.x ? [a, b] : [b, a];
  const leftAnkle = kind === 'pants' ? point(27) : undefined;
  const rightAnkle = kind === 'pants' ? point(28) : undefined;
  if (kind === 'pants' && (!leftAnkle || !rightAnkle)) return false;
  const legLength = leftAnkle && rightAnkle && left && right ? (span(left, leftAnkle) + span(right, rightAnkle)) / 2 : undefined;
  const anchorWidth = span(first, second) * (upper ? 1.5 : kind === 'pants' ? 1.7 : 1.33);
  const aspect = image.width / image.height;
  const w = preservePhoto && legLength ? legLength * 1.10 * aspect : anchorWidth;
  return stamp((first.x + second.x) / 2, (first.y + second.y) / 2, w,
    !preservePhoto && legLength ? legLength * 1.10 : w / aspect,
    Math.atan2(second.y - first.y, second.x - first.x), upper ? -.14 : -.09);
}

export default function CatalogPhotoCamera({ photos, fit, onUnavailable, referenceFallback = false, sleeves, preparedPhoto, preservePhoto = false }: {
  onUnavailable?: () => void; photos: string[]; fit: PhotoFit; referenceFallback?: boolean; sleeves?: 'short' | 'long';
  preparedPhoto?: HTMLCanvasElement; preservePhoto?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const photo = useRef<HTMLCanvasElement>();
  const shoe = useRef<ShoePhoto>();
  const [status, setStatus] = useState('Starting live preview…');
  const [photoError, setPhotoError] = useState(false);
  const [hasFrame, setHasFrame] = useState(false);
  const [cameraError, setCameraError] = useState(false);
  useEffect(() => {
    const abort = new AbortController();
    photo.current = undefined;
    shoe.current = undefined;
    setPhotoError(false);
    const load = async () => {
      if (preparedPhoto) return preparedPhoto;
      if (preservePhoto) return loadCatalogPhoto(photos, abort.signal);
      if (fit === 'shoes') {
        const cutout = await loadShoePhoto(photos, abort.signal);
        if (cutout && !abort.signal.aborted) {
          shoe.current = cutout;
          return cutout.canvas;
        }
      }
      const shirt = fit === 'top' && await loadCollaredShirtOverlay(photos, abort.signal, sleeves);
      if (shirt) return shirt;
      const outlined = (fit === 'top' || fit === 'pants') && await loadOutlinedGarmentPhoto(photos, abort.signal);
      return outlined || loadCatalogPhoto(photos, abort.signal);
    };
    void load().then(result => {
      if (abort.signal.aborted) return;
      photo.current = result;
      setPhotoError(!result);
      if (!result) onUnavailable?.();
    });
    return () => abort.abort();
  }, [photos, fit, onUnavailable, sleeves, preparedPhoto, preservePhoto]);
  useEffect(() => {
    const feed = video.current!;
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || !navigator.mediaDevices?.getUserMedia) {
      setCameraError(true);
      setStatus('Camera access requires HTTPS or localhost.');
      return;
    }
    const surface = ctx.canvas;
    let closed = false, frame = 0, previousFrame = -1, previousTime = -Infinity;
    let stream: MediaStream | undefined, tracker: PoseLandmarker | undefined;
    let pose: NormalizedLandmark[] | undefined;
    let pantsFacing = false;
    let painted = false;
    const stop = () => {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(frame);
      tracker?.close();
      stream?.getTracks().forEach(track => track.stop());
      feed.srcObject = null;
    };
    const paint = (now: number) => {
      if (closed || !tracker) return;
      try {
        if (feed.readyState >= 2 && feed.videoWidth) {
          if (surface.width !== feed.videoWidth || surface.height !== feed.videoHeight) {
            surface.width = feed.videoWidth;
            surface.height = feed.videoHeight;
          }
          if (feed.currentTime !== previousFrame && now - previousTime > 38) {
            tracker.detectForVideo(feed, now, result => {
              if (fit === 'pants' || fit === 'shorts') pantsFacing = pantsPhotoFacesCamera(result.worldLandmarks[0], pantsFacing);
              const old = pose;
              pose = result.landmarks[0]?.map((point, index) => old && old[index].visibility > 0.35
                ? { ...point, x: old[index].x * 0.4 + point.x * 0.6, y: old[index].y * 0.4 + point.y * 0.6 } : point);
            });
            previousFrame = feed.currentTime;
            previousTime = now;
          }
          ctx.drawImage(feed, 0, 0, surface.width, surface.height);
          if (!painted) { painted = true; setHasFrame(true); }
          const pants = fit === 'pants' || fit === 'shorts';
          const visible = photo.current && pose && (!pants || pantsFacing) && drawCatalogPhoto(ctx, photo.current, fit, pose, shoe.current, preservePhoto);
          setStatus(!photo.current ? 'Preparing product photo…' : visible ? '' :
            fit === 'bag' ? 'Keep your hand in view.' : fit === 'shoes' ? 'Step back until your legs and feet are in view.' : fit === 'top' || fit === 'dress'
              ? 'Keep both shoulders in view.' : pose && !pantsFacing
                ? 'Face the camera for the 2D pants preview.' : 'Step back until your hips and legs are in view.');
        }
        frame = requestAnimationFrame(paint);
      } catch { stop(); setCameraError(true); setStatus('Live tracking stopped. Reopen Try On to retry.'); }
    };
    const start = async () => {
      try {
        const camera = await navigator.mediaDevices.getUserMedia({ audio: false, video: {
          facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 },
        } });
        if (closed) { camera.getTracks().forEach(track => track.stop()); return; }
        stream = camera;
        feed.srcObject = stream;
        await feed.play();
        const { FilesetResolver, PoseLandmarker: Tracker } = await import('@mediapipe/tasks-vision');
        const vision = await FilesetResolver.forVisionTasks(wasm);
        if (closed) return;
        const result = await Tracker.createFromOptions(vision, { baseOptions: { modelAssetPath: model, delegate: 'CPU' }, runningMode: 'VIDEO', numPoses: 1 });
        if (closed) { result.close(); return; }
        tracker = result;
        frame = requestAnimationFrame(paint);
      } catch (error) {
        if (!closed) {
          stop();
          setCameraError(true);
          if (referenceFallback && stream) {
            setStatus('Live body tracking could not start. Showing the catalog photo.');
          } else if (referenceFallback && error instanceof DOMException && error.name === 'NotAllowedError') {
            setStatus('Allow camera access and reopen Try On for a live preview.');
          } else {
            setStatus('Could not start live try-on. Check camera permission and reopen Try On.');
          }
        }
      }
    };
    void start();
    return stop;
  }, [fit, referenceFallback, preservePhoto]);
  const showReference = referenceFallback && (!hasFrame || photoError || cameraError);
  return <div className="bg-black text-white">
    <video ref={video} hidden muted playsInline />
    {showReference && photos[0] && <img src={photos[0]} alt="Catalog garment photo" className="mx-auto block max-h-[54dvh] object-contain" />}
    <canvas ref={canvas} width={640} height={480} className={showReference ? 'hidden' : 'block max-h-[65dvh] w-full object-contain'}
      style={{ transform: 'scaleX(-1)' }} aria-label="Live product preview" />
    {(photoError || status) && <p className="px-4 pb-2 text-sm" role="status">{photoError ? 'This product photo could not be prepared for live try-on.' : status}</p>}
  </div>;
}
