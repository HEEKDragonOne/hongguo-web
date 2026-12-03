<template>
  <div id="toast" class="toast" :class="{ show: ui.toastState.show, error: ui.toastState.error }" role="status" aria-live="polite">
    {{ ui.toastState.message }}
  </div>
</template>

<script setup>
import { useUiStore } from '@stores/ui';

const ui = useUiStore();
</script>
