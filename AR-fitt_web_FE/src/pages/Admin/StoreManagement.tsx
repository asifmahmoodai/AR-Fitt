import { useCallback, useEffect, useState } from 'react';
import { Alert, Button, Checkbox, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Paper, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { AdminStore, adminError, adminService } from '../../services/admin.service';
import { AdminPageHeader } from './AdminUI';

const emptyForm = { name: '', website: '', loginEmail: '', password: '', disableLogin: false };

export default function StoreManagement() {
  const [stores, setStores] = useState<AdminStore[]>([]);
  const [editing, setEditing] = useState<AdminStore | null | undefined>(undefined);
  const [form, setForm] = useState(emptyForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [connection, setConnection] = useState<AdminStore | null>(null);
  const [inventoryKey, setInventoryKey] = useState('');
  const [deleting, setDeleting] = useState<AdminStore | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setStores(await adminService.getStores());
    } catch (err) {
      setError(adminError(err, 'Could not load stores.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  function openStore(store: AdminStore | null) {
    setForm(store
      ? { ...emptyForm, name: store.name, website: store.website ?? '', loginEmail: store.loginEmail ?? '' }
      : emptyForm);
    setFormError('');
    setEditing(store);
  }

  async function save() {
    setSaving(true);
    setFormError('');
    try {
      const login = form.disableLogin ? { disableLogin: true }
        : form.password ? { loginEmail: form.loginEmail.trim(), password: form.password } : {};
      await adminService.saveStore(editing?.id, {
        name: form.name.trim(), website: form.website.trim() || null, ...login,
      });
      setEditing(undefined);
      await refresh();
    } catch (err) {
      setFormError(adminError(err, 'Could not save store.'));
    } finally {
      setSaving(false);
    }
  }

  async function remove(store: AdminStore) {
    setSaving(true);
    setError('');
    try {
      await adminService.deleteStore(store.id);
      setDeleting(null);
      await refresh();
    } catch (err) {
      setDeleting(null);
      setError(adminError(err, 'Could not delete store.'));
    } finally {
      setSaving(false);
    }
  }

  async function changeKey(revoke: boolean) {
    if (!connection) return;
    setSaving(true);
    setFormError('');
    try {
      const key = await adminService.setInventoryKey(connection.id, revoke);
      setInventoryKey(key ?? '');
      setConnection({ ...connection, hasInventoryKey: !!key });
      await refresh();
    } catch (err) {
      setFormError(adminError(err, 'Could not change inventory key.'));
    } finally {
      setSaving(false);
    }
  }

  function closeConnection() {
    setConnection(null);
    setInventoryKey('');
    setFormError('');
  }

  return (
    <>
      <AdminPageHeader title="Stores" description="Create stores, manage their logins, and assign inventory.">
        <Button href="/store">Store portal</Button>
        <Button onClick={refresh}>Refresh</Button>
        <Button variant="contained" onClick={() => openStore(null)}>Add store</Button>
      </AdminPageHeader>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {loading ? <CircularProgress /> : (
        <Paper sx={{ overflowX: 'auto' }}>
          <Table aria-label="Stores">
            <TableHead><TableRow>
              <TableCell>Store</TableCell><TableCell>Website</TableCell><TableCell>Store login</TableCell><TableCell>Products</TableCell><TableCell>Customers</TableCell><TableCell>Actions</TableCell>
            </TableRow></TableHead>
            <TableBody>
              {stores.length === 0 && <TableRow><TableCell colSpan={6}>No stores yet.</TableCell></TableRow>}
              {stores.map(store => <TableRow key={store.id}>
                <TableCell>{store.name}</TableCell>
                <TableCell>{store.website || '—'}</TableCell>
                <TableCell>{store.loginEmail || 'Not set up'}</TableCell>
                <TableCell>{store._count.items}</TableCell>
                <TableCell>{store._count.customers ?? 0}</TableCell>
                <TableCell>
                  <Button onClick={() => openStore(store)}>Edit</Button>
                  <Button onClick={() => { setFormError(''); setConnection(store); }}>Connect</Button>
                  <Button color="error" onClick={() => setDeleting(store)}>Delete</Button>
                </TableCell>
              </TableRow>)}
            </TableBody>
          </Table>
        </Paper>
      )}
      <Dialog open={editing !== undefined} onClose={saving ? undefined : () => setEditing(undefined)} fullWidth maxWidth="sm">
        <DialogTitle>{editing ? 'Edit store' : 'Add store'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            {formError && <Alert severity="error">{formError}</Alert>}
            <TextField autoFocus required label="Store name" value={form.name} onChange={event => setForm({ ...form, name: event.target.value })} />
            <TextField label="Website" placeholder="https://example.com" type="url" value={form.website} onChange={event => setForm({ ...form, website: event.target.value })} />
            <TextField label="Store login email" type="email" autoComplete="off" disabled={saving || form.disableLogin}
              value={form.loginEmail} onChange={event => setForm({ ...form, loginEmail: event.target.value })} />
            <TextField label={editing?.loginEmail ? 'New store password' : 'Store password'} type="password"
              autoComplete="new-password" inputProps={{ minLength: 12, maxLength: 128 }}
              helperText={editing?.loginEmail ? 'A new password signs out all current store sessions.' : 'Use at least 12 characters to enable store sign-in.'}
              disabled={saving || form.disableLogin} value={form.password}
              onChange={event => setForm({ ...form, password: event.target.value })} />
            {editing?.loginEmail && <FormControlLabel label="Disable store login" control={
              <Checkbox checked={form.disableLogin} disabled={saving}
                onChange={event => setForm({ ...form, disableLogin: event.target.checked })} />
            } />}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={saving} onClick={() => setEditing(undefined)}>Cancel</Button>
          <Button disabled={saving || !form.name.trim() || (!form.disableLogin && (
            (form.password !== '' && (form.password.length < 12 || !form.loginEmail.trim())) ||
            (form.loginEmail.trim() !== (editing?.loginEmail ?? '') && !form.password)
          ))} variant="contained" onClick={save}>Save store</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={!!connection} onClose={saving ? undefined : closeConnection} fullWidth maxWidth="sm">
        <DialogTitle>Connect {connection?.name}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Typography variant="body2">Send inventory from your store server using this endpoint and a bearer key. Save the key when it appears.</Typography>
            <TextField label="Inventory import URL" value={`${process.env.REACT_APP_NODE_BACKEND_BASE_URL?.replace(/\/$/, '') || ''}/stores/${connection?.id ?? ''}/inventory/import`} InputProps={{ readOnly: true }} />
            {inventoryKey && <TextField label="Inventory key" value={inventoryKey} InputProps={{ readOnly: true }} />}
            {connection?.hasInventoryKey && <Typography variant="body2">Rotating or revoking the key immediately removes access for the current key.</Typography>}
            {formError && <Alert severity="error">{formError}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={saving} onClick={closeConnection}>Close</Button>
          {connection?.hasInventoryKey && <Button disabled={saving} color="error" onClick={() => changeKey(true)}>Revoke key</Button>}
          <Button disabled={saving} variant="contained" onClick={() => changeKey(false)}>{connection?.hasInventoryKey ? 'Rotate key' : 'Generate key'}</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={!!deleting} onClose={saving ? undefined : () => setDeleting(null)}>
        <DialogTitle>Delete {deleting?.name}?</DialogTitle>
        <DialogContent>A store must have no assigned products or customer records before it can be deleted.</DialogContent>
        <DialogActions>
          <Button disabled={saving} onClick={() => setDeleting(null)}>Cancel</Button>
          <Button disabled={saving || !deleting || deleting._count.items > 0 || (deleting._count.customers ?? 0) > 0} color="error" onClick={() => deleting && remove(deleting)}>Delete store</Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
