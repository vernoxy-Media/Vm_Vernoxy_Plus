import React from 'react';
import { Wallet } from 'lucide-react';
import { SettingsLookupSection } from './SettingsLookupSection';

export const SettingsExpensePaymentModesSection: React.FC = () => (
  <SettingsLookupSection
    lookupType="expense_payment_mode"
    title="Expense Payment Modes"
    description="The ways an approved expense claim can be paid back (Bank Transfer, UPI, Cash, Cheque ...). They appear in the Payment Mode list when a reimbursement is recorded."
    addLabel="Add Payment Mode"
    searchPlaceholder="Search payment modes..."
    icon={Wallet}
    nameOnly
    hideSearch
  />
);
