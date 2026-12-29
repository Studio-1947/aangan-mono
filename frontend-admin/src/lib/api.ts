import axios from 'axios';
import { playDone, playFailed } from '@/lib/sound';

const api = axios.create({
  // Same-site /api by default: the dev server proxies it, production sets VITE_API_URL=/api.
  baseURL: import.meta.env.VITE_API_URL || '/api',
});

// Auto attach Authorization header if token exists
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('admin_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

/** A change (save, approve, refund, delete), not a read: only these are heard. */
const isChange = (method?: string) => !['get', 'head', 'options'].includes((method || 'get').toLowerCase());

api.interceptors.response.use(
  (response) => {
    if (isChange(response.config.method)) playDone();
    return response;
  },
  (error) => {
    if (!axios.isCancel(error) && isChange(error?.config?.method)) playFailed();
    if (error?.response?.status === 401) {
      localStorage.removeItem('admin_token');
    }
    return Promise.reject(error);
  }
);

export default api;
