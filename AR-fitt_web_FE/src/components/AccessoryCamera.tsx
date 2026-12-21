import { useEffect, useRef, useState } from 'react';
import type { Matrix, FaceLandmarker, NormalizedLandmark, PoseLandmarker } from '@mediapipe/tasks-vision';
import type { AccessoryPreview } from '../utils/accessoryTryOn';

const visionFiles = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';
const faceModel = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export default function AccessoryCamera({ preview, photos, onUnavailable }: { onUnavailable?: () => void; preview: AccessoryPreview; photos: readonly string[] }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState('Starting the camera preview…');
  const [aspect, setAspect] = useState(4 / 3);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) {
      setStatus('The browser could not start the camera preview.');
      setFailed(true);
      return;
    }

    const abort = new AbortController();
    let disposed = false;
    let stream: MediaStream | undefined;
    let tracker: FaceLandmarker | undefined;
    let poseTracker: PoseLandmarker | undefined;
    let pose: NormalizedLandmark[] | undefined;
    let lastPose = -Infinity;
    let scene: ReturnType<typeof import('../utils/accessoryScene').createAccessoryScene> | undefined;
    let animation = 0;
    let lastFrame = -1;
    let lastTrack = 0;
    let face: NormalizedLandmark[] | undefined;
    let faceMatrix: Matrix | undefined;
    let lastMessage: string | undefined;

    const stop = () => {
      abort.abort();
      cancelAnimationFrame(animation);
      stream?.getTracks().forEach(track => track.stop());
      video.srcObject = null;
      tracker?.close();
      tracker = undefined;
      poseTracker?.close();
      poseTracker = undefined;
      scene?.close();
      scene = undefined;
    };

    const fail = (error: unknown, fallback = 'Could not start the camera preview. Try again.') => {
      if (disposed) return;
      stop();
      const permissionDenied = error instanceof DOMException && error.name === 'NotAllowedError';
      setStatus(permissionDenied ? 'Allow camera access and try again.' : fallback);
      setFailed(true);
    };

    const drawFrame = (now: number) => {
      if (disposed || !tracker) return;
      try {
        if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA && video.videoWidth > 0) {
          if (video.currentTime !== lastFrame && now - lastTrack >= 33) {
            const result = tracker.detectForVideo(video, now);
            face = result.faceLandmarks[0];
            faceMatrix = result.facialTransformationMatrixes?.[0];
            if (poseTracker && now - lastPose >= 90) {
              lastPose = now;
              poseTracker.detectForVideo(video, now, result => { pose = result.landmarks[0]; });
            }
            lastFrame = video.currentTime;
            lastTrack = now;
          }
          const tracking = scene?.render(video, face, pose, now, faceMatrix);
          const message = !tracking ? 'Center your face in the camera.'
            : poseTracker && ![pose?.[11], pose?.[12]].every(point => point && point.visibility > .45)
              ? 'Keep both shoulders in view.' : '';
          if (message !== lastMessage) {
            lastMessage = message;
            setStatus(message);
          }
        }
        animation = requestAnimationFrame(drawFrame);
      } catch (error) {
        fail(error);
      }
    };

    const start = async () => {
      setStatus('Starting the camera preview…');
      setFailed(false);
      if (!navigator.mediaDevices?.getUserMedia) {
        fail(null, 'Camera preview requires a camera-enabled browser on HTTPS or localhost.');
        return;
      }
      try {
        const { FaceLandmarker: Tracker, PoseLandmarker: Pose, FilesetResolver } = await import('@mediapipe/tasks-vision');
        const { createAccessoryScene, needsShoulders } = await import('../utils/accessoryScene');
        if (disposed) return;
        const color = preview.kind === 'hat' && preview.style === 'cap' ? await import('../utils/catalogFabric')
          .then(({ loadCatalogFabric }) => loadCatalogFabric(photos, abort.signal, 'cap')) : undefined;
        if (disposed) return;
        // Each group of three directed MediaPipe edges gives one triangle.
        const faceTriangles = preview.kind === 'glasses'
          ? Tracker.FACE_LANDMARKS_TESSELATION.map(edge => edge.start) : undefined;
        scene = createAccessoryScene(canvas, preview, color, photos[0], faceTriangles);
        try {
          await scene.ready;
        } catch (error) {
          if (!disposed) onUnavailable?.();
          throw error;
        }
        if (disposed) return;
        const camera = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'user' }, width: { ideal: 640 }, height: { ideal: 480 } },
        });
        if (disposed) {
          camera.getTracks().forEach(track => track.stop());
          return;
        }
        stream = camera;
        video.srcObject = stream;
        await video.play();
        if (disposed) return;
        setAspect(video.videoWidth / video.videoHeight || 4 / 3);
        const files = await FilesetResolver.forVisionTasks(visionFiles);
        if (disposed) return;
        const model = await Tracker.createFromOptions(files, {
          baseOptions: { modelAssetPath: faceModel },
          runningMode: 'VIDEO',
          numFaces: 1,
          outputFacialTransformationMatrixes: preview.kind === 'hat' || preview.kind === 'glasses',
        });
        if (disposed) { model.close(); return; }
        tracker = model;
        if (needsShoulders(preview)) {
          const shoulders = await Pose.createFromOptions(files, {
            baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task' },
            runningMode: 'VIDEO', numPoses: 1,
          });
          if (disposed) { shoulders.close(); return; }
          poseTracker = shoulders;
        }
        animation = requestAnimationFrame(drawFrame);
      } catch (error) {
        fail(error);
      }
    };

    void start();
    return () => {
      disposed = true;
      stop();
    };
  }, [attempt, preview, photos, onUnavailable]);

  return (
    <div className="relative mx-auto bg-black" style={{ aspectRatio: aspect, width: `min(100%, ${65 * aspect}dvh)` }}>
      <video ref={videoRef} muted playsInline className="absolute inset-0 h-full w-full" style={{ transform: 'scaleX(-1)' }} />
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" style={{ transform: 'scaleX(-1)' }} aria-label="Live 3D accessory preview" />
      {status && <div className="absolute inset-x-0 bottom-0 flex flex-col items-center gap-2 bg-black/70 p-4 text-center text-white" role="status">
        <span>{status}</span>
        {failed && <button type="button" className="cursor-pointer rounded bg-white px-3 py-1 text-black" onClick={() => setAttempt(value => value + 1)}>Retry</button>}
      </div>}
    </div>
  );
}
