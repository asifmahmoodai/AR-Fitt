import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Button, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { buildFabricTile, defaultFabric, detectFabric, encodeSeamlessSwatch, fabricPatterns, readFabricSettings, writeFabricSettings, type FabricSettings } from '../../utils/fabricSettings';

export default function AdminFabricSettings({ value, onChange, photo, bottoms, upperBody }: {
  value?: string; onChange: (value: string) => void; photo?: string | null; bottoms: boolean; upperBody: boolean;
}) {
  const manual = readFabricSettings(value);
  const [auto, setAuto] = useState<Awaited<ReturnType<typeof detectFabric>>>();
  const [uploadError, setUploadError] = useState('');
  const [preview, setPreview] = useState('');
  const generation = useRef(0);
  const manualPattern = manual?.pattern;
  const sampledTile = auto?.sampledTile;
  const detected = auto && { pattern: auto.pattern, color: auto.color, accent: auto.accent, repeat: auto.repeat, angle: auto.angle };
  const settings = manual?.pattern === 'auto' ? detected : manual ?? detected;
  const settingsKey = settings ? writeFabricSettings(settings) : '';
  useEffect(() => {
    const abort = new AbortController();
    setAuto(undefined);
    if (photo) void detectFabric([photo], abort.signal, bottoms).then(result => {
      if (!abort.signal.aborted) setAuto(result);
    }).catch(() => undefined);
    return () => abort.abort();
  }, [photo, bottoms]);
  useEffect(() => {
    const abort = new AbortController();
    const fabric = readFabricSettings(settingsKey);
    setPreview('');
    if ((!manualPattern || manualPattern === 'auto') && sampledTile) {
      setPreview(sampledTile.toDataURL());
      return () => abort.abort();
    }
    if (fabric) void buildFabricTile(fabric, abort.signal).then(tile => {
      if (!abort.signal.aborted) setPreview(tile.toDataURL());
    }).catch(() => undefined);
    return () => abort.abort();
  }, [settingsKey, sampledTile, manualPattern]);
  useEffect(() => () => { generation.current++; }, []);

  const update = (patch: Partial<FabricSettings>) => {
    generation.current++;
    onChange(writeFabricSettings({ ...defaultFabric, ...settings, ...manual, originalLens: manual?.originalLens ?? (manual ? undefined : value), ...patch }));
  };
  const upload = async (file?: File) => {
    if (!file) return;
    const current = ++generation.current;
    setUploadError('');
    try {
      const swatch = await encodeSeamlessSwatch(file);
      if (current === generation.current) update({ pattern: 'custom', swatch });
    } catch (error) {
      if (current === generation.current) setUploadError((error as Error).message);
    }
  };

  return <Stack spacing={1.5}>
    <Typography variant="subtitle1">Live Try On fabric</Typography>
    <Stack direction="row" flexWrap="wrap" spacing={1} useFlexGap>
      <TextField select size="small" label="Pattern" value={manual?.pattern ?? 'auto'} sx={{ minWidth: 190 }}
        onChange={event => {
          const pattern = event.target.value as keyof typeof fabricPatterns | 'auto';
          if (pattern === 'auto') {
            generation.current++;
            if (manual?.neckline || manual?.sleeves) update({ pattern: 'auto', grain: undefined });
            else onChange(manual?.originalLens ?? '');
          } else update({ pattern, ...(manualPattern === 'auto' && detected ? { color: detected.color } : {}) });
        }}>
        <MenuItem value="auto">Sample fabric from photo</MenuItem>
        {Object.entries(fabricPatterns).filter(([pattern]) => pattern !== 'custom' || manual?.swatch)
          .map(([pattern, label]) => <MenuItem key={pattern} value={pattern}>{label}</MenuItem>)}
      </TextField>
      {preview && <Box component="img" src={preview} alt="Fabric tile preview" sx={{ width: 42, height: 42, border: 1, borderColor: 'divider', borderRadius: 1 }} />}
      <Button component="label" size="small">
        Upload square seamless swatch
        <input hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
          void upload(event.target.files?.[0]);
          event.currentTarget.value = '';
        }} />
      </Button>
    </Stack>
    {upperBody && <Stack direction="row" flexWrap="wrap" spacing={1} useFlexGap>
      <TextField select size="small" label="Sleeve length" value={manual?.sleeves ?? 'auto'} sx={{ minWidth: 160 }}
        onChange={event => update({ pattern: manualPattern ?? 'auto',
          sleeves: event.target.value === 'auto' ? undefined : event.target.value as FabricSettings['sleeves'] })}>
        <MenuItem value="auto">Automatic</MenuItem>
        <MenuItem value="short">Short / half sleeve</MenuItem>
        <MenuItem value="long">Long / full sleeve</MenuItem>
      </TextField>
      <TextField select size="small" label="Neckline" value={manual?.neckline ?? 'auto'} sx={{ minWidth: 160 }}
        onChange={event => update({ pattern: manualPattern ?? 'auto',
          neckline: event.target.value === 'auto' ? undefined : event.target.value as FabricSettings['neckline'] })}>
        <MenuItem value="auto">Automatic</MenuItem>
        <MenuItem value="shirt">Folded collar</MenuItem>
        <MenuItem value="stand collar">Stand collar</MenuItem>
        <MenuItem value="tee">Crew neck</MenuItem>
        <MenuItem value="open neck">V / open neck</MenuItem>
      </TextField>
    </Stack>}
    {manual && manual.pattern !== 'auto' && <Stack direction="row" flexWrap="wrap" spacing={1} useFlexGap>
      <TextField type="color" size="small" label="Base" value={manual.color} InputLabelProps={{ shrink: true }} onChange={event => update({ color: event.target.value })} />
      {manual.pattern !== 'solid' && manual.pattern !== 'custom' && <TextField type="color" size="small" label="Pattern color" value={manual.accent} InputLabelProps={{ shrink: true }} onChange={event => update({ accent: event.target.value })} />}
      {manual.pattern !== 'solid' && <>
        <TextField size="small" type="number" label="Repeats" sx={{ width: 102 }} value={manual.repeat} inputProps={{ min: 1, max: 30, step: 1 }}
          onChange={event => update({ repeat: Math.max(1, Math.min(30, Number(event.target.value))) })} />
        <TextField size="small" type="number" label="Angle (°)" sx={{ width: 102 }} value={manual.angle} inputProps={{ min: -90, max: 90 }}
          onChange={event => update({ angle: Math.max(-90, Math.min(90, Number(event.target.value))) })} />
      </>}
    </Stack>}
    {(!manualPattern || manualPattern === 'auto') && auto && <Typography variant="caption" role="status">Detected {sampledTile ? 'fabric swatch' : 'solid color'} · {auto.color}</Typography>}
    {uploadError && <Alert severity="error">{uploadError}</Alert>}
  </Stack>;
}
