import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const BASE_BUILD = '20261124-hrga-workspace-22';

function collectFiles() {
  const out = [];
  const fixed = [
    'index.html',
    '404.html',
    'sw.js',
    'manifest.webmanifest',
    'apply/index.html',
    'form/index.html',
    'disc/index.html',
    'reholz/apply/index.html',
    'reholz/form/index.html',
    'reholz/disc/index.html'
  ];
  for (const rel of fixed) {
    const abs = path.join(ROOT, rel);
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) out.push(abs);
  }
  const scanDir = (relDir, exts) => {
    const absDir = path.join(ROOT, relDir);
    if (!fs.existsSync(absDir)) return;
    for (const item of fs.readdirSync(absDir, { withFileTypes: true })) {
      if (item.isDirectory()) {
        scanDir(path.join(relDir, item.name), exts);
      } else if (item.isFile() && exts.has(path.extname(item.name).toLowerCase())) {
        out.push(path.join(absDir, item.name));
      }
    }
  };
  scanDir('assets/js', new Set(['.js', '.mjs']));
  scanDir('assets/css', new Set(['.css']));
  return out.sort();
}

export function computeStaticAssetVersion() {
  const hash = crypto.createHash('sha1');
  for (const filePath of collectFiles()) {
    const rel = path.relative(ROOT, filePath).replace(/\\/g, '/');
    let content = fs.readFileSync(filePath, 'utf8');
    if (rel === 'index.html') {
      content = content.replace(/\r?\n\s*<meta name="pk-asset-version" content="[^"]*">/, '');
    }
    if (rel === 'sw.js') {
      content = content
        .replace(/\r?\n?\/\*\s*pk-asset-version:[^*]*\*\//, '')
        .replace(/const ASSET_VERSION = '[^']*';/, `const ASSET_VERSION = '${BASE_BUILD}';`);
    }
    hash.update(`${rel}:${content.length}:`);
    hash.update(content);
    hash.update('\n');
  }
  return `${BASE_BUILD}-${hash.digest('hex').slice(0, 10)}`;
}

export function stampVersionFiles() {
  const assetVersion = computeStaticAssetVersion();

  const indexPath = path.join(ROOT, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  const metaTag = `  <meta name="pk-asset-version" content="${assetVersion}">`;
  if (/<meta name="pk-asset-version" content="[^"]*">/.test(html)) {
    html = html.replace(/<meta name="pk-asset-version" content="[^"]*">/, `<meta name="pk-asset-version" content="${assetVersion}">`);
  } else {
    html = html.replace(
      /(<meta name="pk-build" content="[^"]*">\r?\n)/,
      `$1${metaTag}\n`
    );
  }
  fs.writeFileSync(indexPath, html, 'utf8');

  const swPath = path.join(ROOT, 'sw.js');
  if (fs.existsSync(swPath)) {
    let swText = fs.readFileSync(swPath, 'utf8');
    const swStamp = `/* pk-asset-version: ${assetVersion} */`;
    if (/\/\*\s*pk-asset-version:[^*]*\*\//.test(swText)) {
      swText = swText.replace(/\/\*\s*pk-asset-version:[^*]*\*\//, swStamp);
    } else {
      swText = swText.replace(/(const BUILD = '[^']*';)/, `${swStamp}\n$1`);
    }
    if (/const ASSET_VERSION = '[^']*';/.test(swText)) {
      swText = swText.replace(/const ASSET_VERSION = '[^']*';/, `const ASSET_VERSION = '${assetVersion}';`);
    } else {
      swText = swText.replace(/(const BUILD = '[^']*';)/, `$1\nconst ASSET_VERSION = '${assetVersion}';`);
    }
    fs.writeFileSync(swPath, swText, 'utf8');
  }

  const versionPath = path.join(ROOT, 'version.json');
  const payload = {
    ok: true,
    build: BASE_BUILD,
    assetVersion
  };
  fs.writeFileSync(versionPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  return payload;
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const res = stampVersionFiles();
  console.log(`Stamped version.json -> ${res.assetVersion}`);
}
