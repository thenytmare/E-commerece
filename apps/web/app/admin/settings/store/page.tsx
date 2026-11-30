import { requirePermission } from '@/lib/actions/auth';
import { getStoreSettings } from '@/lib/store';
import { AdminPage } from '@/components/admin/ui/AdminPage';
import { StoreSettingsForm } from './StoreSettingsForm';

export const dynamic = 'force-dynamic';

export default async function StoreSettingsPage() {
  await requirePermission('settings.read');
  
  const settings = await getStoreSettings();

  return (
    <AdminPage 
      title="Store Settings" 
      description="Manage your store contact information and preferences."
    >
      <StoreSettingsForm key={settings.revision} settings={settings} />
    </AdminPage>
  );
}
