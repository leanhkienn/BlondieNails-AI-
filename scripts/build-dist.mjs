import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

async function minifyHtmlDocument(html) {
  const scriptBlocks = [];
  const withPlaceholders = html.replace(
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
    const result = await esbuild.transform(body, {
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

async function processDirectory(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });

  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);

    if (entry.isDirectory()) {
      await processDirectory(srcPath, destPath);
      continue;
    }

    const ext = path.extname(entry.name).toLowerCase();
    if (ext === '.js') {
      const code = fs.readFileSync(srcPath, 'utf8');
      const result = await esbuild.transform(code, {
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
      const minifiedHtml = await minifyHtmlDocument(html);
      fs.writeFileSync(destPath, minifiedHtml, 'utf8');
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export async function buildDist() {
  fs.rmSync(DIST_DIR, { recursive: true, force: true });
  await processDirectory(PUBLIC_DIR, DIST_DIR);
}

await buildDist();
console.log('Built minified production assets in dist/');
