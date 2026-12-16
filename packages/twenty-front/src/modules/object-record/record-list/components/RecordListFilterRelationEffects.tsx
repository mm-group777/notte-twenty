import { useState } from 'react';
import { captureException } from '@sentry/react';
import { isNonEmptyArray } from 'twenty-shared/utils';
import { useDebouncedCallback } from 'use-debounce';

import { useListenToBrowserEvent } from '@/browser-event/hooks/useListenToBrowserEvent';
import { useApolloCoreClient } from '@/object-metadata/hooks/useApolloCoreClient';
import { useObjectMetadataItems } from '@/object-metadata/hooks/useObjectMetadataItems';
import { objectMetadataItemsByIdMapSelector } from '@/object-metadata/states/objectMetadataItemsByIdMapSelector';
import { useRefetchAggregateQueriesForObjectMetadataItem } from '@/object-record/hooks/useRefetchAggregateQueriesForObjectMetadataItem';
import { getRecordFilterRelationDependencies } from '@/object-record/record-filter/utils/getRecordFilterRelationDependencies';
import { useRecordIndexContextOrThrow } from '@/object-record/record-index/contexts/RecordIndexContext';
import { useFindManyRecordIndexTableParams } from '@/object-record/record-index/hooks/useFindManyRecordIndexTableParams';
import { RecordListRelationSubscriptionEffect } from '@/object-record/record-list/components/RecordListRelationSubscriptionEffect';
import { collectAffectedRecordIds } from '@/object-record/record-list/utils/collectAffectedRecordIds';
import { updateAffectedRecordListRows } from '@/object-record/record-list/utils/updateAffectedRecordListRows';
import { SSE_OBJECT_RECORD_EVENTS_NAME } from '@/sse-db-event/constants/SseObjectRecordEventsName';
import { createSerialTaskQueuesByKey } from '@/sse-db-event/utils/createSerialTaskQueuesByKey';
import { useAtomStateValue } from '@/ui/utilities/state/jotai/hooks/useAtomStateValue';
import { type ObjectRecordEventWithQueryIds } from '~/generated-metadata/graphql';

const AFFECTED_ROWS_UPDATE_DEBOUNCE_MS = 300;
const AFFECTED_ROWS_UPDATE_MAX_WAIT_MS = 3000;

type RecordListFilterRelationEffectsProps = {
  sourceQueryId: string;
};

export const RecordListFilterRelationEffects = ({
  sourceQueryId,
}: RecordListFilterRelationEffectsProps) => {
  const apolloCoreClient = useApolloCoreClient();
  const { objectMetadataItem, recordIndexId } = useRecordIndexContextOrThrow();
  const { filter: recordIndexFilter } = useFindManyRecordIndexTableParams(
    objectMetadataItem.nameSingular,
  );
  const { objectMetadataItems } = useObjectMetadataItems();
  const objectMetadataItemsByIdMap = useAtomStateValue(
    objectMetadataItemsByIdMapSelector,
  );
  const filterRelationDependencies = getRecordFilterRelationDependencies({
    filter: recordIndexFilter,
    objectMetadataItem,
    objectMetadataItemsByIdMap,
  });

  const relationSubscriptions = filterRelationDependencies.subscriptions.map(
    (relationSubscription) => ({
      ...relationSubscription,
      queryId: `${sourceQueryId}-${relationSubscription.objectNameSingular}-${JSON.stringify(relationSubscription.filter)}`,
    }),
  );

  const { refetchAggregateQueriesForObjectMetadataItem } =
    useRefetchAggregateQueriesForObjectMetadataItem();
  const [pendingAffectedIdsByColumn] = useState(
    () => new Map<string, Set<string>>(),
  );
  const [{ enqueue }] = useState(createSerialTaskQueuesByKey);

  const scheduleAffectedRowsUpdate = useDebouncedCallback(
    () => {
      const affectedIdsByColumn = new Map(pendingAffectedIdsByColumn);
      pendingAffectedIdsByColumn.clear();

      void enqueue({
        key: recordIndexId,
        task: async () => {
          const recordIndexQueries = [
            ...apolloCoreClient.getObservableQueries(),
          ].filter(
            (observableQuery) =>
              observableQuery.options.context?.recordIndexQuery?.id ===
              recordIndexId,
          );

          const updateResults = await Promise.allSettled([
            refetchAggregateQueriesForObjectMetadataItem({
              objectMetadataItem,
            }),
            ...recordIndexQueries.map((observableQuery) => {
              if (
                observableQuery.options.context?.recordIndexQuery.type ===
                'selection-count'
              ) {
                return observableQuery.refetch();
              }

              return updateAffectedRecordListRows({
                client: apolloCoreClient,
                observableQuery,
                objectMetadataItem,
                objectMetadataItems,
                affectedIdsByColumn,
              });
            }),
          ]);

          for (const updateResult of updateResults) {
            if (updateResult.status === 'rejected') {
              captureException(updateResult.reason);
            }
          }
        },
      });
    },
    AFFECTED_ROWS_UPDATE_DEBOUNCE_MS,
    { maxWait: AFFECTED_ROWS_UPDATE_MAX_WAIT_MS },
  );

  useListenToBrowserEvent<ObjectRecordEventWithQueryIds[]>({
    eventName: SSE_OBJECT_RECORD_EVENTS_NAME,
    onBrowserEvent: (objectRecordEvents) => {
      if (
        !isNonEmptyArray(objectRecordEvents) ||
        !isNonEmptyArray(relationSubscriptions)
      ) {
        return;
      }

      collectAffectedRecordIds({
        objectRecordEvents,
        sourceQueryId,
        sourceFields: filterRelationDependencies.sourceFields,
        relationSubscriptions,
        affectedIdsByColumn: pendingAffectedIdsByColumn,
      });

      if (pendingAffectedIdsByColumn.size > 0) {
        scheduleAffectedRowsUpdate();
      }
    },
  });

  return relationSubscriptions.map(
    ({ queryId, objectNameSingular, filter }) => (
      <RecordListRelationSubscriptionEffect
        key={queryId}
        queryId={queryId}
        objectNameSingular={objectNameSingular}
        filter={filter}
      />
    ),
  );
};
