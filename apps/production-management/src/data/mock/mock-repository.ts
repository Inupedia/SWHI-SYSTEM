import {
  rollUpWbsParentDates,
  type DispatchTask,
  type ManualWorkloadVerdict,
  type PersonWorkloadRecord,
  type PlanVersion,
  type ProductionRepository,
  type ProjectRecord,
  type ReviewTaskDetail,
  type WorkPackage,
} from '@swhi/production-domain';
import {
  SEED_DISPATCH_TASKS,
  SEED_PLAN_VERSIONS,
  SEED_PROJECTS,
  SEED_REVIEW_TASKS,
  SEED_WORK_PACKAGES,
  SEED_WORKLOAD_RECORDS,
} from './seed';

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * Isolated Mock Repository implementing `ProductionRepository` for Round 1 design review.
 *  - Encapsulates its own in-memory state instance (no global mutable `mockDatabase` singleton)
 *  - Returns defensive clones on every read/write
 *  - Zero `localStorage` persistence and zero client-passed `actorId`
 */
export class MockProductionRepository implements ProductionRepository {
  readonly mode = 'mock-review' as const;

  private projects: ProjectRecord[] = clone(SEED_PROJECTS);
  private planVersions: PlanVersion[] = clone(SEED_PLAN_VERSIONS);
  private workPackages: WorkPackage[] = clone(SEED_WORK_PACKAGES);
  private dispatchTasks: DispatchTask[] = clone(SEED_DISPATCH_TASKS);
  private reviewTasks: ReviewTaskDetail[] = clone(SEED_REVIEW_TASKS);
  private workloadRecords: PersonWorkloadRecord[] = clone(SEED_WORKLOAD_RECORDS);

  async listProjects(): Promise<ProjectRecord[]> {
    return clone(this.projects);
  }

  async getProject(projectId: string): Promise<ProjectRecord | null> {
    const found = this.projects.find((p) => p.id === projectId);
    return found ? clone(found) : null;
  }

  async toggleProjectFavorite(projectId: string): Promise<ProjectRecord | null> {
    const target = this.projects.find((p) => p.id === projectId);
    if (!target) return null;
    target.favorite = !target.favorite;
    return clone(target);
  }

  async getPlanVersion(projectId: string, stageId: string): Promise<PlanVersion | null> {
    const exact = this.planVersions.find(
      (p) => p.projectId === projectId && p.stageId === stageId
    );
    if (exact) return clone(exact);
    // Fallback to project's primary plan version for design review continuity
    const fallback = this.planVersions.find((p) => p.projectId === projectId) ?? this.planVersions[0];
    return fallback ? clone(fallback) : null;
  }

  async savePlanNodes(planId: string, nodes: PlanVersion['nodes']): Promise<PlanVersion> {
    const plan = this.planVersions.find((p) => p.id === planId);
    if (!plan) {
      throw new Error(`PlanVersion "${planId}" not found`);
    }
    plan.nodes = rollUpWbsParentDates(clone(nodes));
    return clone(plan);
  }

  async listWorkPackages(projectId: string, stageId: string): Promise<WorkPackage[]> {
    const exact = this.workPackages.filter(
      (w) => w.projectId === projectId && w.stageId === stageId
    );
    return clone(exact.length > 0 ? exact : this.workPackages);
  }

  async listDispatchTasks(workPackageId: string): Promise<DispatchTask[]> {
    return clone(this.dispatchTasks.filter((t) => t.workPackageId === workPackageId));
  }

  async updateDispatchTask(task: DispatchTask): Promise<DispatchTask> {
    const idx = this.dispatchTasks.findIndex((t) => t.id === task.id);
    const saved = clone(task);
    if (idx === -1) {
      this.dispatchTasks.push(saved);
    } else {
      this.dispatchTasks[idx] = saved;
    }
    return clone(saved);
  }

  async listReviewTasks(projectId?: string): Promise<ReviewTaskDetail[]> {
    const filtered = projectId
      ? this.reviewTasks.filter((t) => t.projectId === projectId)
      : this.reviewTasks;
    return clone(filtered.length > 0 ? filtered : this.reviewTasks);
  }

  async getReviewTask(taskId: string): Promise<ReviewTaskDetail | null> {
    const found = this.reviewTasks.find((t) => t.id === taskId) ?? this.reviewTasks[0];
    return found ? clone(found) : null;
  }

  async saveReviewTask(task: ReviewTaskDetail): Promise<ReviewTaskDetail> {
    const idx = this.reviewTasks.findIndex((t) => t.id === task.id);
    const saved = clone(task);
    if (idx === -1) {
      this.reviewTasks.push(saved);
    } else {
      this.reviewTasks[idx] = saved;
    }
    return clone(saved);
  }

  async listWorkloadRecords(): Promise<PersonWorkloadRecord[]> {
    return clone(this.workloadRecords);
  }

  async submitWorkloadVerdict(
    personId: string,
    proposedTaskId: string,
    verdict: ManualWorkloadVerdict
  ): Promise<PersonWorkloadRecord> {
    const target = this.workloadRecords.find(
      (r) => r.personId === personId && r.proposedTaskId === proposedTaskId
    );
    if (!target) {
      throw new Error('Workload record not found');
    }
    target.manualCheck = clone(verdict);

    // Sync proposed dispatch task status cleanly so P11 reflects P12 manual verdict
    const dispatchTask = this.dispatchTasks.find((t) => t.id === proposedTaskId);
    if (dispatchTask) {
      if (verdict.verdict === '可安排') {
        dispatchTask.status = '核对可安排';
        dispatchTask.checkedArrangementRevision = dispatchTask.arrangementRevision;
      } else if (verdict.verdict === '需协调') {
        dispatchTask.status = '需协调';
        dispatchTask.checkedArrangementRevision = null;
      }
    }

    return clone(target);
  }
}
