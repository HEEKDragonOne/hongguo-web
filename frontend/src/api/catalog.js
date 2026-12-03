import http from './request';

export const getStatus = () => http.get('/api/status');

export const getCategories = () => http.get('/api/categories');

export const getCatalog = (category, page = 1) => http.get('/api/catalog', { params: { category, page } });

export const getSeries = seriesId => http.get(`/api/series/${encodeURIComponent(seriesId)}`);
