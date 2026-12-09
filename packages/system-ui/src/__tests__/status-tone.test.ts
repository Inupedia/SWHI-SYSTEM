import { describe, expect, it } from 'vitest';
import { statusTone } from '../patterns/patterns';

describe('statusTone', () => {
  it('keeps completed and active appointments on success', () => {
    for (const value of ['已完成', '已确认', '已同意', '已通过校审', '在任', '已连接', '一致', '已建档', '已更正', '可安排', '已解决', '已核验']) {
      expect(statusTone(value)).toBe('success');
    }
  });

  it('uses danger for rejected or broken records and warning for returns', () => {
    for (const value of ['拒绝发布', '异常', '不一致', '已失效']) {
      expect(statusTone(value)).toBe('danger');
    }
    for (const value of ['已退回', '退回修订', '有争议', '待审批', '待正式审批', '待专业核对', '待评审', '需协调', '部分接收', '待重核', '待整改', '待变更校审', '变更待审批']) {
      expect(statusTone(value)).toBe('warning');
    }
  });

  it('uses info for work in progress and leaves unknown words neutral', () => {
    for (const value of ['进行中', '校审中', '跟踪中', '待办理', '专业处理中', '变更核对中']) {
      expect(statusTone(value)).toBe('info');
    }
    expect(statusTone('草稿')).toBe('neutral');
    expect(statusTone('自定义阶段')).toBe('neutral');
  });
});
