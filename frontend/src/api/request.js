import axios from 'axios';
import { getClientId } from '@utils/storage';

const http = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || '',
  timeout: 60000,
});

http.interceptors.request.use(config => {
  config.headers['X-Client-Id'] = getClientId();
  if (config.data !== undefined && config.method !== 'get') {
    config.headers['Content-Type'] = 'application/json';
  }
  return config;
});

http.interceptors.response.use(
  response => {
    const data = response.data;
    if (data && data.success === false) {
      const error = new Error(data.error || `请求失败（HTTP ${response.status}）`);
      error.status = response.status;
      throw error;
    }
    return data;
  },
  error => {
    const status = error.response?.status || 0;
    const data = error.response?.data;
    const normalized = new Error(data?.error || error.message || `请求失败（HTTP ${status}）`);
    normalized.status = status;
    throw normalized;
  },
);

export default http;
