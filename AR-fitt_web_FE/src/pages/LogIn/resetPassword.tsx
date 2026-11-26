import { useState } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, Grid, Link, Stack, TextField, Typography } from '@mui/material';
import axios from 'axios';
import AssetSection from '../../components/assetSection';
import ContentArea from '../../components/contentArea';

export default function ResetPassword() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const admin = params.get('admin') === '1';
  const validToken = /^[a-f0-9]{64}$/.test(token);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError('');
    if (password !== confirm) { setError('Passwords do not match.'); return; }
    if (password.length < 8 || !/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/\d/.test(password)) { setError('Use at least 8 characters with uppercase, lowercase and a number.'); return; }
    setBusy(true);
    try { await axios.post(`${process.env.REACT_APP_NODE_BACKEND_BASE_URL}/user/resetPassword`, { token, password }); setDone(true); }
    catch (e: any) { setError(e.response?.data?.message || 'Unable to reset your password. Please try again.'); }
    finally { setBusy(false); }
  };
  return <Grid container className="w-screen min-h-screen relative">
    <AssetSection backgroundSrc="/assets/images/logIn/logInBg.png" modelsSrc="/assets/images/logIn/logInModels.png" />
    <ContentArea title="Reset password">
      <Box component="form" onSubmit={submit} sx={{ width: '80%', maxWidth: 420, my: 'auto' }}>
        <Stack spacing={3}>
          {!validToken ? <Alert severity="warning">This reset link is invalid. Request a new link below.</Alert> : done ? <Alert severity="success">Your password has been updated. Sign in with your new password.</Alert> : <>
            <Typography>Choose a new password with 8–128 characters, including uppercase, lowercase and a number.</Typography>
            {error && <Alert severity="error">{error}</Alert>}
            <TextField label="New password" type="password" autoComplete="new-password" required inputProps={{ minLength: 8, maxLength: 128 }} value={password} onChange={e => setPassword(e.target.value)} />
            <TextField label="Confirm new password" type="password" autoComplete="new-password" required inputProps={{ minLength: 8, maxLength: 128 }} value={confirm} onChange={e => setConfirm(e.target.value)} />
            <Button type="submit" variant="contained" disabled={busy}>{busy ? 'Updating…' : 'Reset password'}</Button>
          </>}
          {!done && <Link component={RouterLink} to={admin ? "/forgot-password?admin=1" : "/forgot-password"}>Request a new reset link</Link>}
          <Link component={RouterLink} to={admin ? "/admin/login" : "/login"}>Back to login</Link>
        </Stack>
      </Box>
    </ContentArea>
  </Grid>;
}
