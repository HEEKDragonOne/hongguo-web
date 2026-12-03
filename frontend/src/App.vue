<script setup>
import { useBootstrap } from '@composables/useBootstrap';

const { start } = useBootstrap();
start();
</script>

<template>
  <router-view />
</template>
