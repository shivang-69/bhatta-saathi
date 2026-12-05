import BulkBrickSheet from '../components/BulkBrickSheet';

export default function PatherBulkEntryPage() {
  return (
    <BulkBrickSheet
      labourType="pathera"
      locationEndpoint="/pather-locations?isActive=true"
      locationResponseKey="locations"
      locationFieldName="patherLocationId"
      submitEndpoint="/pather-entries/bulk"
      keys={{
        locationLabel: 'pather.location',
        noLocations: 'pather.noLocations',
        noWorkers: 'pather.noPatheras',
        savedSuccess: 'pather.savedSuccess',
        missingRateError: 'pather.missingRateRowError',
        duplicateWarning: 'pather.duplicateWarning',
        nonPerThousandWarning: 'pather.nonPerThousandWarning',
        staleWarning: 'pather.staleWarning',
      }}
    />
  );
}
