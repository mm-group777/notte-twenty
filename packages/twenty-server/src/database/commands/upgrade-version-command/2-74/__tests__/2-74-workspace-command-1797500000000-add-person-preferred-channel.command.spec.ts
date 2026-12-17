import { FieldMetadataType } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { AddPersonPreferredChannelCommand } from 'src/database/commands/upgrade-version-command/2-74/2-74-workspace-command-1797500000000-add-person-preferred-channel.command';
import { ApplicationService } from 'src/engine/core-modules/application/application.service';
import { getRegisteredWorkspaceCommandMetadata } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { computeTwentyStandardApplicationAllFlatEntityMaps } from 'src/engine/workspace-manager/twenty-standard-application/utils/twenty-standard-application-all-flat-entity-maps.constant';
import { WorkspaceMigrationValidateBuildAndRunService } from 'src/engine/workspace-manager/workspace-migration/services/workspace-migration-validate-build-and-run-service';
import { STANDARD_OBJECTS } from 'twenty-shared/metadata';

const WORKSPACE_ID = '20202020-3333-4333-8333-333333333333';
const TWENTY_STANDARD_APPLICATION_ID = '20202020-4444-4444-8444-444444444444';
const NOW = '2024-01-01T00:00:00.000Z';

const PERSON = STANDARD_OBJECTS.person;
const PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER =
  PERSON.fields.preferredChannel.universalIdentifier;
const ALL_PEOPLE_VIEW_FIELD_UNIVERSAL_IDENTIFIER =
  PERSON.views.allPeople.viewFields.preferredChannel.universalIdentifier;
const RECORD_PAGE_VIEW_FIELD_UNIVERSAL_IDENTIFIER =
  PERSON.views.personRecordPageFields.viewFields.preferredChannel
    .universalIdentifier;

const { allFlatEntityMaps: standardAllFlatEntityMaps } =
  computeTwentyStandardApplicationAllFlatEntityMaps({
    now: NOW,
    workspaceId: WORKSPACE_ID,
    twentyStandardApplicationId: TWENTY_STANDARD_APPLICATION_ID,
  });

type WorkspaceState = {
  flatObjectMetadataMaps: typeof standardAllFlatEntityMaps.flatObjectMetadataMaps;
  flatFieldMetadataMaps: typeof standardAllFlatEntityMaps.flatFieldMetadataMaps;
  flatFieldMetadataOptionMaps: typeof standardAllFlatEntityMaps.flatFieldMetadataOptionMaps;
  flatViewMaps: typeof standardAllFlatEntityMaps.flatViewMaps;
  flatViewFieldMaps: typeof standardAllFlatEntityMaps.flatViewFieldMaps;
  peopleRecords: { id: string; name: string; preferredChannel?: unknown }[];
  customField: { universalIdentifier: string; name: string };
};

const cloneByUniversalIdentifier = <
  TMaps extends { byUniversalIdentifier: Record<string, unknown> },
>(
  maps: TMaps,
): TMaps => ({
  ...maps,
  byUniversalIdentifier: { ...maps.byUniversalIdentifier },
});

const buildWorkspaceWithExistingPeople = (): WorkspaceState => {
  const flatFieldMetadataMaps = cloneByUniversalIdentifier(
    standardAllFlatEntityMaps.flatFieldMetadataMaps,
  );
  delete flatFieldMetadataMaps.byUniversalIdentifier[
    PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER
  ];

  const flatFieldMetadataOptionMaps = {
    ...standardAllFlatEntityMaps.flatFieldMetadataOptionMaps,
    byUniversalIdentifier: Object.fromEntries(
      Object.entries(
        standardAllFlatEntityMaps.flatFieldMetadataOptionMaps
          .byUniversalIdentifier,
      ).filter(
        ([, option]) =>
          !isDefined(option) ||
          option.fieldMetadataUniversalIdentifier !==
            PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER,
      ),
    ),
  };

  const flatViewFieldMaps = cloneByUniversalIdentifier(
    standardAllFlatEntityMaps.flatViewFieldMaps,
  );
  delete flatViewFieldMaps.byUniversalIdentifier[
    ALL_PEOPLE_VIEW_FIELD_UNIVERSAL_IDENTIFIER
  ];
  delete flatViewFieldMaps.byUniversalIdentifier[
    RECORD_PAGE_VIEW_FIELD_UNIVERSAL_IDENTIFIER
  ];

  const customField = {
    universalIdentifier: 'custom-field-universal-identifier',
    name: 'favoriteColor',
  };

  return {
    flatObjectMetadataMaps: cloneByUniversalIdentifier(
      standardAllFlatEntityMaps.flatObjectMetadataMaps,
    ),
    flatFieldMetadataMaps: {
      ...flatFieldMetadataMaps,
      byUniversalIdentifier: {
        ...flatFieldMetadataMaps.byUniversalIdentifier,
        [customField.universalIdentifier]: customField,
      },
    },
    flatFieldMetadataOptionMaps,
    flatViewMaps: cloneByUniversalIdentifier(
      standardAllFlatEntityMaps.flatViewMaps,
    ),
    flatViewFieldMaps,
    peopleRecords: [
      { id: 'person-1', name: 'Ada Lovelace' },
      { id: 'person-2', name: 'Grace Hopper' },
    ],
    customField,
  };
};

