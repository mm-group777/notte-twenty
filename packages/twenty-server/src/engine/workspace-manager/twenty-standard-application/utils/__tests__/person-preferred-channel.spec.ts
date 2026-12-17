import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { FieldMetadataType, ViewType } from 'twenty-shared/types';
import { isDefined } from 'twenty-shared/utils';

import { DataArgProcessorService } from 'src/engine/api/common/common-args-processors/data-arg-processor/data-arg-processor.service';
import { FilterArgProcessorService } from 'src/engine/api/common/common-args-processors/filter-arg-processor/filter-arg-processor.service';
import { type WorkspaceAuthContext } from 'src/engine/core-modules/auth/types/workspace-auth-context.type';
import { type RecordPositionService } from 'src/engine/core-modules/record-position/services/record-position.service';
import { type ApplicationService } from 'src/engine/core-modules/application/application.service';
import { type WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { AddPersonPreferredChannelFieldCommand } from 'src/database/commands/upgrade-version-command/2-74/2-74-workspace-command-1797489200000-add-person-preferred-channel-field.command';
import { type WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { computeTwentyStandardApplicationAllFlatEntityMaps } from 'src/engine/workspace-manager/twenty-standard-application/utils/twenty-standard-application-all-flat-entity-maps.constant';
import { type WorkspaceMigrationValidateBuildAndRunService } from 'src/engine/workspace-manager/workspace-migration/services/workspace-migration-validate-build-and-run-service';

const WORKSPACE_ID = '20202020-1111-4111-8111-111111111111';
const TWENTY_STANDARD_APPLICATION_ID = '20202020-2222-4222-8222-222222222222';
const NOW = '2024-01-01T00:00:00.000Z';

const PERSON = STANDARD_OBJECTS.person;
const PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER =
  PERSON.fields.preferredChannel.universalIdentifier;

const { allFlatEntityMaps } = computeTwentyStandardApplicationAllFlatEntityMaps(
  {
    now: NOW,
    workspaceId: WORKSPACE_ID,
    twentyStandardApplicationId: TWENTY_STANDARD_APPLICATION_ID,
  },
);

const getPreferredChannelField = () =>
  allFlatEntityMaps.flatFieldMetadataMaps.byUniversalIdentifier[
    PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER
  ];

const getPreferredChannelOptions = () =>
  Object.values(
    allFlatEntityMaps.flatFieldMetadataOptionMaps.byUniversalIdentifier,
  )
    .filter(isDefined)
    .filter(
      (option) =>
        option.fieldMetadataUniversalIdentifier ===
        PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER,
    )
    .sort((optionA, optionB) => optionA.position - optionB.position);

const getViewFieldNames = ({
  viewUniversalIdentifier,
}: {
  viewUniversalIdentifier: string;
}) => {
  const fieldNameByUniversalIdentifier = new Map(
    Object.entries(PERSON.fields).map(
      ([fieldName, { universalIdentifier }]) => [
        universalIdentifier,
        fieldName,
      ],
    ),
  );

  return Object.values(
    allFlatEntityMaps.flatViewFieldMaps.byUniversalIdentifier,
  )
    .filter(isDefined)
    .filter(
      (viewField) =>
        viewField.viewUniversalIdentifier === viewUniversalIdentifier,
    )
    .sort((viewFieldA, viewFieldB) => viewFieldA.position - viewFieldB.position)
    .map((viewField) =>
      fieldNameByUniversalIdentifier.get(
        viewField.fieldMetadataUniversalIdentifier,
      ),
    );
};

describe('Person preferredChannel standard field', () => {
  it('exposes preferredChannel as a nullable SELECT with four distinct-colored options', () => {
    expect(getPreferredChannelField()).toMatchObject({
      name: 'preferredChannel',
      type: FieldMetadataType.SELECT,
      isNullable: true,
      isActive: true,
      label: 'Canale preferito',
    });

    const options = getPreferredChannelOptions();

    expect(
      options.map(({ value, label, position }) => ({
        value,
        label,
        position,
      })),
    ).toEqual([
      { value: 'EMAIL', label: 'Email', position: 0 },
      { value: 'PHONE', label: 'Telefono', position: 1 },
      { value: 'WHATSAPP', label: 'WhatsApp', position: 2 },
      { value: 'LINKEDIN', label: 'LinkedIn', position: 3 },
    ]);
    expect(new Set(options.map(({ color }) => color)).size).toBe(4);
  });

  it('shows preferredChannel in the allPeople table', () => {
    const allPeopleView =
      allFlatEntityMaps.flatViewMaps.byUniversalIdentifier[
        PERSON.views.allPeople.universalIdentifier
      ];

    expect(allPeopleView).toMatchObject({ type: ViewType.TABLE });
    expect(
      getViewFieldNames({
        viewUniversalIdentifier: allPeopleView!.universalIdentifier,
      }),
    ).toContain('preferredChannel');

    const viewField =
      allFlatEntityMaps.flatViewFieldMaps.byUniversalIdentifier[
        PERSON.views.allPeople.viewFields.preferredChannel.universalIdentifier
      ];

    expect(viewField).toMatchObject({
      fieldMetadataUniversalIdentifier:
        PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER,
      isVisible: true,
    });
  });

  it('shows preferredChannel on the person record page in the general group', () => {
    const viewField =
      allFlatEntityMaps.flatViewFieldMaps.byUniversalIdentifier[
        PERSON.views.personRecordPageFields.viewFields.preferredChannel
          .universalIdentifier
      ];

    expect(viewField).toMatchObject({
      fieldMetadataUniversalIdentifier:
        PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER,
      isVisible: true,
      viewFieldGroupUniversalIdentifier:
        PERSON.views.personRecordPageFields.viewFieldGroups.general
          .universalIdentifier,
    });
  });
});

describe('Person preferredChannel validation on the GraphQL and REST paths', () => {
  const personFields = Object.values(
    allFlatEntityMaps.flatFieldMetadataMaps.byUniversalIdentifier,
  )
    .filter(isDefined)
    .filter(
      (field) =>
        field.objectMetadataUniversalIdentifier === PERSON.universalIdentifier,
    );

  const personObject = {
    ...allFlatEntityMaps.flatObjectMetadataMaps.byUniversalIdentifier[
      PERSON.universalIdentifier
    ]!,
    fieldIds: personFields.map((field) => field.id),
    fieldUniversalIdentifiers: personFields.map(
      (field) => field.universalIdentifier,
    ),
  };

  const buildDataArgProcessorService = () => {
    const recordPositionService = {
      overridePositionOnRecords: jest.fn(
        async ({ partialRecordInputs }) => partialRecordInputs,
      ),
    } as unknown as RecordPositionService;

    const workspaceCacheService = {
      getOrRecompute: jest.fn(async () => ({
        flatFieldMetadataOptionMaps:
          allFlatEntityMaps.flatFieldMetadataOptionMaps,
      })),
    } as unknown as WorkspaceCacheService;

    return new DataArgProcessorService(
      recordPositionService,
      workspaceCacheService,
    );
  };

  const processPreferredChannel = async (value: unknown) =>
    buildDataArgProcessorService().process({
      partialRecordInputs: [{ preferredChannel: value }],
      authContext: {
        workspace: { id: WORKSPACE_ID },
      } as WorkspaceAuthContext,
      flatObjectMetadata: personObject,
      flatFieldMetadataMaps: allFlatEntityMaps.flatFieldMetadataMaps,
      flatObjectMetadataMaps: allFlatEntityMaps.flatObjectMetadataMaps,
      shouldBackfillPositionIfUndefined: false,
    });

  it.each(['EMAIL', 'PHONE', 'WHATSAPP', 'LINKEDIN', null])(
    'accepts %s on create and update',
    async (value) => {
      await expect(processPreferredChannel(value)).resolves.toEqual([
        { preferredChannel: value },
      ]);
    },
  );

  it('rejects PIGEON with the list of valid values', async () => {
    await expect(processPreferredChannel('PIGEON')).rejects.toThrow(
      'Invalid value "PIGEON" for field "preferredChannel". Valid values are: EMAIL, PHONE, WHATSAPP, LINKEDIN',
    );
  });

  it('accepts in with EMAIL and WHATSAPP and is NULL/NOT_NULL on filters', () => {
    const filterArgProcessor = new FilterArgProcessorService();

    expect(
      filterArgProcessor.process({
        filter: { preferredChannel: { in: ['EMAIL', 'WHATSAPP'] } },
        flatObjectMetadata: personObject,
        flatObjectMetadataMaps: allFlatEntityMaps.flatObjectMetadataMaps,
        flatFieldMetadataMaps: allFlatEntityMaps.flatFieldMetadataMaps,
      }),
    ).toEqual({ preferredChannel: { in: ['EMAIL', 'WHATSAPP'] } });

    expect(
      filterArgProcessor.process({
        filter: { preferredChannel: { is: 'NULL' } },
        flatObjectMetadata: personObject,
        flatObjectMetadataMaps: allFlatEntityMaps.flatObjectMetadataMaps,
        flatFieldMetadataMaps: allFlatEntityMaps.flatFieldMetadataMaps,
      }),
    ).toEqual({ preferredChannel: { is: 'NULL' } });

    expect(
      filterArgProcessor.process({
        filter: { preferredChannel: { is: 'NOT_NULL' } },
        flatObjectMetadata: personObject,
        flatObjectMetadataMaps: allFlatEntityMaps.flatObjectMetadataMaps,
        flatFieldMetadataMaps: allFlatEntityMaps.flatFieldMetadataMaps,
      }),
    ).toEqual({ preferredChannel: { is: 'NOT_NULL' } });
  });
});

describe('AddPersonPreferredChannelFieldCommand', () => {
  const buildCommand = ({
    existingFlatFieldMetadataMaps,
    existingFlatFieldMetadataOptionMaps,
    existingFlatViewFieldMaps,
  }: {
    existingFlatFieldMetadataMaps: typeof allFlatEntityMaps.flatFieldMetadataMaps;
    existingFlatFieldMetadataOptionMaps: typeof allFlatEntityMaps.flatFieldMetadataOptionMaps;
    existingFlatViewFieldMaps: typeof allFlatEntityMaps.flatViewFieldMaps;
  }) => {
    const validateBuildAndRunLegacyWorkspaceMigration = jest.fn(async () => ({
      status: 'success',
    }));

    const workspaceCacheService = {
      getOrRecompute: jest.fn(async () => ({
        flatObjectMetadataMaps: allFlatEntityMaps.flatObjectMetadataMaps,
        flatFieldMetadataMaps: existingFlatFieldMetadataMaps,
        flatFieldMetadataOptionMaps: existingFlatFieldMetadataOptionMaps,
        flatViewMaps: allFlatEntityMaps.flatViewMaps,
        flatViewFieldMaps: existingFlatViewFieldMaps,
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

    const command = new AddPersonPreferredChannelFieldCommand(
      {} as WorkspaceIteratorService,
      applicationService,
      workspaceCacheService,
      {
        validateBuildAndRunLegacyWorkspaceMigration,
      } as unknown as WorkspaceMigrationValidateBuildAndRunService,
    );

    return { command, validateBuildAndRunLegacyWorkspaceMigration };
  };

  it('adds the field, its options and its view fields to existing workspaces', async () => {
    const existingFlatFieldMetadataMaps = {
      ...allFlatEntityMaps.flatFieldMetadataMaps,
      byUniversalIdentifier: {
        ...allFlatEntityMaps.flatFieldMetadataMaps.byUniversalIdentifier,
      },
    };
    delete existingFlatFieldMetadataMaps.byUniversalIdentifier[
      PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER
    ];

    const existingFlatFieldMetadataOptionMaps = {
      ...allFlatEntityMaps.flatFieldMetadataOptionMaps,
      byUniversalIdentifier: Object.fromEntries(
        Object.entries(
          allFlatEntityMaps.flatFieldMetadataOptionMaps.byUniversalIdentifier,
        ).filter(
          ([, option]) =>
            !isDefined(option) ||
            option.fieldMetadataUniversalIdentifier !==
              PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER,
        ),
      ),
    };

    const existingFlatViewFieldMaps = {
      ...allFlatEntityMaps.flatViewFieldMaps,
      byUniversalIdentifier: {
        ...allFlatEntityMaps.flatViewFieldMaps.byUniversalIdentifier,
      },
    };
    delete existingFlatViewFieldMaps.byUniversalIdentifier[
      PERSON.views.allPeople.viewFields.preferredChannel.universalIdentifier
    ];
    delete existingFlatViewFieldMaps.byUniversalIdentifier[
      PERSON.views.personRecordPageFields.viewFields.preferredChannel
        .universalIdentifier
    ];

    const { command, validateBuildAndRunLegacyWorkspaceMigration } =
      buildCommand({
        existingFlatFieldMetadataMaps,
        existingFlatFieldMetadataOptionMaps,
        existingFlatViewFieldMaps,
      });

    await command.runOnWorkspace({
      workspaceId: WORKSPACE_ID,
      options: {},
    } as never);

    expect(validateBuildAndRunLegacyWorkspaceMigration).toHaveBeenCalledTimes(
      1,
    );
    const migration =
      validateBuildAndRunLegacyWorkspaceMigration.mock.calls[0][0];

    expect(
      migration.allFlatEntityOperationByMetadataName.fieldMetadata
        .flatEntityToCreate,
    ).toHaveLength(1);
    expect(
      migration.allFlatEntityOperationByMetadataName.fieldMetadata
        .flatEntityToCreate[0],
    ).toMatchObject({
      name: 'preferredChannel',
      type: FieldMetadataType.SELECT,
    });
    expect(
      migration.allFlatEntityOperationByMetadataName.fieldMetadataOption
        .flatEntityToCreate,
    ).toHaveLength(4);
    expect(
      migration.allFlatEntityOperationByMetadataName.viewField
        .flatEntityToCreate,
    ).toHaveLength(2);
  });

  it('is idempotent when the field, options and view fields already exist', async () => {
    const { command, validateBuildAndRunLegacyWorkspaceMigration } =
      buildCommand({
        existingFlatFieldMetadataMaps: allFlatEntityMaps.flatFieldMetadataMaps,
        existingFlatFieldMetadataOptionMaps:
          allFlatEntityMaps.flatFieldMetadataOptionMaps,
        existingFlatViewFieldMaps: allFlatEntityMaps.flatViewFieldMaps,
      });

    await command.runOnWorkspace({
      workspaceId: WORKSPACE_ID,
      options: {},
    } as never);

    expect(validateBuildAndRunLegacyWorkspaceMigration).not.toHaveBeenCalled();
  });
});
