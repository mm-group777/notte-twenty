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

const UPDATE_DEBOUNCE_MS = 300;
const UPDATE_MAX_WAIT_MS = 3000;

type RecordListFilterRelationEffectsProps = {
  sourceQueryId: string;
};

export const RecordListFilterRelationEffects = ({
  sourceQueryId,
}: RecordListFilterRelationEffectsProps) => {
  const client = useApolloCoreClient();
  const { objectMetadataItem, recordIndexId } = useRecordIndexContextOrThrow();
  const { filter } = useFindManyRecordIndexTableParams(
    objectMetadataItem.nameSingular,
  );
  const { objectMetadataItems } = useObjectMetadataItems();
  const objectMetadataItemsByIdMap = useAtomStateValue(
    objectMetadataItemsByIdMapSelector,
  );
  const dependencies = getRecordFilterRelationDependencies({
    filter,
    objectMetadataItem,
    objectMetadataItemsByIdMap,
  });

  const subscriptions = dependencies.subscriptions.map((subscription) => ({
    ...subscription,
    queryId: `${sourceQueryId}-${subscription.objectNameSingular}-${JSON.stringify(subscription.filter)}`,
  }));

  const { refetchAggregateQueriesForObjectMetadataItem } =
    useRefetchAggregateQueriesForObjectMetadataItem();
  const [pendingIds] = useState(() => new Map<string, Set<string>>());
  const [{ enqueue }] = useState(createSerialTaskQueuesByKey);

  const updateList = useDebouncedCallback(
    () => {
      const idsByColumn = new Map(pendingIds);
      pendingIds.clear();

      void enqueue({
        key: recordIndexId,
        task: async () => {
          const updates: Promise<unknown>[] = [
            refetchAggregateQueriesForObjectMetadataItem({
              objectMetadataItem,
            }),
          ];

          for (const observableQuery of client.getObservableQueries()) {
            const { recordIndexQuery } = observableQuery.options.context ?? {};

            if (recordIndexQuery?.id !== recordIndexId) {
              continue;
            }

            if (recordIndexQuery.type === 'selection-count') {
              updates.push(observableQuery.refetch());
              continue;
            }

            updates.push(
              updateAffectedRecordListRows({
                client,
                observableQuery,
                objectMetadataItem,
                objectMetadataItems,
                idsByColumn,
              }),
            );
          }

          const results = await Promise.allSettled(updates);

          for (const result of results) {
            if (result.status === 'rejected') {
              captureException(result.reason);
            }
          }
        },
      });
    },
    UPDATE_DEBOUNCE_MS,
    { maxWait: UPDATE_MAX_WAIT_MS },
  );

  useListenToBrowserEvent<ObjectRecordEventWithQueryIds[]>({
    eventName: SSE_OBJECT_RECORD_EVENTS_NAME,
    onBrowserEvent: (events) => {
      if (!isNonEmptyArray(events) || !isNonEmptyArray(subscriptions)) {
        return;
      }

      collectAffectedRecordIds({
        events,
        sourceQueryId,
        sourceFields: dependencies.sourceFields,
        subscriptions,
        idsByColumn: pendingIds,
      });

      if (pendingIds.size > 0) {
        updateList();
      }
    },
  });

  return subscriptions.map(({ queryId, objectNameSingular, filter }) => (
    <RecordListRelationSubscriptionEffect
      key={queryId}
      queryId={queryId}
      objectNameSingular={objectNameSingular}
      filter={filter}
    />
  ));
};
