import React from 'react';
import { EmailTemplates } from '@/features/sales/components/emails/EmailTemplates';

export const SettingsEmailTemplatesSection: React.FC = () => (
  <div className="space-y-4">
    <div>
      <h2 className="text-lg font-semibold text-[#172B4D]">Email Templates</h2>
      <p className="mt-0.5 text-sm text-[#5E6C84]">Ready emails for campaigns. Only active templates are offered to the team.</p>
    </div>
    <EmailTemplates />
  </div>
);
