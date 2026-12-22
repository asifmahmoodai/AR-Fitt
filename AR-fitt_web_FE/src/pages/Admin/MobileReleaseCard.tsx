import { FormEventHandler, ReactNode } from "react";
import { Alert, Box, Button, Chip, CircularProgress, Divider, Paper, Stack, TextField, Typography } from "@mui/material";
import { OpenInNewRounded } from "@mui/icons-material";

interface MobileReleaseCardProps {
  platform: string;
  icon: ReactNode;
  description: string;
  published: boolean;
  releaseDetails?: ReactNode;
  loading: boolean;
  loadError?: string;
  onRetry: () => void;
  feedback?: { severity: "success" | "error"; message: string } | null;
  onSubmit: FormEventHandler<HTMLFormElement>;
  submitLabel: string;
  submitDisabled: boolean;
  previewPath: string;
  children: ReactNode;
}

export default function MobileReleaseCard({
  platform, icon, description, published, releaseDetails, loading, loadError, onRetry,
  feedback, onSubmit, submitLabel, submitDisabled, previewPath, children,
}: MobileReleaseCardProps) {
  return (
    <Paper component="section" aria-label={platform} sx={{ minWidth: 0, display: "flex", p: { xs: 2, sm: 3 } }}>
      <Stack component="form" onSubmit={onSubmit} spacing={2.5} sx={{ flex: 1, minWidth: 0 }}>
        <Box>
          <Stack direction="row" spacing={1.5} alignItems="center">
            <Box aria-hidden="true" sx={{ width: 44, height: 44, flexShrink: 0, display: "grid", placeItems: "center",
              bgcolor: "primary.light", color: "primary.main", borderRadius: 2 }}>
              {icon}
            </Box>
            <Typography component="h2" variant="h5">{platform}</Typography>
          </Stack>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.25 }}>{description}</Typography>
        </Box>
        <Stack spacing={1} sx={{ p: 2, bgcolor: "background.default", border: "1px solid", borderColor: "divider", borderRadius: 2 }}>
          <Stack direction="row" gap={1} justifyContent="space-between" alignItems="center" flexWrap="wrap">
            <Typography variant="subtitle2" fontWeight={700}>Current release</Typography>
            {!loading && !loadError && <Chip size="small" label={published ? "Published" : "Coming soon"}
              sx={published ? { bgcolor: "primary.light", color: "primary.dark" } : undefined}
              variant={published ? "filled" : "outlined"} />}
          </Stack>
          {loading ? <CircularProgress size={20} aria-label={`Loading ${platform} release`} /> : loadError ? (
            <Alert severity="error" action={<Button color="inherit" size="small" onClick={onRetry}>Retry</Button>}>
              {loadError}
            </Alert>
          ) : published ? releaseDetails : (
            <Typography variant="body2" color="text.secondary">No {platform} release is listed on the website.</Typography>
          )}
        </Stack>
        {feedback && <Alert severity={feedback.severity}>{feedback.message}</Alert>}
        <Stack spacing={2} sx={{ flexGrow: 1 }}>
          <Typography component="h3" variant="subtitle2" fontWeight={700}>{published ? "Update release" : "Publish a release"}</Typography>
          {children}
        </Stack>
        <Divider />
        <Stack direction={{ xs: "column", sm: "row" }} spacing={1} useFlexGap flexWrap="wrap" sx={{ "& .MuiButton-root": { minHeight: 42 } }}>
          <Button type="submit" variant="contained" disabled={submitDisabled || loading || Boolean(loadError)}>{submitLabel}</Button>
          <Button href={previewPath} target="_blank" rel="noopener noreferrer" variant="outlined"
            endIcon={<OpenInNewRounded fontSize="small" />}>View download page</Button>
        </Stack>
      </Stack>
    </Paper>
  );
}

export function ReleaseVersionField({ value, onChange, disabled, required = true }: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  required?: boolean;
}) {
  return (
    <TextField label="App version" value={value} onChange={event => onChange(event.target.value)}
      required={required} disabled={disabled} inputProps={{ maxLength: 40 }} helperText="For example, 1.0.0" />
  );
}