const buildCommand = (state: WorkspaceState) => {
  const validateBuildAndRunLegacyWorkspaceMigration = jest.fn(
    async (migration) => {
      const operations = migration.allFlatEntityOperationByMetadataName;

      for (const flatFieldMetadata of operations.fieldMetadata
        ?.flatEntityToCreate ?? []) {
        state.flatFieldMetadataMaps.byUniversalIdentifier[
          flatFieldMetadata.universalIdentifier
        ] = flatFieldMetadata;
      }

      for (const flatFieldMetadataOption of operations.fieldMetadataOption
        ?.flatEntityToCreate ?? []) {
        state.flatFieldMetadataOptionMaps.byUniversalIdentifier[
          flatFieldMetadataOption.universalIdentifier
        ] = flatFieldMetadataOption;
      }

      for (const flatViewField of operations.viewField?.flatEntityToCreate ??
        []) {
        state.flatViewFieldMaps.byUniversalIdentifier[
          flatViewField.universalIdentifier
        ] = flatViewField;
      }

      return { status: 'success' };
    },
  );

  const workspaceCacheService = {
    getOrRecompute: jest.fn(async () => ({
      flatObjectMetadataMaps: state.flatObjectMetadataMaps,
      flatFieldMetadataMaps: state.flatFieldMetadataMaps,
      flatFieldMetadataOptionMaps: state.flatFieldMetadataOptionMaps,
      flatViewMaps: state.flatViewMaps,
      flatViewFieldMaps: state.flatViewFieldMaps,
    })),
  } as unknown as WorkspaceCacheService;

  const applicationService = {
    findWorkspaceTwentyStandardAndCustomApplicationOrThrow: jest.fn(
      async () => ({
        twentyStandardFlatApplication: {
          id: TWENTY_STANDARD_APPLICATION_ID,
          universalIdentifier:
            'twenty-standard-application-universal-identifier',
        },
      }),
    ),
  } as unknown as ApplicationService;

  const command = new AddPersonPreferredChannelCommand(
    {} as WorkspaceIteratorService,
    applicationService,
    workspaceCacheService,
    {
      validateBuildAndRunLegacyWorkspaceMigration,
    } as unknown as WorkspaceMigrationValidateBuildAndRunService,
  );

  return { command, validateBuildAndRunLegacyWorkspaceMigration };
};

const runOnWorkspace = ({
  command,
  dryRun = false,
}: {
  command: AddPersonPreferredChannelCommand;
  dryRun?: boolean;
}) =>
  command.runOnWorkspace({
    workspaceId: WORKSPACE_ID,
    options: { dryRun },
    index: 0,
    total: 1,
  });

const getPreferredChannelOptionsFromState = (state: WorkspaceState) =>
  Object.values(state.flatFieldMetadataOptionMaps.byUniversalIdentifier)
    .filter(isDefined)
    .filter(
      (option) =>
        option.fieldMetadataUniversalIdentifier ===
        PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER,
    );

