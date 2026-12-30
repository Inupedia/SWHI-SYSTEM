import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { StorageAdminOverview } from '@swhi/system-contracts';
import { describe, expect, it } from 'vitest';
import type { PlatformSdk } from '@swhi/api-client/platform';
import { DomainBucketsRoutingSection } from './DomainBucketsRoutingSection';
import { ManagedBackendSection } from './ManagedBackendSection';
import { StorageRuntimeOverviewCard } from './StorageRuntimeOverviewCard';

describe('StorageRuntimeOverviewCard', () => {
  it('renders MinIO / S3 21.83 TB capacity, available space, usage percentage meter, disk status, and bucket info', () => {
    const overview: StorageAdminOverview = {
      serviceAvailable: true,
      managedBackend: 's3',
      wgOssEndpointHost: '10.20.124.11:30030',
      s3EndpointHost: '10.20.124.11:9000',
      s3Bucket: 'swhi-files',
      backendRuntime: {
        status: 'online',
        backing: 's3',
        capacityBytes: 24_000_925_270_016,
        usedBytes: 167_387_451_392,
        availableBytes: 23_833_537_818_624,
        usagePercent: 0.7,
        serverVersion: '2025-04-08T15:41:24Z',
        backendType: 'Erasure',
        onlineDisks: 1,
        offlineDisks: 0,
        totalBuckets: 8,
        totalObjects: 29,
        clusterObjectBytes: 12_820_291,
      },
      remoteLocations: [],
      maxUploadBytes: 5 * 1024 * 1024 * 1024,
      totalActiveFiles: 12,
      totalManagedBytes: 104_857_600,
      trashedFiles: 1,
      projectSpaceCount: 2,
      retentionCounts: {
        standard: 12,
        pendingSubmission: 0,
        pinnedSubmission: 0,
        archived: 0,
      },
      activeResourceLinks: 0,
      activeEditLocks: 0,
      locations: [],
      checkedAt: '2026-12-25T01:30:00.000Z',
      errorMessage: null,
    };

    const html = renderToStaticMarkup(<StorageRuntimeOverviewCard overview={overview} />);
    expect(html).toContain('data-testid="storage-runtime-overview-card"');
    expect(html).toContain('10.20.124.11:9000');
    expect(html).toContain('桶 swhi-files');
    expect(html).toContain('0.70%');
    expect(html).toContain('21.83 TB');
    expect(html).toContain('21.68 TB');
    expect(html).toContain('磁盘 1 在线');
    expect(html).toContain('8 桶 · 29 对象');
  });

  it('displays saved S3 binding directly on the S3 option card when currently active on wg_oss', () => {
    const overview: StorageAdminOverview = {
      serviceAvailable: true,
      managedBackend: 'wg_oss',
      wgOssEndpointHost: '10.20.124.11:30030/wg-api',
      s3EndpointHost: '10.20.124.11:9000',
      s3Bucket: null,
      backendConfig: {
        activeBackend: 'wg_oss',
        wgOssConfigured: true,
        wgOssEndpointHost: '10.20.124.11:30030/wg-api',
        s3Configured: true,
        s3Endpoint: 'http://10.20.124.11:9000',
        s3Bucket: 'swhi-files',
        s3Region: 'us-east-1',
        s3AccessKeyId: 'swhi_files_svc',
        s3HasSecretAccessKey: true,
        s3ForcePathStyle: true,
      },
      backendRuntime: {
        status: 'online',
        backing: 'wg_oss',
      },
      remoteLocations: [],
      maxUploadBytes: 5 * 1024 * 1024 * 1024,
      totalActiveFiles: 20,
      totalManagedBytes: 2_906_514,
      trashedFiles: 0,
      projectSpaceCount: 2,
      retentionCounts: {
        standard: 17,
        pendingSubmission: 0,
        pinnedSubmission: 0,
        archived: 0,
      },
      activeResourceLinks: 1,
      activeEditLocks: 0,
      locations: [],
      checkedAt: '2026-12-25T02:13:18.000Z',
      errorMessage: null,
    };

    const html = renderToStaticMarkup(
      <ManagedBackendSection
        sdk={{} as PlatformSdk}
        overview={overview}
        onUpdated={() => {}}
      />
    );
    expect(html).toContain('已保存配置');
    expect(html).toContain('已绑定：10.20.124.11:9000 · 桶 swhi-files');
  });

  it('renders the 3 separated managed storage slots: Primary 9000 (default), wg-api (emergency), and Custom Department S3', () => {
    const overview: StorageAdminOverview = {
      serviceAvailable: true,
      managedBackend: 's3',
      wgOssEndpointHost: '10.20.124.11:30030/wg-api',
      s3EndpointHost: '10.20.124.11:9000',
      s3Bucket: 'swhi-files',
      backendConfig: {
        activeBackend: 's3',
        activeS3Profile: 'primary',
        primaryS3Configured: true,
        primaryS3EndpointHost: '10.20.124.11:9000',
        primaryS3Bucket: 'swhi-files',
        wgOssConfigured: true,
        wgOssEndpointHost: '10.20.124.11:30030/wg-api',
        s3Configured: true,
        s3Endpoint: 'http://10.20.150.20:9000',
        s3Bucket: 'bim-dept',
        s3Region: 'us-east-1',
        s3AccessKeyId: 'bim_svc',
        s3HasSecretAccessKey: true,
        s3ForcePathStyle: true,
      },
      backendRuntime: {
        status: 'online',
        backing: 's3',
        capacityBytes: 24_000_925_270_016,
        usedBytes: 167_387_451_392,
        availableBytes: 23_833_537_818_624,
        usagePercent: 0.7,
      },
      remoteLocations: [],
      maxUploadBytes: 5 * 1024 * 1024 * 1024,
      totalActiveFiles: 20,
      totalManagedBytes: 2_906_514,
      trashedFiles: 0,
      projectSpaceCount: 2,
      retentionCounts: {
        standard: 17,
        pendingSubmission: 0,
        pinnedSubmission: 0,
        archived: 0,
      },
      activeResourceLinks: 1,
      activeEditLocks: 0,
      locations: [],
      checkedAt: '2026-12-25T03:15:00.000Z',
      errorMessage: null,
    };

    const html = renderToStaticMarkup(
      <ManagedBackendSection
        sdk={{} as PlatformSdk}
        overview={overview}
        onUpdated={() => {}}
      />
    );
    expect(html).toContain('平台默认主存储 (9000)');
    expect(html).toContain('主节点：10.20.124.11:9000 · 桶 swhi-files');
    expect(html).toContain('企业网关存储 (wg-api)');
    expect(html).toContain('应急备用');
    expect(html).toContain('直连 S3（部门独立服务器）');
    expect(html).toContain('已绑定：10.20.150.20:9000 · 桶 bim-dept');
    expect(html).not.toContain('storage-backend-option-posix');
  });

  it('renders DomainBucketsRoutingSection with multi-bucket provisioning presets, space bucket bindings, and routed subtrees (数据中台)', () => {
    const overview: StorageAdminOverview = {
      serviceAvailable: true,
      managedBackend: 's3',
      wgOssEndpointHost: '10.20.124.11:30030/wg-api',
      s3EndpointHost: '10.20.124.11:9000',
      s3Bucket: 'swhi-core',
      backendConfig: {
        activeBackend: 's3',
        activeS3Profile: 'primary',
        primaryS3Configured: true,
        primaryS3EndpointHost: '10.20.124.11:9000',
        primaryS3Bucket: 'swhi-core',
        wgOssConfigured: true,
        wgOssEndpointHost: '10.20.124.11:30030/wg-api',
        s3Configured: true,
        s3Endpoint: 'http://10.20.124.11:9000',
        s3Bucket: 'swhi-core',
        s3Region: 'us-east-1',
        s3AccessKeyId: 'minioadmin',
        s3HasSecretAccessKey: true,
        s3ForcePathStyle: true,
      },
      registeredBackends: [
        {
          id: '11111111-1111-4111-8111-111111111111',
          kind: 's3',
          label: '核心项目与知识存储桶',
          identityKey: 's3:10.20.124.11:9000/swhi-core',
          state: 'active',
          isDefault: true,
          bucket: 'swhi-core',
          activeBlobCount: 5,
          activeBlobBytes: 10240,
          orphanedBlobCount: 0,
        },
        {
          id: '22222222-2222-4222-8222-222222222222',
          kind: 's3',
          label: '数据中台专项存储桶',
          identityKey: 's3:10.20.124.11:9000/swhi-datahub',
          state: 'active',
          isDefault: false,
          bucket: 'swhi-datahub',
          activeBlobCount: 2,
          activeBlobBytes: 20480,
          orphanedBlobCount: 0,
        },
      ],
      locations: [
        {
          id: 'space.project',
          name: '项目空间',
          category: 'project',
          mode: 'managed',
          adapterKind: 'managed_posix',
          readOnly: false,
          enabled: true,
          status: 'online',
          backing: 's3',
          activeFileCount: 5,
          activeBytes: 10240,
          storageBackendId: '11111111-1111-4111-8111-111111111111',
          storageBucket: 'swhi-core',
        },
        {
          id: 'space.datahub',
          name: '数据中台',
          category: 'datahub',
          mode: 'managed',
          adapterKind: 'managed_posix',
          readOnly: false,
          enabled: true,
          status: 'online',
          backing: 's3',
          activeFileCount: 2,
          activeBytes: 20480,
          storageBackendId: '22222222-2222-4222-8222-222222222222',
          storageBucket: 'swhi-datahub',
        },
      ],
      routedSubtrees: [
        {
          nodeId: '33333333-3333-4333-8333-333333333333',
          locationId: 'space.project',
          name: '专项归档子树',
          virtualPath: '/专项归档子树',
          storageBackendId: '22222222-2222-4222-8222-222222222222',
          storageBackendLabel: '数据中台专项存储桶',
          storageBucket: 'swhi-datahub',
          quotaBytes: 536_870_912_000,
          activeFileCount: 2,
          usedBytes: 20480,
        },
      ],
      remoteLocations: [],
      maxUploadBytes: 5 * 1024 * 1024 * 1024,
      totalActiveFiles: 7,
      totalManagedBytes: 30720,
      trashedFiles: 0,
      projectSpaceCount: 2,
      retentionCounts: {
        standard: 7,
        pendingSubmission: 0,
        pinnedSubmission: 0,
        archived: 0,
      },
      activeResourceLinks: 0,
      activeEditLocks: 0,
      checkedAt: '2026-12-30T08:00:00.000Z',
      errorMessage: null,
    };

    const html = renderToStaticMarkup(
      <DomainBucketsRoutingSection
        sdk={{} as PlatformSdk}
        overview={overview}
        canSwitchBackend
        onUpdated={() => {}}
      />
    );
    expect(html).toContain('data-testid="domain-bucket-register-form"');
    expect(html).toContain('填入 swhi-datahub');
    expect(html).toContain('桶 swhi-core');
    expect(html).toContain('桶 swhi-datahub');
    expect(html).toContain('项目空间 · /专项归档子树');
    expect(html).toContain('专属桶：swhi-datahub');
    expect(html).toContain('配额 500.00 GB');
  });
});
