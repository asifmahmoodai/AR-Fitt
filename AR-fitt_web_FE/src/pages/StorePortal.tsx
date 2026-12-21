import { FormEvent, useCallback, useState } from 'react';
import axios, { isAxiosError } from 'axios';
import { useQuery, useQueryClient } from 'react-query';
import {
  Alert, Box, Button, CircularProgress, Container, Dialog, DialogActions, DialogContent,
  DialogTitle, Paper, Stack, Tab, Table, TableBody, TableCell, TableHead, TablePagination,
  TableRow, Tabs, TextField, Typography,
} from '@mui/material';
import { ThemeProvider } from '@mui/material/styles';
import { adminTheme } from './Admin/adminTheme';
import InventoryImport from './Admin/InventoryImport';
import { adminError } from '../services/admin.service';

const api = axios.create({ baseURL: process.env.REACT_APP_NODE_BACKEND_BASE_URL || '' });
const sessionKey = 'arfittStoreSession';
const headers = (token: string) => ({ Authorization: `Bearer ${token}` });

interface Store {
  id: string;
  name: string;
}

interface InventoryItem {
  id: string;
  sku: string | null;
  name: string;
  brand: string;
  price: string;
  currency: string;
  quantity: number;
}

interface Customer {
  name: string;
  email: string;
  phone: string;
  last_order_at: string;
}

interface Page<T> {
  data: T[];
  total: number;
  pageSize: number;
}

