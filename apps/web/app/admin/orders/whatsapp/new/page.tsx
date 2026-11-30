import { requirePermission } from '@/lib/actions/auth';
import { AdminPage } from '@/components/admin/ui/AdminPage';
import { LogWhatsAppOrderClient } from './LogWhatsAppOrderClient';

export const metadata = {
  title: 'Log a WhatsApp sale | Admin',
};
export const dynamic = 'force-dynamic';

export default async function LogWhatsAppOrderPage() {
  await requirePermission('orders.write');

  return (
    <AdminPage
      title="Log a WhatsApp sale"
      description="For a sale that was placed and confirmed in a WhatsApp conversation. This records a real order — it reserves stock and shows up in revenue — and, where a matching click is found, reports the sale to Meta too."
    >
      <LogWhatsAppOrderClient />
    </AdminPage>
  );
}
