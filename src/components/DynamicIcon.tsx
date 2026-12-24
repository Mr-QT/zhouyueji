import React from 'react';
import {
  Croissant, Utensils, Soup, Coffee, Apple,
  ShoppingBag, TrainFront, Shirt, Gamepad2, Smartphone,
  Home, HeartPulse, Gift, BookOpen, Dumbbell,
  Repeat, Sparkles, Bot, Cpu, Tv,
  Music, Cloud, Film, HardDrive, Code2,
  Wifi, Zap, PiggyBank, Wallet, Coins,
  Briefcase, RotateCcw, PlusCircle, MoreHorizontal, Plane, Cat, Scissors,
  LucideProps
} from 'lucide-react';

const ICON_MAP: Record<string, React.FC<LucideProps>> = {
  Croissant, Utensils, Soup, Coffee, Apple,
  ShoppingBag, TrainFront, Shirt, Gamepad2, Smartphone,
  Home, HeartPulse, Gift, BookOpen, Dumbbell,
  Repeat, Sparkles, Bot, Cpu, Tv,
  Music, Cloud, Film, HardDrive, Code2,
  Wifi, Zap, PiggyBank, Wallet, Coins,
  Briefcase, RotateCcw, PlusCircle, MoreHorizontal, Plane, Cat, Scissors,
};

interface Props extends LucideProps {
  name: string;
}

export const DynamicIcon: React.FC<Props> = ({ name, ...props }) => {
  const IconComp = ICON_MAP[name] || MoreHorizontal;
  return <IconComp {...props} />;
};
