import React from 'react';
import {
  Croissant, Utensils, Soup, Coffee, Apple, Pizza, IceCream,
  Sandwich, CupSoda, Beer, Cake, Flame,
  Droplets, ShoppingBag, ShoppingCart, Package, Shirt, Scissors,
  Umbrella, Key, Home, Bed, Bath, WashingMachine,
  GraduationCap, BookOpen, PenTool, Library, Printer, NotebookPen, Briefcase,
  Bot, Brain, Cpu, Code2, Server, Globe, Wifi, Zap,
  Smartphone, Laptop, HardDrive, Headphones, Camera, Cloud,
  TrainFront, Bus, Car, Bike, Plane, MapPin, Compass,
  Gamepad2, Tv, Film, Music, Ticket, Dumbbell, HeartPulse,
  Pill, Stethoscope, Gift, Heart, Users, Cat, Dog,
  CreditCard, Wallet, Coins, PiggyBank, Repeat, Sparkles, Star,
  RotateCcw, PlusCircle, MoreHorizontal,
  LucideProps
} from 'lucide-react';

const ICON_MAP: Record<string, React.FC<LucideProps>> = {
  Croissant, Utensils, Soup, Coffee, Apple, Pizza, IceCream,
  Sandwich, CupSoda, Beer, Cake, Flame,
  Droplets, ShoppingBag, ShoppingCart, Package, Shirt, Scissors,
  Umbrella, Key, Home, Bed, Bath, WashingMachine,
  GraduationCap, BookOpen, PenTool, Library, Printer, NotebookPen, Briefcase,
  Bot, Brain, Cpu, Code2, Server, Globe, Wifi, Zap,
  Smartphone, Laptop, HardDrive, Headphones, Camera, Cloud,
  TrainFront, Bus, Car, Bike, Plane, MapPin, Compass,
  Gamepad2, Tv, Film, Music, Ticket, Dumbbell, HeartPulse,
  Pill, Stethoscope, Gift, Heart, Users, Cat, Dog,
  CreditCard, Wallet, Coins, PiggyBank, Repeat, Sparkles, Star,
  RotateCcw, PlusCircle, MoreHorizontal,
};

interface Props extends LucideProps {
  name: string;
}

export const DynamicIcon: React.FC<Props> = ({ name, ...props }) => {
  const IconComp = ICON_MAP[name] || MoreHorizontal;
  return <IconComp {...props} />;
};
