import React, { useState } from 'react';
import { IndustryListItemDto } from '@vernoxy-pulse/api-client';
import {
  useIndustriesQuery,
  useCreateIndustryMutation,
  useUpdateIndustryMutation,
  useDeleteIndustryMutation,
} from '@/features/organization/hooks/use-master-data';
import { MasterDataPage } from '@/features/organization/components/MasterDataPage';
import { MasterDataDialog } from '@/features/organization/components/MasterDataDialog';
import { Factory } from 'lucide-react';
import { getIndustryColumns, getIndustryDialogFields } from '../industries-columns';
import { useCursorPaging } from '../useCursorPaging';

export const SettingsIndustriesSection: React.FC = () => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<boolean | undefined>(undefined);
  const paging = useCursorPaging<number>();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<IndustryListItemDto | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);

  // Every industry in one list. Ones that were sub-industries earlier are kept as ordinary rows, so none goes missing.
  const { data, isLoading, error } = useIndustriesQuery({
    q: search || undefined,
    is_active: statusFilter,
    limit: paging.limit,
    cursor: paging.cursor,
  });

  const createMutation = useCreateIndustryMutation();
  const updateMutation = useUpdateIndustryMutation();
  const deleteMutation = useDeleteIndustryMutation();

  const handleOpenAdd = () => {
    setEditingItem(null);
    setDialogError(null);
    setIsDialogOpen(true);
  };

  const handleOpenEdit = (item: IndustryListItemDto) => {
    setEditingItem(item);
    setDialogError(null);
    setIsDialogOpen(true);
  };

  const handleDelete = async (item: IndustryListItemDto) => {
    if (item.is_default) {
      alert('The default industry cannot be deleted.');
      return;
    }
    try {
      await deleteMutation.mutateAsync(item.industry_id);
    } catch (err: unknown) {
      const e = err as { detail?: string; message?: string };
      alert(e.detail || e.message || 'Cannot delete industry: it is in use');
    }
  };

  const handleFormSubmit = async (values: Record<string, unknown>) => {
    setDialogError(null);
    try {
      if (editingItem) {
        await updateMutation.mutateAsync({
          id: editingItem.industry_id,
          data: {
            name: (values.name as string).trim(),
            is_active: Boolean(values.is_active),
          },
        });
      } else {
        await createMutation.mutateAsync({
          name: (values.name as string).trim(),
        });
      }
      setIsDialogOpen(false);
    } catch (err: unknown) {
      const e = err as { detail?: string; message?: string };
      setDialogError(e.detail || e.message || 'Operation failed');
    }
  };

  const dialogFields = getIndustryDialogFields(Boolean(editingItem));
  const columns = getIndustryColumns();

  return (
    <>
      <MasterDataPage<IndustryListItemDto>
        title="Industries"
        description="The sectors your customers work in. A Nature of Business can be linked to one of them."
        addLabel="Add Industry"
        searchValue={search}
        onSearchChange={(v) => {
          setSearch(v);
          paging.reset();
        }}
        statusFilter={statusFilter}
        onStatusFilterChange={(v) => {
          setStatusFilter(v);
          paging.reset();
        }}
        columns={columns}
        items={data?.items || []}
        getItemKey={(item) => item.industry_id}
        isLoading={isLoading}
        error={error ? (error as { message?: string }).message || 'Failed to load industries' : null}
        emptyIcon={<Factory className="w-8 h-8" />}
        nextCursor={data?.next_cursor}
        onNextPage={() => paging.next(data?.next_cursor)}
        onPrevPage={paging.prev}
        page={paging.page}
        pageSize={paging.limit}
        onPageSizeChange={paging.setLimit}
        onAdd={handleOpenAdd}
        onEdit={handleOpenEdit}
        onDelete={handleDelete}
        canDelete={(item) => !item.is_default}
      />

      <MasterDataDialog
        isOpen={isDialogOpen}
        title={editingItem ? 'Edit Industry' : 'Add Industry'}
        icon={<Factory className="w-5 h-5" />}
        fields={dialogFields}
        initialValues={
          editingItem
            ? { name: editingItem.name, is_active: editingItem.is_active }
            : { name: '' }
        }
        isEdit={Boolean(editingItem)}
        isPending={createMutation.isPending || updateMutation.isPending}
        errorMessage={dialogError}
        onClose={() => setIsDialogOpen(false)}
        onSubmit={handleFormSubmit}
      />
    </>
  );
};
