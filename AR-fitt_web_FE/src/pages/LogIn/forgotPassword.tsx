import { useState } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, Grid, Link, Stack, TextField, Typography } from '@mui/material';
import axios from 'axios';
import AssetSection from '../../components/assetSection';
import ContentArea from '../../components/contentArea';

export default function ForgotPassword() {
  const [params] = useSearchParams();
  const loginPath = params.get('admin') === '1' ? '/admin/login' : '/login';
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(''); setMessage(''); setBusy(true);
    try {
      const result = await axios.post(`${process.env.REACT_APP_NODE_BACKEND_BASE_URL}/user/forgetPassword`, { email: email.trim() });
      setMessage(result.data.message);
    } catch (e: any) { setError(e.response?.data?.message || 'Unable to send the reset link. Please try again.'); }
    finally { setBusy(false); }
  };
  return <Grid container className="w-screen min-h-screen relative">
    <AssetSection backgroundSrc="/assets/images/logIn/logInBg.png" modelsSrc="/assets/images/logIn/logInModels.png" />
    <ContentArea title="Forgot password?">
      <Box component="form" onSubmit={submit} sx={{ width: '80%', maxWidth: 420, my: 'auto' }}>
        <Stack spacing={3}>
          <Typography>Enter your account email and we’ll send a link to reset your password.</Typography>
          {error && <Alert severity="error">{error}</Alert>}
          {message && <Alert severity="success">{message} Check your inbox and spam folder. The link expires in 30 minutes.</Alert>}
          <TextField label="Email address" type="email" autoComplete="email" required fullWidth value={email} inputProps={{ maxLength: 254 }} onChange={e => setEmail(e.target.value)} />
          <Button type="submit" variant="contained" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</Button>
          <Link component={RouterLink} to={loginPath} textAlign="center">Back to login</Link>
        </Stack>
      </Box>
    </ContentArea>
  </Grid>;
}
