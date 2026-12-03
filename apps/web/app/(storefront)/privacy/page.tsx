import { CookieConsent } from '@/components/CookieConsent';
import { PolicyPage } from '@/components/policy-page';
import { getStoreSettings } from '@/lib/store';
import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Privacy policy',
  description: 'What personal information we collect, why we collect it, and your rights.',
};

export default async function PrivacyPage() {
  const store = await getStoreSettings();

  return (
    <PolicyPage
      title="Privacy policy"
      intro="What we collect, why we collect it, and what you can ask us to do with it."
    >
      <section className="space-y-3">
        <h2>What we collect</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Your name, phone number, email address and delivery address.</li>
          <li>Your order and payment history with us.</li>
          <li>
            If you shop without signing in, a small cookie keeps your cart and saved items on this
            browser. The shop needs it for the cart to work, so it is set without asking. It is
            removed when you sign in, and your cart and saved items move to your account.
          </li>
          <li>
            Pseudonymous usage data about how the site is browsed: a randomly generated browser
            identifier lets us recognise repeat visits from the same browser, but it is not
            linked to your name or account. We only collect this if you accept tracking when
            asked, and you can decline.
          </li>
        </ul>
        <p>
          We never see or store your M-Pesa PIN. It is entered on your phone and handled by M-Pesa.
        </p>
      </section>

      <section className="space-y-3">
        <h2>Why we collect it</h2>
        <p>
          To process and deliver your orders, to contact you about an order, to handle returns, and
          to understand which products our customers are looking for.
        </p>
      </section>

      <section className="space-y-3">
        <h2>Who we share it with</h2>
        <p>
          We share order details with delivery couriers and payment providers. If you accept
          advertising measurement, we share shopping events with Meta, including products,
          order value, browser and ad click identifiers, IP address and browser information.
          We send hashed email, phone, name and account identifiers so Meta can match a
          confirmed purchase to an ad. Your choice at checkout applies to that order.
        </p>
      </section>

      <section className="space-y-3">
        <h2>Your rights</h2>
        <CookieConsent preferences />
        <p>
          You can ask us for a copy of the information we hold about you, ask us to correct it, or
          ask us to delete your account. Note that we keep order records where the law requires it,
          even after an account is closed.
        </p>
        <p>
          To make a request, email {store.email} or call {store.phone}.
        </p>
      </section>
    </PolicyPage>
  );
}
