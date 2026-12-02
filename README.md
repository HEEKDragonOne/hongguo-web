<div align="center">

<img src="docs/images/logo.svg" alt="Hongguo Web Cinema Logo" width="112" />

# 红果短剧 · Web Cinema

### 红果短剧网页版 · 在线播放与分集下载

> 免登录直达 · 分类榜单 · 搜索详情 · 在线播放 · 下载导出
>

[简体中文](README.md) · [效果展示](#preview) · [本地启动](#quickstart) · [部署](#deploy) · [GitHub](https://github.com/HEEKDragonOne/hongguo-web)

[![Node.js 22+](https://img.shields.io/badge/Node.js-22%2B-green?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-blue)](package.json)

</div>

---

**红果短剧 · Web Cinema** 是红果短剧的网页版，提供分类榜单、搜索详情、在线播放、弹幕评论、分集下载与合并导出。支持本地化部署。

---

## 📑 目录

- [🖼️ 效果展示](#preview)
- [🚀 本地启动](#quickstart)
- [🐳 部署](#deploy)

---

<a id="preview"></a>

## 🖼️ 效果展示

首页

![首页效果](docs/images/home.png)

搜索与详情

![搜索与详情效果](docs/images/search.png)

<a id="quickstart"></a>

## 🚀 本地启动

需要 Node.js 22.12+。

```bash
git clone https://github.com/HEEKDragonOne/hongguo-web.git
cd hongguo-web
npm install
npm run web
```

访问 `http://localhost:4173`，直接进入首页。

<a id="deploy"></a>

## 🐳 部署

```bash
docker build -f Dockerfile.cn -t hongguo-web:latest .
```

```bash
# docker-compose up -d
docker run -d \
  --name hongguo-web \
  --restart=always \
  -p 4173:4173 \
  -v ./docker-data/web-data:/data \
  -v ./docker-data/web-downloads:/downloads \
  hongguo-web:latest
```

访问 `http://服务器IP:4173`

---

[GitHub 仓库](https://github.com/HEEKDragonOne/hongguo-web)
