import { FormEvent, useEffect, useState } from "react";
import { Link as RouterLink, useLocation, useNavigate } from "react-router-dom";
import { useDispatch, useSelector } from "react-redux";
import { AnyAction } from "redux";
import { ThunkDispatch } from "redux-thunk";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Divider,
  FormControlLabel,
  Link,
  Stack,
  Typography,
} from "@mui/material";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import { DateValidationError } from "@mui/x-date-pickers/models";
import { Dayjs } from "dayjs";
import PhoneInput from "react-phone-input-2";
import "react-phone-input-2/lib/high-res.css";
import AuthPage from "../../components/authPage";
import AuthBirthDateField from "../../components/authBirthDateField";
import {
  AuthField,
  AuthPasswordField,
  AuthTextField,
  authButtonStyles,
  authLinkStyles,
} from "../../components/authFormFields";
import { RootState } from "../../redux/rootReducer";
import {
  registerUserStartAsync,
  setCurrentForm,
  setErrorMsg,
} from "../../redux/signup/SignupActions";
import CONSTANTS from "../../utils/constants/CONSTANTS";
import { tryOnReturnPath } from "../../utils/productLink";

const fieldRow = {
  display: "grid",
  gridTemplateColumns: { xs: "minmax(0, 1fr)", sm: "repeat(2, minmax(0, 1fr))" },
  gap: 2,
};

const phoneStyles = {
  "& .react-tel-input": { fontFamily: "inherit" },
  "& .react-tel-input .form-control": {
    boxSizing: "border-box",
    height: 50,
    width: "100%",
    border: "1px solid #bac9c8",
    borderRadius: "10px",
    color: "#183534",
    fontFamily: "inherit",
    fontSize: "16px",
  },
  "& .react-tel-input .form-control:hover": { borderColor: "#708986" },
  "& .react-tel-input:focus-within .form-control": {
    borderColor: "#0c6b64",
    boxShadow: "inset 0 0 0 1px #0c6b64",
  },
  "& .react-tel-input .flag-dropdown": {
    m: "1px",
    border: 0,
    borderRadius: "9px 0 0 9px",
    bgcolor: "#edf7f4",
  },
  "& .react-tel-input .selected-flag": { borderRadius: "9px 0 0 9px" },
  "& .react-tel-input .country-list": {
    maxWidth: "calc(100vw - 76px)",
    border: "1px solid #d8e6e3",
    borderRadius: "12px",
  },
  "& .react-tel-input .country-list .country:hover, & .react-tel-input .country-list .country.highlight": {
    bgcolor: "#edf7f4",
  },
};

