<template>
  <section id="view-settings" class="view" :hidden="ui.view !== 'settings'" aria-labelledby="settings-title">
    <div class="page-head"><div><p class="eyebrow">SETTINGS</p><h1 class="page-title" id="settings-title">设置</h1><p>偏好设置保存在当前浏览器。</p></div></div>
    <div class="settings-grid">
      <section class="panel"><h2>播放与下载</h2>
        <label class="field"><span>默认下载画质</span>
          <el-select id="setting-quality" v-model="app.settings.quality" @change="app.saveSettings">
            <el-option label="自动" value="auto" />
            <el-option label="720P" value="720p" />
            <el-option label="1080P" value="1080p" />
          </el-select>
        </label>
        <label class="field"><span>下载并发数<small>同时下载的分集数；建议 1–3，过高可能被来源限流导致下载失败。改动立即生效并保存到服务端</small></span>
          <el-select id="setting-concurrency" popper-class="concurrency-popper" :model-value="app.serverInfo?.concurrency || 1" :disabled="!app.serverInfo" @change="app.setConcurrency">
            <el-option v-for="option in CONCURRENCY_OPTIONS" :key="option" :label="String(option)" :value="option" />
          </el-select>
        </label>
        <label class="switch-row"><span>自动播放下一集<small>当前集结束后继续播放</small></span><el-switch id="setting-autoplay" v-model="app.settings.autoplay" @change="app.saveSettings" /></label>
        <label class="switch-row"><span>显示弹幕<small>播放时叠加官方弹幕</small></span><el-switch id="setting-danmaku" v-model="app.settings.danmaku" @change="app.saveSettings" /></label>
        <el-button id="clear-local" text @click="app.clearLocal">清除本地记录</el-button>
      </section>
      <section class="panel"><h2>关于 Web 版</h2>
        <p>本版本复用现有服务端接口与官方数据源，保留搜索、分类、播放、下载、任务管理、追剧与观看记录等能力。</p>
        <p class="hint">服务端版本：<span id="server-version">{{ app.serverInfo?.version || '—' }}</span> · 下载目录：<span id="server-root">{{ app.serverInfo?.downloadRoot || '—' }}</span></p>
      </section>
    </div>
  </section>
</template>

<script setup>
import { useAppStore } from '@stores/app';
import { useUiStore } from '@stores/ui';

const app = useAppStore();
const ui = useUiStore();

const CONCURRENCY_OPTIONS = [1, 2, 3, 4, 5, 7, 10, 15];
</script>
