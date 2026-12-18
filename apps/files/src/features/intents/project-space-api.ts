import {
  ProjectFileSpaceSchema,
  type ProjectFileCategory,
  type ProjectFileSpace,
} from '@swhi/system-contracts';

/**
 * Resolves the dedicated VFS folder (`rootNodeId` / `targetNodeId`) mapped to a business project
 * so cross-app picker intents with `projectId` (and optional `category`) land directly inside the
 * exact project directory rather than the top-level `space.project` root.
 */
export async function fetchProjectFileSpace(
  projectId: string,
  category?: ProjectFileCategory,
  signal?: AbortSignal
): Promise<ProjectFileSpace | null> {
  const trimmed = projectId.trim();
  if (!trimmed) return null;
  const qs = category ? `?category=${encodeURIComponent(category)}` : '';
  const response = await fetch(
    `/api/v1/project-spaces/${encodeURIComponent(trimmed)}${qs}`,
    {
      method: 'GET',
      credentials: 'include',
      headers: { Accept: 'application/json' },
      ...(signal ? { signal } : {}),
    }
  );
  if (!response.ok) return null;
  const raw: unknown = await response.json();
  const parsed = ProjectFileSpaceSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
