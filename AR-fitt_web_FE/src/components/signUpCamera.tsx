import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Grid, CircularProgress } from "@mui/material";
import { Camera, CameraType } from "react-camera-pro";
import CameraTools from "./cameraTools";
import { useDispatch, useSelector } from "react-redux";
import {
  setBodyScanSuccess,
  setCurrentForm,
  setErrorMsg,
  setFaceScanSuccess,
  setGuestBodyScanSuccess,
  setGuestFaceScanSuccess,
  setGuestDetails,
  setUserDetails
} from "../redux/signup/SignupActions";
import { useMutation, useQueryClient } from "react-query";
import signupService from "../services/signup.service";
import { bodyScanStatusKey } from "../utils/bodyScanStatus";
import CONSTANTS from "../utils/constants/CONSTANTS";

interface SignUpCameraProps {
  type: string;
  cataloguePath?: string;
  chooseInterests?: boolean;
}

const SignUpCamera: React.FC<SignUpCameraProps> = ({ type, cataloguePath, chooseInterests }) => {
  const camera = useRef<CameraType>(null);
  const preview = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const queryClient = useQueryClient();
  const [imgSrc, setImgSrc] = useState<string>("");
  const [countdown, setCountdown] = useState<number>(0);
  const [triggerCountDown, setTriggerCountDown] = useState<boolean>(false);
  const [confirmation, setConfirmation] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const userDetails = useSelector((state: any) => state.signup.userDetails);
  const guestDetails = useSelector((state: any) => state.signup.guestDetails);
  const isGuest = !userDetails.email && Boolean(guestDetails.id);
  const scanStatusKey = bodyScanStatusKey(userDetails?.id || guestDetails?.id);
  const nextPath = cataloguePath ?? (chooseInterests ? "/categoryPage" : undefined);
  const { mutateAsync: storeImageAsync } = useMutation((image: string) =>
    signupService.storeImage(type, image, userDetails.email, isGuest ? guestDetails.id : undefined)
  );

  const handleConfirm = async () => {
    if (!imgSrc || isLoading) return;
    dispatch(setErrorMsg(null));
    setIsLoading(true);
    try {
      const { data } = await storeImageAsync(imgSrc);
      if (type === "body") queryClient.setQueryData(scanStatusKey, true);
      if (isGuest) {
        if (type === "body") {
          // The guest's generated email is not a registered-user session.
          dispatch(setGuestDetails({ ...guestDetails, recommendedSize: data.recommendedSize }));
          dispatch(setGuestBodyScanSuccess());
        } else {
          dispatch(setGuestFaceScanSuccess());
        }
      } else {
        dispatch(setUserDetails({ ...userDetails, ...(type === "body" ? data : {}) }));
        dispatch(type === "body" ? setBodyScanSuccess() : setFaceScanSuccess());
      }
      if (!cataloguePath) dispatch(setCurrentForm(CONSTANTS.SIGN_UP_BASIC_INFO));
      if (nextPath) {
        navigate(nextPath, { replace: true });
        return;
      }
      if (type === "body") {
        const params = new URLSearchParams({ type: "Apparel" });
        if (data.recommendedCategory) {
          params.set("categoryId", data.recommendedCategory.id);
          params.set("categoryName", data.recommendedCategory.name);
        }
        navigate(`/home/suggestion?${params}`);
      } else {
        navigate("/home");
      }
    } catch (error: any) {
      if (type === "body" && error?.response?.status === 409) {
        queryClient.removeQueries(scanStatusKey);
        if (!cataloguePath) dispatch(setCurrentForm(CONSTANTS.SIGN_UP_BASIC_INFO));
        navigate(nextPath ?? "/home/suggestion?type=Apparel", { replace: true });
        return;
      }
      const message = error?.response?.data?.message;
      dispatch(setErrorMsg(typeof message === "string" ? message : "We couldn't analyze this photo. Try again, take another photo, or choose Skip."));
    } finally {
      setIsLoading(false);
    }
  };

  const cameraReady = useCallback(() => {
    const video = preview.current?.querySelector("video");
    if (video && video.readyState >= 2 && video.videoWidth > 0) return true;
    dispatch(setErrorMsg("Wait for the camera preview before taking a photo. Check camera permissions if it stays blank."));
    return false;
  }, [dispatch]);

  const capturePhoto = useCallback(() => {
    if (!cameraReady()) return;
    try {
      const image = camera.current?.takePhoto();
      if (typeof image === "string" && image) {
        setImgSrc(image);
        dispatch(setErrorMsg(null));
      }
    } catch {
      dispatch(setErrorMsg("Could not capture the photo. Try again when the camera preview is visible."));
    }
  }, [cameraReady, dispatch]);

  const activateCamera = () => {
    dispatch(setErrorMsg(null));
    if (!navigator.mediaDevices?.getUserMedia) {
      dispatch(setErrorMsg("Camera access requires HTTPS or localhost and a camera-enabled browser."));
      return false;
    }
    setConfirmation(true);
    return true;
  };

  const handleCapturePhoto = () => {
    if (isLoading || imgSrc || triggerCountDown) return;
    if (!confirmation) {
      activateCamera();
      return;
    }
    capturePhoto();
  };

  const handleCancelClick = () => {
    if (countdown !== 0) {
      setImgSrc("");
      setTriggerCountDown(false);
      setCountdown(0);
    }
  };
  const handleRetryClick = () => {
    if (isLoading) return;
    setImgSrc("");
    dispatch(setErrorMsg(null));
  };
  const handleTimerClick = () => {
    if (isLoading || imgSrc || triggerCountDown) return;
    if (confirmation ? !cameraReady() : !activateCamera()) return;
    setCountdown(5);
    setTriggerCountDown(true);
  };
  useEffect(() => {
    if (!triggerCountDown) return;
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(value => value - 1), 1000);
      return () => clearTimeout(timer);
    }
    capturePhoto();
    setTriggerCountDown(false);
  }, [countdown, triggerCountDown, capturePhoto]);

  return (
    <Grid
      direction="column"
      className="xs:w-[320px] xl:w-[395px] xs:h-[406px] xl:h-[500px] mt-4 flex justify-start items-center"
    >
      <div ref={preview} className="relative h-[85%] w-[80%]">
        {!confirmation ? (
          <div className="rounded-[20px] h-[100%] px-[15px] bg-primary flex flex-col items-center justify-center">
            <p className="font-Montserrat font-bold text-white text-center">
              Camera Activation Required
            </p>
            <p className="font-Montserrat text-white text-center">
              {type === "body"
                ? "Step back until your head and feet are both visible. Use a clear, well-lit full-body photo for apparel suggestions."
                : "Take a clear, well-lit selfie for cosmetics."}
            </p>
          </div>
        ) : imgSrc ? (
          <img
            src={imgSrc}
            alt="captured scan"
            className="rounded-[20px] h-[100%] w-[100%]"
          />
        ) : (
          <>
            <div className="relative rounded-[20px] overflow-hidden h-[100%] w-[100%]">
              <Camera
                ref={camera}
                aspectRatio={type === "body" ? 3 / 4 : "cover"}
                facingMode="user"
                errorMessages={{
                  noCameraAccessible: "No camera device accessible. Please connect your camera or try a different browser.",
                  permissionDenied: "Permission denied. Please refresh and give camera permission.",
                  switchCamera: "It is not possible to switch camera to different one because there is only one video device accessible.",
                  canvas: "Canvas is not supported.",
                }}
              />
            </div>
            <img
              src={type === "body" ? "./assets/images/signUp/scanningSkeleton.png" : "./assets/images/signUp/scanningFaceSkeleton.png"}
              alt="skeleton"
              className={type === "body" ? "absolute top-0 left-[25%] w-[50%] h-[100%] scale-25 z-1" : "absolute top-0 w-[100%] h-[100%] scale-25 z-1 opacity-[10%]"}
            />
            {countdown !== 0 ? (
              <div className="absolute top-[41%] right-[41%] font-Bungee font-normal text-7xl leading-10 text-red-600">
                {countdown}
              </div>
            ) : (
              ""
            )}
          </>
        )}
        {isLoading && (
          <div className="absolute inset-0 bg-black bg-opacity-50 flex items-center justify-center z-10">
            <CircularProgress color="inherit" />
          </div>
        )}
      </div>
      <CameraTools
        cameraRef={camera}
        type={type}
        onCancel={handleCancelClick}
        onRetry={handleRetryClick}
        onCapture={handleCapturePhoto}
        onConfirm={handleConfirm}
        onSetTimer={handleTimerClick}
      />
    </Grid>
  );
};

export default SignUpCamera;
