import { useCallback, useEffect, useState } from "react";
import { Android, GetApp, InstallMobile, Settings } from "@mui/icons-material";
import { AppRelease, formatApkSize, getApkDownloadUrl, getPublicAppRelease } from "../../services/appRelease.service";
import DownloadLayout from "./DownloadLayout";

const steps = [
  { label: "Download APK", description: "Download the ARFitt APK to your Android device.", icon: <GetApp /> },
  { label: "Open file", description: "Open the APK from your notifications or file manager.", icon: <InstallMobile /> },
  { label: "Allow installation", description: "If prompted, allow your browser to install the APK in Settings.", icon: <Settings /> },
  { label: "Open ARFitt", description: "Tap Install, then open ARFitt and sign in.", icon: <Android /> },
];

export default function DownloadApp() {
  const [release, setRelease] = useState<AppRelease | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const loadRelease = useCallback(async () => {
    setLoading(true);
    setError(false);
    try { setRelease(await getPublicAppRelease()); }
    catch { setError(true); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void loadRelease(); }, [loadRelease]);

  return (
    <DownloadLayout platform="Android" icon={<Android />} actionLabel="Download APK"
      href={release ? getApkDownloadUrl(release) : undefined} fileName="ARFitt.apk"
      status={release ? `Version ${release.version} ? ${formatApkSize(release.size)} ? Free download` : "The Android app is coming soon."}
      loading={loading} error={error} onRetry={loadRelease} steps={steps} />
  );
}
