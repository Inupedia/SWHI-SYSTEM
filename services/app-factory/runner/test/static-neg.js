import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { staticValidateBuild } from '../dist/validate.js';

test('staticValidateBuild rejects unapproved runtime UI libraries such as antd', async () => {
  const workspace = await mkdtemp(path.join(os.tmpdir(), 'factory-neg-'));
  const referencesRoot = path.resolve('../../..');
  try {
    await mkdir(path.join(workspace, 'src'), { recursive: true });
    await mkdir(path.join(workspace, 'tests'), { recursive: true });
    await writeFile(
      path.join(workspace, 'package.json'),
      JSON.stringify({ dependencies: { antd: '5.0.0' }, devDependencies: {} }),
      'utf8'
    );
    await writeFile(
      path.join(workspace, 'src/App.tsx'),
      "import { Button } from 'antd';\nexport default function App(){return <Button/>}\n",
      'utf8'
    );
    await writeFile(
      path.join(workspace, 'tests/smoke.test.ts'),
      "import { test } from 'vitest';\ntest('x',()=>{});\n",
      'utf8'
    );
    const spec = {
      appId: 'factory.generated.neg01',
      version: '0.1.0',
      officialOrigin: 'http://127.0.0.1:3110',
    };
    const result = await staticValidateBuild(workspace, spec, referencesRoot);
    assert.equal(
      result.gates.some((gate) => gate.status === 'fail'),
      true
    );
    assert.equal(
      result.issues.some((issue) => issue.includes('未批准的运行时依赖：antd')),
      true
    );
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
});
