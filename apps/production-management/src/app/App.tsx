import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { S01WorkspaceProvider } from '../bootstrap/workspace';
import { DispatchView } from '../features/dispatch/DispatchView';
import { DesignReviewStudioView } from '../features/execution/DesignReviewStudioView';
import { PlanningView } from '../features/planning/PlanningView';
import { ProjectLibraryView } from '../features/project-library/ProjectLibraryView';
import { ProjectOverviewView } from '../features/project-overview/ProjectOverviewView';
import { WorkloadCheckView } from '../features/workload/WorkloadCheckView';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <S01WorkspaceProvider>
        <Routes>
          <Route path="/library" element={<ProjectLibraryView />} />
          <Route path="/projects/:projectId/overview" element={<ProjectOverviewView />} />
          <Route path="/projects/:projectId/planning" element={<PlanningView />} />
          <Route path="/projects/:projectId/dispatch" element={<DispatchView />} />
          <Route path="/studio/review/:taskId" element={<DesignReviewStudioView />} />
          <Route path="/production/workload" element={<WorkloadCheckView />} />
          <Route path="*" element={<Navigate to="/library" replace />} />
        </Routes>
      </S01WorkspaceProvider>
    </BrowserRouter>
  );
};
