import { jwtDecode } from "jwt-decode";

type DecodedToken = {
  exp?: number;
  userType?: string;
};

export const isGuestSession = (token: string | null): boolean =>
  Boolean(token && isTokenValid(token) && jwtDecode<DecodedToken>(token).userType === "guest_user");

export const isTokenValid = (token: string | null): boolean => {
  if (!token) {
    return false;
  }

  try {
    const decoded = jwtDecode<DecodedToken>(token);
    if (decoded.exp) {
      return decoded.exp > Math.floor(Date.now() / 1000);
    }
    return true;
  } catch (error) {
    return false;
  }
};


