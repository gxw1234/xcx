const path = require('path');
const fs = require('fs');
const fsp = require('fs').promises;
const ci = require('miniprogram-ci');
const pkg = require('../package.json');

async function main() {
  const isPreview = process.argv.includes('--preview');

  const isWin = process.platform === 'win32';
  const privateKeyPath = isWin
    ? 'd:/小程序/private.wxedc536c01524b175.key'
    : '/mnt/d/小程序/private.wxedc536c01524b175.key';

  const version = pkg.version || '0.0.1';
  const desc = isPreview
    ? '预览 主页功能化：公告/指南/反馈（复制客服、反馈表单）'
    : '上传 主页功能化：公告/指南/反馈（复制客服、反馈表单）';

  // 构建预览项目路径：预览时用最小化临时目录，上传用真实项目目录
  const realProjectPath = path.resolve(__dirname, '..');
  let projectPathToUse = realProjectPath;

  // 仅预览时：构建最小化目录，显著降低包体积
  if (isPreview) {
    const tempDir = path.resolve(__dirname, '../.preview_build');
    // 清空临时目录
    if (fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
    fs.mkdirSync(tempDir, { recursive: true });

    // 需要的最小文件白名单
    const copyList = [
      // 根文件
      'app.js', 'app.json', 'app.wxss',
      // 首页页面文件
      'pages/index/index.js',
      'pages/index/index.wxml',
      'pages/index/index.wxss',
      'pages/index/index.json',
      // 论坛页面文件
      'pages/forum/list/index.js',
      'pages/forum/list/index.wxml',
      'pages/forum/list/index.wxss',
      'pages/forum/list/index.json',
      'pages/forum/create/index.js',
      'pages/forum/create/index.wxml',
      'pages/forum/create/index.wxss',
      'pages/forum/create/index.json',
      'pages/forum/detail/index.js',
      'pages/forum/detail/index.wxml',
      'pages/forum/detail/index.wxss',
      'pages/forum/detail/index.json'
    ];

    // 确保目录存在并复制文件
    async function ensureDir(p) {
      await fsp.mkdir(path.dirname(p), { recursive: true });
    }
    async function copyFile(rel) {
      const src = path.join(realProjectPath, rel);
      const dst = path.join(tempDir, rel);
      if (fs.existsSync(src)) {
        await ensureDir(dst);
        await fsp.copyFile(src, dst);
      }
    }

    // 复制白名单文件
    for (const rel of copyList) {
      await copyFile(rel);
    }

    // 递归复制目录工具
    async function copyDirRecursive(relDir) {
      const absDir = path.join(realProjectPath, relDir);
      if (!fs.existsSync(absDir)) return;
      const entries = await fsp.readdir(absDir, { withFileTypes: true });
      for (const ent of entries) {
        const srcRel = path.join(relDir, ent.name).replace(/\\/g, '/');
        if (ent.isDirectory()) {
          await copyDirRecursive(srcRel);
        } else {
          await copyFile(srcRel);
        }
      }
    }

    // 递归复制 pages 与 images，确保预览包与真实项目一致
    await copyDirRecursive('pages');
    await copyDirRecursive('images');

    projectPathToUse = tempDir;
  }

  const project = new ci.Project({
    appid: 'wxedc536c01524b175',
    type: 'miniProgram',
    projectPath: projectPathToUse,
    privateKeyPath,
    ignores: [
      'node_modules/**/*',
      '.git/**/*',
      '.vscode/**/*',
      'scripts/**/*',
      '**/*.mp4',
      '**/*.mov',
      '**/*.webm',
      '**/*.m4v',
      '**/*.zip',
      '**/*.rar',
      '**/*.7z',
      '**/*.tar',
      '**/*.gz',
      '**/*.map',
      '**/*.ttf',
      '**/*.otf',
      '**/*.woff',
      '**/*.woff2',
      '**/__tests__/**',
      '**/test/**',
      'qrcode.png'
    ]
  });

  if (isPreview) {
    const result = await ci.preview({
      project,
      version,
      desc,
      qrcodeFormat: 'image',
      qrcodeOutputDest: path.resolve(__dirname, '../qrcode.png'),
      robot: 1,
      setting: {
        ignoreUploadUnusedFiles: true,
        es6: true,
        enhance: true,
        minifyJS: true,
        minifyWXML: true,
        minifyWXSS: true,
        codeProtect: true,
        autoPrefixWXSS: true
      }
    });
    console.log('Preview success:', result);
  } else {
    const result = await ci.upload({
      project,
      version,
      desc,
      robot: 1
    });
    console.log('Upload success:', result);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
