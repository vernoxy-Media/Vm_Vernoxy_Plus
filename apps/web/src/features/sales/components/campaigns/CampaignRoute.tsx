import React from 'react';
import { Link } from 'react-router-dom';
import { Megaphone } from 'lucide-react';
import { ProtectedRoute } from '@/features/auth/components/ProtectedRoute';
import { PageLoader } from '@/shared/ui/Loader';
import { useCampaignAccess } from '../../hooks/useCampaignAccess';
import { primaryBtn } from './campaign-ui';

/** Lets in the Admin, the Sales team and whoever the Admin gave the "Can manage campaigns" right. */
export const CampaignRoute: React.FC<{ children: React.ReactNode; manage?: boolean }> = ({ children, manage = false }) => {
  const { canOpen, canManage, isLoading } = useCampaignAccess();
  const allowed = manage ? canManage : canOpen;

  return (
    <ProtectedRoute>
      {isLoading ? (
        <PageLoader fullScreen />
      ) : allowed ? (
        <>{children}</>
      ) : (
        <main className="flex min-h-screen items-center justify-center bg-[#F4F5F7] px-4">
          <div className="w-full max-w-md rounded-[3px] border border-[#DFE1E6] bg-white p-8 text-center">
            <Megaphone className="mx-auto h-10 w-10 text-[#5E6C84]" />
            <h1 className="mt-4 text-xl font-semibold text-[#172B4D]">You can&apos;t open this page</h1>
            <p className="mb-6 mt-2 text-sm text-[#5E6C84]">
              {manage
                ? 'Creating and editing campaigns needs the "Can manage campaigns" right. An Admin can give it to you in Sales > Permissions.'
                : 'Campaign Management is for the Sales team and campaign managers. An Admin can give you access in Sales > Permissions.'}
            </p>
            <Link to={canOpen ? '/sales/campaigns' : '/dashboard'} className={primaryBtn}>
              {canOpen ? 'Back to campaigns' : 'Go to dashboard'}
            </Link>
          </div>
        </main>
      )}
    </ProtectedRoute>
  );
};
