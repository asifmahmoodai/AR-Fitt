import React, { useEffect, useRef, useState } from "react";
import { Box, Button, InputAdornment, LinearProgress, Stack, TextField, Typography } from "@mui/material";
import { AndroidRounded, UploadFile } from "@mui/icons-material";
import { isAxiosError } from "axios";
import { adminError, adminService } from "../../services/admin.service";
import { AppRelease, formatApkSize, getApkDownloadUrl } from "../../services/appRelease.service";
import { AdminPageHeader } from "./AdminUI";
import IOSReleaseManagement from "./IOSReleaseManagement";
import MobileReleaseCard, { ReleaseVersionField } from "./MobileReleaseCard";

const MAX_APK_SIZE = 200 * 1024 * 1024;

const AppReleaseManagement: React.FC = () => {
  const [release, setRelease] = useState<AppRelease | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [version, setVersion] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [alert, setAlert] = useState<{ severity: "success" | "error"; message: string } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError("");
    adminService.getAppRelease()
      .then((current) => { if (active) setRelease(current); })
      .catch(() => { if (active) setLoadError("Could not load the current Android release."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [attempt]);

  const selectFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0] || null;
    setAlert(null);
    setFile(null);
    if (!chosen) return;
    if (!/\.apk$/i.test(chosen.name) || chosen.size === 0 || chosen.size > MAX_APK_SIZE) {
      setAlert({ severity: "error", message: "Choose a non-empty .apk file, up to 200 MB." });
      event.target.value = "";
      return;
    }
    setFile(chosen);
  };

  const upload = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || loadError || uploading || !file || !version.trim()) return;
    setUploading(true);
    setProgress(0);
    setAlert(null);
    try {
      const published = await adminService.uploadApk(file, version.trim(), setProgress);
      setRelease(published);
      setFile(null);
      setVersion("");
      if (fileInput.current) fileInput.current.value = "";
      setAlert({ severity: "success", message: "APK uploaded. Visitors can now download it from the website." });
    } catch (error) {
      setAlert({ severity: "error", message: isAxiosError(error) && error.response?.status === 413
        ? "The APK must be 200 MB or smaller."
        : adminError(error, "Upload failed. Please try again.") });
    } finally { setUploading(false); }
  };

  return (
    <Box>
      <AdminPageHeader title="Mobile App Downloads" description="Manage the releases shown on the Android and iPhone download pages." />
      <Box sx={{ display: "grid", gap: 3, gridTemplateColumns: { xs: "minmax(0, 1fr)", lg: "repeat(2, minmax(0, 1fr))" } }}>
        <MobileReleaseCard platform="Android" icon={<AndroidRounded />}
          description="Upload an APK for visitors to download from the website."
          published={Boolean(release)} loading={loading} loadError={loadError}
          onRetry={() => setAttempt(value => value + 1)} feedback={alert}
          onSubmit={upload} submitLabel={uploading ? "Uploading APK..." : "Publish release"}
          submitDisabled={uploading || !file || !version.trim()} previewPath="/download-app"
          releaseDetails={release && (
            <Stack spacing={0.5} alignItems="flex-start">
              <Typography variant="body2">Version {release.version} / {formatApkSize(release.size)}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{release.fileName}</Typography>
              <Typography variant="caption" color="text.secondary">Uploaded {new Date(release.uploadedAt).toLocaleString()}</Typography>
              <Button size="small" href={getApkDownloadUrl(release)} download="ARFitt.apk">Download current APK</Button>
            </Stack>
          )}>
          <ReleaseVersionField value={version} onChange={setVersion} disabled={uploading} />
          <TextField label="Release source" value={file?.name ?? ""} placeholder="Select an APK installer"
            disabled={uploading} InputLabelProps={{ shrink: true }}
            helperText={file ? formatApkSize(file.size) + " selected" : "APK files only, up to 200 MB."}
            InputProps={{
              readOnly: true,
              endAdornment: (
                <InputAdornment position="end">
                  <Button size="small" variant="outlined" onClick={() => fileInput.current?.click()} startIcon={<UploadFile />} disabled={uploading}
                    sx={{ whiteSpace: "nowrap" }}>
                    Choose APK
                  </Button>
                  <input ref={fileInput} type="file" accept=".apk,application/vnd.android.package-archive"
                    hidden onChange={selectFile} disabled={uploading} />
                </InputAdornment>
              ),
            }} />
          {uploading && <Box role="status">
            <LinearProgress variant="determinate" value={progress} />
            <Typography variant="body2" sx={{ mt: 1 }}>{progress < 100 ? `Uploading... ${progress}%` : "Publishing APK..."}</Typography>
          </Box>}
        </MobileReleaseCard>
        <IOSReleaseManagement />
      </Box>
    </Box>
  );
};

export default AppReleaseManagement;
