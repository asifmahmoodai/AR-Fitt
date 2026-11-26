import { useParams, useLocation, Link as RouterLink } from 'react-router-dom';
import { useQuery } from 'react-query';
import { Alert, Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import HomeNavbar from '../../components/HomePage/homeNavbar';
import OrderSummary from '../../components/OrderSummary';
import { isGuestOrderSession, orderService } from '../../services/order.service';
export default function OrderDetails() {
  const { orderId = '' } = useParams();
  const location = useLocation();
  const query = useQuery(['order', orderId], () => orderService.get(orderId), { retry: false, refetchInterval: 30000 });
  return <Box sx={{ minHeight: '100vh', bgcolor: '#fff', p: { xs: 2, md: 4 } }}>
    <HomeNavbar /><Stack sx={{ maxWidth: 800, mx: 'auto', py: 3 }} spacing={3}>
      <Stack direction="row" justifyContent="space-between" alignItems="center"><Typography component="h1" variant="h4">Your order</Typography><Button component={RouterLink} to="/orders">My orders</Button></Stack>
      {query.data && location.state?.orderPlaced && <Alert severity="success">Your order has been placed successfully. Your order number and tracking details are below.</Alert>}
      {query.data && isGuestOrderSession() && <Alert severity="info">Keep this browser's saved data to view your guest orders and tracking updates for the next 30 days.</Alert>}
      {query.isLoading && <CircularProgress aria-label="Loading order" />}
      {query.isError && <Alert severity="error">{(query.error as any)?.response?.data?.message || 'Unable to load this order.'} <Button onClick={() => query.refetch()}>Retry</Button><Button component={RouterLink} to="/login">Sign in</Button></Alert>}
      {query.data && <OrderSummary order={query.data} />}
      <Button component={RouterLink} to="/home">Continue shopping</Button>
    </Stack>
  </Box>;
}
