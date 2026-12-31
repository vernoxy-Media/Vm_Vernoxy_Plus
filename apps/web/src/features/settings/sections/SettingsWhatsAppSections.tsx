import React from 'react';
import { WhatsAppBusiness } from '@/features/sales/components/whatsapp/WhatsAppBusiness';
import { WhatsAppTemplates } from '@/features/sales/components/whatsapp/WhatsAppTemplates';

export const SettingsWhatsAppTemplatesSection: React.FC = () => (
  <div className="space-y-4">
    <div>
      <h2 className="text-lg font-semibold text-[#172B4D]">WhatsApp Templates</h2>
      <p className="mt-0.5 text-sm text-[#5E6C84]">Ready messages for campaigns. The team can send a template after Meta has approved it.</p>
    </div>
    <WhatsAppTemplates />
  </div>
);

export const SettingsWhatsAppBusinessSection: React.FC = () => (
  <div className="space-y-4">
    <div>
      <h2 className="text-lg font-semibold text-[#172B4D]">WhatsApp Business</h2>
      <p className="mt-0.5 text-sm text-[#5E6C84]">The number your campaign messages go out from. It works through the WhatsApp Business Platform of Meta.</p>
    </div>
    <WhatsAppBusiness />
  </div>
);
