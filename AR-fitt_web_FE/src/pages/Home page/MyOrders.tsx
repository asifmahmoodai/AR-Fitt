import { useState } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { useQuery } from 'react-query';
import { Alert, Box, Button, Chip, CircularProgress, Pagination, Paper, Stack, Typography } from '@mui/material';
import HomeNavbar from '../../components/HomePage/homeNavbar';
import { money, orderService, statusLabel } from '../../services/order.service';
export default function MyOrders() {
  const [page, setPage] = useState(1);
  const query = useQuery(['my-orders', page], () => orderService.list(page), { retry: false, refetchInterval: 30000 });
  return <Box sx={{ minHeight: '100vh', bgcolor: '#fff', p: { xs: 2, md: 4 } }}>
    <HomeNavbar /><Stack spacing={3} sx={{ maxWidth: 960, mx: 'auto', py: 3 }}>
      <Typography component="h1" variant="h4">My orders</Typography><Typography color="text.secondary">View delivery progress and tracking updates for your orders.</Typography>
      {query.isLoading && <CircularProgress aria-label="Loading orders" />}
      {query.isError && <Alert severity="error">{(query.error as any)?.response?.data?.message || 'Unable to load orders.'}<Button component={RouterLink} to="/login">Sign in</Button><Button onClick={() => query.refetch()}>Retry</Button></Alert>}
      {query.data && query.data.total === 0 && <Paper variant="outlined" sx={{ p: 4, textAlign: 'center' }}><Typography variant="h6">No orders yet</Typography><Typography sx={{ my: 2 }}>Your orders will appear here after checkout.</Typography><Button component={RouterLink} to="/home" variant="contained">Browse products</Button></Paper>}
      {query.data?.data.map(order => <Paper variant="outlined" sx={{ p: 3 }} key={order.id}>
        <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" gap={2}>
          <Box sx={{ minWidth: 0 }}><Typography fontWeight={600} sx={{ overflowWrap: 'anywhere' }}>Order {order.id}</Typography><Typography color="text.secondary" sx={{ my: 1 }}>{new Date(order.created_at).toLocaleDateString()} · {money(order.total_minor, order.currency)}</Typography><Chip size="small" label={statusLabel(order.status)} /></Box>
          <Button component={RouterLink} to={`/order-details/${order.id}`}>View tracking</Button>
        </Stack>
      </Paper>)}
      {query.data && query.data.total > 20 && <Pagination count={Math.ceil(query.data.total / 20)} page={page} onChange={(_, value) => setPage(value)} />}
    </Stack>
  </Box>;
}
