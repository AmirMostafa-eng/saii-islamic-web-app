import type { LucideProps } from "lucide-react";
import {
  ArrowRight,
  Bell,
  BookOpen,
  CalendarDays,
  ChevronRight,
  Clock,
  Compass,
  House,
  MapPin,
  Moon,
  Play,
  Search,
  Settings,
  Sparkles,
  Sun,
} from "lucide-react";

const icons = {
  home: House,
  clock: Clock,
  compass: Compass,
  book: BookOpen,
  sparkles: Sparkles,
  moon: Moon,
  sun: Sun,
  search: Search,
  bell: Bell,
  pin: MapPin,
  arrow: ArrowRight,
  play: Play,
  calendar: CalendarDays,
  location: MapPin,
  chevron: ChevronRight,
  settings: Settings,
};

type IconName = keyof typeof icons;

export function Icon({ name, ...props }: LucideProps & { name: IconName }) {
  const Component = icons[name];
  return <Component aria-hidden="true" strokeWidth={1.75} {...props} />;
}
