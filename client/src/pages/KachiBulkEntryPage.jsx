import BulkBrickSheet from '../components/BulkBrickSheet';
import kachiBg from '../assets/kiln-kachi-bg.jpg';

export default function KachiBulkEntryPage() {
  return (
    <BulkBrickSheet
      labourType="kachi_bharayee"
      locationEndpoint="/ghers?isActive=true"
      locationResponseKey="ghers"
      locationFieldName="gherId"
      submitEndpoint="/kachi-bharayee/bulk"
      heroBanner={{
        titleKey: 'kachi.detailsHero',
        image: kachiBg,
      }}
      twoColumnWorkers
      keys={{
        locationLabel: 'kachi.gher',
        noLocations: 'kachi.noGhers',
        noWorkers: 'kachi.noWorkers',
        noWorkersDesc: 'emptyState.kachiWorkersDesc',
        savedSuccess: 'kachi.savedSuccess',
        missingRateError: 'pather.missingRateRowError',
        duplicateWarning: 'kachi.duplicateWarning',
        nonPerThousandWarning: 'pather.nonPerThousandWarning',
        staleWarning: 'pather.staleWarning',
      }}
    />
  );
}
