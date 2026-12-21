// src/components/CameraPopUp.tsx

import React from "react";
import { Modal, Fade, Box, IconButton, Typography } from "@mui/material";
import CatalogPhotoCamera from "./CatalogPhotoCamera";
import type { CatalogFit } from "../utils/catalogFit";
import type { AccessoryPreview } from "../utils/accessoryTryOn";
import AccessoryCamera from "./AccessoryCamera";
import IKawnGarmentCamera from "./IKawnGarmentCamera";
import { isFabricFit } from "../utils/fabricSettings";

interface CameraPopUpProps {
  open: boolean;
  cloudProductId?: string;
  cleanedGarment?: Blob;
  cleanedBottom?: Blob;
  bottomPhotos?: string[];
  autoGarmentFit?: boolean;
  onClose: () => void;
  onUnavailable?: () => void;
  accessory?: AccessoryPreview;
  photos: string[];
  fit?: CatalogFit;
  productName: string;
  productCategory?: string;
  preservePhoto?: boolean;
  preparedPhoto?: HTMLCanvasElement;
}

const CameraPopUp: React.FC<CameraPopUpProps> = ({
  open, cloudProductId, cleanedGarment, onClose, onUnavailable = onClose, accessory, photos, fit,
  productName, productCategory, cleanedBottom, bottomPhotos, autoGarmentFit, preservePhoto = false, preparedPhoto,
}) => {
  return (
    <Modal
      open={open}
      onClose={onClose}
      aria-label="Try On"
      aria-describedby="camera-pop-up-for-try-on"
      className="flex items-center justify-center"
    >
      <Fade in={open}>
        <Box
          className="
            relative flex flex-col gap-4
            
            w-full max-sm:w-full sm:w-[80%] md:w-[60%] lg:w-[55%] xl:w-[40%]
            max-h-[100dvh] overflow-y-auto overflow-x-hidden
            rounded-xl bg-black
          "
        >
          <Typography color="white" sx={{ px: 2, pt: 1.5, pr: 8 }}>{productName}</Typography>
          {open && (cloudProductId || (!accessory && isFabricFit(fit))
            ? <IKawnGarmentCamera productId={cloudProductId} fit={autoGarmentFit ? undefined : fit}
              productName={productName} productCategory={productCategory}
              cleanedBottom={cleanedBottom} bottomPhotos={bottomPhotos}
              photos={photos} preparedPhoto={preparedPhoto} cleanedGarment={cleanedGarment} />
            : accessory ? <AccessoryCamera onUnavailable={onUnavailable} preview={accessory} photos={photos} />
            : (fit === 'bag' || fit === 'shoes') && <CatalogPhotoCamera onUnavailable={onUnavailable}
              photos={photos} fit={fit} preservePhoto={preservePhoto} preparedPhoto={preparedPhoto} />)}

          {/* A simple close button overlay */}
          <Box className="absolute top-4 right-4">
            <IconButton onClick={onClose} aria-label="Close Try On" className="bg-black bg-opacity-10">
              <svg
                className="w-6 h-6 text-gray-500"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </IconButton>
          </Box>
        </Box>
      </Fade>
    </Modal>
  );
};

export default CameraPopUp;
