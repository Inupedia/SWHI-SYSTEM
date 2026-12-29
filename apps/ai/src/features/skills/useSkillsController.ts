import { useCallback, useEffect, useMemo, useState } from 'react';
import type {
  AiPublishStatus,
  AiSkillDefinition,
  AiSkillSummary,
  AiVersionSnapshotItem,
  AppAiToolDescriptor,
} from '@swhi/system-contracts';
import {
  copyTextToClipboard,
  notify,
  useConfirm,
} from '@swhi/system-ui';
import {
  decideAdminSkillPromotionApi,
  deleteAdminSkillApi,
  deleteMyPersonalSkillApi,
  describeAiError,
  exportAiSkillMarkdownApi,
  fetchAdminSkillsApi,
  fetchAdminToolCatalogApi,
  fetchAiSkillDetailApi,
  fetchAiSkillsApi,
  fetchAiSkillVersionsApi,
  fetchMyAuthorizedToolsApi,
  importAdminSkillMarkdownApi,
  importMyPersonalSkillMarkdownApi,
  rollbackAdminSkillApi,
  rollbackMyPersonalSkillApi,
  upsertAdminSkillApi,
  upsertMyPersonalSkillApi,
} from '../../api';
import {
  createEmptySkillDraft,
  toSkillDraftForm,
  type SkillDraftForm,
} from './SkillEditorSheet';

export type SkillFilterTab = 'all' | 'mine' | 'org' | 'pending';

