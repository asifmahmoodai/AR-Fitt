import { useState } from 'react';
import { useQuery, useQueryClient } from 'react-query';
import { Alert, Box, Button, Chip, CircularProgress, Dialog, DialogContent, DialogTitle, Grid, MenuItem, Pagination, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { AdminPageHeader } from './AdminUI';
import OrderSummary from '../../components/OrderSummary';
import { Order, money, orderService, orderStatuses, statusLabel } from '../../services/order.service';
const nextStatuses: Record<string, string[]> = { pending: ['confirmed', 'cancelled'], confirmed: ['processing', 'cancelled'], processing: ['shipped', 'cancelled'], shipped: ['out_for_delivery', 'delivered'], out_for_delivery: ['delivered'], delivered: [], cancelled: [] };
function EditOrder({ id, close }: { id: string; close: () => void }) {
  const cache = useQueryClient();
  const query = useQuery(['admin-order', id], () => orderService.adminGet(id), { retry: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!query.data) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setError(''); setSaved(false);
    try { const order = await orderService.update(id, { ...values, version: query.data.version }); cache.setQueryData(['admin-order', id], order); cache.invalidateQueries('admin-orders'); cache.invalidateQueries('my-orders'); cache.invalidateQueries(['order', id]); setSaved(true); }
    catch (e: any) { setError(e.response?.data?.message || 'Unable to update order.'); }
    finally { setBusy(false); }
  };
  const order = query.data;
  return <Dialog open onClose={busy ? undefined : close} fullWidth maxWidth="md"><DialogTitle>Order details</DialogTitle><DialogContent>
    {query.isLoading && <CircularProgress />}
    {query.isError && <Alert severity="error">Unable to load order. <Button onClick={() => query.refetch()}>Retry</Button></Alert>}
    {order && <Stack spacing={3} sx={{ py: 1 }}>
      {error && <Alert severity="error">{error}<Button onClick={() => { setError(''); query.refetch(); }}>Refresh order</Button></Alert>}
      {saved && <Alert severity="success">Order updated. The customer can now view these changes.</Alert>}
      <Box component="form" key={order.version} onSubmit={save}>
        <Typography variant="h6" sx={{ mb: 2 }}>Update tracking</Typography>
        <Grid container spacing={2}>
          <Grid item xs={12} sm={6}><TextField select fullWidth label="Order status" InputLabelProps={{ shrink: true }} name="status" defaultValue={order.status}>{[order.status, ...(nextStatuses[order.status] || [])].map(s => <MenuItem key={s} value={s}>{statusLabel(s)}</MenuItem>)}</TextField></Grid>
          <Grid item xs={12} sm={6}><TextField fullWidth label="Estimated delivery" name="estimated_delivery" type="date" InputLabelProps={{ shrink: true }} defaultValue={order.estimated_delivery?.slice(0,10) || ''} /></Grid>
          <Grid item xs={12} sm={6}><TextField fullWidth label="Carrier" name="carrier" defaultValue={order.carrier} inputProps={{ maxLength: 120 }} /></Grid>
          <Grid item xs={12} sm={6}><TextField fullWidth label="Tracking number" name="tracking_number" defaultValue={order.tracking_number} inputProps={{ maxLength: 160 }} /></Grid>
          <Grid item xs={12}><TextField fullWidth multiline minRows={2} label="Update for the customer (optional)" name="note" inputProps={{ maxLength: 1000 }} helperText="This message appears in the customer's tracking history." /></Grid>
        </Grid><Button sx={{ mt: 2 }} type="submit" variant="contained" disabled={busy}>{busy ? 'Saving…' : 'Save update'}</Button>
      </Box>
      <OrderSummary order={order} />
    </Stack>}
    <Button sx={{ mt: 2 }} onClick={close} disabled={busy}>Close</Button>
  </DialogContent></Dialog>;
}
export default function OrderManagement() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [draftSearch, setDraftSearch] = useState('');
  const [status, setStatus] = useState('');
  const [selected, setSelected] = useState('');
  const query = useQuery(['admin-orders', page, search, status], () => orderService.adminList({ page, search, status }), { retry: false, refetchInterval: 30000 });
  return <>
    <AdminPageHeader title="Orders" description="Manage orders, delivery progress and customer tracking updates."><Button variant="outlined" onClick={() => query.refetch()}>Refresh</Button></AdminPageHeader>
    <Paper component="form" onSubmit={(e: React.FormEvent) => { e.preventDefault(); setSearch(draftSearch.trim()); setPage(1); }} sx={{ p: 2, mb: 3 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}><TextField fullWidth size="small" label="Search order, customer or tracking number" value={draftSearch} onChange={e => setDraftSearch(e.target.value)} /><TextField select size="small" label="Status" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }} sx={{ minWidth: 180 }}><MenuItem value="">All statuses</MenuItem>{orderStatuses.map(s => <MenuItem key={s} value={s}>{statusLabel(s)}</MenuItem>)}</TextField><Button type="submit" variant="contained">Search</Button></Stack>
    </Paper>
    {query.isLoading && <CircularProgress aria-label="Loading orders" />}
    {query.isError && <Alert severity="error">Unable to load orders. <Button onClick={() => query.refetch()}>Retry</Button></Alert>}
    {query.data && <Paper><TableContainer><Table><TableHead><TableRow>{['Order', 'Customer', 'Placed', 'Total', 'Status', 'Action'].map(h => <TableCell key={h}>{h}</TableCell>)}</TableRow></TableHead><TableBody>
      {query.data.data.map((order: Order) => <TableRow key={order.id}><TableCell sx={{ maxWidth: 200, overflowWrap: 'anywhere' }}>{order.id}</TableCell><TableCell>{order.customer_name}<Typography variant="caption" display="block">{order.customer_email}</Typography></TableCell><TableCell>{new Date(order.created_at).toLocaleDateString()}</TableCell><TableCell sx={{ whiteSpace: 'nowrap' }}>{money(order.total_minor, order.currency)}</TableCell><TableCell><Chip size="small" label={statusLabel(order.status)} /></TableCell><TableCell><Button onClick={() => setSelected(order.id)}>Manage</Button></TableCell></TableRow>)}
      {!query.data.data.length && <TableRow><TableCell colSpan={6} align="center" sx={{ py: 6 }}>No orders found.</TableCell></TableRow>}
    </TableBody></Table></TableContainer><Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ p: 2 }}><Typography variant="body2">{query.data.total} orders</Typography><Pagination count={Math.max(1, Math.ceil(query.data.total / 20))} page={page} onChange={(_, value) => setPage(value)} /></Stack></Paper>}
    {selected && <EditOrder id={selected} close={() => setSelected('')} />}
  </>;
}
