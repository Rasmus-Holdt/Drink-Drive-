import { LegalDocumentScreen } from '@/components/Legal';
import { PRIVACY_POLICY } from '@/lib/legal';

export default function Privacy() {
  return <LegalDocumentScreen doc={PRIVACY_POLICY} />;
}
