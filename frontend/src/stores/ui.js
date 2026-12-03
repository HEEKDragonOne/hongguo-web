import { defineStore } from 'pinia';
import { reactive, ref } from 'vue';

export const useUiStore = defineStore('ui', () => {
  const toastState = reactive({ message: '', show: false, error: false });
  const view = ref('discover');
  let toastTimer = null;

  function toast(message, isError = false) {
    toastState.message = message;
    toastState.error = isError;
    toastState.show = true;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastState.show = false;
    }, 2800);
  }

  function dispose() {
    clearTimeout(toastTimer);
  }

  return { toastState, view, toast, dispose };
});
