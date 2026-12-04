'use client';

import { useI18n, type Locale } from '@/lib/i18n';

function FlagVN() {
  return (
    <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
      <rect width="24" height="16" fill="#DA251D" />
      <polygon
        points="12,3 13.4,7.2 17.8,7.2 14.2,9.8 15.6,14 12,11.4 8.4,14 9.8,9.8 6.2,7.2 10.6,7.2"
        fill="#FFFF00"
      />
    </svg>
  );
}

function FlagUS() {
  return (
    <svg viewBox="0 0 24 16" className="w-4 h-3 rounded-[2px] shrink-0" aria-hidden="true">
      <rect width="24" height="16" fill="#FFFFFF" />
      <rect y="0" width="24" height="2.3" fill="#B22234" />
      <rect y="4.6" width="24" height="2.3" fill="#B22234" />
      <rect y="9.2" width="24" height="2.3" fill="#B22234" />
      <rect y="13.8" width="24" height="2.2" fill="#B22234" />
      <rect width="11" height="9.2" fill="#3C3B6E" />
      <circle cx="3" cy="2.5" r="0.8" fill="#FFFFFF" />
      <circle cx="5.5" cy="2.5" r="0.8" fill="#FFFFFF" />
      <circle cx="8" cy="2.5" r="0.8" fill="#FFFFFF" />
      <circle cx="4.2" cy="4.8" r="0.8" fill="#FFFFFF" />
      <circle cx="6.8" cy="4.8" r="0.8" fill="#FFFFFF" />
      <circle cx="3" cy="7" r="0.8" fill="#FFFFFF" />
      <circle cx="5.5" cy="7" r="0.8" fill="#FFFFFF" />
      <circle cx="8" cy="7" r="0.8" fill="#FFFFFF" />
    </svg>
  );
}

export function LanguageSwitcher() {
  const { locale, setLocale } = useI18n();

  const options: { id: Locale; label: string; title: string; Flag: typeof FlagVN }[] = [
    { id: 'vi', label: 'VI', title: 'Tiếng Việt', Flag: FlagVN },
    { id: 'en', label: 'EN', title: 'English', Flag: FlagUS },
  ];

  return (
    <div
      role="group"
      aria-label="Language / Ngôn ngữ"
      className="shrink-0 h-10 p-1 rounded-xl bg-[#1B1B30] border border-[#312E81] flex items-center gap-1"
    >
      {options.map(({ id, label, title, Flag }) => {
        const active = locale === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => setLocale(id)}
            title={title}
            aria-pressed={active}
            className={`h-full px-2 rounded-lg text-[11px] font-semibold flex items-center gap-1.5 transition cursor-pointer ${
              active
                ? 'bg-[#22C55E]/20 text-[#22C55E] border border-[#22C55E]/40'
                : 'text-[#94A3B8] hover:text-[#F8FAFC]'
            }`}
          >
            <Flag />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
}
