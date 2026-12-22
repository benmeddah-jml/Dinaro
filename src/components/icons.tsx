import {
  Wallet,
  CreditCard,
  TrendingUp,
} from 'lucide-react';
import type { BillType, OtherBillIcon } from '@/lib/types';
import { billTypeIcons, otherIconMap } from './iconMaps';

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
