const paths = {
  play: <path d="M7 4.5v15l12-7.5z" fill="currentColor" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5M12 7.5v.01" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></>,
  film: <><rect x="3.5" y="5" width="17" height="14" rx="1.5" /><path d="M8 5v14M16 5v14M3.5 12h17" /></>,
  bookmark: <path d="M6.5 4.5h11v15L12 15.5l-5.5 4z" />,
  folder: <path d="M3.5 6.500a1 1 0 0 1 1-1h5l2 2.500h8a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" />,
  inbox: <path d="M4 13.500 6.500 5h11l2.500 8.500V19H4zM4 13.500h4.500l1.200 2.500h4.600l1.200-2.500H20" />,
  home: <path d="M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4z" />,
  tv: <><rect x="3.5" y="5" width="17" height="11.5" rx="2" /><path d="M8.5 20h7" /></>,
  star: <path d="m12 3.6 2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" fill="currentColor" />,
  sliders: <><path d="M4 8h8M17 8h3M4 16h3M12 16h8" /><circle cx="14.500" cy="8" r="2.500" /><circle cx="9.500" cy="16" r="2.500" /></>,
  dashboard: <><rect x="4" y="4" width="7" height="9" rx="1.500" /><rect x="14" y="4" width="6" height="5" rx="1.500" /><rect x="14" y="12" width="6" height="8" rx="1.500" /><rect x="4" y="16" width="7" height="4" rx="1.500" /></>,
  signOut: <path d="M10 4.500H5.500v15H10M10 12h10M16.500 8.500 20 12l-3.500 3.500" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  left: <path d="m15 5-7 7 7 7" />,
  right: <path d="m9 5 7 7-7 7" />,
};

export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
