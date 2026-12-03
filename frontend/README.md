# hongguo-web 前端

基于 Vite + Vue 3 + Pinia + Vue Router 的前端工程。构建产物直接输出到 `../server/public`，由本地 Node 进程提供静态文件服务。

## 目录结构

```text
public/                 原样拷贝的静态资源（logo、favicon、robots）
src/
  api/                  后端接口封装（axios 实例 + 按模块拆分）
  assets/               参与编译的资源（全局样式、图片、图标、字体）
  components/           可复用组件
  composables/          组合式函数
  layouts/              布局组件（头部、尾部、默认布局）
  router/               路由与地址兼容
  stores/               Pinia 状态仓库
  utils/                纯工具函数
  views/                页面级组件
  main.js               应用入口
  App.vue               根组件
```

## 命令

```bash
npm install       # 安装前端依赖
npm run dev       # 开发模式（/api 代理到 http://127.0.0.1:4173）
npm run build     # 构建到 ../server/public
npm run lint      # ESLint 检查
npm run format    # Prettier 格式化
```

生产环境在仓库根目录执行 `npm run frontend:build` 即可。
