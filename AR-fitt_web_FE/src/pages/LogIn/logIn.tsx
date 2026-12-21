import { guestPreviewUsedKey } from '../../services/tryOn.service';
import { FormEvent, useEffect, useState } from "react";
import { Link as RouterLink, useLocation, useNavigate } from "react-router-dom";
import { useDispatch } from "react-redux";
import { useMutation } from "react-query";
import { Alert, Button, Divider, Link, Stack, Typography } from "@mui/material";
import ArrowForwardRounded from "@mui/icons-material/ArrowForwardRounded";
import AuthPage from "../../components/authPage";
import {
  AuthPasswordField,
  AuthTextField,
  authButtonStyles,
  authLinkStyles,
} from "../../components/authFormFields";
import GuestLoginCard from "../../components/guestLoginCard";
import {
  registerUserStart,
  setCurrentForm,
  setErrorMsg,
  setGuestDetails,
  setUserDetails,
} from "../../redux/signup/SignupActions";
import CONSTANTS from "../../utils/constants/CONSTANTS";
import HTTPService from "../../services/base.service";
import loginService from "../../services/login.service";
import { isGuestSession, isTokenValid } from "../../utils/helpers/auth";
import { tryOnReturnPath } from "../../utils/productLink";

const LogIn = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const destination = tryOnReturnPath(location.state) ?? "/home";
  const guestTrialEnded = location.state?.guestTrialEnded === true;
  const dispatch = useDispatch();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [guestLoginOpen, setGuestLoginOpen] = useState(false);

  const { mutate: login, isLoading } = useMutation(
    () => loginService.login(email.trim(), password),
    {
      onSuccess: (res) => {
        dispatch(registerUserStart());
        dispatch(setUserDetails(res.data.message));
        dispatch(setGuestDetails({}));

        const token = res.headers[CONSTANTS.ACCESS_TOKEN];
        if (token) {
          localStorage.setItem(CONSTANTS.ACCESS_TOKEN, token);
          HTTPService.setToken(token);
        }
        if (!res.data.message.isVerified) {
          dispatch(setCurrentForm(CONSTANTS.SIGN_UP_OTP_VERIFICATION));
          navigate("/signup", { state: location.state });
        } else {
          dispatch(setCurrentForm(CONSTANTS.SIGN_UP_BASIC_INFO));
          navigate(destination, { replace: true });
        }
      },
      onError: (err: any) => {
        const message = err?.response?.data?.message;
        setError(typeof message === "string" && message ? message : "Unable to sign in. Please try again.");
      },
    }
  );

  useEffect(() => {
    const token = localStorage.getItem(CONSTANTS.ACCESS_TOKEN);
    if (isTokenValid(token)) {
      if (!isGuestSession(token)) navigate(destination, { replace: true });
      return;
    }
    dispatch(setErrorMsg(null));
    Object.keys(localStorage).forEach((key) => {
      if (key !== guestPreviewUsedKey && !key.startsWith("recommendedColors_")) localStorage.removeItem(key);
    });
    sessionStorage.clear();
  }, [destination, dispatch, navigate]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isLoading) return;
    setError("");
    login();
  };

  return (
    <AuthPage
      title="Let's sign you in."
      backgroundSrc="/assets/images/logIn/logInBg.png"
      modelsSrc="/assets/images/logIn/logInModels.png"
      formWidth={468}
    >
      <Stack component="form" onSubmit={handleSubmit} aria-busy={isLoading} spacing={2} useFlexGap>
        {guestTrialEnded && <Alert severity="info">Your free guest previews are used up. Sign in to continue.</Alert>}
        {error && <Alert severity="error" sx={{ borderRadius: "10px" }}>{error}</Alert>}
        <AuthTextField
          id="login-email"
          label="Email address"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
        <AuthPasswordField
          id="login-password"
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
        <Link
          component={RouterLink}
          to="/forgot-password"
          underline="hover"
          sx={{ ...authLinkStyles, alignSelf: "flex-end", fontSize: 14 }}
        >
          Forgot password?
        </Link>
        <Button
          type="submit"
          variant="contained"
          disableElevation
          endIcon={<ArrowForwardRounded />}
          disabled={isLoading}
          sx={authButtonStyles}
        >
          {isLoading ? "Signing in…" : "Sign in"}
        </Button>
        {!guestTrialEnded && (
          <Button
            type="button"
            variant="outlined"
            disabled={isLoading}
            onClick={() => {
              if (isGuestSession(localStorage.getItem(CONSTANTS.ACCESS_TOKEN))) navigate(destination);
              else setGuestLoginOpen(true);
            }}
            sx={authButtonStyles}
          >
            Continue as guest
          </Button>
        )}
      </Stack>
      <Divider sx={{ my: 3, borderColor: "#e4edea" }} />
      <Typography sx={{ textAlign: "center", color: "#44625e", fontFamily: "inherit", fontSize: 14 }}>
        New to ARFitt?{" "}
        <Link
          component={RouterLink}
          to="/signup"
          state={location.state}
          underline="hover"
          onClick={() => dispatch(setCurrentForm(CONSTANTS.SIGN_UP_BASIC_INFO))}
          sx={authLinkStyles}
        >
          Create an account
        </Link>
      </Typography>
      <GuestLoginCard open={guestLoginOpen} setOpen={setGuestLoginOpen} returnPath={destination} />
    </AuthPage>
  );
};

export default LogIn;
