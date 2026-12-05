import BulkBrickSheet from '../components/BulkBrickSheet';

export default function KachiBulkEntryPage() {
  return (
    <BulkBrickSheet
      labourType="kachi_bharayee"
      locationEndpoint="/ghers?isActive=true"
      locationResponseKey="ghers"
      locationFieldName="gherId"
      submitEndpoint="/kachi-bharayee/bulk"
      keys={{
        locationLabel: 'kachi.gher',
        noLocations: 'kachi.noGhers',
        noWorkers: 'kachi.noWorkers',
        savedSuccess: 'kachi.savedSuccess',
        missingRateError: 'pather.missingRateRowError',
        duplicateWarning: 'kachi.duplicateWarning',
        nonPerThousandWarning: 'pather.nonPerThousandWarning',
        staleWarning: 'pather.staleWarning',
      }}
    />
  );
}
