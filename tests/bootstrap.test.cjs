'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {spawnSync} = require('node:child_process');

function fixture(t) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'recap-startup-'));
  t.after(() => fs.rmSync(scratch, {recursive:true,force:true}));
  const app = path.join(scratch, '프로그램 폴더');
  const local = path.join(scratch, 'local');
  const root = path.join(local,'RecapStudioData/Studio');
  const put = (base,name,bytes) => {
    const file = path.join(base, name);
    fs.mkdirSync(path.dirname(file), {recursive:true});
    fs.writeFileSync(file,bytes);
  };
  const get = name => fs.readFileSync(path.join(root,name),'utf8');
  for (const file of ['installed-v3','AGENTS.md','CLAUDE.md','input/brief.md','assets/logo.png',
    'scripts/editorial-job.cjs','scripts/editorial-plan.cjs','gui/monitor.js','gui/studio.js',
    'video-engine/package.json','video-engine/tsconfig.json','video-engine/remotion.config.ts',
    'video-engine/models/model.xml','video-engine/analyze.cjs','video-engine/public/type/local.css',
    'video-engine/src/components/custom/registry.generated.ts','video-engine/src/Root.tsx',
    'video-engine/node_modules/remotion/package.json','bin/recap-core.exe']) put(app,file,'old');
  put(app,'scripts/bootstrap.cjs',fs.readFileSync(path.resolve(__dirname,'../scripts/bootstrap.cjs')));
  put(app,'payload-v3.json','{"gui/monitor.js":"old"}');
  function start(success=true) {
    const res = spawnSync(process.execPath,['scripts/bootstrap.cjs'],{
      cwd:app, env:{...process.env,LOCALAPPDATA:local,TMP:scratch,TEMP:scratch,TMPDIR:scratch},
      timeout:10000, encoding:'utf8',windowsHide:true
    });
    if (success) {
      assert.equal(res.status,0,res.stderr);
      assert.equal(res.stdout,root);
    } else assert.notEqual(res.status,0);
    return res;
  }
  return {start,root,app,put,get};
}

test('same-version repair replaces managed code and preserves media, projects, custom assets and timeline', t => {
  const {start,root,app,put,get} = fixture(t);
  start();
  const before = get('work/.runtime-v3');
  const privateFiles=['input/brief.md','input/media/원본.jpg','projects/one/project.json',
    'video-engine/src/data/timeline.json','video-engine/public/custom_assets/edit.svg',
    'video-engine/src/components/custom/scene.tsx'];
  for (const name of privateFiles) put(root,name,'private');
  put(app,'gui/monitor.js','new');
  put(app,'payload-v3.json','{"gui/monitor.js":"new"}');
  start();
  assert.notEqual(get('work/.runtime-v3'),before);
  assert.equal(get('gui/monitor.js'),'new');
  for (const name of privateFiles) assert.equal(get(name),'private');
  fs.unlinkSync(path.join(root,'gui/studio.js'));
  start();
  assert.equal(get('gui/studio.js'),'old');
});

test('stale dependency junction repaired without replacing an existing real directory', t => {
  const {start,root,app,put,get} = fixture(t);
  start();
  const bin=path.join(root,'bin');
  fs.unlinkSync(bin);
  fs.symlinkSync(path.join(app,'assets'),bin,'junction');
  start();
  assert.equal(get('bin/recap-core.exe'),'old');
  fs.unlinkSync(bin);
  put(root,'bin/custom-file.txt','private');
  assert.match(start(false).stderr,/기존 폴더 보호/);
  assert.equal(get('bin/custom-file.txt'),'private');
});
