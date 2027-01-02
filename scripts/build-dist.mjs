import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const VISUAL_EFFECTS_ENTRY = path.join(ROOT_DIR, 'src', 'visual-effects-island.tsx');
const VISUAL_EFFECTS_BUNDLE_NAME = 'visual-effects.bundle.js';

function computePublicBuildVersion(dir) {
  const hash = crypto.createHash('sha256');
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  for (const entry of entries) {
    if (entry.isDirectory()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (ext === '.html' || ext === '.js' || ext === '.css') {
      hash.update(entry.name);
      hash.update('\0');
      hash.update(fs.readFileSync(path.join(dir, entry.name)));
      hash.update('\0');
    }
  }
  if (fs.existsSync(VISUAL_EFFECTS_ENTRY)) {
    hash.update(VISUAL_EFFECTS_BUNDLE_NAME);
    hash.update('\0');
    hash.update(fs.readFileSync(VISUAL_EFFECTS_ENTRY));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 12);
}

function appendVersionToLocalAssetUrls(code, buildVersion, localJsFiles) {
  let updated = code;
  for (const fileName of localJsFiles) {
    const escaped = fileName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`(['"])\\/${escaped}\\1`, 'g');
    updated = updated.replace(re, `$1/${fileName}?v=${buildVersion}$1`);
  }
  return updated;
}

async function minifyHtmlDocument(html, buildVersion, localJsFiles) {
  const stampedHtml = html
    .replace(/__APP_VERSION__/g, buildVersion)
    .replace(/href="\/ersa-style\.css"/g, `href="/ersa-style.css?v=${buildVersion}"`)
    .replace(
      /src="\/visual-effects\.bundle\.js"/g,
      `src="/${VISUAL_EFFECTS_BUNDLE_NAME}?v=${buildVersion}"`,
    );

  const scriptBlocks = [];
  const withPlaceholders = stampedHtml.replace(
    /<script(\b[^>]*)>([\s\S]*?)<\/script>/gi,
    (fullMatch, attrs, body) => {
      if (/\bsrc\s*=/i.test(attrs) || !body.trim()) {
        return fullMatch;
      }
      const token = `__SCRIPT_PLACEHOLDER_${scriptBlocks.length}__`;
      scriptBlocks.push({ attrs, body });
      return token;
    },
  );

  // Strip HTML comments outside script tags and collapse excessive blank lines
  let cleaned = withPlaceholders
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\n{3,}/g, '\n');

  for (let i = 0; i < scriptBlocks.length; i += 1) {
    const { attrs, body } = scriptBlocks[i];
    const isModule = /\btype\s*=\s*["']?module["']?/i.test(attrs);
    const versionedBody = isModule
      ? appendVersionToLocalAssetUrls(body, buildVersion, localJsFiles)
      : body;
    const result = await esbuild.transform(versionedBody, {
      loader: 'js',
      format: isModule ? 'esm' : undefined,
      minify: true,
      charset: 'utf8',
      legalComments: 'none',
      target: 'es2020',
    });
    const minifiedScript = `<script${attrs}>${result.code.trim()}</script>`;
    cleaned = cleaned.replace(`__SCRIPT_PLACEHOLDER_${i}__`, () => minifiedScript);
  }

  return cleaned;
}

async function processDirectory(srcDir, destDir, buildVersion, localJsFiles) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);

    if (entry.isDirectory()) {
      await processDirectory(srcPath, destPath, buildVersion, localJsFiles);
      continue;
    }

    const ext = path.extname(entry.name).toLowerCase();
    if (ext === '.js') {
      const code = fs.readFileSync(srcPath, 'utf8');
      const versionedCode = appendVersionToLocalAssetUrls(code, buildVersion, localJsFiles);
      const result = await esbuild.transform(versionedCode, {
        loader: 'js',
        format: 'esm',
        minify: true,
        charset: 'utf8',
        legalComments: 'none',
        target: 'es2020',
      });
      fs.writeFileSync(destPath, result.code, 'utf8');
    } else if (ext === '.css') {
      const css = fs.readFileSync(srcPath, 'utf8');
      const result = await esbuild.transform(css, {
        loader: 'css',
        minify: true,
        charset: 'utf8',
        legalComments: 'none',
        target: 'es2020',
      });
      fs.writeFileSync(destPath, result.code, 'utf8');
    } else if (ext === '.html') {
      const html = fs.readFileSync(srcPath, 'utf8');
      const minifiedHtml = await minifyHtmlDocument(html, buildVersion, localJsFiles);
      fs.writeFileSync(destPath, minifiedHtml, 'utf8');
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export async function buildDist() {
  const buildVersion = computePublicBuildVersion(PUBLIC_DIR);
  const localJsFiles = fs
    .readdirSync(PUBLIC_DIR, { withFileTypes: true })
    .filter((entry) => !entry.isDirectory() && entry.name.endsWith('.js'))
    .map((entry) => entry.name);

  if (fs.existsSync(VISUAL_EFFECTS_ENTRY)) {
    localJsFiles.push(VISUAL_EFFECTS_BUNDLE_NAME);
  }

  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  await processDirectory(PUBLIC_DIR, DIST_DIR, buildVersion, localJsFiles);

  if (fs.existsSync(VISUAL_EFFECTS_ENTRY)) {
    await esbuild.build({
      entryPoints: [VISUAL_EFFECTS_ENTRY],
      outfile: path.join(DIST_DIR, VISUAL_EFFECTS_BUNDLE_NAME),
      bundle: true,
      format: 'esm',
      minify: true,
      charset: 'utf8',
      legalComments: 'none',
      target: 'es2020',
      jsx: 'automatic',
      define: {
        'process.env.NODE_ENV': '"production"',
      },
    });
  }

  fs.writeFileSync(
    path.join(DIST_DIR, 'version.json'),
    JSON.stringify({ version: buildVersion }),
    'utf8',
  );
  return buildVersion;
}

const version = await buildDist();
console.log(`Built minified production assets in dist/ (version ${version})`);
