import BulkBrickSheet from '../components/BulkBrickSheet';
import nikashiBg from '../assets/kiln-nikashi-bg.jpg';

export default function NikashiBulkEntryPage() {
  return (
    <BulkBrickSheet
      labourType="nikashi"
      locationEndpoint="/ghers?isActive=true"
      locationResponseKey="ghers"
      locationFieldName="gherId"
      secondaryEndpoint="/chakkas?isActive=true"
      secondaryResponseKey="chakkas"
      secondaryFieldName="chakkaId"
      secondaryLabel="nikashi.chakka"
      submitEndpoint="/nikashi/bulk"
      heroBanner={{
        titleKey: 'nikashi.title',
        image: nikashiBg,
        showBackButton: false,
        testId: 'nikashi-hero-banner',
      }}
      twoColumnWorkers
      keys={{
        locationLabel: 'kachi.gher',
        noLocations: 'kachi.noGhers',
        noWorkers: 'nikashi.noWorkers',
        noWorkersDesc: 'emptyState.nikashiWorkersDesc',
        savedSuccess: 'nikashi.savedSuccess',
        missingRateError: 'pather.missingRateRowError',
        duplicateWarning: 'nikashi.duplicateWarning',
        nonPerThousandWarning: 'pather.nonPerThousandWarning',
        staleWarning: 'pather.staleWarning',
      }}
    />
  );
}
