import { isNonEmptyString } from '@sniptt/guards';
import { isDefined, isPlainObject } from 'twenty-shared/utils';

import { type getRecordFilterRelationDependencies } from '@/object-record/record-filter/utils/getRecordFilterRelationDependencies';
import {
  DatabaseEventAction,
  type ObjectRecordEventWithQueryIds,
} from '~/generated-metadata/graphql';

type Subscription = ReturnType<
  typeof getRecordFilterRelationDependencies
>['subscriptions'][number];

export const collectAffectedRecordIds = ({
  events,
  sourceQueryId,
  sourceFields,
  subscriptions,
  idsByColumn,
}: {
  events: ObjectRecordEventWithQueryIds[];
  sourceQueryId: string;
  sourceFields: ReadonlySet<string>;
  subscriptions: (Pick<
    Subscription,
    'fields' | 'sourceJoinColumns' | 'targetJoinColumns'
  > & { queryId: string })[];
  idsByColumn: Map<string, Set<string>>;
}) => {
  const addId = ({ column, id }: { column: string; id: unknown }) => {
    if (!isNonEmptyString(id)) {
      return;
    }

    const ids = idsByColumn.get(column) ?? new Set<string>();

    ids.add(id);
    idsByColumn.set(column, ids);
  };

  for (const { queryIds, objectRecordEvent } of events) {
    const { action, properties, recordId } = objectRecordEvent;
    const touchesField = (fields: ReadonlySet<string>) =>
      properties.updatedFields?.some((field) => fields.has(field));

    if (
      action === DatabaseEventAction.UPDATED &&
      queryIds.includes(sourceQueryId) &&
      touchesField(sourceFields)
    ) {
      addId({ column: 'id', id: recordId });
    }

    const subscription = subscriptions.find((item) =>
      queryIds.includes(item.queryId),
    );

    if (
      !isDefined(subscription) ||
      (action === DatabaseEventAction.UPDATED &&
        !touchesField(subscription.fields))
    ) {
      continue;
    }

    for (const column of subscription.sourceJoinColumns) {
      addId({ column, id: recordId });
    }

    for (const record of [properties.before, properties.after]) {
      if (!isPlainObject(record)) {
        continue;
      }

      for (const column of subscription.targetJoinColumns) {
        addId({ column: 'id', id: record[column] });
      }
    }
  }
};
