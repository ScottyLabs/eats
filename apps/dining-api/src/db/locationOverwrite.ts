import { ILocationCoordinateOverwrites } from 'types';
import { DBType } from './db';
import { externalIdToInternalIdTable, overwritesTable } from './schema';
import { conflictUpdateSet } from './util';

export async function applyOverrides(db: DBType, overrides: ILocationCoordinateOverwrites) {
    const idMappingTable = await db.select().from(externalIdToInternalIdTable);
    const idMapping = idMappingTable.reduce<Record<string, string | null>>((acc, { internalId, externalId, externalIdSource }) => {
        if (externalIdSource === 'STUDENT_AFFAIRS_WEBSITE')
            return {
                ...acc,
                [externalId]: internalId,
            };
        return acc;
    }, {});
    const updates = Object.entries(overrides)
        .map(([conceptId, { lat, lng }]) => {
            return {
                coordinateLat: lat,
                coordinateLng: lng,
                locationId: idMapping[conceptId]!,
            };
        })
        .filter((a) => a.locationId !== undefined && a.locationId !== null);
    await db
        .insert(overwritesTable)
        .values(updates)
        .onConflictDoUpdate({
            target: overwritesTable.locationId,
            set: conflictUpdateSet(overwritesTable, ['coordinateLat', 'coordinateLng']),
        });
}
