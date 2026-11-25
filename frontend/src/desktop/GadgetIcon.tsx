import React from 'react';
import {
  Box,
  Calculator,
  CheckSquare,
  Code2,
  Cpu,
  Database,
  FileCheck2,
  FileText,
  FolderKanban,
  Globe,
  Kanban,
  Layers,
  ListTodo,
  PenLine,
  Receipt,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Table,
  Terminal,
  Wrench,
  type LucideProps,
} from 'lucide-react';

const ICON_MAP: Record<string, React.ComponentType<LucideProps>> = {
  receipt: Receipt,
  penline: PenLine,
  edit: PenLine,
  scale: Scale,
  shield: ShieldCheck,
  shieldcheck: ShieldCheck,
  shieldalert: ShieldAlert,
  filecheck: FileCheck2,
  filetext: FileText,
  kanban: Kanban,
  folderkanban: FolderKanban,
  listtodo: ListTodo,
  checksquare: CheckSquare,
  calculator: Calculator,
  code: Code2,
  code2: Code2,
  cpu: Cpu,
  database: Database,
  layers: Layers,
  table: Table,
  terminal: Terminal,
  wrench: Wrench,
  sliders: Sliders,
  globe: Globe,
  box: Box,
};

export interface GadgetIconProps extends LucideProps {
  name: string;
}

export const GadgetIcon: React.FC<GadgetIconProps> = ({
  name,
  size = 18,
  strokeWidth = 1.5,
  className,
  ...rest
}) => {
  const key = (name || 'box').toLowerCase().replace(/[^a-z0-9]/g, '');
  const IconComp = ICON_MAP[key] ?? Box;
  return <IconComp size={size} strokeWidth={strokeWidth} className={className} {...rest} />;
};
