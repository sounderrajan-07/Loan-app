import React from 'react';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import {
  faChartLine,
  faCircleExclamation,
  faTriangleExclamation,
  faArrowLeft,
  faArrowRight,
  faCircleArrowRight,
  faArrowUpRightFromSquare,
  faChartColumn,
  faBell,
  faBuilding,
  faCalculator,
  faCalendar,
  faCalendarDays,
  faCheck,
  faCircleCheck,
  faChevronDown,
  faChevronLeft,
  faChevronRight,
  faClipboardCheck,
  faClock,
  faCopy,
  faDatabase,
  faDownload,
  faUpRightFromSquare,
  faEye,
  faFileExcel,
  faFileLines,
  faCodeBranch,
  faInbox,
  faIndianRupeeSign,
  faCircleInfo,
  faKey,
  faLayerGroup,
  faTableCellsLarge,
  faLock,
  faRightFromBracket,
  faLocationDot,
  faBars,
  faCommentDots,
  faDesktop,
  faMoon,
  faPen,
  faPhone,
  faPhoneVolume,
  faPlus,
  faReceipt,
  faArrowsRotate,
  faRotateLeft,
  faMagnifyingGlass,
  faPaperPlane,
  faGear,
  faShield,
  faShieldHalved,
  faUserShield,
  faSun,
  faTrash,
  faArrowTrendUp,
  faUser,
  faUserCheck,
  faUserPlus,
  faUserSlash,
  faUsers,
  faWallet,
  faXmark,
  faCircleXmark,
} from '@fortawesome/free-solid-svg-icons';

function makeFaIcon(icon) {
  return function FaIcon({ size = 16, strokeWidth: _sw, className = '', style, ...rest }) {
    return (
      <FontAwesomeIcon
        icon={icon}
        fixedWidth
        className={className}
        style={{ fontSize: size, width: `var(--fa-icon-width, ${size}px)`, height: `var(--fa-icon-height, ${size}px)`, flexShrink: 0, ...style }}
        {...rest}
      />
    );
  };
}

export const Activity = makeFaIcon(faChartLine);
export const AlertCircle = makeFaIcon(faCircleExclamation);
export const AlertTriangle = makeFaIcon(faTriangleExclamation);
export const ArrowLeft = makeFaIcon(faArrowLeft);
export const ArrowRight = makeFaIcon(faArrowRight);
export const ArrowRightCircle = makeFaIcon(faCircleArrowRight);
export const ArrowUpRight = makeFaIcon(faArrowUpRightFromSquare);
export const BarChart3 = makeFaIcon(faChartColumn);
export const Bell = makeFaIcon(faBell);
export const Building2 = makeFaIcon(faBuilding);
export const Calculator = makeFaIcon(faCalculator);
export const Calendar = makeFaIcon(faCalendar);
export const CalendarClock = makeFaIcon(faCalendarDays);
export const Check = makeFaIcon(faCheck);
export const CheckCircle2 = makeFaIcon(faCircleCheck);
export const ChevronDown = makeFaIcon(faChevronDown);
export const ChevronLeft = makeFaIcon(faChevronLeft);
export const ChevronRight = makeFaIcon(faChevronRight);
export const ClipboardCheck = makeFaIcon(faClipboardCheck);
export const Clock = makeFaIcon(faClock);
export const Copy = makeFaIcon(faCopy);
export const Database = makeFaIcon(faDatabase);
export const Download = makeFaIcon(faDownload);
export const ExternalLink = makeFaIcon(faUpRightFromSquare);
export const Eye = makeFaIcon(faEye);
export const FileSpreadsheet = makeFaIcon(faFileExcel);
export const FileText = makeFaIcon(faFileLines);
export const GitBranch = makeFaIcon(faCodeBranch);
export const Inbox = makeFaIcon(faInbox);
export const IndianRupee = makeFaIcon(faIndianRupeeSign);
export const Info = makeFaIcon(faCircleInfo);
export const KeyRound = makeFaIcon(faKey);
export const Layers = makeFaIcon(faLayerGroup);
export const LayoutDashboard = makeFaIcon(faTableCellsLarge);
export function PanelLeft({ size = 18, className = '', style, ...rest }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={{ flexShrink: 0, ...style }}
      aria-hidden="true"
      {...rest}
    >
      <rect width="18" height="18" x="3" y="3" rx="2" />
      <path d="M9 3v18" />
    </svg>
  );
}
export const Lock = makeFaIcon(faLock);
export const LogOut = makeFaIcon(faRightFromBracket);
export const MapPin = makeFaIcon(faLocationDot);
export const Menu = makeFaIcon(faBars);
export const MessageSquare = makeFaIcon(faCommentDots);
export const Monitor = makeFaIcon(faDesktop);
export const Moon = makeFaIcon(faMoon);
export const Pencil = makeFaIcon(faPen);
export const Phone = makeFaIcon(faPhone);
export const PhoneCall = makeFaIcon(faPhoneVolume);
export const Plus = makeFaIcon(faPlus);
export const Receipt = makeFaIcon(faReceipt);
export const RefreshCw = makeFaIcon(faArrowsRotate);
export const RotateCcw = makeFaIcon(faRotateLeft);
export const Search = makeFaIcon(faMagnifyingGlass);
export const Send = makeFaIcon(faPaperPlane);
export const Settings = makeFaIcon(faGear);
export const Shield = makeFaIcon(faShield);
export const ShieldAlert = makeFaIcon(faShieldHalved);
export const ShieldCheck = makeFaIcon(faUserShield);
export const Sun = makeFaIcon(faSun);
export const Trash2 = makeFaIcon(faTrash);
export const TrendingUp = makeFaIcon(faArrowTrendUp);
export const User = makeFaIcon(faUser);
export const UserCheck = makeFaIcon(faUserCheck);
export const UserPlus = makeFaIcon(faUserPlus);
export const UserX = makeFaIcon(faUserSlash);
export const Users = makeFaIcon(faUsers);
export const Wallet = makeFaIcon(faWallet);
export const X = makeFaIcon(faXmark);
export const XCircle = makeFaIcon(faCircleXmark);
