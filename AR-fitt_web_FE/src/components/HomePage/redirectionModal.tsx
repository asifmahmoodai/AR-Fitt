import {
  Button,
  Dialog,
  DialogActions,
  DialogContentText,
  Grid,
} from "@mui/material";

interface RedirectionModalProps {
  open: boolean;
  onClose: () => void;
  onContinue: () => void;
}
const RedirectionModal = ({
  open,
  onClose,
  onContinue,
}: RedirectionModalProps) => {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-labelledby="scan-prompt-title"
      aria-describedby="scan-prompt-description"
      PaperProps={{
        className:
          "bg-[#F3F3F3] flex flex-col xs:pb-[30px] md:pb-[36px] xs:h-[250px] md:h-[225px] ",
      }}
    >
      {" "}
      <DialogActions>
        <Button
          autoFocus
          aria-label="Close"
          onClick={onClose}
        >
          <svg
            xmlns="http://www.w3.org/2000/svg"
            fill="none"
            viewBox="0 0 24 24"
            strokeWidth={1.5}
            stroke="black"
            className="size-6"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M6 18 18 6M6 6l12 12"
            />
          </svg>
        </Button>
      </DialogActions>
      <DialogContentText component="div" className="flex flex-col items-center justify-center">
        <h1 id="scan-prompt-title" className="font-Montserrat font-bold xs:text-xl md:text-2xl text-[#646464] flex justify-center ">
          Attention Required
        </h1>

        {/* Description*/}
        <Grid className="flex flex-col items-center justify-center w-3/4">
          <p id="scan-prompt-description" className="font-Montserrat text-sm flex justify-center text-center mt-0">
            Enable your camera to take a full-body photo for your fit suggestions.
          </p>

          {/* Continue Button */}
          <Button
            className="bg-primary text-white h-[40px] font-bold"
            variant="contained"
            disableElevation={true}
            style={{
              width: "157px",
              fontFamily: "Montserrat",
              borderRadius: "10px",
            }}
            onClick={onContinue}
          >
            Continue
          </Button>
        </Grid>
      </DialogContentText>
    </Dialog>
  );
};
export default RedirectionModal;
