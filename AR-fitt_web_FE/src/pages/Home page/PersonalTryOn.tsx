import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, CircularProgress, Container, Paper, Stack, Typography } from '@mui/material';
import AddPhotoAlternateOutlined from '@mui/icons-material/AddPhotoAlternateOutlined';
import VideocamOutlined from '@mui/icons-material/VideocamOutlined';
import { useSelector } from 'react-redux';
import { useQuery } from 'react-query';
import { Link, useLocation } from 'react-router-dom';
import CameraPopUp from '../../components/cameraPopUp';
import type { RootState } from '../../redux/rootReducer';
import { cleanPersonalGarment, getPersonalTryOnAccess } from '../../services/tryOn.service';
const noPhotos: string[] = [];

function usePhotoUrl(blob?: Blob) {
  const [asset, setAsset] = useState<{ blob: Blob; url: string }>();
  useEffect(() => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setAsset({ blob, url });
    return () => URL.revokeObjectURL(url);
  }, [blob]);
  return asset?.blob === blob ? asset?.url : undefined;
}

function useGarment() {
  const [file, setFile] = useState<File>();
  const [error, setError] = useState('');
  const source = usePhotoUrl(file);
  const cleanup = useQuery(['personal-openai-cleanup', source], ({ signal }) =>
    cleanPersonalGarment(file!, signal ?? new AbortController().signal), {
    enabled: Boolean(source && file), cacheTime: 0, staleTime: Infinity,
    refetchOnReconnect: false, retry: false, refetchOnWindowFocus: false,
  });
  const cleanedPhoto = usePhotoUrl(cleanup.data);

  function choose(next?: File) {
    if (next && !['image/jpeg', 'image/png', 'image/webp'].includes(next.type)) {
      setError('Choose a JPG, PNG or WebP photo.');
      return;
    }
    if (next && (!next.size || next.size > 12 * 1024 * 1024)) {
      setError('Choose a photo up to 12 MB.');
      return;
    }
    setError('');
    setFile(next);
  }

  return { file, error, cleanup, photo: cleanedPhoto ?? source, choose };
}

function GarmentPreview({ garment, label }: { garment: ReturnType<typeof useGarment>; label: string }) {
  const loading = garment.cleanup.isFetching;
  return (
    <Paper variant="outlined" aria-busy={loading} sx={{
      position: 'relative', borderRadius: 3, overflow: 'hidden', bgcolor: '#f4f8f7',
      height: { xs: 180, sm: 290, md: 330 }, display: 'grid', placeItems: 'center', borderColor: '#dae5df',
    }}>
      {garment.photo ? <Box component="img" src={garment.photo} alt={label}
        sx={{ width: '100%', height: '100%', minHeight: 0, objectFit: 'contain' }} />
        : <Stack alignItems="center" spacing={1} sx={{ p: 1.5, textAlign: 'center' }}>
          <AddPhotoAlternateOutlined color="action" sx={{ fontSize: 44 }} />
          <Typography variant="body2" color="text.secondary">No photo selected</Typography>
        </Stack>}
      {loading && <Stack role="status" alignItems="center" justifyContent="center" spacing={1}
        sx={{ position: 'absolute', inset: 0, zIndex: 1, backdropFilter: 'blur(8px)', bgcolor: 'rgba(244,248,247,.58)' }}>
        <CircularProgress size={38} aria-label="Cleaning garment photo" />
        <Typography variant="body2" textAlign="center">Cleaning photo...</Typography>
      </Stack>}
    </Paper>
  );
}

function GarmentUpload({ garment, second, disabled }: {
  garment: ReturnType<typeof useGarment>; second?: boolean; disabled: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap" useFlexGap>
        <Button variant="outlined" startIcon={<AddPhotoAlternateOutlined />} disabled={disabled}
          onClick={() => input.current?.click()}>
          {second ? (garment.file ? 'Replace bottoms' : 'Choose bottoms')
            : (garment.file ? 'Replace photo' : 'Choose photo')}
        </Button>
        <input hidden ref={input} aria-label={second ? 'Bottoms photo' : 'Item photo'} type="file"
          accept=".jpg,.jpeg,.png,.webp" disabled={disabled} onChange={event => {
            const next = event.target.files?.[0];
            event.target.value = '';
            if (next) garment.choose(next);
          }} />
        {garment.file && <Button disabled={disabled} onClick={() => garment.choose()}>
          {second ? 'Remove bottoms' : 'Remove photo'}
        </Button>}
      </Stack>
      {garment.error && <Alert severity="error">{garment.error}</Alert>}
      {garment.cleanup.isError && <Alert severity="error"
        action={<Button disabled={disabled} onClick={() => void garment.cleanup.refetch()}>Retry</Button>}>
        {garment.cleanup.error instanceof Error ? garment.cleanup.error.message : 'Could not clean the garment photo.'}
      </Alert>}
    </>
  );
}

