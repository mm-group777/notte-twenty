import { useFindManyRecords } from '@/object-record/hooks/useFindManyRecords';
import { useRelevantRecordsGqlFields } from '@/object-record/record-field/hooks/useRelevantRecordsGqlFields';
import { useRecordIndexContextOrThrow } from '@/object-record/record-index/contexts/RecordIndexContext';
import { useFindManyRecordIndexTableParams } from '@/object-record/record-index/hooks/useFindManyRecordIndexTableParams';
import { recordIndexListPinnedFieldMetadataIdComponentState } from '@/object-record/record-index/states/recordIndexListPinnedFieldMetadataIdComponentState';
import { recordIndexGroupFieldMetadataItemComponentState } from '@/object-record/record-index/states/recordIndexGroupFieldMetadataComponentState';
import { currentRecordSortsComponentState } from '@/object-record/record-sort/states/currentRecordSortsComponentState';
import { useAtomComponentStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomComponentStateValue';

type UseRecordIndexTableQueryArgs = {
  objectNameSingular: string;
  additionalFieldMetadataIds?: string[];
  isRecordList?: boolean;
};

export const useRecordIndexTableQuery = ({
  objectNameSingular,
  additionalFieldMetadataIds = [],
  isRecordList = false,
}: UseRecordIndexTableQueryArgs) => {
  const params = useFindManyRecordIndexTableParams(objectNameSingular);

  const { recordIndexId, objectMetadataItem } = useRecordIndexContextOrThrow();
  const currentRecordSorts = useAtomComponentStateValue(
    currentRecordSortsComponentState,
  );

  const recordIndexGroupFieldMetadataItem = useAtomComponentStateValue(
    recordIndexGroupFieldMetadataItemComponentState,
  );

  const recordIndexListPinnedFieldMetadataId = useAtomComponentStateValue(
    recordIndexListPinnedFieldMetadataIdComponentState,
  );

  const recordGqlFields = useRelevantRecordsGqlFields({
    objectMetadataItem,
    additionalFieldMetadataIds: [
      recordIndexGroupFieldMetadataItem?.id,
      recordIndexListPinnedFieldMetadataId,
      ...(isRecordList
        ? currentRecordSorts.map((sort) => sort.fieldMetadataId)
        : []),
      ...additionalFieldMetadataIds,
    ],
  });

  const {
    records,
    hasNextPage,
    queryIdentifier,
    loading,
    error,
    fetchMoreRecords,
    refetch,
  } = useFindManyRecords({
    ...params,
    recordGqlFields,
    queryContext: isRecordList
      ? { recordIndexQuery: { id: recordIndexId, type: 'rows' } }
      : undefined,
    shouldIncludeTotalCount: false,
  });

  return {
    records,
    loading,
    error,
    hasNextPage,
    queryIdentifier,
    fetchMoreRecords,
    refetch,
  };
};
