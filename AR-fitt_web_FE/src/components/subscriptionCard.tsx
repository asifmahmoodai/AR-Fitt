/* eslint-disable @typescript-eslint/no-redeclare */
import { useEffect, useState } from "react";
import { Button, CircularProgress, Grid } from "@mui/material";
import { isAxiosError } from "axios";
import { useDispatch, useSelector } from "react-redux";
import { setErrorMsg } from "../redux/signup/SignupActions";
import { useIsMutating, useMutation } from "react-query";
import signupService from "../services/signup.service";
import { RootState } from "../redux/rootReducer";
import "../styles/signupStyles.css";
import type { SubscriptionPlanComparison } from '../utils/subscriptionPlans';

interface SubscriptionCard {
  title: string;
  color?: string;
  icon?: string;
  price?: string;
  comparison?: SubscriptionPlanComparison;
  loadingPrice?: boolean;
}

const checkoutMutationKey = "subscription-checkout";

const SubscriptionCard: React.FC<SubscriptionCard> = ({
  color = 'primaryLight',
  icon,
  title,
  price,
  comparison,
  loadingPrice = false,
}) => {
  const dispatch = useDispatch();
  const email = useSelector((state: RootState) => state.signup.userDetails?.email);
  const checkoutPending = useIsMutating({ mutationKey: checkoutMutationKey }) > 0;

  const colorVariants = {
    pink: " bg-pink",
    purple: "bg-purple",
    primaryLight: "bg-primaryLight",
  };
  const colorTextVariants = {
    pink: " text-pink",
    purple: "text-purple",
    primaryLight: "text-primaryLight",
  };

  const getUnitPrice = (title: string) => {
    if (title === "One Time") return "/Session";
    else if (title === "Monthly") return "/Month";
    else if (title === "Quarterly") return "/Quarter";
    else if (title === "Yearly") return "/Year";
  };

  const getPriceId = () => {
    if (comparison) return comparison.priceID;
    if (title === "One Time")
      return process.env.REACT_APP_ONE_TIME_PLAN_PRICE_ID;
    else if (title === "Monthly")
      return process.env.REACT_APP_MONTHLY_PLAN_PRICE_ID;
    else if (title === "Quarterly")
      return process.env.REACT_APP_QUARTERLY_PLAN_PRICE_ID;
    else return process.env.REACT_APP_YEARLY_PLAN_PRICE_ID;
  };
  const [redirecting, setRedirecting] = useState(false);
  const { mutate: createSubscription, isLoading, reset } = useMutation(
    checkoutMutationKey,
    async (priceId: string) => {
      const response = await signupService.createSubscription(email, priceId);
      const destination = new URL(response.data?.message?.checkout_session_url);
      if (destination.protocol !== "https:") {
        throw new Error("Invalid checkout URL");
      }
      return destination.href;
    },
    {
      onSuccess: (url) => {
        setRedirecting(true);
        window.location.assign(url);
      },
      onError: (error) => {
        const response = isAxiosError<{ message?: string }>(error) ? error.response : undefined;
        const message = response?.status === 401
          ? "Please sign in again to subscribe."
          : response?.data?.message;
        dispatch(setErrorMsg(
          typeof message === "string" && message
            ? message
            : "We couldn't open checkout. Please try again."
        ));
      },
    }
  );

  useEffect(() => {
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) {
        reset();
        setRedirecting(false);
      }
    };
    window.addEventListener("pageshow", restore);
    return () => window.removeEventListener("pageshow", restore);
  }, [reset]);

  const opening = isLoading || redirecting;
  const handleClick = () => {
    if (checkoutPending || opening || loadingPrice) return;
    if (!email) {
      dispatch(setErrorMsg("Please sign in again to subscribe."));
      return;
    }
    const priceId = getPriceId()?.trim();
    if (!priceId) {
      dispatch(setErrorMsg(`Checkout for the ${title} plan is currently unavailable.`));
      return;
    }
    dispatch(setErrorMsg(null));
    createSubscription(priceId);
  };
  return (
    <Grid
      direction="column"
      className="shadow-xl xs:h-[120px] xs:w-[160px] md:h-[370px] lg:w-[200px] ml-2 lg:ml-4 xs:mb-4 md:mb-0 rounded-[15px] flex justify-start align-center"
    >
      <Grid
        className={`${
          (colorVariants as any)[color]
        } xs:h-[50px] md:h-[50px] w-[100%] rounded-t-[15px] text-white font-Montserrat font-bold flex justify-center items-center `}
      >
        {title}
      </Grid>
      <Grid item className="xs:hidden md:flex justify-center h-[37%]">
        {" "}
        <img alt="subscription" src={icon} className="scale-[55%]" />
      </Grid>
      <p className="xs:hidden md:flex  justify-center m-0 font-Montserrat text-[#747474]">
        From
      </p>
      <Grid
        direction="row"
        className={`${
          (colorTextVariants as any)[color]
        } m-0  font-Montserrat flex justify-center items-center`}
      >
        <p className="font-normal m-0 text-3xl md:text-4xl flex">
          {" "}
          {loadingPrice ? "—" : comparison?.total ?? `£${price}`}
        </p>

        <p className="flex self-end">{getUnitPrice(title)}</p>
      </Grid>
      <Button
        className={`${
          (colorVariants as any)[color]
        } text-contrastText drop-shadow-lg w-[90%] xs:h-[30px] md:h-[15%]`}
        variant="contained"
        style={{
          fontFamily: "Montserrat",
          margin: "5%",
          borderRadius: "10px",
        }}
        onClick={handleClick}
        disabled={checkoutPending || opening || loadingPrice || Boolean(comparison && !comparison.priceID)}
        disableRipple
        aria-busy={opening}
        startIcon={opening ? <CircularProgress size={15} color="inherit" /> : undefined}
        sx={{ whiteSpace: "nowrap", minHeight: 34, '&.Mui-disabled': { backgroundColor: '#e8e9eb', color: '#51555b', boxShadow: 'none' } }}
        aria-label={`Subscribe to ${title.toLowerCase()}`}
      >
        {loadingPrice ? "Loading price" : opening ? "Opening..." : comparison && !comparison.priceID ? "Checkout unavailable" : "Subscribe"}
      </Button>{" "}
    </Grid>
  );
};

export default SubscriptionCard;
