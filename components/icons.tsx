type P = { className?: string };
const base = (path: React.ReactNode, fill = false) =>
  function Icon({ className = "h-5 w-5" }: P) {
    return (
      <svg viewBox="0 0 24 24" className={className} fill={fill ? "currentColor" : "none"} stroke={fill ? "none" : "currentColor"} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {path}
      </svg>
    );
  };
export const PlayIcon = base(<path d="M7 4l13 8-13 8z" />, true);
export const SearchIcon = base(<><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>);
export const HomeIcon = base(<><path d="M3 11l9-7 9 7" /><path d="M5 10v10h14V10" /></>);
export const ListIcon = base(<><path d="M8 6h13M8 12h13M8 18h13" /><path d="M3 6h.01M3 12h.01M3 18h.01" /></>);
export const UserIcon = base(<><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 5-6 8-6s6.5 2 8 6" /></>);
export const LockIcon = base(<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 018 0v4" /></>);
export const PlusIcon = base(<path d="M12 5v14M5 12h14" />);
export const FilmIcon = base(<><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M7 4v16M17 4v16M3 9h4M3 15h4M17 9h4M17 15h4" /></>);
export const GearIcon = base(<><circle cx="12" cy="12" r="3" /><path d="M19 12a7 7 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14 3h-4l-.5 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 005 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2L10 21h4l.5-2.6a7 7 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z" /></>);
export const PulseIcon = base(<path d="M3 12h4l3-8 4 16 3-8h4" />);
export const LifebuoyIcon = base(<><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="4" /><path d="M5.6 5.6l3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6" /></>);
export const CheckIcon = base(<path d="M5 12l5 5L20 7" />);
export const ArrowUpIcon = base(<path d="M12 19V5M5 12l7-7 7 7" />);
export const ArrowDownIcon = base(<path d="M12 5v14M5 12l7 7 7-7" />);
export const XIcon = base(<path d="M6 6l12 12M18 6L6 18" />);