function StoreLogin({ onLogin, notice }: { onLogin: (token: string) => void; notice: string }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await api.post<{ data: { token: string } }>('/store-portal/login', { email: email.trim(), password });
      onLogin(response.data.data.token);
    } catch (err) {
      setError(adminError(err, 'Unable to sign in to your store.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Container maxWidth="xs" sx={{ py: { xs: 5, sm: 10 } }}>
      <Paper sx={{ p: { xs: 3, sm: 4 } }}>
        <Stack component="form" spacing={2} onSubmit={submit}>
          <Typography variant="h4" component="h1">Store sign-in</Typography>
          {notice && <Alert severity="info">{notice}</Alert>}
          {error && <Alert severity="error">{error}</Alert>}
          <TextField required label="Store email" type="email" autoComplete="username" autoFocus value={email}
            disabled={busy} onChange={event => setEmail(event.target.value)} />
          <TextField required label="Password" type="password" autoComplete="current-password" value={password}
            disabled={busy} onChange={event => setPassword(event.target.value)} />
          <Button type="submit" variant="contained" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
          <Button href="/">Back to website</Button>
        </Stack>
      </Paper>
    </Container>
  );
}

function StockDialog({ product, save, close }: {
  product: InventoryItem;
  save: (quantity: number) => Promise<void>;
  close: () => void;
}) {
  const [quantity, setQuantity] = useState(String(product.quantity));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const valid = /^\d+$/.test(quantity) && Number(quantity) <= 2147483647;

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!valid || saving) return;
    setError('');
    setSaving(true);
    try {
      await save(Number(quantity));
      close();
    } catch (err) {
      setError(adminError(err, 'Could not save stock quantity.'));
      setSaving(false);
    }
  }

  return (
    <Dialog open onClose={saving ? undefined : close} fullWidth maxWidth="xs">
      <Box component="form" onSubmit={submit}>
        <DialogTitle>Update stock for {product.name}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {error && <Alert severity="error">{error}</Alert>}
            <TextField autoFocus label="Stock quantity" value={quantity} disabled={saving} inputProps={{ inputMode: 'numeric' }}
              onChange={event => setQuantity(event.target.value)} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={close} disabled={saving}>Cancel</Button>
          <Button type="submit" variant="contained" disabled={!valid || saving}>Save quantity</Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

function Workspace({ token, endSession }: { token: string; endSession: (notice?: string) => void }) {
  const [section, setSection] = useState<'inventory' | 'customers'>('inventory');
  const [page, setPage] = useState(0);
  const [importing, setImporting] = useState(false);
  const [editing, setEditing] = useState<InventoryItem>();
  const [notice, setNotice] = useState('');
  const [logoutError, setLogoutError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  const authHeaders = headers(token);

  function onError(error: unknown) {
    if (isAxiosError(error) && error.response?.status === 401) endSession('Your store session has ended. Sign in again.');
  }

  const profile = useQuery(['store-portal', token, 'profile'], async ({ signal }) => {
    const response = await api.get<{ data: Store }>('/store-portal/profile', { headers: authHeaders, signal });
    return response.data.data;
  }, { retry: false, onError });

  const inventory = useQuery(['store-portal', token, 'inventory', page], async ({ signal }) => {
    const response = await api.get<Page<InventoryItem>>('/store-portal/inventory', { headers: authHeaders, params: { page: page + 1 }, signal });
    return response.data;
  }, { enabled: !!profile.data && section === 'inventory', retry: false, onError });

  const customers = useQuery(['store-portal', token, 'customers', page], async ({ signal }) => {
    const response = await api.get<Page<Customer>>('/store-portal/customers', { headers: authHeaders, params: { page: page + 1 }, signal });
    return response.data;
  }, { enabled: !!profile.data && section === 'customers', retry: false, onError });

  async function signOut() {
    setSigningOut(true);
    setLogoutError('');
    try {
      await api.post('/store-portal/logout', undefined, { headers: authHeaders });
      endSession();
    } catch (err) {
      onError(err);
      setLogoutError(adminError(err, 'Could not sign out. Please try again.'));
      setSigningOut(false);
    }
  }

  const result = section === 'inventory' ? inventory : customers;
  return (
    <Container maxWidth="lg" sx={{ py: { xs: 3, sm: 6 } }}>
      <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2} sx={{ mb: 3 }}>
        <Typography variant="h4" component="h1">{profile.data?.name ?? 'Store portal'}</Typography>
        <Button disabled={signingOut} onClick={() => void signOut()}>Sign out</Button>
      </Stack>
      {logoutError && <Alert severity="error" sx={{ mb: 2 }}>{logoutError}</Alert>}
      {profile.isError && <Alert severity="error" action={<Button onClick={() => void profile.refetch()}>Retry</Button>}>
        {adminError(profile.error, 'Could not load your store.')}
      </Alert>}
      {profile.isLoading && <CircularProgress aria-label="Loading store" />}
      {profile.data && <>
        <Tabs value={section} aria-label="Store workspace" onChange={(_, value: 'inventory' | 'customers') => {
          setSection(value);
          setPage(0);
          setNotice('');
        }}>
          <Tab value="inventory" label="Inventory" />
          <Tab value="customers" label="Customers" />
        </Tabs>
        <Stack direction="row" justifyContent="space-between" alignItems="center" spacing={2} sx={{ my: 2 }}>
          <Typography component="h2" variant="h6">{section === 'inventory' ? 'Store inventory' : 'Store customers'}</Typography>
          {section === 'inventory' && <Button variant="contained" onClick={() => setImporting(true)}>Import CSV</Button>}
        </Stack>
        {notice && <Alert severity="success" sx={{ mb: 2 }}>{notice}</Alert>}
        {result.isLoading && <CircularProgress aria-label={`Loading ${section}`} />}
        {result.isError && <Alert severity="error" action={<Button onClick={() => void result.refetch()}>Retry</Button>}>
          {adminError(result.error, `Could not load ${section}.`)}
        </Alert>}
        {result.data && <Paper sx={{ overflowX: 'auto' }}>
          {section === 'inventory' ? <Table aria-label="Store inventory">
            <TableHead><TableRow>
              <TableCell>Product</TableCell><TableCell>SKU</TableCell><TableCell>Price</TableCell>
              <TableCell align="right">Stock</TableCell><TableCell>Actions</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {inventory.data?.data.map(product => <TableRow key={product.id}>
                <TableCell>{product.name}<Typography variant="body2" color="text.secondary">{product.brand}</Typography></TableCell>
                <TableCell>{product.sku || '—'}</TableCell>
                <TableCell>{product.currency} {product.price}</TableCell>
                <TableCell align="right">{product.quantity}</TableCell>
                <TableCell><Button onClick={() => setEditing(product)}>Update stock</Button></TableCell>
              </TableRow>)}
              {!result.data.total && <TableRow><TableCell colSpan={5}>No products assigned to this store.</TableCell></TableRow>}
            </TableBody>
          </Table> : <Table aria-label="Store customers">
            <TableHead><TableRow>
              <TableCell>Name</TableCell><TableCell>Email</TableCell><TableCell>Phone</TableCell><TableCell>Last order</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {customers.data?.data.map(customer => <TableRow key={customer.email}>
                <TableCell>{customer.name}</TableCell><TableCell>{customer.email}</TableCell><TableCell>{customer.phone}</TableCell>
                <TableCell>{new Date(customer.last_order_at).toLocaleDateString()}</TableCell>
              </TableRow>)}
              {!result.data.total && <TableRow><TableCell colSpan={4}>Customers appear after checkout with products from this store.</TableCell></TableRow>}
            </TableBody>
          </Table>}
          <TablePagination component="div" count={result.data.total}
            page={Math.min(page, Math.max(0, Math.ceil(result.data.total / result.data.pageSize) - 1))}
            rowsPerPage={result.data.pageSize} rowsPerPageOptions={[]} onPageChange={(_, value) => setPage(value)} />
        </Paper>}
      </>}
      {importing && <InventoryImport onClose={() => setImporting(false)}
        importRows={async rows => {
          try {
            const response = await api.post<{ data: { imported: number } }>('/store-portal/inventory/import', { rows }, { headers: authHeaders });
            return response.data.data.imported;
          } catch (error) { onError(error); throw error; }
        }}
        onImported={async count => {
          setImporting(false);
          setNotice(`Imported ${count} ${count === 1 ? 'product' : 'products'}.`);
          await inventory.refetch();
        }} />}
      {editing && <StockDialog product={editing} close={() => setEditing(undefined)} save={async quantity => {
        try {
          await api.put(`/store-portal/inventory/${encodeURIComponent(editing.id)}/stock`, { quantity }, { headers: authHeaders });
          setNotice('Stock quantity updated.');
          await inventory.refetch();
        } catch (error) { onError(error); throw error; }
      }} />}
    </Container>
  );
}

export default function StorePortal() {
  const [token, setToken] = useState(() => sessionStorage.getItem(sessionKey));
  const [notice, setNotice] = useState('');
  const queryClient = useQueryClient();

  const endSession = useCallback((message = '') => {
    sessionStorage.removeItem(sessionKey);
    setToken(null);
    setNotice(message);
    queryClient.removeQueries(['store-portal', token]);
  }, [queryClient, token]);

  return (
    <ThemeProvider theme={adminTheme}>
      <Box sx={{ bgcolor: 'background.default', minHeight: '100dvh' }}>
        {token ? <Workspace key={token} token={token} endSession={endSession} />
          : <StoreLogin notice={notice} onLogin={value => {
            sessionStorage.setItem(sessionKey, value);
            setToken(value);
            setNotice('');
          }} />}
      </Box>
    </ThemeProvider>
  );
}
