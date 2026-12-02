// Start the browser edition with safe local defaults.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const dataDir = process.env.DATA_DIR || path.join(root, '.web-data');
const tokenFile = path.join(dataDir, '.web-token');

function localToken() {
  if (process.env.HONGGUO_TOKEN) return process.env.HONGGUO_TOKEN;
  fs.mkdirSync(dataDir, { recursive: true });
  if (fs.existsSync(tokenFile)) {
    const token = fs.readFileSync(tokenFile, 'utf8').trim();
    if (token.length >= 32 && token.length <= 256) return token;
  }
  const token = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(tokenFile, token, { mode: 0o600 });
  return token;
}

const token = localToken();
const env = {
  ...process.env,
  HONGGUO_TOKEN: token,
  // 本地 Web 模式无需令牌：服务端跳过鉴权，前端直接进入首页。
  // 直接以服务端方式启动时仍保留令牌鉴权。
  HONGGUO_WEB_NO_AUTH: '1',
  DATA_DIR: dataDir,
  DOWNLOAD_DIR: process.env.DOWNLOAD_DIR || path.join(root, '.web-downloads'),
  PORT: process.env.PORT || '4173',
  // 下载/合并需要的完整版 ffmpeg 与 ffprobe（放在项目 bin/ 目录，不依赖系统安装）。
  FFMPEG_PATH: process.env.FFMPEG_PATH || path.join(root, 'bin', process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'),
  FFPROBE_PATH: process.env.FFPROBE_PATH || path.join(root, 'bin', process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe'),
};
const child = spawn(process.execPath, [path.join(root, 'server', 'index.cjs')], { cwd: root, env, stdio: 'inherit' });
console.log(`\nWeb Cinema: http://localhost:${env.PORT}`);
console.log(`Access token: ${token}`);
console.log(`Token file: ${tokenFile}\n`);
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => child.kill(signal));
child.once('exit', code => process.exit(code ?? 0));
