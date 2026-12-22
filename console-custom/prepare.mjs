#!/usr/bin/env node
// SPDX-License-Identifier: AGPL-3.0-or-later
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const custom = path.dirname(fileURLToPath(import.meta.url));
const repo = path.dirname(custom);
const go = process.env.MINIO_GO || path.join(repo, '.local/toolchains/go/bin/go');
const version = 'v1.7.7-0.20250905210349-2017f33b26e1';
const moduleName = 'github.com/minio/console';
const module = JSON.parse(execFileSync(go, ['list', '-m', '-json', moduleName], { cwd: repo, encoding: 'utf8' }));
if (module.Version !== version || module.Replace) throw new Error('Console upstream changed; rebase and verify the custom preview patch first');
const { Dir: upstream } = JSON.parse(execFileSync(go, ['mod', 'download', '-json', moduleName], { cwd: repo, encoding: 'utf8' }));
const workspace = path.join(repo, '.local/console-workspace');
if (!fs.existsSync(workspace)) {
  fs.cpSync(upstream, workspace, { recursive: true });
  const writable = directory => {
    fs.chmodSync(directory, fs.statSync(directory).mode | 0o700);
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      const filename = path.join(directory, entry.name);
      if (entry.isDirectory()) writable(filename);
      else if (entry.isFile()) fs.chmodSync(filename, fs.statSync(filename).mode | 0o600);
    }
  };
  writable(workspace);
}
const objects = 'web-app/src/screens/Console/Buckets/ListBuckets/Objects';
// Reset every upstream patch target; local preparation is repeatable.
const designPatch = fs.readFileSync(path.join(custom, 'patches/figma-workspace.patch'), 'utf8');
const deletePatch = fs.readFileSync(path.join(custom, 'patches/object-delete.patch'), 'utf8');
const patchTargets = [...(designPatch + '\n' + deletePatch).matchAll(/^--- a\/(.+)$/gm)].map(match => match[1]);
for (const relative of new Set(['api/configure_console.go', 'web-app/src/screens/Console/Console.tsx', `${objects}/Preview/PreviewFileContent.tsx`, `${objects}/utils.ts`, ...patchTargets])) {
  fs.copyFileSync(path.join(upstream, relative), path.join(workspace, relative));
  fs.chmodSync(path.join(workspace, relative), 0o600);
}
for (const patch of [fs.readFileSync(path.join(custom, 'patches/audio-preview.patch'), 'utf8'), designPatch, deletePatch]) {
  execFileSync('git', ['apply', '--whitespace=nowarn', '-'], {
    cwd: workspace,
    env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(workspace) },
    input: patch,
    stdio: ['pipe', 'inherit', 'inherit'],
  });
}
const htmlPath = path.join(workspace, 'web-app/public/index.html');
const html = fs.readFileSync(htmlPath, 'utf8');
fs.writeFileSync(htmlPath, html.replaceAll('MinIO Console', 'MinaIO Console'));

const manifestPath = path.join(workspace, 'web-app/public/manifest.json');
const manifest = JSON.parse(fs.readFileSync(path.join(upstream, 'web-app/public/manifest.json'), 'utf8'));
manifest.name = 'MinaIO Console';
manifest.short_name = 'MinaIO';
manifest.icons = ['vallum', 'abyssus'].map(theme => ({
  src: `brand/favicon-${theme}.svg`,
  sizes: 'any',
  type: 'image/svg+xml',
}));
fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

