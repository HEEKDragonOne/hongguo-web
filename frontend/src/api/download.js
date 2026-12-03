import http from './request';
import { getClientId } from '@utils/storage';

export const submitDownload = payload => http.post('/api/downloads', payload);

export const getTasks = () => http.get('/api/tasks');

export const deleteTasks = taskIds => http.post('/api/tasks/delete', { taskIds });

export const retryTask = taskId => http.post(`/api/tasks/${taskId}/retry`, {});

export const cancelTask = taskId => http.post(`/api/tasks/${taskId}/cancel`, {});

export const mergeTasks = taskIds => http.post('/api/merge', { taskIds });

export const fileUrl = taskId => `/api/files/${taskId}?clientId=${encodeURIComponent(getClientId())}`;
