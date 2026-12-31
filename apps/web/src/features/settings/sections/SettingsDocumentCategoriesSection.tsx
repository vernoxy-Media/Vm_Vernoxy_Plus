import React from 'react';
import { Files } from 'lucide-react';
import { SettingsLookupSection } from './SettingsLookupSection';

export const SettingsDocumentCategoriesSection: React.FC = () => (
  <SettingsLookupSection
    lookupType="document_category"
    title="Document Categories"
    description="How the Document Catalogue is sorted (e.g. Brochure, Company Profile, Video). Chosen when a document is uploaded."
    addLabel="Add Category"
    searchPlaceholder="Search categories..."
    icon={Files}
  />
);
