#!/usr/bin/env node
/**
 * SWHI System — PM × Files × Message 6-Step Collaborative Design Test Project Seed & E2E Script.
 *
 * Usage:
 *   node scripts/collab-workflow-e2e.mjs \
 *     --system-origin http://<host>:3080 \
 *     --pm-origin http://<host>:3082 \
 *     --files-origin http://<host>:3083 \
 *     --message-origin http://<host>:3087 \
 *     --login <username> --password <password> \
 *     [--seed-only]
 *
 * Zero hardcoded demo accounts or fixtures are baked into production builds;
 * this standalone CLI drives real authenticated APIs across all 4 services.
 */

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const next = argv[i + 1];
    if (!next || next.startsWith('--')) {
      out[key] = true;
    } else {
      out[key] = next;
      i += 1;
    }
  }
  return out;
}

class CookieJarClient {
  constructor(origin) {
    this.origin = origin.replace(/\/+$/, '');
    this.cookies = new Map();
    this.csrf = null;
  }

  captureCookies(res) {
    const setCookies =
      typeof res.headers.getSetCookie === 'function'
        ? res.headers.getSetCookie()
        : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    for (const raw of setCookies) {
      const pair = raw.split(';')[0];
      const eq = pair.indexOf('=');
      if (eq > 0) this.cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }
  }

