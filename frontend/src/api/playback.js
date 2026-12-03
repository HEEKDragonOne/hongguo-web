import http from './request';

export const getPlayInfo = payload => http.post('/api/play-info', payload);

export const getDanmaku = payload => http.post('/api/danmaku', payload);

export const getComments = payload => http.post('/api/comments', payload);
