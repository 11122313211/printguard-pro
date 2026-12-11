#!/usr/bin/env node
/**
 * 离线静态样式生成脚本：将 index.html / js / modules 使用到的 Tailwind 类
 * 预编译为本地静态文件 css/tailwind-built.css，使工作台运行期 100% 零构建、断网可用。
 * 用法：node scripts/build-css.mjs
 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const res = spawnSync(
  npxCmd,
  ['--yes', 'tailwindcss@3.4.17', '-c', 'scripts/tailwind.config.cjs', '-i', 'scripts/tailwind.input.css', '-o', 'css/tailwind-built.css', '--minify'],
  { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' }
);
process.exit(res.status || 0);
