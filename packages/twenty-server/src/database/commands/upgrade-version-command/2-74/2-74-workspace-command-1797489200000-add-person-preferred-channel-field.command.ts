import { Command } from 'nest-commander';
import { STANDARD_OBJECTS } from 'twenty-shared/metadata';
import { isDefined } from 'twenty-shared/utils';

import { ProvisionedWorkspaceCommandRunner } from 'src/database/commands/command-runners/provisioned-workspace.command-runner';
import { WorkspaceIteratorService } from 'src/database/commands/command-runners/workspace-iterator.service';
import { type RunOnWorkspaceArgs } from 'src/database/commands/command-runners/workspace.command-runner';
import { ApplicationService } from 'src/engine/core-modules/application/application.service';
import { RegisteredWorkspaceCommand } from 'src/engine/core-modules/upgrade/decorators/registered-workspace-command.decorator';
import { findFlatEntityByUniversalIdentifier } from 'src/engine/metadata-modules/flat-entity/utils/find-flat-entity-by-universal-identifier.util';
import { type FlatFieldMetadataOption } from 'src/engine/metadata-modules/flat-field-metadata-option/types/flat-field-metadata-option.type';
import { type FlatFieldMetadata } from 'src/engine/metadata-modules/flat-field-metadata/types/flat-field-metadata.type';
import { type FlatObjectMetadata } from 'src/engine/metadata-modules/flat-object-metadata/types/flat-object-metadata.type';
import { type FlatViewField } from 'src/engine/metadata-modules/flat-view-field/types/flat-view-field.type';
import { WorkspaceCacheService } from 'src/engine/workspace-cache/services/workspace-cache.service';
import { computeTwentyStandardApplicationAllFlatEntityMaps } from 'src/engine/workspace-manager/twenty-standard-application/utils/twenty-standard-application-all-flat-entity-maps.constant';
import { WorkspaceMigrationBuilderException } from 'src/engine/workspace-manager/workspace-migration/exceptions/workspace-migration-builder-exception';
import { WorkspaceMigrationValidateBuildAndRunService } from 'src/engine/workspace-manager/workspace-migration/services/workspace-migration-validate-build-and-run-service';

const PERSON = STANDARD_OBJECTS.person;

const PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER =
  PERSON.fields.preferredChannel.universalIdentifier;

const PREFERRED_CHANNEL_VIEW_FIELD_UNIVERSAL_IDENTIFIERS = [
  PERSON.views.allPeople.viewFields.preferredChannel.universalIdentifier,
  PERSON.views.personRecordPageFields.viewFields.preferredChannel
    .universalIdentifier,
];

@RegisteredWorkspaceCommand('2.74.0', 1797489200000)
@Command({
  name: 'upgrade:2-74:add-person-preferred-channel-field',
  description:
    'Add the Canale preferito select field to people, with its list column and record page field',
})
export class AddPersonPreferredChannelFieldCommand extends ProvisionedWorkspaceCommandRunner {
  constructor(
    protected readonly workspaceIteratorService: WorkspaceIteratorService,
    private readonly applicationService: ApplicationService,
    private readonly workspaceCacheService: WorkspaceCacheService,
    private readonly workspaceMigrationValidateBuildAndRunService: WorkspaceMigrationValidateBuildAndRunService,
  ) {
    super(workspaceIteratorService);
  }

