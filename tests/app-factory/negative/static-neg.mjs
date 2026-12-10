import { mkdtemp, mkdir, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { staticValidateBuild } from '../../../services/app-factory/runner/dist/validate.js';

const workspace = await mkdtemp(path.join(os.tmpdir(), 'factory-neg-'));
await mkdir(path.join(workspace, 'src'), { recursive: true });
await mkdir(path.join(workspace, 'tests'), { recursive: true });
await writeFile(path.join(workspace, 'package.json'), JSON.stringify({ dependencies: { antd: '5.0.0' }, devDependencies: {} }));
await writeFile(path.join(workspace, 'src/App.tsx'), "import { Button } from 'antd';\nexport default function App(){return <Button/>}\n");
await writeFile(path.join(workspace, 'tests/smoke.test.ts'), "import { test } from 'vitest';\ntest('x',()=>{});\n");
const spec = { appId: 'factory.generated.neg01', version: '0.1.0', officialOrigin: 'http://127.0.0.1:3110' };
const result = await staticValidateBuild(workspace, spec, path.resolve('DESIGN.md'));
const failed = result.gates.some((gate) => gate.status === 'fail');
const flagged = result.issues.some((issue) => issue.includes('未批准的运行时依赖：antd'));
console.log(JSON.stringify({ ok: failed && flagged, issues: result.issues.slice(0, 5) }, null, 2));
if (!failed || !flagged) process.exit(1);
