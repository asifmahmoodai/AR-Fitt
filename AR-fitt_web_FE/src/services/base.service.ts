import axios, { AxiosRequestConfig, CancelTokenStatic, CancelTokenSource } from "axios";
import CONSTANTS from "../utils/constants/CONSTANTS";
import { setCurrentForm, setErrorMsg } from "../redux/signup/SignupActions";

export default class HTTPService {
  CancelToken: CancelTokenStatic;
  source: CancelTokenSource;
  constructor() {
    this.CancelToken = axios.CancelToken;
    this.source = this.CancelToken.source();
  }

  static setToken(token: string) {
    (axios as any).defaults.headers["Authorization"] = `Bearer ${token}`;
  }

  public get = async (
    url: string,
    dispatch: any,
    { reportError = true, ...config }: AxiosRequestConfig & { reportError?: boolean } = {}
  ): Promise<any> => {
    return axios
      .get(`${url}`, {
        ...config,
        cancelToken: this.source.token,
      })
      .catch((err: any) => {
        if (err?.response?.data?.message === "Unauthorized access") {
          window.location.href = "/";
          dispatch(setCurrentForm(CONSTANTS.SIGN_UP_BASIC_INFO));
          Object.keys(localStorage).forEach((key) => {
      if (!key.startsWith("recommendedColors_")) {
        localStorage.removeItem(key); // Clear all keys except recommended colors
      }
    });
          // localStorage.clear();
          sessionStorage.clear();
        }
        const message = err?.response?.data?.message;
        if (reportError && typeof message === "string") dispatch(setErrorMsg(message));
        throw err;
      });
  };
  public post = async (
    url: string,
    body?: any,
    options?: any
  ): Promise<any> => {
    return axios.post(`${url}`, body, {
      ...options,
      headers: {
        ...(options?.headers || {}), // Include any existing headers from options
      },
      cancelToken: this.source.token,
    });
  };

  public put = async (
    url: string,
    body?: any,
    options?: any
  ): Promise<any> => {
    return axios.put(`${url}`, body, {
      ...options,
      headers: {
        ...(options?.headers || {}), // Include any existing headers from options
      },
      cancelToken: this.source.token,
    });
  };

  public delete = async (
    url: string,
    options?: any
  ): Promise<any> => {
    return axios.delete(`${url}`, {
      ...options,
      headers: {
        ...(options?.headers || {}), // Include any existing headers from options
      },
      cancelToken: this.source.token,
    });
  };

  private updateCancelToken() {
    this.source = this.CancelToken.source();
  }
  cancel = () => {
    this.source.cancel("Explicitly cancelled HTTP request");
    this.updateCancelToken();
  };
}
