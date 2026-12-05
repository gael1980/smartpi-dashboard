import {execFileSync} from 'node:child_process';
import {copyFile, mkdtemp, readFile, readdir, realpath, rm, writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {hardenUplot} from './uplot-hardening.mjs';

const HA_FRONTEND_REVISION = 'eb666715ed2f8990ec37d4ec89f70ab6010091a9';
const checkout = process.argv[2] ?? process.env.SMARTPI_HA_FRONTEND;
if (!checkout) throw new Error('Usage: npm run build -- /path/to/ha-frontend');

const upstream = path.resolve(checkout);
const revision = execFileSync('git', ['-C', upstream, 'rev-parse', 'HEAD'], {encoding: 'utf8'}).trim();
if (revision !== HA_FRONTEND_REVISION) {
  throw new Error(`Expected Home Assistant frontend ${HA_FRONTEND_REVISION}, got ${revision}.`);
}
const requireUpstream = createRequire(path.join(upstream, 'package.json'));
const gulp = requireUpstream('gulp');
const rspack = requireUpstream('@rspack/core');
const {createRspackConfig} = requireUpstream('./build-scripts/rspack.cjs');
const frontend = fileURLToPath(new URL('../', import.meta.url));
const requirePanel = createRequire(new URL('../package.json', import.meta.url));
const panelName = 'smartpi-dashboard';
const filename = `${panelName}.js`;
const integrationFrontend = fileURLToPath(new URL('../../custom_components/smartpi_dashboard/frontend/', import.meta.url));

// Some upstream Babel plugins resolve from the process working directory.
process.chdir(upstream);

async function buildPanel() {
  const buildDir = await realpath(await mkdtemp(path.join(tmpdir(), 'smartpi-ha-build-')));
  try {
    await compilePanel(buildDir);
  } finally {
    await rm(buildDir, {recursive: true, force: true});
  }
}

async function compilePanel(buildDir) {
  const outputPath = path.join(buildDir, 'compiler-output');
  const uplotPackage = requirePanel.resolve('uplot/package.json');
  const uplotSource = await readFile(path.join(path.dirname(uplotPackage), 'dist/uPlot.esm.js'), 'utf8');
  const {version} = JSON.parse(await readFile(uplotPackage, 'utf8'));
  const reviewedUplot = path.join(buildDir, 'uPlot.reviewed.mjs');
  await writeFile(reviewedUplot, hardenUplot(uplotSource, version));
  const config = createRspackConfig({
    name: panelName,
    entry: {[panelName]: path.join(frontend, 'src/main.ts')},
    outputPath,
    publicPath: 'auto',
    isProdBuild: true,
    latestBuild: true,
    dontHash: new Set([panelName]),
  });
  // Resolve the browser targets and build loaders in the pinned HA checkout.
  config.context = upstream;
  config.devtool = false;
  config.output.filename = filename;
  config.output.asyncChunks = false;
  config.optimization.splitChunks = false;
  // The small panel has a single chunk. Sequential IDs avoid hashing source
  // paths relative to an upstream checkout whose location varies in CI.
  config.optimization.moduleIds = 'natural';
  config.resolve.alias['uplot$'] = reviewedUplot;
  config.resolve.modules = ['node_modules', path.join(upstream, 'node_modules')];
  // The host initializes its browser polyfills. Its custom Babel override
  // would also make this standalone module request HA's /static/locale-data.
  for (const rule of config.module.rules) {
    if (typeof rule.use !== 'function') continue;
    const upstreamLoaders = rule.use;
    rule.use = info => upstreamLoaders(info).map(loader => {
      if (loader.loader !== 'babel-loader') return loader;
      const {overrides, ...options} = loader.options;
      return {
        ...loader,
        options: {
          ...options,
          overrides: overrides.filter(override => !override.plugins?.some(plugin =>
            Array.isArray(plugin) && path.basename(plugin[0]) === 'custom-polyfill-plugin.js')),
        },
      };
    });
  }
  // The app's stats writer targets its own build tree, outside this output.
  config.plugins = config.plugins.filter(plugin => plugin.constructor.name !== 'StatsWriterPlugin');
  const compiledUplot = new Set();
  config.plugins.push({
    apply(compiler) {
      compiler.hooks.compilation.tap('VerifyReviewedUplot', compilation => {
        // Check before module concatenation hides individual source paths.
        compilation.hooks.succeedModule.tap('VerifyReviewedUplot', module => {
          if (module.resource === reviewedUplot) compiledUplot.add(module.identifier());
        });
      });
    },
  });

  const stats = await new Promise((resolve, reject) => {
    rspack(config, (error, stats) => {
      if (error) reject(error);
      else if (stats.hasErrors()) reject(new Error(stats.toString('errors-warnings')));
      else resolve(stats);
    });
  });
  if (stats.hasWarnings()) console.warn(stats.toString('errors-warnings'));
  if (compiledUplot.size !== 1) {
    throw new Error(`Expected one reviewed uPlot module, compiled ${compiledUplot.size}.`);
  }

  const files = await readdir(outputPath);
  const deliverables = [`${filename}.LICENSE.txt`, filename];
  if (!deliverables.every(file => files.includes(file)) || files.some(file => !deliverables.includes(file) && file !== 'manifest.json')) {
    throw new Error(`Expected one loadable module and its license notice, got ${files.join(', ')}.`);
  }
  // Keep the license notice when the upstream minifier emits it alongside JS.
  for (const file of deliverables) {
    await copyFile(path.join(outputPath, file), path.join(integrationFrontend, file));
  }
  console.log(`SmartPI integration module: ${path.join(integrationFrontend, filename)}`);
}

await new Promise((resolve, reject) => {
  gulp.once('error', ({error}) => reject(error));
  gulp.series(buildPanel)(error => error ? reject(error) : resolve());
});
