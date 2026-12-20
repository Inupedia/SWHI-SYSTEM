import { describe, expect, it } from 'vitest';
import {
  AttachmentCommitStatusSchema,
  buildBusinessResourceKey,
  BusinessEventSchema,
  BusinessResourceRefSchema,
  CommitBusinessFileLinksInputSchema,
  DepartmentIdentityRefSchema,
  departmentIdentityToResourceRef,
  ExternalToolDocumentIntentSchema,
  ExternalToolHandshakeRequestSchema,
  fileRefToBusinessResourceRef,
  ProjectIdentityRefSchema,
  projectIdentityToResourceRef,
  ResolvedBusinessResourceSchema,
  UserIdentityRefSchema,
  userIdentityToResourceRef,
} from './index.js';

describe('P0 collaboration foundation contracts', () => {
  it('validates BusinessResourceRef and generates deterministic keys', () => {
    const ref = BusinessResourceRefSchema.parse({
      type: 'engineering_object',
      id: 'tunnel-03',
      provider: 'production.management',
      projectId: 'proj-ydjm',
      label: '3号隧洞',
    });
    expect(ref.v).toBe(1);
    expect(buildBusinessResourceKey(ref)).toBe('production.management:engineering_object:tunnel-03');

    const versioned = BusinessResourceRefSchema.parse({
      type: 'drawing',
      id: '33333333-3333-4333-8333-333333333333',
      provider: 'system.files',
      versionId: '44444444-4444-4444-8444-444444444444',
    });
    expect(buildBusinessResourceKey(versioned)).toBe(
      'system.files:drawing:33333333-3333-4333-8333-333333333333@44444444-4444-4444-8444-444444444444'
    );
  });

  it('rejects unsafe routes inside BusinessResourceRef', () => {
    const res = BusinessResourceRefSchema.safeParse({
      type: 'file',
      id: 'file-1',
      provider: 'system.files',
      route: 'javascript:alert(1)',
    });
    expect(res.success).toBe(false);
  });

  it('bridges FileRef to BusinessResourceRef', () => {
    const pinned = fileRefToBusinessResourceRef(
      {
        v: 1,
        resourceId: '33333333-3333-4333-8333-333333333333',
        revision: { mode: 'pinned', versionId: '44444444-4444-4444-8444-444444444444' },
      },
      { projectId: 'proj-1', label: '地质勘察报告.pdf' }
    );
    expect(pinned).toEqual({
      v: 1,
      type: 'file',
      id: '33333333-3333-4333-8333-333333333333',
      provider: 'system.files',
      projectId: 'proj-1',
      versionId: '44444444-4444-4444-8444-444444444444',
      label: '地质勘察报告.pdf',
    });
  });

  it('validates canonical user, department, and project identity refs and converts to BusinessResourceRef', () => {
    const user = UserIdentityRefSchema.parse({
      userId: '11111111-1111-4111-8111-111111111111',
      login: 'ent_ruoyi_1001',
      displayName: '地质专业李工',
      authRealm: 'enterprise:ruoyi',
      externalSubject: '1001',
      externalLogin: 'li_geo',
      departmentId: 'dept-geo-1',
    });
    expect(userIdentityToResourceRef(user)).toEqual({
      v: 1,
      type: 'user',
      id: '11111111-1111-4111-8111-111111111111',
      provider: 'system.platform',
      label: '地质专业李工',
    });

    const dept = DepartmentIdentityRefSchema.parse({
      departmentId: 'dept-hyd-1',
      name: '水工一所',
      authRealm: 'enterprise:ruoyi',
      externalDeptId: '201',
    });
    expect(departmentIdentityToResourceRef(dept).type).toBe('department');

    const project = ProjectIdentityRefSchema.parse({
      projectId: 'proj-ydjm',
      projectName: '引大济岷工程',
      projectCode: 'YDJM-2026',
      source: 'enterprise:ruoyi',
      externalProjectId: '90001',
    });
    expect(projectIdentityToResourceRef(project).provider).toBe('production.management');

    expect(
      UserIdentityRefSchema.safeParse({
        userId: '11111111-1111-4111-8111-111111111111',
        login: 'bad_realm_user',
        displayName: 'Test',
        authRealm: 'invalid_realm',
      }).success
    ).toBe(false);
  });

  it('validates BusinessEvent and ResolvedBusinessResource', () => {
    const ev = BusinessEventSchema.parse({
      id: 'evt-001',
      type: 'file.submission.committed',
      source: 'system.files',
      occurredAt: '2026-12-20T09:00:00.000Z',
      actorId: '11111111-1111-4111-8111-111111111111',
      projectId: 'proj-ydjm',
      resource: {
        type: 'file',
        id: '33333333-3333-4333-8333-333333333333',
        provider: 'system.files',
        versionId: '44444444-4444-4444-8444-444444444444',
      },
      payload: { holdId: '66666666-6666-4666-8666-666666666666' },
      seq: 42,
    });
    expect(ev.v).toBe(1);
    expect(ev.resource.v).toBe(1);

    const resolved = ResolvedBusinessResourceSchema.parse({
      ref: ev.resource,
      title: '地质勘察报告.pdf',
      actions: [{ id: 'preview', label: '预览', kind: 'preview' }],
    });
    expect(resolved.status).toBe('available');
  });

  it('supports AttachmentCommitStatus and idempotencyKey on CommitBusinessFileLinksInput', () => {
    expect(AttachmentCommitStatusSchema.parse('pending')).toBe('pending');
    expect(AttachmentCommitStatusSchema.parse('committed')).toBe('committed');
    expect(AttachmentCommitStatusSchema.parse('failed')).toBe('failed');
    expect(AttachmentCommitStatusSchema.parse('deleting')).toBe('deleting');

    const input = CommitBusinessFileLinksInputSchema.parse({
      businessType: 'pm.submission',
      businessId: 'sub-001',
      purpose: 'submission',
      idempotencyKey: 'sub-001:v3',
      attachments: [],
    });
    expect(input.idempotencyKey).toBe('sub-001:v3');
  });

  it('validates P3 CAD/WPS external tool handshake and document intents', () => {
    const hs = ExternalToolHandshakeRequestSchema.parse({
      hostKind: 'cad',
      pluginId: 'swhi.autocad.hydraulic',
      pluginVersion: '1.0.0',
      requestedCapabilities: ['files:checkout', 'files:checkin', 'files:submit'],
    });
    expect(hs.protocol).toBe('swhi.external-tool');

    const intent = ExternalToolDocumentIntentSchema.parse({
      intent: 'submit',
      fileRef: {
        v: 1,
        resourceId: '33333333-3333-4333-8333-333333333333',
        revision: { mode: 'pinned', versionId: '44444444-4444-4444-8444-444444444444' },
      },
      projectId: 'proj-ydjm',
      discipline: '水工专业',
    });
    expect(intent.intent).toBe('submit');
  });
});
