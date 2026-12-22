import { useEffect, useState } from "react";
import { Apple, GetApp, InstallMobile, OpenInNew } from "@mui/icons-material";
import { getIOSAppRelease, IOSAppRelease } from "../../services/appRelease.service";
import DownloadLayout from "./DownloadLayout";

const openApp = { label: "Open ARFitt", description: "Open ARFitt on your iPhone and sign in.", icon: <Apple /> };

const appStoreSteps = [
  { label: "Open App Store", description: "Open the ARFitt listing from your iPhone.", icon: <OpenInNew /> },
  { label: "Tap Get", description: "Start the download from the listing.", icon: <GetApp /> },
  { label: "Confirm installation", description: "Follow the App Store prompt if asked to confirm.", icon: <InstallMobile /> },
  openApp,
];

const testFlightSteps = [
  { label: "Open the invitation", description: "Tap Join TestFlight beta on your iPhone.", icon: <OpenInNew /> },
  { label: "Get TestFlight", description: "Install Apple's TestFlight app if prompted.", icon: <GetApp /> },
  { label: "Install the beta", description: "Accept the invitation and tap Install in TestFlight.", icon: <InstallMobile /> },
  openApp,
];

export default function DownloadIPhone() {
  const [release, setRelease] = useState<IOSAppRelease | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(false);
    getIOSAppRelease(controller.signal)
      .then(result => setRelease(result))
      .catch(() => { if (!controller.signal.aborted) setError(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);

  const isBeta = release?.channel === "testflight";

  return (
    <DownloadLayout platform="iPhone" icon={<Apple />}
      actionLabel={isBeta ? "Join TestFlight beta" : "Open App Store"}
      href={release?.url}
      status={release ? (isBeta ? "Beta available through TestFlight." : "Available on the App Store.") : "The iPhone app is coming soon."}
      loading={loading} error={error} onRetry={() => setAttempt(value => value + 1)}
      steps={isBeta ? testFlightSteps : appStoreSteps} />
  );
}
