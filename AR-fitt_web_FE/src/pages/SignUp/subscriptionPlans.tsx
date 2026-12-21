import { useEffect } from "react";
import { Alert, Button, CircularProgress, Grid, Stack, Typography } from "@mui/material";
import { useDispatch, useSelector } from "react-redux";
import ContentArea from "../../components/contentArea";
import AssetSection from "../../components/assetSection";
import SubscriptionCard from "../../components/subscriptionCard";
import { setCurrentForm, setErrorMsg, setSubscriptionSuccess } from "../../redux/signup/SignupActions";
import CONSTANTS from "../../utils/constants/CONSTANTS";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { isTokenValid } from "../../utils/helpers/auth";
import { compareSubscriptionPlans, referenceSubscriptionPlans } from "../../utils/subscriptionPlans";
import type { RootState } from "../../redux/rootReducer";
import { useQuery } from "react-query";
import type { SubscriptionPlanPrice } from "../../services/signup.service";
import signupService from "../../services/signup.service";

const planAppearance = {
  Monthly: { color: "purple", icon: "/assets/images/signUp/subscriptionPlan2.png" },
  Quarterly: { color: "primaryLight", icon: "/assets/images/signUp/subscriptionPlan3.png" },
  Yearly: { color: "primaryLight", icon: "/assets/images/signUp/subscriptionPlan3.png" },
} as const;

const priceFreshnessMs = 60_000;
const priceRetentionMs = 10 * 60_000;
const returnKey = "arfitt.plans-return-to";

function storedPrices(key: string) {
  try {
    const entry = JSON.parse(sessionStorage.getItem(key) ?? "null");
    if (!entry || !Array.isArray(entry.prices) || !Number.isFinite(entry.savedAt) ||
      Date.now() - entry.savedAt > priceRetentionMs || !compareSubscriptionPlans(entry.prices).length) return undefined;
    return entry as { prices: SubscriptionPlanPrice[]; savedAt: number };
  } catch {
    return undefined;
  }
}

function validReturnPath(value: unknown): value is string {
  return typeof value === "string" && /^\/(?:home|product)(?:\/|\?|$)/.test(value) && !value.includes("\\");
}

const SubscriptionPlans = () => {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const session_id = searchParams.get("session_id") ?? "";
  const token = localStorage.getItem(CONSTANTS.ACCESS_TOKEN);
  const { id, email } = useSelector((state: RootState) => state.signup.userDetails);
  const signedIn = Boolean(token && isTokenValid(token) && email);
  const cacheKey = "arfitt.subscription-prices:" + (id ?? email);
  const cached = signedIn ? storedPrices(cacheKey) : undefined;
  const returningFromPayment = searchParams.get("plans") === "1";
  const requestedReturn = location.state?.plansReturnTo;
  useEffect(() => {
    dispatch(setErrorMsg(null));
  }, [dispatch]);

  useEffect(() => {
    if (validReturnPath(requestedReturn)) sessionStorage.setItem(returnKey, requestedReturn);
  }, [requestedReturn]);

  function backToApp() {
    const destination = validReturnPath(requestedReturn) ? requestedReturn
      : returningFromPayment ? sessionStorage.getItem(returnKey) : undefined;
    navigate(validReturnPath(destination) ? destination : "/home", { replace: true });
  }

  const prices = useQuery(["subscription-plans", id ?? email], async ({ signal }) => {
    const latest = await signupService.getSubscriptionPlans(token!, signal);
    if (compareSubscriptionPlans(latest).length) {
      try {
        sessionStorage.setItem(cacheKey, JSON.stringify({ prices: latest, savedAt: Date.now() }));
      } catch {
        // Browser storage is optional; the in-memory query still works.
      }
    }
    return latest;
  }, {
    enabled: signedIn,
    retry: false,
    staleTime: priceFreshnessMs,
    cacheTime: priceRetentionMs,
    initialData: cached?.prices,
    initialDataUpdatedAt: cached?.savedAt,
    refetchOnWindowFocus: false,
  });
  const plans = prices.data ? compareSubscriptionPlans(prices.data) : [];
  const showReferencePrices = signedIn && (prices.isError || (prices.isSuccess && plans.length === 0));
  const loadingPrices = signedIn && prices.isLoading;
  const displayed = showReferencePrices || loadingPrices ? referenceSubscriptionPlans : plans;
  const displayPlans = (['Monthly', 'Yearly', 'Quarterly'] as const).flatMap(title => displayed.filter(plan => plan.title === title));

  const { refetch: getSubscriptionStatus } = useQuery(
    "getSubscriptionStatus",
    async () => signupService.getSubscriptionStatus(email, dispatch, session_id),
    {
      onSuccess: (res: any) => {
        if (res.data.messageCode === "user_not_subscribed" && session_id) {
          dispatch(setCurrentForm(CONSTANTS.SIGN_UP_SUBSCRIPTION));
          dispatch(setErrorMsg(res.data.message));
        } else if (res.data.messageCode === "user_subscribed" && session_id) {
          dispatch(setSubscriptionSuccess());
          dispatch(setErrorMsg(""));
          dispatch(setCurrentForm(CONSTANTS.SIGN_UP_SUCCESS));
          navigate("/signup", { replace: true });
        }
      },

      enabled: false,
    }
  );

  useEffect(() => {
    if (!signedIn) {
      dispatch(setCurrentForm(CONSTANTS.SIGN_UP_BASIC_INFO));
      navigate("/login", { replace: true });
      return;
    }
    dispatch(setCurrentForm(CONSTANTS.SIGN_UP_SUBSCRIPTION));
    if (session_id) void getSubscriptionStatus();
  }, [dispatch, getSubscriptionStatus, navigate, session_id, signedIn]);

  useEffect(() => {
    if (!signedIn) return;
    const connection = document.createElement("link");
    connection.rel = "preconnect";
    connection.href = "https://checkout.stripe.com";
    document.head.append(connection);
    return () => connection.remove();
  }, [signedIn]);

  return (
    <Grid container direction="row" xs={12} className="w-screen h-screen relative">
      <AssetSection
        backgroundSrc="/assets/images/signUp/subscriptionPlansBg.png"
        modelsSrc="/assets/images/signUp/subscriptionPlansModels.png"
      />
      <ContentArea title="Subscription Plans" onBack={backToApp}>
        {displayPlans.length > 0 && <Grid className="w-full flex flex-wrap justify-center items-center mt-6 gap-3 px-4">
          {displayPlans.map(plan => <SubscriptionCard key={plan.title} title={plan.title} comparison={plan} loadingPrice={loadingPrices}
            {...planAppearance[plan.title]} />)}
        </Grid>}
        {loadingPrices && <Stack direction="row" spacing={2} alignItems="center" role="status" sx={{ mt: 4 }}>
          <CircularProgress size={22} /> <Typography>Loading subscription prices...</Typography>
        </Stack>}
        {showReferencePrices && <Alert severity="warning" sx={{ mt: 3, mx: 2, mb: 3 }}
          action={<Button onClick={() => void prices.refetch()} disabled={prices.isFetching}>Retry</Button>}>
          The cards show example prices. Live checkout is temporarily unavailable.
        </Alert>}
      </ContentArea>
    </Grid>
  );
};
export default SubscriptionPlans;
