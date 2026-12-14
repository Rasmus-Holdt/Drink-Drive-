import { LegalDocumentScreen } from '@/components/Legal';
import { TERMS_OF_USE } from '@/lib/legal';

export default function Terms() {
  return <LegalDocumentScreen doc={TERMS_OF_USE} />;
}
