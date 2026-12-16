import { collectAffectedRecordIds } from '@/object-record/record-list/utils/collectAffectedRecordIds';
import { DatabaseEventAction } from '~/generated-metadata/graphql';

describe('collectAffectedRecordIds', () => {
  it('collects the ids each relevant event touches, and nothing else', () => {
    const queryIds = ['filtered-people'];
    const personUpdate = {
      recordId: 'person',
      objectNameSingular: 'person',
      action: DatabaseEventAction.UPDATED,
    };
    const affectedIdsByColumn = new Map<string, Set<string>>();

    collectAffectedRecordIds({
      affectedIdsByColumn,
      sourceQueryId: 'companies',
      sourceFields: new Set(['updatedAt']),
      relationSubscriptions: [
        {
          queryId: 'filtered-people',
          fields: new Set(['city', 'companyId']),
          targetJoinColumns: new Set(['companyId']),
          sourceJoinColumns: new Set(['personId']),
        },
      ],
      objectRecordEvents: [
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
        {
          queryIds: ['other'],
          objectRecordEvent: {
            ...personUpdate,
            properties: {
              updatedFields: ['city'],
              after: { companyId: 'ignored' },
            },
          },
        },
        {
          queryIds,
          objectRecordEvent: {
            ...personUpdate,
            properties: {
              updatedFields: ['name'],
              after: { companyId: 'ignored' },
            },
          },
        },
      ],
    });

    expect(affectedIdsByColumn).toEqual(
      new Map([
        ['id', new Set(['first', 'second', 'third', 'fourth'])],
        ['personId', new Set(['person'])],
      ]),
    );
  });
});
