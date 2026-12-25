import React from 'react';
import type { FileSharedUserFacet } from '@swhi/system-contracts';
import { SegmentedControl, SelectControl } from '@swhi/system-ui';
import type { FilesShareDirectionFilter, FilesSortOrder } from '../../app/useFilesWorkspace';
import type { Directory } from '../navigator/useFilesNavigation';

export interface FilesToolbarFiltersProps {
  section: Directory;
  shareDirectionFilter: FilesShareDirectionFilter;
  onShareDirectionFilterChange: (value: FilesShareDirectionFilter) => void;
  shareUserFilter: string;
  onShareUserFilterChange: (value: string) => void;
  sharedUsers: ReadonlyArray<FileSharedUserFacet>;
  sortBy: FilesSortOrder;
  defaultSortLabel?: string;
  sortOptions: { value: string; label: string }[];
  onSortByChange: (value: FilesSortOrder) => void;
}

export const FilesToolbarFilters: React.FC<FilesToolbarFiltersProps> = ({
  section,
  shareDirectionFilter,
  onShareDirectionFilterChange,
  shareUserFilter,
  onShareUserFilterChange,
  sharedUsers,
  sortBy,
  defaultSortLabel,
  sortOptions,
  onSortByChange,
}) => {
  if (section.kind === 'local') return null;

  return (
    <>
      {section.kind === 'smart' && section.view === 'shared' && (
        <>
          <SegmentedControl<FilesShareDirectionFilter>
            ariaLabel="按共享归属筛选"
            value={shareDirectionFilter}
            onValueChange={onShareDirectionFilterChange}
            options={[
              { value: 'all', label: '全部' },
              { value: 'received', label: '他人共享' },
              { value: 'sent', label: '我共享的' },
            ]}
          />
          {sharedUsers.length > 0 && (
            <SelectControl
              label="按人员筛选"
              width="compact"
              value={shareUserFilter}
              onChange={onShareUserFilterChange}
              options={[
                { value: '', label: '全部人员' },
                ...sharedUsers.map((u) => ({
                  value: u.id,
                  label: `${u.displayName} (${u.count})`,
                })),
              ]}
            />
          )}
        </>
      )}
      <SelectControl
        label="排序方式"
        width="compact"
        value={sortBy === 'view-default' && !defaultSortLabel ? 'updated' : sortBy}
        onChange={(val) => onSortByChange(val as FilesSortOrder)}
        options={sortOptions}
      />
    </>
  );
};