describe('AddPersonPreferredChannelCommand', () => {
  it('is registered for the 2.74 upgrade at 1797500000000', () => {
    expect(
      getRegisteredWorkspaceCommandMetadata(AddPersonPreferredChannelCommand),
    ).toEqual({ version: '2.74.0', timestamp: 1797500000000 });
  });

  it('creates only the nullable preferredChannel field, its options and missing standard view fields without touching existing metadata or people', async () => {
    const state = buildWorkspaceWithExistingPeople();
    const existingStateSnapshot = {
      customField: state.customField,
      peopleRecords: structuredClone(state.peopleRecords),
      otherFields: Object.fromEntries(
        Object.entries(
          state.flatFieldMetadataMaps.byUniversalIdentifier,
        ).filter(
          ([universalIdentifier]) =>
            universalIdentifier !==
            PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER,
        ),
      ),
      views: structuredClone(state.flatViewMaps),
      otherViewFields: Object.fromEntries(
        Object.entries(
          state.flatViewFieldMaps.byUniversalIdentifier,
        ).filter(
          ([universalIdentifier]) =>
            universalIdentifier !==
              ALL_PEOPLE_VIEW_FIELD_UNIVERSAL_IDENTIFIER &&
            universalIdentifier !==
              RECORD_PAGE_VIEW_FIELD_UNIVERSAL_IDENTIFIER,
        ),
      ),
    };

    const { command, validateBuildAndRunLegacyWorkspaceMigration } =
      buildCommand(state);

    await runOnWorkspace({ command });

    expect(validateBuildAndRunLegacyWorkspaceMigration).toHaveBeenCalledTimes(
      1,
    );
    const migration =
      validateBuildAndRunLegacyWorkspaceMigration.mock.calls[0][0];
    const operations = migration.allFlatEntityOperationByMetadataName;

    expect(Object.keys(operations).sort()).toEqual([
      'fieldMetadata',
      'fieldMetadataOption',
      'viewField',
    ]);

    expect(operations.fieldMetadata.flatEntityToCreate).toHaveLength(1);
    expect(operations.fieldMetadata.flatEntityToCreate[0]).toMatchObject({
      universalIdentifier: PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER,
      name: 'preferredChannel',
      type: FieldMetadataType.SELECT,
      isNullable: true,
      options: expect.arrayContaining([
        expect.objectContaining({ value: 'EMAIL' }),
        expect.objectContaining({ value: 'PHONE' }),
        expect.objectContaining({ value: 'WHATSAPP' }),
        expect.objectContaining({ value: 'LINKEDIN' }),
      ]),
    });
    expect(operations.fieldMetadata.flatEntityToUpdate).toEqual([]);
    expect(operations.fieldMetadata.flatEntityToDelete).toEqual([]);

    expect(
      operations.fieldMetadataOption.flatEntityToCreate
        .map(({ value }) => value)
        .sort(),
    ).toEqual(['EMAIL', 'LINKEDIN', 'PHONE', 'WHATSAPP']);
    expect(operations.fieldMetadataOption.flatEntityToUpdate).toEqual([]);
    expect(operations.fieldMetadataOption.flatEntityToDelete).toEqual([]);

    expect(
      operations.viewField.flatEntityToCreate
        .map(({ universalIdentifier }) => universalIdentifier)
        .sort(),
    ).toEqual(
      [
        ALL_PEOPLE_VIEW_FIELD_UNIVERSAL_IDENTIFIER,
        RECORD_PAGE_VIEW_FIELD_UNIVERSAL_IDENTIFIER,
      ].sort(),
    );
    expect(operations.viewField.flatEntityToUpdate).toEqual([]);
    expect(operations.viewField.flatEntityToDelete).toEqual([]);

    expect(state.peopleRecords).toEqual(existingStateSnapshot.peopleRecords);
    expect(state.customField).toEqual(existingStateSnapshot.customField);
    expect(
      Object.fromEntries(
        Object.entries(
          state.flatFieldMetadataMaps.byUniversalIdentifier,
        ).filter(
          ([universalIdentifier]) =>
            universalIdentifier !==
            PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER,
        ),
      ),
    ).toEqual(existingStateSnapshot.otherFields);
    expect(state.flatViewMaps).toEqual(existingStateSnapshot.views);
    expect(
      Object.fromEntries(
        Object.entries(
          state.flatViewFieldMaps.byUniversalIdentifier,
        ).filter(
          ([universalIdentifier]) =>
            universalIdentifier !==
              ALL_PEOPLE_VIEW_FIELD_UNIVERSAL_IDENTIFIER &&
            universalIdentifier !==
              RECORD_PAGE_VIEW_FIELD_UNIVERSAL_IDENTIFIER,
        ),
      ),
    ).toEqual(existingStateSnapshot.otherViewFields);

    expect(
      state.flatFieldMetadataMaps.byUniversalIdentifier[
        PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER
      ],
    ).toMatchObject({
      name: 'preferredChannel',
      type: FieldMetadataType.SELECT,
      isNullable: true,
    });
    expect(getPreferredChannelOptionsFromState(state)).toHaveLength(4);
    expect(
      state.flatViewFieldMaps.byUniversalIdentifier[
        ALL_PEOPLE_VIEW_FIELD_UNIVERSAL_IDENTIFIER
      ],
    ).toBeDefined();
    expect(
      state.flatViewFieldMaps.byUniversalIdentifier[
        RECORD_PAGE_VIEW_FIELD_UNIVERSAL_IDENTIFIER
      ],
    ).toBeDefined();
  });

  it('is idempotent when re-run after creating the field, options and view fields', async () => {
    const state = buildWorkspaceWithExistingPeople();
    const { command, validateBuildAndRunLegacyWorkspaceMigration } =
      buildCommand(state);

    await runOnWorkspace({ command });
    await runOnWorkspace({ command });

    expect(validateBuildAndRunLegacyWorkspaceMigration).toHaveBeenCalledTimes(
      1,
    );
    expect(
      Object.values(state.flatFieldMetadataMaps.byUniversalIdentifier)
        .filter(isDefined)
        .filter(
          (field) =>
            field.objectMetadataUniversalIdentifier ===
              PERSON.universalIdentifier &&
            field.name === 'preferredChannel',
        ),
    ).toHaveLength(1);
    expect(getPreferredChannelOptionsFromState(state)).toHaveLength(4);
    expect(
      state.flatViewFieldMaps.byUniversalIdentifier[
        ALL_PEOPLE_VIEW_FIELD_UNIVERSAL_IDENTIFIER
      ],
    ).toBeDefined();
    expect(
      state.flatViewFieldMaps.byUniversalIdentifier[
        RECORD_PAGE_VIEW_FIELD_UNIVERSAL_IDENTIFIER
      ],
    ).toBeDefined();
  });

  it('creates only the standard view field that is missing', async () => {
    const state = buildWorkspaceWithExistingPeople();
    state.flatViewFieldMaps.byUniversalIdentifier[
      ALL_PEOPLE_VIEW_FIELD_UNIVERSAL_IDENTIFIER
    ] = standardAllFlatEntityMaps.flatViewFieldMaps.byUniversalIdentifier[
      ALL_PEOPLE_VIEW_FIELD_UNIVERSAL_IDENTIFIER
    ];
    const { command, validateBuildAndRunLegacyWorkspaceMigration } =
      buildCommand(state);

    await runOnWorkspace({ command });

    const migration =
      validateBuildAndRunLegacyWorkspaceMigration.mock.calls[0][0];

    expect(
      migration.allFlatEntityOperationByMetadataName.viewField
        .flatEntityToCreate,
    ).toEqual([
      expect.objectContaining({
        universalIdentifier: RECORD_PAGE_VIEW_FIELD_UNIVERSAL_IDENTIFIER,
      }),
    ]);
  });

  it('does not write in dry-run mode', async () => {
    const state = buildWorkspaceWithExistingPeople();
    const snapshotBeforeDryRun = {
      fields: structuredClone(state.flatFieldMetadataMaps),
      options: structuredClone(state.flatFieldMetadataOptionMaps),
      viewFields: structuredClone(state.flatViewFieldMaps),
      peopleRecords: structuredClone(state.peopleRecords),
    };
    const { command, validateBuildAndRunLegacyWorkspaceMigration } =
      buildCommand(state);

    await runOnWorkspace({ command, dryRun: true });

    expect(validateBuildAndRunLegacyWorkspaceMigration).not.toHaveBeenCalled();
    expect(state.flatFieldMetadataMaps).toEqual(snapshotBeforeDryRun.fields);
    expect(state.flatFieldMetadataOptionMaps).toEqual(
      snapshotBeforeDryRun.options,
    );
    expect(state.flatViewFieldMaps).toEqual(snapshotBeforeDryRun.viewFields);
    expect(state.peopleRecords).toEqual(snapshotBeforeDryRun.peopleRecords);
  });

  it('skips workspaces whose person object is missing', async () => {
    const state = buildWorkspaceWithExistingPeople();
    state.flatObjectMetadataMaps = {
      ...state.flatObjectMetadataMaps,
      byUniversalIdentifier: {
        ...state.flatObjectMetadataMaps.byUniversalIdentifier,
        [PERSON.universalIdentifier]: undefined as never,
      },
    };
    const { command, validateBuildAndRunLegacyWorkspaceMigration } =
      buildCommand(state);

    await runOnWorkspace({ command });

    expect(validateBuildAndRunLegacyWorkspaceMigration).not.toHaveBeenCalled();
  });

  it('skips workspaces where another field already uses the preferredChannel name', async () => {
    const state = buildWorkspaceWithExistingPeople();
    const conflictingField = {
      universalIdentifier: 'conflicting-field-universal-identifier',
      objectMetadataUniversalIdentifier: PERSON.universalIdentifier,
      name: 'preferredChannel',
    };
    state.flatFieldMetadataMaps.byUniversalIdentifier[
      conflictingField.universalIdentifier
    ] = conflictingField as never;
    const { command, validateBuildAndRunLegacyWorkspaceMigration } =
      buildCommand(state);

    await runOnWorkspace({ command });

    expect(validateBuildAndRunLegacyWorkspaceMigration).not.toHaveBeenCalled();
  });
});
