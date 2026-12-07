import React from 'react';
import { RPC_PROTOCOL, RPC_VERSION } from '@swhi/system-sdk';

export const App: React.FC = () => (
  <main style={{ fontFamily: 'system-ui, sans-serif', padding: 24 }}>
    <h1>SWHI SDK 验证应用</h1>
    <p>
      协议：{RPC_PROTOCOL} v{RPC_VERSION}（Sprint 5 接入完整 RPC 握手验证）
    </p>
  </main>
);
