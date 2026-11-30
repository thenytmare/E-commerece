'use server';

import { randomUUID } from 'node:crypto';
import { getStoreSettings } from '@/lib/store';
import { createRepositories } from '@repo/database';
import { requirePermission } from './auth';
import { revalidatePath, revalidateTag } from 'next/cache';
import {
  parseFormData,
  storeSettingsSchema,
  paymentSettingsSchema,
  type FieldErrors,
} from '@/lib/validations/admin';
import { getClientIp } from '@/lib/request-context';

const repos = createRepositories();

export type StoreSettingsActionState = {
  success?: boolean;
  error?: string;
  fieldErrors?: FieldErrors;
};

export async function updateStoreSettingsAction(
  _prevState: StoreSettingsActionState | null,
  formData: FormData
): Promise<StoreSettingsActionState> {
  await requirePermission('settings.write');

  const previous = await getStoreSettings();
  if (!formData.has('orderingMode')) formData.set('orderingMode', previous.orderingMode);
  if (!formData.has('whatsappNumber')) formData.set('whatsappNumber', previous.dedicatedWhatsAppNumber ?? '');
  const validation = parseFormData(storeSettingsSchema, formData);
  if (validation.fieldErrors) {
    return {
      success: false,
      error: 'Please correct the highlighted fields.',
      fieldErrors: validation.fieldErrors,
    };
  }
  const { name, phone, email, address, currency, whatsappNumber, orderingMode } = validation.data;

  try {
    const saved = await repos.siteSetting.saveStore(String(formData.get('revision') ?? ''), {
      name,
      phone,
      email,
      address: address ?? '',
      currency,
      orderingMode,
      // Fall back to the main phone when no dedicated WhatsApp number is set.
      whatsappNumber: (whatsappNumber ?? '').replace(/[^0-9+]/g, ''),
    }, randomUUID());
    if (!saved) return { error: 'Store settings changed. Reload this page before saving.' };
    revalidatePath('/admin/settings/store'); revalidateTag('settings');
    revalidatePath('/', 'layout');
    return { success: true };
  } catch (error) {
    console.error('Failed to save store settings:', error);
    return { success: false, error: 'Failed to save settings.' };
  }
}

export async function updatePaymentSettingsAction(
  _prevState: StoreSettingsActionState | null,
  formData: FormData
): Promise<StoreSettingsActionState> {
  const session = await requirePermission('settings.write');

  const validation = parseFormData(paymentSettingsSchema, formData);
  if (validation.fieldErrors) {
    return {
      success: false,
      error: 'Please correct the highlighted fields.',
      fieldErrors: validation.fieldErrors,
    };
  }
  const {
    manualMpesaEnabled,
    mpesaStkEnabled,
    cardEnabled,
    paystackEnabled,
    codEnabled,
    businessName,
    paybillNumber,
    accountNumber,
    accountName,
    contactPhone,
    instructions,
  } = validation.data;

  try {
    await repos.siteSetting.upsert('payment', {
      methods: {
        mpesaStk: mpesaStkEnabled,
        card: cardEnabled,
        paystack: paystackEnabled,
        cod: codEnabled,
      },
      manualMpesa: {
        enabled: manualMpesaEnabled,
        businessName: businessName ?? '',
        paybillNumber,
        accountNumber,
        accountName: accountName ?? '',
        contactPhone: contactPhone ?? '',
        instructions: instructions ?? '',
      },
    } satisfies Record<string, unknown>);

    // Payment config controls whether real buyers see a live Paybill, so keep
    // a record of who changed it.
    await repos.auditLog.create({
      actorId: session.user.id,
      ipAddress: (await getClientIp()) ?? undefined,
      action: 'settings.payment_updated',
      entity: 'Setting',
      entityId: 'payment',
      metadata: {
        manualMpesaEnabled,
        mpesaStkEnabled,
        cardEnabled,
        paystackEnabled,
        codEnabled,
        paybillNumber,
        accountNumber,
      },
    });

    revalidatePath('/admin/settings/payment');
    revalidateTag('settings');
    return { success: true };
  } catch (error) {
    console.error('Failed to save payment settings:', error);
    return { success: false, error: 'Failed to save settings.' };
  }
}
