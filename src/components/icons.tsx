import {
  Zap,
  Droplets,
  Wifi,
  Smartphone,
  Home,
  Landmark,
  HandHeart,
  Package,
  Wallet,
  CreditCard,
  TrendingUp,
  Shirt,
  Briefcase,
  ShoppingBasket,
  Star,
  Car,
  Heart,
  GraduationCap,
  ShoppingCart,
  Dumbbell,
  type LucideIcon,
} from 'lucide-react';
import type { BillType, FixedExpenseCategory, OtherBillIcon } from '@/lib/types';

export const billTypeIcons: Record<BillType, LucideIcon> = {
  electricity: Zap,
  water: Droplets,
  internet: Wifi,
  phone: Smartphone,
  rent: Home,
  bank_interest: Landmark,
  charity: HandHeart,
  other: Package,
};

export const otherIconMap: Record<OtherBillIcon, LucideIcon> = {
  star: Star,
  car: Car,
  heart: Heart,
  school: GraduationCap,
  cart: ShoppingCart,
  sport: Dumbbell,
};

export const fixedExpenseIcons: Record<FixedExpenseCategory, LucideIcon> = {
  food: ShoppingBasket,
  work: Briefcase,
  clothes: Shirt,
};

export function BillTypeIcon({
  type,
  icon,
  className = 'w-5 h-5',
}: {
  type: BillType;
  icon?: OtherBillIcon | null;
  className?: string;
}) {
  const Icon = type === 'other' && icon ? otherIconMap[icon] : billTypeIcons[type];
  return <Icon className={className} />;
}

export { Wallet as TotalIcon, CreditCard as TotalDebtIcon, TrendingUp as TrendIcon };
