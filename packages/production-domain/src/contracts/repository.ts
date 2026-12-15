import type { DispatchTask, WorkPackage } from '../entities/dispatch.js';
import type { ReviewTaskDetail } from '../entities/execution.js';
import type { PlanVersion } from '../entities/planning.js';
import type { ProjectRecord } from '../entities/project.js';
import type { ManualWorkloadVerdict, PersonWorkloadRecord } from '../entities/workload.js';

/**
 * Data access boundary decoupling Production Management React UI from Mock vs HTTP API implementations.
 * Round 1 ships `MockProductionRepository`; Phase 2 S9 swaps in `HttpProductionRepository`
 * backed by `services/production-api` without rewriting feature components.
 */
export interface ProductionRepository {
  readonly mode: 'mock-review' | 'production-api';

  listProjects(): Promise<ProjectRecord[]>;
  getProject(projectId: string): Promise<ProjectRecord | null>;
  toggleProjectFavorite(projectId: string): Promise<ProjectRecord | null>;

  getPlanVersion(projectId: string, stageId: string): Promise<PlanVersion | null>;
  savePlanNodes(planId: string, nodes: PlanVersion['nodes']): Promise<PlanVersion>;

  listWorkPackages(projectId: string, stageId: string): Promise<WorkPackage[]>;
  listDispatchTasks(workPackageId: string): Promise<DispatchTask[]>;
  updateDispatchTask(task: DispatchTask): Promise<DispatchTask>;

  listReviewTasks(projectId?: string): Promise<ReviewTaskDetail[]>;
  getReviewTask(taskId: string): Promise<ReviewTaskDetail | null>;
  saveReviewTask(task: ReviewTaskDetail): Promise<ReviewTaskDetail>;

  listWorkloadRecords(): Promise<PersonWorkloadRecord[]>;
  submitWorkloadVerdict(
    personId: string,
    proposedTaskId: string,
    verdict: ManualWorkloadVerdict
  ): Promise<PersonWorkloadRecord>;
}