function PersonalPhotoForm({ confirmAccess }: { confirmAccess: () => Promise<boolean> }) {
  const main = useGarment();
  const bottom = useGarment();
  const [opening, setOpening] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const outfit = Boolean(main.file && bottom.file);
  const bottomOnly = Boolean(bottom.file && !main.file);
  const firstReference = bottomOnly ? bottom.cleanup.data : main.cleanup.data;
  const canPreview = Boolean(firstReference && (!outfit || bottom.cleanup.data) &&
    !main.cleanup.isFetching && !bottom.cleanup.isFetching);
  const cleaning = main.cleanup.isFetching || bottom.cleanup.isFetching;

  async function openCamera() {
    if (!canPreview || opening) return;
    setOpening(true);
    try {
      if (await confirmAccess()) setPreviewOpen(true);
    } finally {
      setOpening(false);
    }
  }

  return (
    <Stack spacing={2.5}>
      <Box sx={{
        display: 'grid', gap: { xs: 1, sm: 2 }, alignItems: 'start',
        gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
      }}>
        {[
          { title: 'Garment', hint: 'Shirt, jacket or full-length dress', garment: main, label: 'Selected item' },
          { title: 'Bottoms', hint: 'Trousers, shorts or skirt', garment: bottom, label: 'Selected bottoms', second: true },
        ].map(({ title, hint, garment, label, second }) => (
          <Paper key={title} variant="outlined" sx={{
            minWidth: 0, p: { xs: 1, sm: 2 }, borderRadius: 3, borderColor: '#dce7e1', bgcolor: '#fff',
          }}>
            <Stack spacing={1.5}>
              <Box>
                <Typography component="h2" fontWeight={700}>{title}</Typography>
                <Typography variant="body2" color="text.secondary">{hint}</Typography>
              </Box>
              <GarmentPreview garment={garment} label={label} />
              <GarmentUpload garment={garment} second={second} disabled={opening} />
            </Stack>
          </Paper>
        ))}
      </Box>

      <Paper variant="outlined" sx={{ p: { xs: 2, sm: 2.5 }, borderRadius: 3, borderColor: '#dce7e1' }}>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} justifyContent="space-between" alignItems={{ sm: 'center' }}>
          <Box>
            <Typography fontWeight={700}>{outfit ? 'Two-piece outfit' : 'Live fitting'}</Typography>
            <Typography variant="body2" color="text.secondary">
              {cleaning ? 'Preparing your photos...' : 'Step back so the camera can see the full length of your outfit.'}
            </Typography>
          </Box>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} flexShrink={0}>
            <Button variant="contained" startIcon={<VideocamOutlined />} disabled={!canPreview || opening}
              sx={{ bgcolor: '#174b3c', '&:hover': { bgcolor: '#103a2e' } }} onClick={() => void openCamera()}>
              {opening ? 'Checking access...' : 'Start live try-on'}
            </Button>
          </Stack>
        </Stack>
      </Paper>
      <Typography variant="body2" color="text.secondary">
        JPG, PNG or WebP up to 12 MB each. OpenAI cleans uploaded photos. Live Try-On sends your camera video and
        prepared clothing reference to iKawn.
      </Typography>
      {previewOpen && canPreview && <CameraPopUp open photos={noPhotos} fit={bottomOnly ? 'pants' : 'top'}
        autoGarmentFit={!bottomOnly} productName={outfit ? 'Personal outfit' : 'Personal garment'}
        cleanedGarment={firstReference} cleanedBottom={outfit ? bottom.cleanup.data : undefined}
        onClose={() => setPreviewOpen(false)} />}
    </Stack>
  );
}

export default function PersonalTryOn() {
  const location = useLocation();
  const userId = useSelector((state: RootState) => state.signup.userDetails.id);
  const access = useQuery(['personal-try-on-access', userId], ({ signal }) => getPersonalTryOnAccess(signal), {
    enabled: Boolean(userId),
    cacheTime: 0,
    retry: false,
  });
  const outcome = access.data?.outcome;

  return (
    <Box sx={{ bgcolor: '#f3f7f4', minHeight: '100vh', color: '#17362d' }}>
      <Container maxWidth="lg" sx={{ py: { xs: 3, sm: 5 } }}>
        <Box sx={{
          mb: 2.5, px: { xs: 2, sm: 4 }, py: { xs: 2.5, sm: 3.5 }, borderRadius: 3, color: '#fff',
          background: 'linear-gradient(115deg, #102e25 0%, #205745 100%)',
        }}>
          <Typography component="h1" sx={{ fontSize: { xs: '1.9rem', sm: '2.75rem' }, fontWeight: 700, lineHeight: 1.15 }}>
            Personal Try On
          </Typography>
          <Typography sx={{ mt: 1, color: '#e4f0e9' }}>
            Try one garment or pair a top with bottoms in the live camera.
          </Typography>
        </Box>
        {(!userId || outcome === 'sign_in') && <Alert severity="info" action={<Button component={Link} to="/login">Sign in</Button>}>
          Sign in with an individual subscriber account to use Personal Try On.
        </Alert>}
        {access.isLoading && <CircularProgress aria-label="Checking subscriber access" />}
        {access.isError && <Alert severity="error" action={<Button onClick={() => void access.refetch()}>Retry</Button>}>
          Could not check Personal Try On access.
        </Alert>}
        {outcome === 'subscribe' && <Alert severity="info" action={
          <Button component={Link} to="/signup" state={{ showSubscriptionPlans: true, plansReturnTo: location.pathname + location.search }}>View plans</Button>
        }>
          Personal Try On requires an active subscription.
        </Alert>}
        {access.data?.outcome === 'verify' && <Alert severity="warning">{access.data.message}</Alert>}
        {userId && outcome === 'allowed' && <PersonalPhotoForm key={userId} confirmAccess={async () => {
          const result = await access.refetch();
          return result.isSuccess && result.data?.outcome === 'allowed';
        }} />}
      </Container>
    </Box>
  );
}
