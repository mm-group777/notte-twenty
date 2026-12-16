import { isNonEmptyString } from '@sniptt/guards';
import { isDefined, isPlainObject } from 'twenty-shared/utils';

import { type getRecordFilterRelationDependencies } from '@/object-record/record-filter/utils/getRecordFilterRelationDependencies';
import {
  DatabaseEventAction,
  type ObjectRecordEventWithQueryIds,
} from '~/generated-metadata/graphql';

type RelationSubscription = ReturnType<
  typeof getRecordFilterRelationDependencies
>['subscriptions'][number];

export const collectAffectedRecordIds = ({
  objectRecordEvents,
  sourceQueryId,
  sourceFields,
  relationSubscriptions,
  affectedIdsByColumn,
}: {
  objectRecordEvents: ObjectRecordEventWithQueryIds[];
  sourceQueryId: string;
  sourceFields: ReadonlySet<string>;
  relationSubscriptions: (Pick<
    RelationSubscription,
    'fields' | 'sourceJoinColumns' | 'targetJoinColumns'
  > & { queryId: string })[];
  affectedIdsByColumn: Map<string, Set<string>>;
}) => {
  const addAffectedId = ({ column, id }: { column: string; id: unknown }) => {
    if (!isNonEmptyString(id)) {
      return;
    }

    const affectedIds = affectedIdsByColumn.get(column) ?? new Set<string>();

    affectedIds.add(id);
    affectedIdsByColumn.set(column, affectedIds);
  };

  for (const { queryIds, objectRecordEvent } of objectRecordEvents) {
    const { action, properties, recordId } = objectRecordEvent;
    const isAnyOfFieldsUpdated = (fields: ReadonlySet<string>) =>
      properties.updatedFields?.some((updatedField) =>
        fields.has(updatedField),
      );

    if (
      action === DatabaseEventAction.UPDATED &&
      queryIds.includes(sourceQueryId) &&
      isAnyOfFieldsUpdated(sourceFields)
    ) {
      addAffectedId({ column: 'id', id: recordId });
    }

    const matchingSubscription = relationSubscriptions.find(
      (relationSubscription) => queryIds.includes(relationSubscription.queryId),
    );

    if (
      !isDefined(matchingSubscription) ||
      (action === DatabaseEventAction.UPDATED &&
        !isAnyOfFieldsUpdated(matchingSubscription.fields))
    ) {
      continue;
    }

    for (const sourceJoinColumn of matchingSubscription.sourceJoinColumns) {
      addAffectedId({ column: sourceJoinColumn, id: recordId });
    }

    for (const relatedRecordSnapshot of [properties.before, properties.after]) {
      if (!isPlainObject(relatedRecordSnapshot)) {
        continue;
      }

      for (const targetJoinColumn of matchingSubscription.targetJoinColumns) {
        addAffectedId({
          column: 'id',
          id: relatedRecordSnapshot[targetJoinColumn],
        });
      }
    }
  }
};
