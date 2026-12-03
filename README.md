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
- [🐳 快速部署](#deploy)
- [🚀 本地启动](#quickstart)

---

<a id="preview"></a>

## 🖼️ 效果展示

首页

![首页效果](docs/images/home.png)

搜索与详情

![搜索与详情效果](docs/images/search.png)

<a id="deploy"></a>

## 🐳 快速部署

```bash
docker run -d \
  --name hongguo-web \
  --restart=always \
  -p 4173:4173 \
  -v ./docker-data/web-data:/data \
  -v ./docker-data/web-downloads:/downloads \
  theloong/hongguo-web:1.0
```

访问 `http://服务器IP:4173`

<a id="quickstart"></a>

## 🚀 本地启动

```bash
git clone https://github.com/HEEKDragonOne/hongguo-web.git
cd hongguo-web
npm install # 安装node依赖
cd frontend
npm install # 安装前端依赖

# 启动，在hongguo-web目录下执行
npm run web # 启动node服务
npm run frontend:build # 构建产物,构建产物输出到 `server/public`
```

访问`http://localhost:4173` 直接进入首页

如需要只查看前端效果，执行命令：

```bash
npm run frontend:dev
```

访问`http://localhost:5173` 直接进入首页（端口不一样）

### 发布

前端构建完毕后，直接执行命令打包镜像：

```bash
docker build -f Dockerfile.cn -t hongguo-web:latest .
```

启动容器后，直接访问 `http://服务器IP:4173`





---

[GitHub 仓库](https://github.com/HEEKDragonOne/hongguo-web)
