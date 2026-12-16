import { type RecordGqlOperationFilter } from 'twenty-shared/types';

import { useListenToEventsForQuery } from '@/sse-db-event/hooks/useListenToEventsForQuery';

type RecordListRelationSubscriptionEffectProps = {
  queryId: string;
  objectNameSingular: string;
  filter: RecordGqlOperationFilter;
};

export const RecordListRelationSubscriptionEffect = ({
  queryId,
  objectNameSingular,
  filter,
}: RecordListRelationSubscriptionEffectProps) => {
  useListenToEventsForQuery({
    queryId,
    operationSignature: { objectNameSingular, variables: { filter } },
  });

  return null;
};
