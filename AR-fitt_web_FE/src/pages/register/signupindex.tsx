/* eslint-disable react-hooks/exhaustive-deps */
import { useDispatch, useSelector } from "react-redux";
import { useEffect } from "react";
import CreateAccount from "../SignUp/CreateAccount";
import OtpVerification from "../SignUp/otpVerification";
import SubscriptionPlans from "../SignUp/subscriptionPlans";
import Scan from "../SignUp/scan";
import { initializeSignUpState } from "../../redux/signup/SignupActions";
import CONSTANTS from "../../utils/constants/CONSTANTS";
import SignupSuccess from "../SignUp/signupSuccess";
import CategoryPage from "../SignUp/categoryPage";

const SignUp = () => {
  const dispatch = useDispatch();
  let currentForm = useSelector((state: any) => state.signup.currentForm);

  useEffect(() => {
    currentForm = currentForm || dispatch(initializeSignUpState());
    currentForm = CONSTANTS.SIGN_UP_SUCCESS; // remove once developemnet is over on this page
  }, []);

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
