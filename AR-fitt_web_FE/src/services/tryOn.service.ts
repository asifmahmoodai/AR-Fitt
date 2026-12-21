import { isGuestSession } from '../utils/helpers/auth';
import CONSTANTS from '../utils/constants/CONSTANTS';

export const guestPreviewUsedKey = 'arfitt.guest-time-exhausted';

const base = (process.env.REACT_APP_NODE_BACKEND_BASE_URL || '').replace(/\/+$/, '');

type PersonalTryOnAccess =
  | { outcome: 'allowed' | 'sign_in' | 'subscribe' | 'cloud_not_configured' }
  | { outcome: 'verify'; message: string };

export async function getPersonalTryOnAccess(signal?: AbortSignal, cloud = false, catalog = false): Promise<PersonalTryOnAccess> {
  const token = localStorage.getItem(CONSTANTS.ACCESS_TOKEN);
  if (!token || (catalog && isGuestSession(token) && localStorage.getItem(guestPreviewUsedKey) === '1')) {
    return { outcome: 'sign_in' };
  }
  const response = await fetch(`${base}/try-on/${catalog ? 'catalog' : 'personal'}/access${cloud ? '?preview=cloud' : ''}`, {
    headers: { Authorization: `Bearer ${token}` },
    credentials: catalog ? 'include' : 'omit',
    signal,
  });
  if (response.status === 401) return { outcome: 'sign_in' };
  if (response.status === 402) return { outcome: 'subscribe' };

  const body = await response.json().catch(() => null);
  if (cloud && response.status === 503 && body?.code === 'cloud_not_configured') {
    return { outcome: 'cloud_not_configured' };
  }
  if (response.status === 403 && typeof body?.message === 'string') {
    return { outcome: 'verify', message: body.message };
  }
  if (response.ok && body?.allowed === true) return { outcome: 'allowed' };
  throw new Error('Unable to check Personal Try On access. Please try again.');
}

type TryOnStart =
  | { outcome: 'allowed'; remaining: number | null }
  | { outcome: 'sign_in'; guestTrialEnded: boolean }
  | { outcome: 'subscribe' };

export async function startTryOn(productId: string): Promise<TryOnStart> {
  const token = localStorage.getItem(CONSTANTS.ACCESS_TOKEN);
  if (!token) return { outcome: 'sign_in', guestTrialEnded: false };

  const response = await fetch(`${base}/try-on/${encodeURIComponent(productId)}/start`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
    credentials: 'omit',
  });
  if (response.status === 401) {
    if (localStorage.getItem(CONSTANTS.ACCESS_TOKEN) === token) localStorage.removeItem(CONSTANTS.ACCESS_TOKEN);
    return { outcome: 'sign_in', guestTrialEnded: false };
  }

  const body = await response.json().catch(() => null);
  if (response.status === 402 && body?.code === 'guest_trial_used') {
    return { outcome: 'sign_in', guestTrialEnded: true };
  }
  if (response.status === 402 && (body?.code === 'account_trial_used' || body?.code === 'subscription_required')) return { outcome: 'subscribe' };
  if (response.ok && (typeof body?.remaining === 'number' || body?.remaining === null)) {
    return { outcome: 'allowed', remaining: body.remaining };
  }
  if ((response.status === 403 || response.status === 404) && typeof body?.message === 'string') {
    throw new Error(body.message);
  }
  throw new Error('Unable to start Try On. Please try again.');
}

export async function createCloudTryOnSession(productId: string | undefined, requestKey: string, queue: boolean, signal: AbortSignal): Promise<unknown> {
  const token = localStorage.getItem(CONSTANTS.ACCESS_TOKEN);
  if (!token) throw new Error('Sign in to use Cloud Try On.');
  const path = productId ? `/try-on/${encodeURIComponent(productId)}/ikawn-session` : '/try-on/ikawn-session';
  const response = await fetch(base + path, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'Idempotency-Key': requestKey },
    body: JSON.stringify({ queue }),
    credentials: productId ? 'include' : 'omit',
    cache: 'no-store',
    signal,
  });
  const body = await response.json().catch(() => null);
  if (isGuestSession(token) && body?.code === 'guest_trial_used') {
    localStorage.setItem(guestPreviewUsedKey, '1');
  }
  if ((response.status === 200 || response.status === 201 || response.status === 202) && body) return body;
  const error = new Error(body?.message || 'Could not connect to Cloud Try On.');
  if (body?.code === 'cloud_session_ended') error.name = 'CloudSessionEnded';
  throw error;
}

export async function cleanPersonalGarment(file: File, signal: AbortSignal): Promise<Blob> {
  const token = localStorage.getItem(CONSTANTS.ACCESS_TOKEN);
  if (!token) throw new Error('Sign in to clean your garment photo.');
  const response = await fetch(`${base}/try-on/personal/clean-garment`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': file.type },
    body: file,
    credentials: 'omit',
    cache: 'no-store',
    signal,
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.image !== 'string') {
    throw new Error(result?.message || 'Could not clean your garment photo.');
  }
  const binary = atob(result.image);
  const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
  return new Blob([bytes], { type: 'image/webp' });
}
