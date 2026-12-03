<script setup>
import AppHeader from './AppHeader.vue';
import AppFooter from './AppFooter.vue';
import Toast from '@components/Toast.vue';
</script>

<template>
  <AppHeader />
  <main class="container">
    <router-view v-slot="{ Component }">
      <KeepAlive>
        <component :is="Component" />
      </KeepAlive>
    </router-view>
  </main>
  <AppFooter />
  <Toast />
</template>
