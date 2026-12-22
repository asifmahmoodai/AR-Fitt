import React, { FormEvent, useEffect, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Link, Paper, Stack, TextField, Typography } from '@mui/material';
import { adminError } from '../../services/admin.service';
import adminAuthService from '../../services/adminAuth.service';

interface IntegrationStatus {
  openAIConfigured: boolean;
  ikawnConfigured: boolean;
  ikawnDashboardUrl: string;
  recoverySender: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPasswordConfigured: boolean;
  smtpConfigured: boolean;
}

const api = adminAuthService.getAdminAxios();
const endpoint = '/admin/integrations';

export default function IntegrationManagement() {
  const [settings, setSettings] = useState<IntegrationStatus>();
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    api.get<{ data: IntegrationStatus }>(endpoint, { signal: controller.signal })
      .then(response => setSettings(response.data.data))
      .catch(cause => {
        if (!controller.signal.aborted) setError(adminError(cause, 'Could not load integration settings.'));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [loadAttempt]);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const input = Object.fromEntries(Array.from(new FormData(form)).filter(([, value]) =>
      typeof value === 'string' && value.trim() !== ''
    ));
    if (Object.keys(input).length === 0) return;
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const response = await api.put<{ data: IntegrationStatus }>(endpoint, input);
      form.reset();
      setSettings(response.data.data);
      setSaved(true);
    } catch (cause) {
      setError(adminError(cause, 'Could not save integration settings.'));
    } finally {
      setSaving(false);
    }
  };

  const fields = (configured: boolean) => configured ? 'Configured. Leave blank to keep the current value.' : 'Enter a key to configure this service.';

  return (
    <Stack spacing={3} sx={{ maxWidth: 900 }}>
      <Box>
        <Typography variant="h4" fontWeight={700}>Integrations</Typography>
        <Typography color="text.secondary">Manage the credentials used for photo cleanup, live try-on, and password recovery.</Typography>
      </Box>
      {loading && <CircularProgress size={28} aria-label="Loading integration settings" />}
      {error && <Alert severity="error" action={!settings && <Button color="inherit" onClick={() => setLoadAttempt(attempt => attempt + 1)}>Retry</Button>}>{error}</Alert>}
      {saved && <Alert severity="success" onClose={() => setSaved(false)}>Settings saved.</Alert>}
      {settings && <>
        <Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 3 } }}>
          <Stack key={String(settings.openAIConfigured)} component="form" onSubmit={save} spacing={2}>
            <Typography variant="h6" fontWeight={700}>OpenAI photo cleanup</Typography>
            <TextField name="OPENAI_API_KEY" label="OpenAI API key" type="password" autoComplete="new-password"
              helperText={fields(settings.openAIConfigured)} disabled={saving} required />
            <Button type="submit" variant="contained" disabled={saving} sx={{ alignSelf: 'start' }}>Save OpenAI settings</Button>
          </Stack>
        </Paper>
        <Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 3 } }}>
          <Stack key={settings.ikawnDashboardUrl + settings.ikawnConfigured} component="form" onSubmit={save} spacing={2}>
            <Typography variant="h6" fontWeight={700}>iKawn live try-on</Typography>
            <TextField name="IKAWN_API_KEY" label="iKawn API key" type="password" autoComplete="new-password"
              helperText={fields(settings.ikawnConfigured)} disabled={saving} />
            <TextField name="IKAWN_DASHBOARD_URL" label="iKawn dashboard link" type="url" defaultValue={settings.ikawnDashboardUrl} disabled={saving} />
            <Link href={settings.ikawnDashboardUrl} target="_blank" rel="noopener noreferrer">Open iKawn dashboard</Link>
            <Button type="submit" variant="contained" disabled={saving} sx={{ alignSelf: 'start' }}>Save iKawn settings</Button>
          </Stack>
        </Paper>
        <Paper variant="outlined" sx={{ p: { xs: 2.5, sm: 3 } }}>
          <Stack key={JSON.stringify([settings.recoverySender, settings.smtpHost, settings.smtpPort, settings.smtpUser, settings.smtpPasswordConfigured])}
            component="form" onSubmit={save} spacing={2}>
            <Typography variant="h6" fontWeight={700}>Password recovery email</Typography>
            <Typography color="text.secondary">{settings.smtpConfigured ? 'SMTP configured.' : 'SMTP configuration is incomplete.'}</Typography>
            <TextField name="RECOVERY_EMAIL_SENDER" label="Recovery sender email" type="email" defaultValue={settings.recoverySender} disabled={saving} />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField name="SMTP_HOST" label="SMTP host" defaultValue={settings.smtpHost} disabled={saving} fullWidth />
              <TextField name="SMTP_PORT" label="SMTP port" type="number" defaultValue={settings.smtpPort} disabled={saving} fullWidth />
            </Stack>
            <TextField name="SMTP_USER" label="SMTP username" defaultValue={settings.smtpUser} disabled={saving} autoComplete="off" />
            <TextField name="SMTP_PASSWORD" label="SMTP password" type="password" autoComplete="new-password"
              helperText={settings.smtpPasswordConfigured ? 'Configured. Leave blank to keep the current password.' : 'Enter the password for the sending mailbox.'} disabled={saving} />
            <Button type="submit" variant="contained" disabled={saving} sx={{ alignSelf: 'start' }}>Save recovery settings</Button>
          </Stack>
        </Paper>
      </>}
    </Stack>
  );
}