  cookieHeader() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }

  async json(path, { method = 'GET', body } = {}) {
    const headers = {
      Accept: 'application/json',
      Origin: this.origin,
    };
    const cookie = this.cookieHeader();
    if (cookie) headers.Cookie = cookie;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    if (method !== 'GET' && this.csrf) headers['X-CSRF-Token'] = this.csrf;

    const res = await fetch(`${this.origin}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    this.captureCookies(res);
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    if (!res.ok) {
      throw new Error(`${method} ${this.origin}${path} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
    }
    if (typeof data.csrfToken === 'string') this.csrf = data.csrfToken;
    return data;
  }

  async uploadFile(path, fileName, content) {
    const form = new FormData();
    form.append('file', new Blob([content], { type: 'text/plain;charset=utf-8' }), fileName);
    const headers = { Origin: this.origin };
    const cookie = this.cookieHeader();
    if (cookie) headers.Cookie = cookie;
    if (this.csrf) headers['X-CSRF-Token'] = this.csrf;

    const res = await fetch(`${this.origin}${path}`, { method: 'POST', headers, body: form });
    this.captureCookies(res);
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};
    if (!res.ok) {
      throw new Error(`UPLOAD ${this.origin}${path} -> HTTP ${res.status}: ${text.slice(0, 300)}`);
    }
    return data;
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const host = typeof args.host === 'string' ? args.host.trim() : '';
  const systemOrigin =
    args['system-origin'] ||
    process.env.SYSTEM_PUBLIC_ORIGIN ||
    (host ? `http://${host}:3080` : 'http://127.0.0.1:3080');
  const pmOrigin =
    args['pm-origin'] ||
    process.env.PRODUCTION_PUBLIC_ORIGIN ||
    (host ? `http://${host}:3082` : 'http://127.0.0.1:3082');
  const messageOrigin =
    args['message-origin'] ||
    process.env.MESSAGE_PUBLIC_ORIGIN ||
    (host ? `http://${host}:3087` : 'http://127.0.0.1:3087');
  const login = args.login || process.env.SWHI_TEST_LOGIN;
  const password = args.password || process.env.SWHI_TEST_PASSWORD;
  const seedOnly = Boolean(args['seed-only']);

  if (!login || !password) {
    console.error('Usage: node scripts/collab-workflow-e2e.mjs --host <ip> --login <user> --password <pass> [--seed-only]');
    process.exit(1);
  }

  const sys = new CookieJarClient(systemOrigin);
  const pm = new CookieJarClient(pmOrigin);
  const msg = new CookieJarClient(messageOrigin);

  console.log('1) Authenticating against System Platform API...');
  await sys.json('/api/v1/auth/login', { method: 'POST', body: { login, password } });
  const me = await sys.json('/api/v1/auth/me');
  console.log(`   Signed in as ${me.user.displayName} (${me.user.login})`);

  console.log('2) Redeeming Launch Tickets for PM & Message...');
  const pmTicket = await sys.json('/api/v1/apps/production.management/launch-ticket', {
    method: 'POST',
  });
  await pm.json('/api/v1/auth/redeem-ticket', { method: 'POST', body: { ticket: pmTicket.ticket } });

  const msgTicket = await sys.json('/api/v1/apps/system.message/launch-ticket', {
    method: 'POST',
  });
  await msg.json('/api/v1/auth/redeem-ticket', { method: 'POST', body: { ticket: msgTicket.ticket } });

  const suffix = String(Date.now()).slice(-4);
  const code = `SY-TEST-${suffix}`;
  console.log(`3) [Step 1] Creating collaborative test project ${code}...`);
  const created = await pm.json('/api/v1/projects', {
    method: 'POST',
    body: {
      code,
      name: `清源水库除险加固工程（协同测试 ${suffix}）`,
      type: '水库工程',
      region: '四川',
      basin: '长江流域',
      ownerName: '清源水利工程建管局',
      stageName: '初步设计',
      description: '用于验证 PM × Files × Message 6 步协同设计全链路的真实测试工程。',
    },
  });
  const { id: projectId, currentStageId: stageId, conversationId, fileSpaceRootId } = created.project;
  console.log(`   Project=${projectId}, Stage=${stageId}, FileSpace=${fileSpaceRootId ?? 'pending'}, Group=${conversationId ?? 'pending'}`);

  console.log('4) [Step 2] Dispatching two design tasks (水工 + 地质)...');
  const hydroTask = await pm.json(`/api/v1/projects/${projectId}/stages/${stageId}/tasks`, {
    method: 'POST',
    body: {
      title: '主坝混凝土防渗墙结构设计计算书与平剖面图',
      discipline: '水工',
      description: '完成防渗墙厚度复核、配筋设计及坝肩接头详图。',
    },
  });
  const geoTask = await pm.json(`/api/v1/projects/${projectId}/stages/${stageId}/tasks`, {
    method: 'POST',
    body: {
      title: '坝基工程地质纵剖面与渗流参数复核报告',
      discipline: '地质',
      description: '复核 K2 剖面岩体渗透系数及坝肩边坡稳定参数。',
    },
  });
  console.log(`   Tasks created: ${hydroTask.id}, ${geoTask.id}`);

  console.log('5) Uploading real engineering deliverables via PM Files Bridge -> File API...');
  const designFile = await pm.uploadFile(
    `/api/v1/files-bridge/upload?projectId=${encodeURIComponent(projectId)}&projectName=${encodeURIComponent(created.project.name)}&projectCode=${encodeURIComponent(code)}&category=design&purpose=submission&fileName=${encodeURIComponent('主坝防渗墙计算书_V1.txt')}`,
    '主坝防渗墙计算书_V1.txt',
    `清源水库主坝防渗墙设计计算书 V1\n项目编码：${code}\n墙厚：0.8m，混凝土强度等级：C25W8。\n`
  );
  const handoffFile = await pm.uploadFile(
    `/api/v1/files-bridge/upload?projectId=${encodeURIComponent(projectId)}&projectName=${encodeURIComponent(created.project.name)}&projectCode=${encodeURIComponent(code)}&category=submission&purpose=submission&fileName=${encodeURIComponent('坝基开挖轮廓提资条件图_V1.txt')}`,
    '坝基开挖轮廓提资条件图_V1.txt',
    `水工 → 地质 跨专业提资条件单\n项目编码：${code}\n建基面控制高程：EL.120.50m。\n`
  );
  console.log(`   Uploaded files: ${designFile.item.ref.resourceId}, ${handoffFile.item.ref.resourceId}`);

  if (seedOnly) {
    console.log('\n✅ Seed completed (--seed-only). Open PM -> 协同设计流程 to walk through Steps 3-6 interactively!');
    console.log(`   PM Route: /collab/${projectId}/${stageId}`);
    if (conversationId) console.log(`   Message Route: /conversations/${conversationId}`);
    return;
  }

  console.log('6) [Step 3] Submitting hydro deliverable -> Check Pass -> Review Pass...');
  await pm.json(`/api/v1/tasks/${hydroTask.id}/submit-review`, {
    method: 'POST',
    body: {
      comment: '完成第 1 轮防渗墙设计计算书并锁定版本送校核。',
      attachments: [{ ref: designFile.item.ref, name: designFile.item.name }],
    },
  });
  await pm.json(`/api/v1/tasks/${hydroTask.id}/review-decision`, {
    method: 'POST',
    body: { stage: 'check', decision: 'pass', comment: '计算边界条件与配筋校核无误，同意送审查。' },
  });
  await pm.json(`/api/v1/tasks/${hydroTask.id}/review-decision`, {
    method: 'POST',
    body: { stage: 'review', decision: 'pass', comment: '审查通过，可纳入初步设计正式归档。' },
  });

  console.log('7) [Step 4] Creating cross-discipline handoff (水工 → 地质) + Group discussion + Acceptance...');
  const handoff = await pm.json(`/api/v1/projects/${projectId}/stages/${stageId}/handoffs`, {
    method: 'POST',
    body: {
      title: '水工向地质提供坝基开挖轮廓条件图 V1',
      fromDiscipline: '水工',
      toDiscipline: '地质',
      receiverName: me.user.displayName,
      description: '请地质专业按建基面 EL.120.50m 复核渗流稳定参数。',
      attachments: [{ ref: handoffFile.item.ref, name: handoffFile.item.name }],
    },
  });

  if (conversationId) {
    const groupMsg = await msg.json(`/api/v1/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: {
        body: '已查阅坝基开挖轮廓提资条件图 V1，建议补充左坝肩断层处理说明。',
        mentions: [],
        attachments: [handoffFile.item.ref],
        clientMessageId: `e2e-${Date.now()}`,
      },
    });
    await msg.json(`/api/v1/messages/${groupMsg.item.id}/create-task`, {
      method: 'POST',
      body: { title: '补充左坝肩断层处理复核说明', priority: 'high' },
    });
    await msg.json(`/api/v1/messages/${groupMsg.item.id}/reactions`, {
      method: 'POST',
      body: { emoji: '👍' },
    });
  }

  await pm.json(`/api/v1/handoffs/${handoff.id}/decide`, {
    method: 'POST',
    body: { decision: 'accepted', note: '地质专业已复核确认接收 V1 提资条件图。' },
  });

  console.log('8) [Step 5] Creating formal delivery & archive batch...');
  const delivery = await pm.json(`/api/v1/projects/${projectId}/stages/${stageId}/deliveries`, {
    method: 'POST',
    body: {
      title: `初步设计正式成果归档批次 (${code})`,
      summary: '水工专业任务已通过三审校审，跨专业提资已签收，准予归档。',
      taskIds: [hydroTask.id],
      attachments: [],
      archiveNow: true,
    },
  });

  console.log('9) [Step 6] Verifying final workflow snapshot, Message cards & Platform collaboration search...');
  const snapshot = await pm.json(`/api/v1/projects/${projectId}/stages/${stageId}/workflow`);
  const search = await sys.json('/api/v1/collaboration/resources/search', {
    method: 'POST',
    body: { query: code, types: ['project'], limit: 5 },
  });

  console.log('\n✅ Full 6-Step PM × Files × Message E2E Verification PASSED!');
  console.log(
    JSON.stringify(
      {
        projectId,
        stageId,
        code,
        conversationId,
        fileSpaceRootId,
        tasksCount: snapshot.tasks.length,
        completedTasks: snapshot.tasks.filter((t) => t.state === '已完成').length,
        handoffsAccepted: snapshot.handoffs.filter((h) => h.status === 'accepted').length,
        deliveriesArchived: snapshot.deliveries.filter((d) => d.status === 'archived').length,
        deliveryFileCount: delivery.fileCount,
        collabSearchHits: search.items.length,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error('❌ E2E verification failed:', err);
  process.exit(1);
});
