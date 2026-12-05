const S = ({ size = 22, width = 2.2, children, fill = 'none', ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke="currentColor" stroke-width={width} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" {...rest}>
    {children}
  </svg>
);

export const Back = (p) => <S width={2.5} {...p}><path d="M15 18l-6-6 6-6" /></S>;
export const Chevron = (p) => <S width={2.5} {...p}><path d="M9 6l6 6-6 6" /></S>;
export const Lock = (p) => <S {...p}><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></S>;
export const Gift = (p) => <S width={2} {...p}><rect x="3" y="8" width="18" height="4" rx="1" /><path d="M12 8v13M5 12v9h14v-9M12 8c-2-4-6-4-6-1.5S10 8 12 8zm0 0c2-4 6-4 6-1.5S14 8 12 8z" /></S>;
export const Check = (p) => <S width={3} {...p}><path d="M5 12.5l4.5 4.5L19 7.5" /></S>;
export const Cross = (p) => <S width={3} {...p}><path d="M6 6l12 12M18 6L6 18" /></S>;
export const Undo = (p) => <S width={2.5} {...p}><path d="M9 14L4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 0 12h-3" /></S>;
export const Grid = (p) => <S {...p}><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /></S>;
export const Chat = (p) => <S {...p}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /></S>;
export const ChatAlert = (p) => <S {...p}><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /><path d="M12 8v4M12 15.5v.01" /></S>;
export const Chart = (p) => <S {...p}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></S>;
export const Sliders = (p) => <S {...p}><path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12" /><circle cx="16" cy="6" r="2" /><circle cx="10" cy="12" r="2" /><circle cx="18" cy="18" r="2" /></S>;
export const Camera = (p) => <S width={2} {...p}><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></S>;
export const Bell = (p) => <S {...p}><path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" /><path d="M10 21h4" /></S>;
export const Plus = (p) => <S width={3} {...p}><path d="M12 5v14M5 12h14" /></S>;
export const Trash = (p) => <S {...p}><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></S>;
export const Logout = (p) => <S {...p}><path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10" /></S>;
export const Clock = (p) => <S {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></S>;
export const Backspace = (p) => <S {...p}><path d="M9 5h11v14H9l-6-7z" /><path d="M12 9.5l5 5M17 9.5l-5 5" /></S>;
export const Phone = (p) => <S {...p}><rect x="6" y="2.5" width="12" height="19" rx="2.5" /><path d="M11 18.5h2" /></S>;
export const Shield = (p) => <S {...p}><path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" /></S>;
export const Download = (p) => <S {...p}><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></S>;
export const Pencil = (p) => <S {...p}><path d="M4 20h4L19 9l-4-4L4 16z" /></S>;

export const Flame = ({ size = 22, ...p }) => (
  <svg class="flame" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...p}>
    <path fill="#FF8A1F" d="M12 2c1.2 3.8 5.5 6 5.5 11a5.5 5.5 0 0 1-11 0c0-2.4 1.1-4 2.4-5.3.3 1.8 1.2 2.9 2.5 3.3.2-3.6-.5-6.1.6-9z" />
  </svg>
);
export const Star = ({ size = 22, color = 'currentColor', ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" {...p}>
    <path fill={color} d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
  </svg>
);
