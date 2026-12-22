import {
  Zap,
  Droplets,
  Wifi,
  Smartphone,
  Home,
  Landmark,
  HandHeart,
  Package,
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
import type { BillType, OtherBillIcon } from '@/lib/types';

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

export const fixedExpenseIcons: Record<'food' | 'work' | 'clothes', LucideIcon> = {
  food: ShoppingBasket,
  work: Briefcase,
  clothes: Shirt,
};
