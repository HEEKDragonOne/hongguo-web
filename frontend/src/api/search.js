import http from './request';

export const searchDrama = (query, page = 1) => http.get('/api/search', { params: { q: query, page } });