const configurePath = path.join(workspace, 'api/configure_console.go');
const configure = fs.readFileSync(configurePath, 'utf8');
const originalHandler = 'return setupGlobalMiddleware(api.Serve(setupMiddlewares))';
if (!configure.includes(originalHandler)) throw new Error('Console handler changed; rebase the management route');
fs.writeFileSync(configurePath, configure.replace(originalHandler, 'return setupGlobalMiddleware(newManagementHandler(api.Serve(setupMiddlewares)))'));
// This file compiles in the Console api package with the upstream helpers.
const managementSource = fs.readFileSync(path.join(custom, 'server/manage.go'), 'utf8');
fs.writeFileSync(path.join(workspace, 'api/manage.go'), managementSource.replace(/^\/\/go:build ignore\n\n/, ''));
fs.copyFileSync(path.join(custom, 'appearance-init.js'), path.join(workspace, 'web-app/public/appearance-init.js'));
fs.cpSync(path.join(custom, 'public/brand'), path.join(workspace, 'web-app/public/brand'), { recursive: true });
for (const obsolete of ['analysisView.ts', 'analysisView.test.ts', 'Field.tsx', 'ManagementWorkspace.tsx', 'management.css', 'fields.css', 'workspacePopover.css']) {
  fs.rmSync(path.join(workspace, 'web-app/src/custom', obsolete), { force: true });
}
fs.cpSync(path.join(custom, 'ui'), path.join(workspace, 'web-app/src/custom'), { recursive: true });
fs.cpSync(path.join(custom, 'login'), path.join(workspace, 'web-app/src/screens/LoginPage'), { recursive: true });
fs.writeFileSync(path.join(workspace, 'web-app/src/screens/Console/License/LicenseConsentModal.tsx'), 'export {default} from "custom/LicenseConsentV2";\n');
fs.rmSync(path.join(workspace, objects, 'Preview/spectrogramView.ts'), { force: true });
for (const entry of fs.readdirSync(path.join(custom, 'src'))) {
  fs.copyFileSync(path.join(custom, 'src', entry), path.join(workspace, objects, 'Preview', entry));
}
const packagePath = path.join(workspace, 'web-app/package.json');
const pkg = JSON.parse(fs.readFileSync(path.join(upstream, 'web-app/package.json'), 'utf8'));
Object.assign(pkg.dependencies, {
  '@eacsu/mina-ui': '0.5.0-alpha.0',
  '@eacsu/mina-audio': '0.3.0-alpha.0',
  '@eacsu/mina-charts': '0.5.0-alpha.1',
  '@reduxjs/toolkit': '2.16.0',
  'lucide-react': '0.468.0',
  react: '19.3.1',
  'react-dom': '19.3.1',
  'react-redux': '9.3.1',
  'react-copy-to-clipboard': '5.1.1',
});
delete pkg.devDependencies['@types/react-redux'];
Object.assign(pkg.devDependencies, {
  '@types/react': '19.3.3',
  '@types/react-dom': '19.3.0',
});
pkg.resolutions['@types/react'] = pkg.devDependencies['@types/react'];
pkg.dependencies['csv-parse'] = '6.1.0';
pkg.dependencies.refractor = '4.8.1';
pkg.dependencies['react-markdown'] = '10.1.0';
pkg.dependencies['remark-gfm'] = '4.0.1';
// Same Git object as the original unavailable minio/mds URL, not a new fork revision.
pkg.dependencies.mds = 'https://codeload.github.com/bexsoft/mds/tar.gz/400914d72cb3ffa27d600e0ae1f17ece2182ec22';
fs.writeFileSync(packagePath, `${JSON.stringify(pkg, null, 2)}\n`);
fs.copyFileSync(path.join(custom, 'yarn.lock'), path.join(workspace, 'web-app/yarn.lock'));
fs.writeFileSync(path.join(workspace, 'web-app/.yarnrc.yml'), 'nodeLinker: node-modules\nchecksumBehavior: throw\n');
const mod = fs.readFileSync(path.join(repo, 'go.mod'), 'utf8');
fs.writeFileSync(path.join(repo, '.local/console-build.mod'), `${mod}\nreplace github.com/minio/console => ${JSON.stringify(workspace)}\n`);
fs.copyFileSync(path.join(repo, 'go.sum'), path.join(repo, '.local/console-build.sum'));
console.log('Prepared version-bound Console sources in the ignored local workspace');
