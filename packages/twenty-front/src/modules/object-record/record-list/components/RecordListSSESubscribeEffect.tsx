import { useRefetchFindManyRecords } from '@/object-record/hooks/useRefetchFindManyRecords';
import { useFindManyRecordIndexTableParamsWithoutViewPresetFilter } from '@/object-record/record-index/hooks/useFindManyRecordIndexTableParamsWithoutViewPresetFilter';
import { useRecordIndexContextOrThrow } from '@/object-record/record-index/contexts/RecordIndexContext';
import { useListenToEventsForQuery } from '@/sse-db-event/hooks/useListenToEventsForQuery';

type RecordListSSESubscribeEffectProps = { queryId: string };

export const RecordListSSESubscribeEffect = ({
  queryId,
}: RecordListSSESubscribeEffectProps) => {
  const { objectNameSingular, objectMetadataItem } =
    useRecordIndexContextOrThrow();

  const { filter, orderBy } =
    useFindManyRecordIndexTableParamsWithoutViewPresetFilter({
      objectNameSingular,
    });

  const { refetchFindManyRecords } = useRefetchFindManyRecords({
    objectMetadataNamePlural: objectMetadataItem.namePlural,
  });

  useListenToEventsForQuery({
    queryId,
    operationSignature: {
      objectNameSingular: objectMetadataItem.nameSingular,
      variables: {
        filter,
        orderBy,
      },
    },
    onSseReconnected: refetchFindManyRecords,
  });

  return null;
};
