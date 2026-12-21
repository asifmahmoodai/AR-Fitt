import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  IconButton,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import CloseRounded from "@mui/icons-material/CloseRounded";
import PersonOutlineRounded from "@mui/icons-material/PersonOutlineRounded";
import { DateValidationError } from "@mui/x-date-pickers/models";
import { Dayjs } from "dayjs";
import AuthBirthDateField from "./authBirthDateField";
import { FormEvent, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import {
  setGuestBodyScanFailure,
  setGuestBodyScanSuccess,
  setGuestDetails,
  setGuestFaceScanFailure,
  setGuestFaceScanSuccess,
} from "../redux/signup/SignupActions";
import { useMutation } from "react-query";
import signupService from "../services/signup.service";
import HTTPService from "../services/base.service";
import CONSTANTS from "../utils/constants/CONSTANTS";

interface GuestLoginCardFieldProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  returnPath?: string;
}

const fieldStyles = {
  "& .MuiOutlinedInput-root": {
    minHeight: 52,
    borderRadius: "10px",
    color: "#183534",
    fontFamily: "inherit",
    "& fieldset": { borderColor: "#bac9c8" },
    "&:hover fieldset": { borderColor: "#708986" },
    "&.Mui-focused fieldset": { borderColor: "#0c6b64" },
    "&.Mui-error fieldset": { borderColor: "#b3261e" },
  },
};

const GuestLoginCard = ({ open, setOpen, returnPath = "/home" }: GuestLoginCardFieldProps) => {
  const [gender, setGender] = useState("");
  const [dob, setDob] = useState<Dayjs | null>(null);
  const [dobError, setDobError] = useState<DateValidationError>(null);
  const navigate = useNavigate();
  const dispatch = useDispatch();

  const { mutate: guestSignup, isLoading, isError, reset } = useMutation(
    (details: { gender: string; dob: string }) =>
      signupService.guestSignup(details),
    {
      onSuccess: (res) => {
        dispatch(setGuestDetails(res.data.message));
        dispatch(
          res.data.message.isFaceScanned
            ? setGuestFaceScanSuccess()
            : setGuestFaceScanFailure("")
        );
        dispatch(
          res.data.message.isBodyScanned
            ? setGuestBodyScanSuccess()
            : setGuestBodyScanFailure("")
        );

        const token = res.headers[CONSTANTS.ACCESS_TOKEN];
        if (token) {
          localStorage.setItem(CONSTANTS.ACCESS_TOKEN, token);
          HTTPService.setToken(token);
        }
        navigate(returnPath, { replace: true });
      },
    }
  );

  const canSubmit = Boolean(gender && dob?.isValid() && !dobError && !isLoading);

  const handleClose = () => {
    if (isLoading) return;
    reset();
    setOpen(false);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (canSubmit && dob) guestSignup({ gender, dob: dob.format("YYYY-MM-DD") });
  };

  return (
    <Dialog
      open={open}
      onClose={handleClose}
      aria-labelledby="guest-login-title"
      aria-describedby="guest-login-description"
      maxWidth={false}
      PaperProps={{
        sx: {
          width: { xs: "calc(100% - 32px)", sm: 440 },
          maxWidth: "none",
          m: 2,
          borderRadius: { xs: "20px", sm: "24px" },
          bgcolor: "#fff",
          color: "#183534",
          fontFamily: "Montserrat, sans-serif",
          boxShadow: "0 24px 80px rgba(16, 46, 43, 0.24)",
        },
      }}
      BackdropProps={{ sx: { bgcolor: "rgba(14, 32, 34, 0.59)" } }}
    >
      <Box
        sx={{ position: "relative", bgcolor: "#edf7f4", px: { xs: 3, sm: 4 }, py: 3 }}
      >
        <IconButton
          autoFocus
          aria-label="Close guest login"
          onClick={handleClose}
          disabled={isLoading}
          sx={{
            position: "absolute",
            top: 16,
            right: 16,
            color: "#305954",
            "&.Mui-focusVisible": { outline: "2px solid #0c6b64" },
          }}
        >
          <CloseRounded />
        </IconButton>
        <Box
          aria-hidden="true"
          sx={{
            display: "grid",
            placeItems: "center",
            width: 44,
            height: 44,
            mb: 2,
            borderRadius: "12px",
            bgcolor: "#d7ece5",
            color: "#07545a",
          }}
        >
          <PersonOutlineRounded />
        </Box>
        <Typography
          id="guest-login-title"
          component="h2"
          sx={{ fontFamily: "inherit", fontSize: 28, fontWeight: 700, lineHeight: 1.25 }}
        >
          Guest Login
        </Typography>
        <Typography
          id="guest-login-description"
          sx={{ mt: 1, color: "#44625e", fontFamily: "inherit", fontSize: 14, lineHeight: 1.6 }}
        >
          Enter your gender and date of birth to continue.
        </Typography>
      </Box>

      <Stack
        component="form"
        onSubmit={handleSubmit}
        spacing={2}
        aria-busy={isLoading}
        sx={{
          px: { xs: 3, sm: 4 },
          py: 3,
          "& label": { display: "block", mb: 0.75, fontSize: 14, fontWeight: 600 },
        }}
      >
        <Box>
          <Box component="label" htmlFor="guest-gender">Gender</Box>
          <TextField
            select
            required
            fullWidth
            id="guest-gender"
            value={gender}
            onChange={(event) => setGender(event.target.value)}
            SelectProps={{ native: true, displayEmpty: true }}
            disabled={isLoading}
            sx={{
              ...fieldStyles,
              "& .MuiSelect-select": { color: gender ? "inherit" : "#526a67" },
            }}
          >
            <option value="" disabled>Select gender</option>
            <option value="Female">Female</option>
            <option value="Male">Male</option>
          </TextField>
        </Box>
        <Box>
          <Box component="label" htmlFor="guest-dob">Date of birth</Box>
          <AuthBirthDateField
            id="guest-dob"
            value={dob}
            error={dobError}
            onChange={setDob}
            onError={setDobError}
            disabled={isLoading}
          />
        </Box>
        {isError && (
          <Alert severity="error">
            Couldn’t continue as a guest. Please try again.
          </Alert>
        )}
        <Button
          type="submit"
          disabled={!canSubmit}
          variant="contained"
          disableElevation
          endIcon={
            isLoading ? <CircularProgress color="inherit" size={18} /> : <ArrowForwardRounded />
          }
          sx={{
            minHeight: 50,
            borderRadius: "10px",
            bgcolor: "#07545a",
            fontFamily: "inherit",
            fontSize: 14,
            fontWeight: 700,
            textTransform: "none",
            "&:hover": { bgcolor: "#06474c" },
            "&.Mui-focusVisible": { outline: "2px solid #0c6b64", outlineOffset: 3 },
            "&.Mui-disabled": { bgcolor: "#e6eeed", color: "#526a67" },
          }}
        >
          {isLoading ? "Signing in…" : "Continue as guest"}
        </Button>
      </Stack>
    </Dialog>
  );
};

export default GuestLoginCard;
