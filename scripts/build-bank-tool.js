'use strict';
/*
 * 题库工坊打包：输出到 dist-bank-tool，只打包题库工具与所需依赖。
 * 用法：node scripts/build-bank-tool.js [输出目录]
 */
const { spawnSync } = require('child_process');
const path = require('path');

const root = path.join(__dirname, '..');
const output = process.argv[2] || 'dist-bank-tool';
const res = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  [
    'electron-builder',
    '--win',
    'portable',
    '--config',
    path.join(root, '题库工具', 'builder.json'),
    '--config.directories.output=' + output,
    '--publish',
    'never'
  ],
  { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' }
);
process.exitCode = res.status == null ? 1 : res.status;
