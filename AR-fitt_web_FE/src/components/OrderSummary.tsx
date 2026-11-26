import { Box, Chip, Divider, Paper, Stack, Typography } from '@mui/material';
import { Order, money, statusLabel } from '../services/order.service';
export default function OrderSummary({ order }: { order: Order }) {
  return <Stack spacing={3}>
    <Paper variant="outlined" sx={{ p: 3 }}>
      <Stack direction="row" justifyContent="space-between" gap={2} flexWrap="wrap"><Typography component="h2" variant="h6">Order tracking</Typography><Chip label={statusLabel(order.status)} color={order.status === 'delivered' ? 'success' : 'default'} /></Stack>
      <Typography sx={{ mt: 2, overflowWrap: 'anywhere' }}>Order: {order.id}</Typography>
      <Typography color="text.secondary">Placed {new Date(order.created_at).toLocaleString()}</Typography>
      <Typography sx={{ mt: 2 }}>Carrier: {order.carrier || 'Not assigned yet'}</Typography>
      <Typography sx={{ overflowWrap: 'anywhere' }}>Tracking number: {order.tracking_number || 'Not available yet'}</Typography>
      <Typography>Estimated delivery: {order.estimated_delivery ? new Date(order.estimated_delivery.slice(0, 10) + 'T12:00:00').toLocaleDateString() : 'To be confirmed'}</Typography>
    </Paper>
    <Paper variant="outlined" sx={{ p: 3 }}><Typography component="h2" variant="h6" gutterBottom>Tracking history</Typography>
      <Stack spacing={2}>{order.events?.map(event => <Box key={event.id} sx={{ borderLeft: '3px solid #56b59b', pl: 2 }}>
        <Typography fontWeight={600}>{statusLabel(event.status)}</Typography><Typography variant="caption" color="text.secondary">{new Date(event.created_at).toLocaleString()}</Typography><Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{event.note}</Typography>
      </Box>)}</Stack>
    </Paper>
    <Paper variant="outlined" sx={{ p: 3 }}><Typography component="h2" variant="h6" gutterBottom>Order summary</Typography>
      {order.items.map(item => <Stack key={item.id} direction="row" justifyContent="space-between" gap={2} sx={{ py: 1 }}><Typography>{item.name} × {item.quantity}</Typography><Typography sx={{ whiteSpace: 'nowrap' }}>{money(Math.round(item.price * 100) * item.quantity, order.currency)}</Typography></Stack>)}
      <Divider sx={{ my: 2 }} /><Stack direction="row" justifyContent="space-between"><Typography fontWeight={700}>Total</Typography><Typography fontWeight={700}>{money(order.total_minor, order.currency)}</Typography></Stack>
    </Paper>
    <Paper variant="outlined" sx={{ p: 3 }}><Typography component="h2" variant="h6" gutterBottom>Delivery details</Typography><Typography>{order.customer_name}</Typography><Typography sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{order.address}</Typography><Typography>{order.customer_email}</Typography><Typography>{order.phone}</Typography></Paper>
  </Stack>;
}
