/* eslint-disable react-hooks/exhaustive-deps */
import { useDispatch, useSelector } from "react-redux";
import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import CreateAccount from "./CreateAccount";
import OtpVerification from "./otpVerification";
import SubscriptionPlans from "./subscriptionPlans";
import Scan from "./scan";
import { initializeSignUpState } from "../../redux/signup/SignupActions";
import CONSTANTS from "../../utils/constants/CONSTANTS";
import SignupSuccess from "./signupSuccess";
import CategoryPage from "./categoryPage";
import { interestCataloguePath } from "../../utils/catalogueInterests";

const SignUp = () => {
  const dispatch = useDispatch();
  const location = useLocation();
  let currentForm = useSelector((state: any) => state.signup.currentForm);

  useEffect(() => {
    currentForm = currentForm || dispatch(initializeSignUpState());
    // currentForm = CONSTANTS.SIGN_UP_SUCCESS; // remove once developemnet is over on this page
  }, []);

  const requestedPath = location.state?.cataloguePath;
  const cataloguePath = typeof requestedPath === "string" && /^\/home\/(?:suggestion|catalogue)(?:\?|$)/.test(requestedPath)
    ? requestedPath
    : interestCataloguePath(location.state?.scanInterest);
  if (cataloguePath) {
    return <Scan type="body" cataloguePath={cataloguePath} />;
  }
  if (location.state?.showSubscriptionPlans === true || new URLSearchParams(location.search).get("plans") === "1") {
    return <SubscriptionPlans />;
  }
  if (location.state?.startBodyScan === true) {
    return <Scan type="body" chooseInterests />;
  }

  return (
    <>
      {currentForm === CONSTANTS.SIGN_UP_BASIC_INFO ? <CreateAccount /> : ""}
      {currentForm === CONSTANTS.SIGN_UP_OTP_VERIFICATION ? (
        <OtpVerification />
      ) : (
        ""
      )}
      {currentForm === CONSTANTS.SIGN_UP_SUBSCRIPTION ? (
        <SubscriptionPlans />
      ) : (
        ""
      )}
      {currentForm === CONSTANTS.SIGN_UP_BODY_SCANNING ? (
        <Scan type="body" />
      ) : (
        ""
      )}
      {currentForm === CONSTANTS.SIGN_UP_FACE_SCANNING ? (
        <Scan type="face" />
      ) : (
        ""
      )}
      {currentForm === CONSTANTS.SIGN_UP_SUCCESS ? <SignupSuccess /> : ""}
      {currentForm === CONSTANTS.SIGN_UP_CATEGORIES ? <CategoryPage /> : ""}
    </>
  );
};
export default SignUp;
