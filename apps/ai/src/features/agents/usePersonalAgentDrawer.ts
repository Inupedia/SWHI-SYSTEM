import { useCallback, useState } from 'react';
import type {
  AiAgentDefinition,
  AiPublishStatus,
  AiSkillSummary,
  AiVersionSnapshotItem,
  AppAiToolDescriptor,
} from '@swhi/system-contracts';
import { notify, useConfirm } from '@swhi/system-ui';
import {
  deleteMyPersonalAgentApi,
  describeAiError,
  fetchAiAgentVersionsApi,
  fetchAiSkillsApi,
  fetchMyAuthorizedToolsApi,
  fetchMyPersonalAgentsApi,
  rollbackMyPersonalAgentApi,
  upsertMyPersonalAgentApi,
} from '../../api';
import {
  createEmptyAgentDraft,
  toAgentDraftForm,
  type AgentDraftForm,
} from './AgentEditorSheet';

export function usePersonalAgentDrawer(onChanged?: () => void) {
  const confirm = useConfirm();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<AgentDraftForm | null>(null);
  const [tools, setTools] = useState<AppAiToolDescriptor[]>([]);
  const [skills, setSkills] = useState<AiSkillSummary[]>([]);
  const [versions, setVersions] = useState<AiVersionSnapshotItem[]>([]);

  const ensureSupportCatalogs = useCallback(async () => {
    const [toolItems, skillItems] = await Promise.all([
      fetchMyAuthorizedToolsApi().catch(() => [] as AppAiToolDescriptor[]),
      fetchAiSkillsApi().catch(() => [] as AiSkillSummary[]),
    ]);
    setTools(toolItems);
    setSkills(skillItems);
    return toolItems;
  }, []);

  const openCreatePersonal = useCallback(async () => {
    const toolItems = await ensureSupportCatalogs();
    setVersions([]);
    setDraft(createEmptyAgentDraft(toolItems.map((t) => t.tool.id), 'personal'));
    setSheetOpen(true);
  }, [ensureSupportCatalogs]);

  const openEditPersonal = useCallback(
    async (slug: string) => {
      try {
        const [, personalList, verList] = await Promise.all([
          ensureSupportCatalogs(),
          fetchMyPersonalAgentsApi(),
          fetchAiAgentVersionsApi(slug).catch(() => [] as AiVersionSnapshotItem[]),
        ]);
        const target: AiAgentDefinition | undefined = personalList.find((a) => a.slug === slug);
        if (!target) {
          notify.error('未找到该个人智能体的可编辑定义');
          return;
        }
        setVersions(verList);
        setDraft(toAgentDraftForm(target));
        setSheetOpen(true);
      } catch (err) {
        notify.error(describeAiError(err));
      }
    },
    [ensureSupportCatalogs]
  );

  const handleSavePersonal = useCallback(
    async (overrideStatus?: AiPublishStatus) => {
      if (!draft) return;
      if (!draft.slug.trim() || !draft.name.trim() || !draft.systemPrompt.trim()) {
        notify.error('请完整填写显示名称、唯一标识与角色指令');
        return;
      }
      setSaving(true);
      try {
        const saved = await upsertMyPersonalAgentApi({
          slug: draft.slug.trim(),
          name: draft.name.trim(),
          description: draft.description.trim() || `${draft.name.trim()}个人助手`,
          category: draft.category,
          role: draft.role,
          systemPrompt: draft.systemPrompt,
          allowedAppIds: draft.allowedAppIds,
          toolPolicy: draft.toolPolicy,
          allowedToolIds: draft.allowedToolIds,
          skillSlugs: draft.skillSlugs,
          allowedChildAgentSlugs: draft.allowedChildAgentSlugs,
          maxDelegationDepth: draft.maxDelegationDepth,
          deliverables: draft.deliverables.slice(0, 6),
          starters: draft.starters.slice(0, 4),
          ...(overrideStatus ? { publishStatus: overrideStatus } : {}),
          enabled: draft.enabled,
        });
        notify.success(
          overrideStatus === 'pending_review'
            ? `已提交「${saved.name}」升级组织级审批`
            : `已保存个人智能体「${saved.name}」（v${saved.currentVersion ?? 1}）`
        );
        setSheetOpen(false);
        onChanged?.();
      } catch (err) {
        notify.error(describeAiError(err));
      } finally {
        setSaving(false);
      }
    },
    [draft, onChanged]
  );

  const handleRollbackPersonal = useCallback(
    async (targetVersion: number) => {
      if (!draft) return;
      setSaving(true);
      try {
        const saved = await rollbackMyPersonalAgentApi(draft.slug, targetVersion);
        const verList = await fetchAiAgentVersionsApi(saved.slug).catch(() => []);
        setVersions(verList);
        setDraft(toAgentDraftForm(saved));
        notify.success(`已回滚至 v${targetVersion}，生成新快照 v${saved.currentVersion ?? 1}`);
        onChanged?.();
      } catch (err) {
        notify.error(describeAiError(err));
      } finally {
        setSaving(false);
      }
    },
    [draft, onChanged]
  );

  const handleDeletePersonal = useCallback(async () => {
    if (!draft || draft.isNew) return;
    const ok = await confirm({
      title: `删除个人智能体「${draft.name}」？`,
      description: '删除后该个人智能体将从你的工作台与智能体目录移除。',
      confirmLabel: '确认删除',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await deleteMyPersonalAgentApi(draft.slug);
      notify.success(`已删除「${draft.name}」`);
      setSheetOpen(false);
      onChanged?.();
    } catch (err) {
      notify.error(describeAiError(err));
    }
  }, [confirm, draft, onChanged]);

  return {
    sheetOpen,
    setSheetOpen,
    saving,
    draft,
    setDraft,
    tools,
    skills,
    versions,
    openCreatePersonal,
    openEditPersonal,
    handleSavePersonal,
    handleRollbackPersonal,
    handleDeletePersonal,
  };
}