export function useSkillsController(params: {
  isAdminMode: boolean;
  currentUserId: string;
  onChanged?: () => void;
}) {
  const { isAdminMode, currentUserId, onChanged } = params;
  const confirm = useConfirm();
  const [skills, setSkills] = useState<Array<AiSkillSummary | AiSkillDefinition>>([]);
  const [catalogTools, setCatalogTools] = useState<AppAiToolDescriptor[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [filterTab, setFilterTab] = useState<SkillFilterTab>('all');
  const [query, setQuery] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [draft, setDraft] = useState<SkillDraftForm | null>(null);
  const [versions, setVersions] = useState<AiVersionSnapshotItem[]>([]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [items, tools] = await Promise.all([
        isAdminMode ? fetchAdminSkillsApi() : fetchAiSkillsApi(),
        (isAdminMode ? fetchAdminToolCatalogApi() : fetchMyAuthorizedToolsApi()).catch(
          () => [] as AppAiToolDescriptor[]
        ),
      ]);
      setSkills(items);
      setCatalogTools(tools);
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setLoading(false);
    }
  }, [isAdminMode]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredSkills = useMemo(() => {
    const q = query.trim().toLowerCase();
    return skills.filter((s) => {
      if (filterTab === 'mine' && (s.scope !== 'personal' || s.ownerUserId !== currentUserId)) {
        return false;
      }
      if (filterTab === 'org' && s.scope !== 'org') return false;
      if (filterTab === 'pending' && s.publishStatus !== 'pending_review') return false;
      if (!q) return true;
      return [s.name, s.slug, s.description, ...s.declaredTools].join(' ').toLowerCase().includes(q);
    });
  }, [currentUserId, filterTab, query, skills]);

  const handleOpenCreate = () => {
    setVersions([]);
    setDraft(createEmptySkillDraft(isAdminMode ? 'org' : 'personal'));
    setSheetOpen(true);
  };

  const handleOpenSkill = async (item: AiSkillSummary | AiSkillDefinition) => {
    try {
      const [detail, verList] = await Promise.all([
        'instructionsMarkdown' in item ? Promise.resolve(item) : fetchAiSkillDetailApi(item.slug),
        fetchAiSkillVersionsApi(item.slug).catch(() => [] as AiVersionSnapshotItem[]),
      ]);
      const readOnly =
        detail.builtIn ||
        (!isAdminMode && (detail.scope !== 'personal' || detail.ownerUserId !== currentUserId));
      setVersions(verList);
      setDraft(toSkillDraftForm(detail, { readOnly }));
      setSheetOpen(true);
    } catch (err) {
      notify.error(describeAiError(err));
    }
  };

  const handleCloneDraft = () => {
    if (!draft) return;
    const suffix = isAdminMode ? 'custom' : 'my';
    setVersions([]);
    setDraft({
      ...draft,
      slug: `${draft.slug}-${suffix}`.slice(0, 60),
      name: `${draft.name}（副本）`,
      scope: isAdminMode ? 'org' : 'personal',
      publishStatus: isAdminMode ? 'published' : 'draft',
      currentVersion: 1,
      builtIn: false,
      isNew: true,
      readOnly: false,
    });
  };

  const handleExport = async (slug: string) => {
    try {
      const exported = await exportAiSkillMarkdownApi(slug);
      await copyTextToClipboard(exported.skillMarkdown);
      notify.success(`已将 ${exported.filename}（v${exported.version}）复制到剪贴板`);
    } catch (err) {
      notify.error(describeAiError(err));
    }
  };

  const handleSave = async (overrideStatus?: AiPublishStatus) => {
    if (!draft) return;
    if (!draft.slug.trim() || !draft.name.trim() || !draft.instructionsMarkdown.trim()) {
      notify.error('请完整填写技能名称、唯一标识与 SKILL.md 规程正文');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        slug: draft.slug.trim(),
        name: draft.name.trim(),
        description: draft.description.trim() || `${draft.name.trim()}标准规程`,
        declaredTools: draft.declaredTools,
        instructionsMarkdown: draft.instructionsMarkdown,
        references: draft.references,
        enabled: draft.enabled,
        ...(overrideStatus ? { publishStatus: overrideStatus } : {}),
      };
      const saved =
        isAdminMode && draft.scope === 'org'
          ? await upsertAdminSkillApi(payload)
          : await upsertMyPersonalSkillApi(payload);
      notify.success(
        overrideStatus === 'pending_review'
          ? `已提交「${saved.name}」升级组织级审批`
          : `已保存技能「${saved.name}」（v${saved.currentVersion}）`
      );
      setSheetOpen(false);
      await loadAll();
      onChanged?.();
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleImport = async (input: { skillMarkdown: string; slugOverride?: string }) => {
    setSaving(true);
    try {
      const body = { ...input, references: [], enabled: true };
      const saved = isAdminMode
        ? await importAdminSkillMarkdownApi(body)
        : await importMyPersonalSkillMarkdownApi(body);
      notify.success(`已导入技能「${saved.name}」（v${saved.currentVersion}）`);
      setImportOpen(false);
      await loadAll();
      onChanged?.();
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleRollback = async (targetVersion: number) => {
    if (!draft) return;
    setSaving(true);
    try {
      const saved =
        isAdminMode && draft.scope === 'org'
          ? await rollbackAdminSkillApi(draft.slug, targetVersion)
          : await rollbackMyPersonalSkillApi(draft.slug, targetVersion);
      setVersions(await fetchAiSkillVersionsApi(saved.slug).catch(() => []));
      setDraft(toSkillDraftForm(saved, { readOnly: false }));
      notify.success(`已回滚至 v${targetVersion}，生成新快照 v${saved.currentVersion}`);
      await loadAll();
      onChanged?.();
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDecidePromotion = async (decision: 'approve' | 'reject') => {
    if (!draft) return;
    setSaving(true);
    try {
      const saved = await decideAdminSkillPromotionApi(draft.slug, decision);
      notify.success(
        decision === 'approve'
          ? `已批准「${saved.name}」发布至组织级`
          : `已驳回「${saved.name}」升级申请`
      );
      setSheetOpen(false);
      await loadAll();
      onChanged?.();
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (slug: string, name: string) => {
    const ok = await confirm({
      title: `删除技能「${name}」？`,
      description: '删除后智能体将无法继续挂载或加载该技能规程。',
      confirmLabel: '确认删除',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      if (isAdminMode) await deleteAdminSkillApi(slug);
      else await deleteMyPersonalSkillApi(slug);
      notify.success(`已删除「${name}」`);
      setSheetOpen(false);
      await loadAll();
      onChanged?.();
    } catch (err) {
      notify.error(describeAiError(err));
    }
  };

  return {
    skills,
    filteredSkills,
    catalogTools,
    loading,
    saving,
    filterTab,
    setFilterTab,
    query,
    setQuery,
    sheetOpen,
    setSheetOpen,
    importOpen,
    setImportOpen,
    draft,
    setDraft,
    versions,
    handleOpenCreate,
    handleOpenSkill,
    handleCloneDraft,
    handleExport,
    handleSave,
    handleImport,
    handleRollback,
    handleDecidePromotion,
    handleDelete,
  };
}
