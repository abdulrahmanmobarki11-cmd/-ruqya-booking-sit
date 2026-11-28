/** زر «موقع الرقية على الخريطة» — يفتح الرابط في تطبيق الخرائط. */
export function MapButton({ url, label, className = "btn btn-secondary btn-block" }: { url: string; label: string; className?: string }) {
  if (!url) return null;
  return (
    <a className={className} href={url} target="_blank" rel="noopener noreferrer">
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" /></svg>
      {label}
    </a>
  );
}
