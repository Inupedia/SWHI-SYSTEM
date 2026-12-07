import type { RpcErrorCode } from '@swhi/system-contracts';

export class WorkspaceSdkError extends Error {
  readonly code: RpcErrorCode;

  constructor(code: RpcErrorCode, message: string) {
    super(message);
    this.name = 'WorkspaceSdkError';
    this.code = code;
  }
}
