/**
 * The WhatsApp mark, drawn inline so it needs no outside image request.
 * Rendered in WhatsApp's own brand colours (green badge, white glyph)
 * rather than inheriting the surrounding text colour, so it reads as the
 * real WhatsApp mark at a glance rather than a generic chat icon, whatever
 * colour button it sits on.
 *
 * Shared by the product cards and the saved-items pages so the ordering
 * buttons across the shop carry exactly the same mark.
 */
export function WhatsAppIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <rect x="0" y="0" width="24" height="24" rx="6" fill="#25D366" />
      <path
        fill="#FFFFFF"
        d="M12.04 2a9.9 9.9 0 0 0-8.5 15l-1.4 5 5.2-1.36A9.93 9.93 0 1 0 12.04 2Zm0 18.1a8.2 8.2 0 0 1-4.17-1.15l-.3-.18-3.08.81.82-3-.2-.31a8.18 8.18 0 1 1 6.93 3.83Zm4.49-6.13c-.25-.12-1.46-.72-1.69-.8-.22-.08-.39-.12-.55.12-.16.25-.63.8-.78.97-.14.16-.29.18-.53.06a6.7 6.7 0 0 1-1.97-1.22 7.4 7.4 0 0 1-1.37-1.7c-.14-.25 0-.38.11-.5.11-.11.25-.29.37-.43.12-.15.16-.25.25-.41.08-.17.04-.31-.02-.43-.06-.13-.55-1.34-.76-1.83-.2-.48-.4-.42-.55-.42h-.47a.9.9 0 0 0-.65.31 2.75 2.75 0 0 0-.86 2.04 4.78 4.78 0 0 0 1 2.53 10.9 10.9 0 0 0 4.18 3.7c.58.25 1.04.4 1.4.51.58.19 1.12.16 1.54.1.47-.07 1.46-.6 1.66-1.18.2-.57.2-1.07.15-1.17-.06-.1-.22-.17-.47-.29Z"
      />
    </svg>
  );
}
