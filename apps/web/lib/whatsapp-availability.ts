import { buildWhatsAppLink } from '@repo/utils';

/**
 * The WhatsApp messages a shopper sends about a product.
 *
 * Every one of them carries the product's absolute URL on a line of its own.
 * That is not decoration: it is the only way the shop knows which product a
 * chat is about, and WhatsApp builds its preview from the first URL it finds,
 * so a bare URL on its own line is what makes the product's picture, name and
 * price appear in the chat. A message without it arrives as plain text and
 * the shopper has to describe what they were looking at.
 */

/**
 * Places an order. This is the one action on a product while the shop is in
 * WhatsApp ordering mode, so it opens with the shopper's intent and closes by
 * asking whether the item is there, which is the question staff answer first.
 */
export function buildAvailabilityLink({
  phone,
  productName,
  variant,
  price,
  productUrl,
}: {
  phone: string;
  productName: string;
  variant?: string;
  price: string;
  productUrl: string;
}): string {
  const message = [
    'Hi, I would like to order this item:',
    '',
    productName,
    ...(variant ? [variant] : []),
    `Price per item: ${price}`,
    productUrl,
    '',
    'Is it available?',
  ].join('\n');

  return buildWhatsAppLink(phone, message);
}

/**
 * A general question about a product, from the "Ask on WhatsApp" button that
 * sits beside Add to cart while the shop takes orders on the website.
 */
export function buildProductEnquiryLink({
  phone,
  productName,
  brandName,
  variant,
  price,
  productUrl,
}: {
  phone: string;
  productName: string;
  brandName?: string;
  variant?: string;
  price: string;
  productUrl: string;
}): string {
  const message = [
    `Hi! I'm interested in: ${productName}${brandName ? ` (${brandName})` : ''}`,
    ...(variant ? [variant] : []),
    `Price: ${price}`,
    productUrl,
  ].join('\n');

  return buildWhatsAppLink(phone, message);
}
