import React from 'react';
import type { FileListResponse } from '@swhi/system-contracts';
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
  Button,
} from '@swhi/system-ui';
import { ChevronLeft, ChevronRight } from '@swhi/system-ui/icons';
import type { LocalMountState } from '../../local-fs';
import type { FileDropHandlers } from '../browser/useFileDrag';
import type { FileDestination } from '../file-operations/DestinationDialog';
import { personalRoot, type Directory } from './useFilesNavigation';

export interface FilesBreadcrumbProps {
  section: Directory;
  localMount?: LocalMountState;
  localFolderPath: string;
  breadcrumbs: FileListResponse['breadcrumbs'];
  canGoBack: boolean;
  canGoForward: boolean;
  canWriteLocation: boolean;
  dropHandlers: (
    destination: FileDestination,
    parentPath?: string
  ) => FileDropHandlers;
  onStepNavigation: (direction: -1 | 1) => void;
  onNavigate: (directory: Directory) => void;
  onNavigateLocal: (path?: string, mountId?: string) => void;
}

export function FilesBreadcrumb({
  section,
  localMount,
  localFolderPath,
  breadcrumbs,
  canGoBack,
  canGoForward,
  canWriteLocation,
  dropHandlers,
  onStepNavigation,
  onNavigate,
  onNavigateLocal,
}: FilesBreadcrumbProps) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <div className="flex shrink-0 items-center gap-1">
        <Button type="button" variant="ghost" size="icon-sm" aria-label="后退" disabled={!canGoBack} onClick={() => onStepNavigation(-1)}>
          <ChevronLeft className="size-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon-sm" aria-label="前进" disabled={!canGoForward} onClick={() => onStepNavigation(1)}>
          <ChevronRight className="size-4" />
        </Button>
      </div>
      <Breadcrumb aria-label="目录面包屑" className="min-w-0 flex-1 overflow-hidden">
        <BreadcrumbList className="min-w-0 flex-nowrap items-center gap-1.5 overflow-hidden text-supporting sm:gap-1.5">
          <BreadcrumbItem className="hidden sm:inline-flex">
            <BreadcrumbLink asChild className="text-muted-foreground">
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => onNavigate(personalRoot)}
                className="h-auto px-1 py-0.5 text-supporting font-normal text-muted-foreground hover:text-foreground"
              >
                文件空间
              </Button>
            </BreadcrumbLink>
          </BreadcrumbItem>
          {(section.kind === 'local' || breadcrumbs.length > 0) && (
            <BreadcrumbSeparator className="hidden text-muted-foreground/50 sm:block">
              <ChevronRight size={13} />
            </BreadcrumbSeparator>
          )}
          {section.kind === 'local' ? (
            <>
              <BreadcrumbItem className="min-w-0 max-w-44 sm:max-w-60">
                {localFolderPath ? (
                  <BreadcrumbLink asChild className="text-muted-foreground">
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => onNavigateLocal()}
                      title={`本地电脑${localMount ? ` · ${localMount.rootName}` : ''}`}
                      className="h-auto max-w-full px-1 py-0.5 text-supporting font-normal text-muted-foreground hover:text-foreground"
                    >
                      <span className="truncate">本地电脑{localMount ? ` · ${localMount.rootName}` : ''}</span>
                    </Button>
                  </BreadcrumbLink>
                ) : (
                  <BreadcrumbPage
                    title={`本地电脑${localMount ? ` · ${localMount.rootName}` : ''}`}
                    className="truncate font-medium text-foreground"
                  >
                    本地电脑{localMount ? ` · ${localMount.rootName}` : ''}
                  </BreadcrumbPage>
                )}
              </BreadcrumbItem>
              {localFolderPath
                .split('/')
                .filter(Boolean)
                .map((seg, idx, arr) => {
                  const targetPath = arr.slice(0, idx + 1).join('/');
                  const isLast = idx === arr.length - 1;
                  return (
                    <React.Fragment key={targetPath}>
                      <BreadcrumbSeparator className="text-muted-foreground/50">
                        <ChevronRight size={13} />
                      </BreadcrumbSeparator>
                      <BreadcrumbItem className="min-w-0 max-w-36 sm:max-w-52">
                        {isLast ? (
                          <BreadcrumbPage title={seg} className="truncate font-medium text-foreground">
                            {seg}
                          </BreadcrumbPage>
                        ) : (
                          <BreadcrumbLink asChild className="text-muted-foreground">
                            <Button
                              type="button"
                              variant="ghost"
                              size="xs"
                              title={seg}
                              onClick={() => onNavigateLocal(targetPath)}
                              className="h-auto max-w-full px-1 py-0.5 text-supporting font-normal text-muted-foreground transition-[background-color,color,box-shadow] duration-(--motion-feedback) hover:text-foreground data-[drop-target=true]:bg-accent data-[drop-target=true]:text-accent-foreground data-[drop-target=true]:ring-2 data-[drop-target=true]:ring-primary/40"
                            >
                              <span className="truncate">{seg}</span>
                            </Button>
                          </BreadcrumbLink>
                        )}
                      </BreadcrumbItem>
                    </React.Fragment>
                  );
                })}
            </>
          ) : (
            breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              const droppable = !isLast && section.kind === 'location' && canWriteLocation;
              return (
                <React.Fragment key={`${crumb.id ?? 'root'}-${idx}`}>
                  {idx > 0 && (
                    <BreadcrumbSeparator className="text-muted-foreground/50">
                      <ChevronRight size={13} />
                    </BreadcrumbSeparator>
                  )}
                  <BreadcrumbItem className="min-w-0 max-w-36 sm:max-w-52">
                    {isLast ? (
                      <BreadcrumbPage title={crumb.name} className="truncate font-medium text-foreground">
                        {crumb.name}
                      </BreadcrumbPage>
                    ) : (
                      <BreadcrumbLink asChild className="text-muted-foreground">
                        <Button
                          type="button"
                          variant="ghost"
                          size="xs"
                          title={crumb.name}
                          {...(droppable ? dropHandlers({ locationId: section.locationId, parentId: crumb.id }) : {})}
                          onClick={() => {
                            if (section.kind === 'location') {
                              onNavigate({ kind: 'location', locationId: section.locationId, parentId: crumb.id });
                            }
                          }}
                          className="h-auto max-w-full px-1 py-0.5 text-supporting font-normal text-muted-foreground transition-[background-color,color,box-shadow] duration-(--motion-feedback) hover:text-foreground data-[drop-target=true]:bg-accent data-[drop-target=true]:text-accent-foreground data-[drop-target=true]:ring-2 data-[drop-target=true]:ring-primary/40"
                        >
                          <span className="truncate">{crumb.name}</span>
                        </Button>
                      </BreadcrumbLink>
                    )}
                  </BreadcrumbItem>
                </React.Fragment>
              );
            })
          )}
        </BreadcrumbList>
      </Breadcrumb>
    </div>
  );
}