const passwordRequirements = (value: string) => {
  if (value.length < 8) return "Use at least 8 characters.";
  if (!/[!@#$%^&*(),.?":{}|<>]/.test(value)) return "Use at least one special character.";
  return "";
};

const CreateAccount = () => {
  const dispatch = useDispatch<ThunkDispatch<RootState, unknown, AnyAction>>();
  const location = useLocation();
  const navigate = useNavigate();
  const errorMessage = useSelector((state: RootState) => state.signup.errorMessage);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [dialCode, setDialCode] = useState("44");
  const [gender, setGender] = useState("");
  const [dob, setDob] = useState<Dayjs | null>(null);
  const [dobError, setDobError] = useState<DateValidationError>(null);
  const [agreed, setAgreed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const passwordError = password ? passwordRequirements(password) : "";
  const passwordsMatch = password === confirmPassword;
  const confirmationError = confirmPassword && !passwordsMatch ? "Passwords do not match." : "";

  useEffect(() => {
    dispatch(setCurrentForm(CONSTANTS.SIGN_UP_BASIC_INFO));
    dispatch(setErrorMsg(null));
  }, [dispatch]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) return;

    if (!firstName.trim() || !lastName.trim() || !email.trim() || !gender) {
      dispatch(setErrorMsg("Please fill in the required fields."));
      return;
    }
    if (!phone || phone === dialCode) {
      dispatch(setErrorMsg("Enter your phone number."));
      return;
    }
    if (!dob?.isValid() || dobError) {
      dispatch(setErrorMsg("Enter a valid date of birth."));
      return;
    }
    if (!password || passwordError || !passwordsMatch) {
      dispatch(setErrorMsg("Check your password and confirmation."));
      return;
    }
    if (!agreed) {
      dispatch(setErrorMsg("Please agree to the Terms and Privacy Policy."));
      return;
    }

    setIsSubmitting(true);
    try {
      const user = await dispatch(registerUserStartAsync(
        {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          password,
          phone,
          gender,
          dob: dob.format("YYYY-MM-DD"),
        },
        setErrorMsg
      ));
      if (user?.isVerified) navigate(tryOnReturnPath(location.state) ?? "/home", { replace: true });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthPage
      title="Create Account"
      backgroundSrc="/assets/images/signUp/basicInfoBg.png"
      modelsSrc="/assets/images/signUp/basicInfoModels.png"
      formWidth={610}
    >
      <Stack component="form" onSubmit={handleSubmit} aria-busy={isSubmitting} spacing={2} useFlexGap>
        {errorMessage && (
          <Alert severity="error" sx={{ borderRadius: "10px" }}>
            {typeof errorMessage === "string"
              ? errorMessage
              : "Unable to create your account. Check your details and try again."}
          </Alert>
        )}
        <Box sx={fieldRow}>
          <AuthTextField
            id="signup-first-name"
            label="First name"
            autoComplete="given-name"
            value={firstName}
            onChange={(event) => setFirstName(event.target.value)}
            required
          />
          <AuthTextField
            id="signup-last-name"
            label="Last name"
            autoComplete="family-name"
            value={lastName}
            onChange={(event) => setLastName(event.target.value)}
            required
          />
        </Box>
        <AuthTextField
          id="signup-email"
          label="Email address"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <Box sx={fieldRow}>
          <AuthPasswordField
            id="signup-password"
            label="Password"
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={Boolean(passwordError)}
            helperText={passwordError || "8+ characters with a special character."}
            required
          />
          <AuthPasswordField
            id="signup-confirm-password"
            label="Confirm password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            error={Boolean(confirmationError)}
            helperText={confirmationError}
            required
          />
        </Box>
        <AuthField id="signup-phone" label="Phone number">
          <Box sx={phoneStyles}>
            <PhoneInput
              country="gb"
              specialLabel=""
              placeholder=""
              value={phone}
              inputProps={{ id: "signup-phone", name: "phone", autoComplete: "tel", required: true }}
              onChange={(value, country) => {
                setPhone(value);
                setDialCode("dialCode" in country ? country.dialCode : "");
              }}
            />
          </Box>
        </AuthField>
        <Box sx={fieldRow}>
          <AuthField id="signup-dob" label="Date of birth">
            <AuthBirthDateField
              id="signup-dob"
              value={dob}
              error={dobError}
              onChange={setDob}
              onError={setDobError}
              disabled={isSubmitting}
            />
          </AuthField>
          <AuthTextField
            id="signup-gender"
            label="Gender"
            select
            required
            value={gender}
            onChange={(event) => setGender(event.target.value)}
            SelectProps={{ native: true, displayEmpty: true }}
          >
            <option value="" disabled>Select gender</option>
            <option value="Female">Female</option>
            <option value="Male">Male</option>
          </AuthTextField>
        </Box>
        <FormControlLabel
          sx={{ m: 0, alignItems: "flex-start" }}
          control={
            <Checkbox
              checked={agreed}
              onChange={(event) => setAgreed(event.target.checked)}
              sx={{ p: 0.5, mr: 0.75, color: "#526f6a", "&.Mui-checked": { color: "#07545a" } }}
            />
          }
          label={
            <Typography sx={{ pt: 0.625, fontFamily: "Montserrat, sans-serif", fontSize: 14 }}>
              I agree to the{" "}
              <Link href="/terms-and-conditions" target="_blank" rel="noopener noreferrer" underline="hover" sx={authLinkStyles}>
                Terms and Privacy Policy
              </Link>
            </Typography>
          }
        />
        <Button
          type="submit"
          variant="contained"
          disableElevation
          disabled={isSubmitting}
          endIcon={<ArrowForwardRounded />}
          sx={authButtonStyles}
        >
          {isSubmitting ? "Creating account…" : "Create account"}
        </Button>
      </Stack>
      <Divider sx={{ my: 2.5, borderColor: "#e4edea" }} />
      <Typography sx={{ textAlign: "center", color: "#44625e", fontFamily: "inherit", fontSize: 14 }}>
        Already have an account?{" "}
        <Link component={RouterLink} to="/login" state={location.state} underline="hover" sx={authLinkStyles}>
          Sign in
        </Link>
      </Typography>
    </AuthPage>
  );
};

export default CreateAccount;
