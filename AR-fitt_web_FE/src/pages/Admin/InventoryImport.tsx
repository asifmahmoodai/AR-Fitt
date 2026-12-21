import { useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { AdminStore, adminError, adminService, InventoryRow } from '../../services/admin.service';

const columns = ['sku', 'name', 'brand', 'price', 'currency', 'quantity', 'category', 'image_url'] as const;

function parseInventoryCsv(csv: string): InventoryRow[] {
  const input = csv.replace(/^\uFEFF/, '').trimEnd();
  const cell = /(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r\n|\n|\r|$)/y;
  const records: string[][] = [];
  let row: string[] = [];
  let position = 0;

  while (position < input.length) {
    cell.lastIndex = position;
    const match = cell.exec(input);
    if (!match || cell.lastIndex === position) throw new Error(`Invalid CSV near row ${records.length + 1}.`);
    row.push((match[1]?.replace(/""/g, '"') ?? match[2]).trim());
    position = cell.lastIndex;
    if (match[3] !== ',') {
      if (row.some(Boolean)) records.push(row);
      row = [];
    }
  }
  if (row.length) records.push([...row, '']);

  const headers = records.shift()?.map(header => header.toLowerCase()) ?? [];
  if (headers.length !== columns.length || columns.some(column => !headers.includes(column))) {
    throw new Error('Use the column names in the CSV template.');
  }
  if (!records.length || records.length > 500) throw new Error('Include between 1 and 500 product rows.');

  const seen = new Set<string>();
  return records.map((values, index) => {
    const get = (column: typeof columns[number]) => values[headers.indexOf(column)];
    const [sku, name, brand, price, currency, stock, category, imageUrl] = columns.map(get);
    const quantity = Number(stock);
    if (values.length !== columns.length || !sku || !name || !brand || !stock || !category ||
        !/^\d{1,12}(\.\d{1,2})?$/.test(price) || !/^[a-z]{3}$/i.test(currency) ||
        !/^\d+$/.test(stock) || quantity > 2147483647) {
      throw new Error(`Product row ${index + 1} has missing or invalid values. Check price, currency and stock quantity.`);
    }
    if (imageUrl) {
      try {
        if (!/^https?:\/\//i.test(imageUrl) || !new URL(imageUrl).hostname) throw new Error();
      } catch {
        throw new Error(`Product row ${index + 1} needs a valid HTTP or HTTPS image URL.`);
      }
    }
    if (seen.has(sku)) throw new Error(`Product row ${index + 1} repeats SKU "${sku}".`);
    seen.add(sku);
    return { sku, name, brand, price, currency: currency.toUpperCase(), quantity, category, imageUrl: imageUrl || undefined };
  });
}

type Props = {
  onClose: () => void;
  onImported: (count: number) => Promise<void>;
} & ({ stores: AdminStore[]; importRows?: never } |
  { stores?: never; importRows: (rows: InventoryRow[]) => Promise<number> });

export default function InventoryImport({ stores, importRows, onClose, onImported }: Props) {
  const [storeId, setStoreId] = useState('');
  const [rows, setRows] = useState<InventoryRow[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load(file: File) {
    setBusy(true);
    setRows([]);
    setError('');
    try {
      if (file.size > 1024 * 1024) throw new Error('Choose a CSV file under 1 MB.');
      setRows(parseInventoryCsv(await file.text()));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read CSV.');
    } finally {
      setBusy(false);
    }
  }

  async function upload() {
    setBusy(true);
    setError('');
    try {
      const count = await (importRows ? importRows(rows) : adminService.importInventory(storeId, rows));
      await onImported(count);
    } catch (err) {
      setError(adminError(err, 'Could not import inventory.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="sm">
      <DialogTitle>Import inventory</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Typography variant="body2">Upload up to 500 products per file. Use an existing category name or ID in each row. An image URL replaces the product image URLs. Leave it blank to keep existing images.</Typography>
          {stores && <>
            {!stores.length && <Alert severity="info">Add a store before importing inventory.</Alert>}
            <TextField select label="Store" value={storeId} onChange={event => setStoreId(event.target.value)} disabled={busy}>
              {stores.map(store => <MenuItem key={store.id} value={store.id}>{store.name}</MenuItem>)}
            </TextField>
          </>}
          <Stack direction="row" spacing={1} flexWrap="wrap">
            <Button href={`${process.env.PUBLIC_URL || ""}/inventory-template.csv`} download="inventory-template.csv">Download template</Button>
            <Button component="label" variant="outlined" disabled={busy}>
              Choose CSV
              <input hidden type="file" accept=".csv,text/csv" onChange={event => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) void load(file);
              }} />
            </Button>
          </Stack>
          {rows.length > 0 && <Typography role="status">{rows.length} product rows ready to import.</Typography>}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={onClose}>Cancel</Button>
        <Button disabled={busy || !rows.length || (!importRows && !storeId)} variant="contained" onClick={upload}>Import products</Button>
      </DialogActions>
    </Dialog>
  );
}