  override async runOnWorkspace({
    workspaceId,
    options,
  }: RunOnWorkspaceArgs): Promise<void> {
    const isDryRun = options.dryRun ?? false;

    const {
      flatObjectMetadataMaps,
      flatFieldMetadataMaps,
      flatFieldMetadataOptionMaps,
      flatViewMaps,
      flatViewFieldMaps,
    } = await this.workspaceCacheService.getOrRecompute(workspaceId, [
      'flatObjectMetadataMaps',
      'flatFieldMetadataMaps',
      'flatFieldMetadataOptionMaps',
      'flatViewMaps',
      'flatViewFieldMaps',
    ]);

    const personObject =
      findFlatEntityByUniversalIdentifier<FlatObjectMetadata>({
        flatEntityMaps: flatObjectMetadataMaps,
        universalIdentifier: PERSON.universalIdentifier,
      });

    if (!isDefined(personObject)) {
      this.logger.log(
        `Person object does not exist for workspace ${workspaceId}, skipping`,
      );

      return;
    }

    const { twentyStandardFlatApplication } =
      await this.applicationService.findWorkspaceTwentyStandardAndCustomApplicationOrThrow(
        { workspaceId },
      );

    const { allFlatEntityMaps: standardAllFlatEntityMaps } =
      computeTwentyStandardApplicationAllFlatEntityMaps({
        now: new Date().toISOString(),
        workspaceId,
        twentyStandardApplicationId: twentyStandardFlatApplication.id,
      });

    const existingField =
      flatFieldMetadataMaps.byUniversalIdentifier[
        PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER
      ];

    const conflictingField = Object.values(
      flatFieldMetadataMaps.byUniversalIdentifier,
    )
      .filter(isDefined)
      .find(
        (field) =>
          field.objectMetadataUniversalIdentifier ===
            PERSON.universalIdentifier &&
          field.name === 'preferredChannel' &&
          field.universalIdentifier !==
            PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER,
      );

    if (isDefined(conflictingField)) {
      this.logger.warn(
        `Field name "preferredChannel" is already taken on person for workspace ${workspaceId}; skipping`,
      );

      return;
    }

    const standardField =
      findFlatEntityByUniversalIdentifier<FlatFieldMetadata>({
        flatEntityMaps: standardAllFlatEntityMaps.flatFieldMetadataMaps,
        universalIdentifier: PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER,
      });

    if (!isDefined(standardField)) {
      throw new Error(
        `Standard application is missing the person preferredChannel field`,
      );
    }

    const fieldsToCreate = isDefined(existingField) ? [] : [standardField];

    const standardOptions = Object.values(
      standardAllFlatEntityMaps.flatFieldMetadataOptionMaps
        .byUniversalIdentifier,
    )
      .filter(isDefined)
      .filter(
        (option) =>
          option.fieldMetadataUniversalIdentifier ===
          PREFERRED_CHANNEL_FIELD_UNIVERSAL_IDENTIFIER,
      );

    const optionsToCreate = standardOptions.filter(
      (option) =>
        !isDefined(
          flatFieldMetadataOptionMaps.byUniversalIdentifier[
            option.universalIdentifier
          ],
        ),
    );

    const viewFieldsToCreate =
      PREFERRED_CHANNEL_VIEW_FIELD_UNIVERSAL_IDENTIFIERS.flatMap(
        (universalIdentifier) => {
          if (
            isDefined(
              flatViewFieldMaps.byUniversalIdentifier[universalIdentifier],
            )
          ) {
            return [];
          }

          const standardViewField =
            findFlatEntityByUniversalIdentifier<FlatViewField>({
              flatEntityMaps: standardAllFlatEntityMaps.flatViewFieldMaps,
              universalIdentifier,
            });

          if (!isDefined(standardViewField)) {
            throw new Error(
              `Standard application is missing the person preferredChannel view field ${universalIdentifier}`,
            );
          }

          const viewUniversalIdentifier =
            standardAllFlatEntityMaps.flatViewMaps.universalIdentifierById[
              standardViewField.viewId
            ];

          const hasView =
            isDefined(viewUniversalIdentifier) &&
            isDefined(
              flatViewMaps.byUniversalIdentifier[viewUniversalIdentifier],
            );

          return hasView ? [standardViewField] : [];
        },
      );

    if (
      fieldsToCreate.length === 0 &&
      optionsToCreate.length === 0 &&
      viewFieldsToCreate.length === 0
    ) {
      this.logger.log(
        `Person preferredChannel field already configured for workspace ${workspaceId}, skipping`,
      );

      return;
    }

    if (isDryRun) {
      this.logger.log(
        `[DRY RUN] Workspace ${workspaceId}: ${fieldsToCreate.length} field(s), ${optionsToCreate.length} option(s), ${viewFieldsToCreate.length} view column(s)`,
      );

      return;
    }

    const result =
      await this.workspaceMigrationValidateBuildAndRunService.validateBuildAndRunLegacyWorkspaceMigration(
        {
          shouldDeferActions: false,
          isSystemBuild: true,
          workspaceId,
          applicationUniversalIdentifier:
            twentyStandardFlatApplication.universalIdentifier,
          allFlatEntityOperationByMetadataName: {
            fieldMetadata: {
              flatEntityToCreate: fieldsToCreate,
              flatEntityToDelete: [],
              flatEntityToUpdate: [],
            },
            fieldMetadataOption: {
              flatEntityToCreate: optionsToCreate,
              flatEntityToDelete: [],
              flatEntityToUpdate: [],
            },
            viewField: {
              flatEntityToCreate: viewFieldsToCreate,
              flatEntityToDelete: [],
              flatEntityToUpdate: [],
            },
          },
        },
      );

    if (result.status === 'fail') {
      throw new WorkspaceMigrationBuilderException(
        result,
        `Failed to add the person preferredChannel field for workspace ${workspaceId}`,
      );
    }

    this.logger.log(
      `Added the person preferredChannel field for workspace ${workspaceId}`,
    );
  }
}
