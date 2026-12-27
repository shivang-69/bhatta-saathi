import BulkBrickSheet from '../components/BulkBrickSheet';
import kilnBg from '../assets/kiln-mitti-bg.jpg';

export default function PatherBulkEntryPage() {
  return (
    <BulkBrickSheet
      labourType="pathera"
      locationEndpoint="/pather-locations?isActive=true"
      locationResponseKey="locations"
      locationFieldName="patherLocationId"
      submitEndpoint="/pather-entries/bulk"
      heroBanner={{
        titleKey: 'pather.entryHeroTitle',
        image: kilnBg,
      }}
      twoColumnWorkers
      keys={{
        locationLabel: 'pather.location',
        noLocations: 'pather.noLocations',
        noWorkers: 'pather.noPatheras',
        noWorkersDesc: 'emptyState.patherWorkersDesc',
        savedSuccess: 'pather.savedSuccess',
        missingRateError: 'pather.missingRateRowError',
        duplicateWarning: 'pather.duplicateWarning',
        nonPerThousandWarning: 'pather.nonPerThousandWarning',
        staleWarning: 'pather.staleWarning',
      }}
    />
  );
}
