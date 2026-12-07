import { WorkspaceController } from '../services/workspace-controller';

export function createWorkspaceApp(): WorkspaceController {
  return new WorkspaceController();
}
