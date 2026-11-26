import axios from 'axios';
import CONSTANTS from '../utils/constants/CONSTANTS';
import adminAuthService from './adminAuth.service';
import { jwtDecode } from 'jwt-decode';

const guestOrderTokenKey = 'arfitt-guest-order-token';
const activeToken = (key: string): string | null => {
  const token = localStorage.getItem(key);
  if (!token) return null;
  try {
    const { exp } = jwtDecode<{ exp?: number }>(token);
    return exp && exp > Math.floor(Date.now() / 1000) ? token : null;
  } catch { return null; }
};
export const isGuestOrderSession = () => !activeToken(CONSTANTS.ACCESS_TOKEN);

export const orderStatuses = ['pending', 'confirmed', 'processing', 'shipped', 'out_for_delivery', 'delivered', 'cancelled'];
export const statusLabel = (status: string) => status.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
export const money = (amount: number, currency = 'GBP') => new Intl.NumberFormat('en-GB', { style: 'currency', currency }).format(amount / 100);
export interface Order {
  id: string; customer_name: string; customer_email: string; address: string; phone: string;
  items: { id: string; name: string; price: number; quantity: number }[];
  total_minor: number; currency: string; status: string; carrier: string; tracking_number: string;
  estimated_delivery: string | null; version: number; created_at: string; modified_at: string;
  events?: { id: string; status: string; note: string; created_at: string }[];
}
export interface OrderPage { data: Order[]; total: number; page: number; pageSize: number }
const client = axios.create({ baseURL: process.env.REACT_APP_NODE_BACKEND_BASE_URL });
client.interceptors.request.use(config => {
  const token = activeToken(CONSTANTS.ACCESS_TOKEN) || activeToken(guestOrderTokenKey);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  else delete config.headers.Authorization;
  return config;
});
export const orderService = {
  async create(data: any): Promise<Order> {
    const response = (await client.post('/orders', data)).data;
    if (response.guestToken) localStorage.setItem(guestOrderTokenKey, response.guestToken);
    return response.data;
  },
  async list(page: number): Promise<OrderPage> { return (await client.get('/orders', { params: { page } })).data; },
  async get(id: string): Promise<Order> { return (await client.get(`/orders/${encodeURIComponent(id)}`)).data.data; },
  async adminList(params: any): Promise<OrderPage> { return (await adminAuthService.getAdminAxios().get('/admin/orders', { params })).data; },
  async adminGet(id: string): Promise<Order> { return (await adminAuthService.getAdminAxios().get(`/admin/orders/${encodeURIComponent(id)}`)).data.data; },
  async update(id: string, data: any): Promise<Order> { return (await adminAuthService.getAdminAxios().put(`/admin/orders/${encodeURIComponent(id)}`, data)).data.data; },
};
