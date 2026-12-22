import { FormEvent, useEffect, useState } from "react";
import { Link, Stack, TextField, Typography } from "@mui/material";
import { Apple } from "@mui/icons-material";
import { adminError, adminService } from "../../services/admin.service";
import { getIOSAppRelease, IOSAppRelease } from "../../services/appRelease.service";
import MobileReleaseCard, { ReleaseVersionField } from "./MobileReleaseCard";

export default function IOSReleaseManagement() {
  const [url, setUrl] = useState("");
  const [version, setVersion] = useState("");
  const [release, setRelease] = useState<IOSAppRelease | null>(null);
  const publishedUrl = release?.url ?? "";
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ severity: "success" | "error"; message: string }>();

  useEffect(() => {
    const controller = new AbortController();
    setLoadFailed(false);
    setLoading(true);
    getIOSAppRelease(controller.signal)
      .then(release => {
        setRelease(release);
        setUrl(release?.url ?? "");
        setVersion(release?.version ?? "");
      })
      .catch(() => { if (!controller.signal.aborted) setLoadFailed(true); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [attempt]);

  const removing = Boolean(publishedUrl && !url.trim());
  const unchanged = url.trim() === publishedUrl && version.trim() === (release?.version ?? "");
  const saveDisabled = saving || unchanged || (!removing && (!url.trim() || !version.trim()));

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || loadFailed || saveDisabled) return;
    setSaving(true);
    setFeedback(undefined);
    try {
      const savedRelease = await adminService.saveIOSAppRelease(url.trim(), version.trim());
      setRelease(savedRelease);
      setUrl(savedRelease?.url ?? "");
      setVersion(savedRelease?.version ?? "");
      setFeedback({ severity: "success", message: savedRelease
        ? "iPhone install link published on the website."
        : "iPhone install link removed from the website." });
    } catch (cause) {
      setFeedback({ severity: "error", message: adminError(cause, "Could not save the iPhone install link.") });
    } finally {
      setSaving(false);
    }
  };
  const submitLabel = saving ? "Saving..." : removing ? "Unpublish link" : "Publish release";

  return (
    <MobileReleaseCard platform="iPhone" icon={<Apple />}
      description="Publish an App Store listing or a public TestFlight invitation."
      published={Boolean(release)} loading={loading}
      loadError={loadFailed ? "Could not load the current iPhone install link." : undefined}
      onRetry={() => setAttempt(value => value + 1)} feedback={feedback}
      onSubmit={save} submitLabel={submitLabel}
      submitDisabled={saveDisabled} previewPath="/download-app/iphone"
      releaseDetails={release && (
        <Stack spacing={0.5} alignItems="flex-start">
          {release.version && <Typography variant="body2">Version {release.version}</Typography>}
          <Typography variant="body2">{release.channel === "app-store" ? "App Store" : "TestFlight beta"}</Typography>
          <Link href={release.url} target="_blank" rel="noopener noreferrer" variant="body2" sx={{ overflowWrap: "anywhere" }}>
            {release.url}
          </Link>
        </Stack>
      )}>
      <ReleaseVersionField value={version} onChange={setVersion} required={!removing} disabled={loading || loadFailed || saving} />
      <TextField label="Release source" type="url" value={url} placeholder="App Store or TestFlight link"
        InputLabelProps={{ shrink: true }}
        onChange={event => setUrl(event.target.value)} disabled={loading || loadFailed || saving} inputProps={{ maxLength: 512 }}
        helperText={publishedUrl ? "Clear the link and choose Unpublish link to show Coming soon." : "Use the public URL from App Store Connect."} />
    </MobileReleaseCard>
  );
}
