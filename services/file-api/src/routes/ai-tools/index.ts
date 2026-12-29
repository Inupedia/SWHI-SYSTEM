import { defineBackendAiTool, registerAppAiToolRoutes } from '@swhi/service-kit';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../../config/env.js';
import type { FileEventBus } from '../../events/node-events.js';
import type { FileRouteAdapters } from '../../storage/registry.js';
import { handleFilesInspectCollabTool } from './collab-inspect-handler.js';
import { handleFilesConvertTool } from './convert-handler.js';
import {
  FILES_AI_TOOL_DECLARATIONS,
  FILES_CONVERT_TOOL,
  FILES_INSPECT_COLLAB_TOOL,
  FILES_ORGANIZE_TOOL,
  FILES_PREVIEW_TOOL,
  FILES_READ_DOCUMENT_TOOL,
  FILES_SEARCH_TOOL,
  FILES_STATS_TOOL,
} from './declarations.js';
import { handleFilesOrganizeTool } from './organize-handler.js';
import { handleFilesReadDocumentTool } from './read-document-handler.js';
import {
  handleFilesPreviewOrOpenTool,
  handleFilesSearchTool,
} from './search-preview-handlers.js';
import { handleFilesStatsTool } from './stats-handler.js';

export { FILES_AI_TOOL_DECLARATIONS };

export function registerFilesAiToolRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  adapters: FileRouteAdapters,
  eventBus?: FileEventBus
): void {
  registerAppAiToolRoutes(app, {
    providerToken: config.providerToken,
    callers: config.callerCredentials,
    allowedCallers: ['platform'],
    tools: [
      defineBackendAiTool(FILES_SEARCH_TOOL, (ctx) => handleFilesSearchTool(pool, ctx)),
      defineBackendAiTool(FILES_STATS_TOOL, (ctx) => handleFilesStatsTool(pool, ctx)),
      defineBackendAiTool(FILES_PREVIEW_TOOL, (ctx) => handleFilesPreviewOrOpenTool(pool, ctx)),
      defineBackendAiTool(FILES_READ_DOCUMENT_TOOL, (ctx) =>
        handleFilesReadDocumentTool(pool, config, adapters, ctx)
      ),
      defineBackendAiTool(FILES_INSPECT_COLLAB_TOOL, (ctx) =>
        handleFilesInspectCollabTool(pool, ctx)
      ),
      defineBackendAiTool(FILES_ORGANIZE_TOOL, (ctx) =>
        handleFilesOrganizeTool(pool, eventBus, ctx)
      ),
      defineBackendAiTool(FILES_CONVERT_TOOL, (ctx) =>
        handleFilesConvertTool(pool, config, adapters, eventBus, ctx)
      ),
    ],
  });
}
