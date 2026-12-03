import { createRouter, createWebHashHistory } from 'vue-router';
import DefaultLayout from '@layouts/DefaultLayout.vue';

const routes = [
  {
    path: '/',
    component: DefaultLayout,
    children: [
      { path: '', name: 'discover', component: () => import('@views/DiscoverView.vue') },
      { path: 'search', name: 'search', component: () => import('@views/SearchView.vue') },
      { path: 'player', name: 'player', component: () => import('@views/PlayerView.vue') },
      { path: 'library', name: 'library', component: () => import('@views/LibraryView.vue') },
      { path: 'tasks', name: 'tasks', component: () => import('@views/TasksView.vue') },
      { path: 'settings', name: 'settings', component: () => import('@views/SettingsView.vue') },
    ],
  },
  { path: '/:pathMatch(.*)*', redirect: '/' },
];

const router = createRouter({
  history: createWebHashHistory(),
  routes,
});

export default router;
