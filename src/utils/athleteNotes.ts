import { AthleteNote, AthleteNoteColor, Student } from '../types';

export interface AthleteNoteColorMeta {
  id: AthleteNoteColor;
  label: string;
  hex: string;
  dotClass: string;
  cardClass: string;
  badgeClass: string;
  accentBarClass: string;
}

export const ATHLETE_NOTE_COLOR_LIST: AthleteNoteColorMeta[] = [
  {
    id: 'gold',
    label: 'Destaque',
    hex: '#d9ac3c',
    dotClass: 'bg-[#d9ac3c]',
    cardClass: 'bg-[#211909]/85 border-[#d9ac3c]/60',
    badgeClass: 'bg-[#d9ac3c]/20 text-[#f5d57a] border-[#d9ac3c]/50',
    accentBarClass: 'bg-[#d9ac3c]',
  },
  {
    id: 'green',
    label: 'Evolução',
    hex: '#34d399',
    dotClass: 'bg-emerald-400',
    cardClass: 'bg-[#0b2017]/85 border-emerald-500/55',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/50',
    accentBarClass: 'bg-emerald-400',
  },
  {
    id: 'blue',
    label: 'Técnica',
    hex: '#60a5fa',
    dotClass: 'bg-sky-400',
    cardClass: 'bg-[#0c1a29]/85 border-sky-500/55',
    badgeClass: 'bg-sky-500/20 text-sky-300 border-sky-500/50',
    accentBarClass: 'bg-sky-400',
  },
  {
    id: 'amber',
    label: 'Atenção',
    hex: '#fb923c',
    dotClass: 'bg-orange-400',
    cardClass: 'bg-[#261509]/85 border-orange-500/60',
    badgeClass: 'bg-orange-500/20 text-orange-300 border-orange-500/50',
    accentBarClass: 'bg-orange-400',
  },
  {
    id: 'red',
    label: 'Cuidado / Lesão',
    hex: '#f87171',
    dotClass: 'bg-red-500',
    cardClass: 'bg-[#280e0e]/85 border-red-500/65',
    badgeClass: 'bg-red-500/20 text-red-300 border-red-500/55',
    accentBarClass: 'bg-red-500',
  },
  {
    id: 'purple',
    label: 'Estratégia',
    hex: '#c084fc',
    dotClass: 'bg-purple-400',
    cardClass: 'bg-[#1c1028]/85 border-purple-500/55',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/50',
    accentBarClass: 'bg-purple-400',
  },
];

export const ATHLETE_NOTE_COLOR_MAP: Record<AthleteNoteColor, AthleteNoteColorMeta> =
  ATHLETE_NOTE_COLOR_LIST.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<AthleteNoteColor, AthleteNoteColorMeta>);

export const getAthleteNoteColorMeta = (color?: AthleteNoteColor): AthleteNoteColorMeta => {
  return (color && ATHLETE_NOTE_COLOR_MAP[color]) || ATHLETE_NOTE_COLOR_MAP.gold;
};

export const sortAthleteNotes = (notes: AthleteNote[] = []): AthleteNote[] => {
  return [...notes].sort((a, b) => {
    const pinDiff = (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
    if (pinDiff !== 0) return pinDiff;
    const dateA = a.updatedAt || a.createdAt || '';
    const dateB = b.updatedAt || b.createdAt || '';
    return dateB.localeCompare(dateA);
  });
};

export const getVisibleAthleteNotes = (
  student: Student,
  viewerRole: 'c' | 'a'
): AthleteNote[] => {
  const all = sortAthleteNotes(student.athleteNotes || []);
  if (viewerRole === 'c') return all;
  return all.filter((n) => n.visibleToStudent !== false);
};
