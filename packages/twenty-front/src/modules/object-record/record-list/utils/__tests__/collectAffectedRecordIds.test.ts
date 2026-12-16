import { collectAffectedRecordIds } from '@/object-record/record-list/utils/collectAffectedRecordIds';
import {
  DatabaseEventAction,
  type ObjectRecordEventWithQueryIds,
} from '~/generated-metadata/graphql';

const subscription = {
  queryId: 'filtered-people',
  objectNameSingular: 'person',
  fields: new Set(['city', 'companyId']),
  targetJoinColumns: new Set(['companyId']),
  sourceJoinColumns: new Set<string>(),
};

const personUpdate = {
  recordId: 'person',
  objectNameSingular: 'person',
  action: DatabaseEventAction.UPDATED,
  properties: { updatedFields: ['city'], after: { companyId: 'first' } },
};

const collect = (events: ObjectRecordEventWithQueryIds[]) => {
  const idsByColumn = new Map<string, Set<string>>();

  collectAffectedRecordIds({
    events,
    idsByColumn,
    sourceQueryId: 'companies',
    sourceFields: new Set(['updatedAt']),
    subscriptions: [subscription],
  });

  return idsByColumn;
};

describe('collectAffectedRecordIds', () => {
  it('collects both sides of a move, a deletion and a source field change', () => {
    const queryIds = [subscription.queryId];

    expect(
      collect([
        {
          queryIds,
          objectRecordEvent: {
            ...personUpdate,
            properties: {
              updatedFields: ['companyId'],
              before: { companyId: 'first' },
              after: { companyId: 'second' },
            },
          },
        },
        {
          queryIds,
          objectRecordEvent: {
            ...personUpdate,
            action: DatabaseEventAction.DELETED,
            properties: { before: { companyId: 'third' } },
          },
        },
        {
          queryIds: ['companies'],
          objectRecordEvent: {
            objectNameSingular: 'company',
            recordId: 'fourth',
            action: DatabaseEventAction.UPDATED,
            properties: { updatedFields: ['updatedAt'] },
          },
        },
      ]),
    ).toEqual(
      new Map([['id', new Set(['first', 'second', 'third', 'fourth'])]]),
    );
  });

  it('ignores unrelated subscriptions and updates to unfiltered fields', () => {
    expect(
      collect([
        { queryIds: ['other'], objectRecordEvent: personUpdate },
        {
          queryIds: [subscription.queryId],
          objectRecordEvent: {
            ...personUpdate,
            properties: {
              updatedFields: ['name'],
              after: { companyId: 'first' },
            },
          },
        },
      ]).size,
    ).toBe(0);
  });
});
