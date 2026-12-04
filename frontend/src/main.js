import { createApp } from 'vue';
import { createPinia } from 'pinia';
import {
  ElButton,
  ElCheckbox,
  ElInput,
  ElOption,
  ElProgress,
  ElSelect,
  ElSwitch,
  ElTabPane,
  ElTabs,
} from 'element-plus';
import App from './App.vue';
import router from '@router/index';
import { normalizeLegacyHash } from '@router/compat';
import 'element-plus/theme-chalk/base.css';
import 'element-plus/theme-chalk/el-button.css';
import 'element-plus/theme-chalk/el-checkbox.css';
import 'element-plus/theme-chalk/el-input.css';
import 'element-plus/theme-chalk/el-option.css';
import 'element-plus/theme-chalk/el-popper.css';
import 'element-plus/theme-chalk/el-scrollbar.css';
import 'element-plus/theme-chalk/el-progress.css';
import 'element-plus/theme-chalk/el-select.css';
import 'element-plus/theme-chalk/el-switch.css';
import 'element-plus/theme-chalk/el-tab-pane.css';
import 'element-plus/theme-chalk/el-tabs.css';
import 'element-plus/theme-chalk/dark/css-vars.css';
import '@assets/styles/index.css';
import '@assets/styles/element-plus.css';

document.documentElement.classList.add('dark');
normalizeLegacyHash();

const app = createApp(App);
[ElButton, ElCheckbox, ElInput, ElOption, ElProgress, ElSelect, ElSwitch, ElTabPane, ElTabs].forEach(component => {
  app.component(component.name, component);
});
app.use(createPinia()).use(router).mount('#app');
