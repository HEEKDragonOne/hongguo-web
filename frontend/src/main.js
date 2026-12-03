import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import router from '@router/index';
import { normalizeLegacyHash } from '@router/compat';
import '@assets/styles/index.css';

normalizeLegacyHash();

createApp(App).use(createPinia()).use(router).mount('#app');
