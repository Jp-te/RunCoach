import { GraduationCap, LayoutDashboard, ScrollText, Users } from 'lucide-react';
import { AppShell, type NavItem } from './AppShell';

export const adminNav: NavItem[] = [
  { to: '/admin', label: 'Visão geral', short: 'Início', icon: <LayoutDashboard size={18} />, end: true },
  { to: '/admin/professores', label: 'Professores', short: 'Professores', icon: <GraduationCap size={18} /> },
  { to: '/admin/alunos', label: 'Alunos', icon: <Users size={18} /> },
  { to: '/admin/auditoria', label: 'Auditoria', icon: <ScrollText size={18} /> },
];

export default function AdminLayout() {
  return <AppShell items={adminNav} roleLabel="Administrador" mobileTabs={adminNav.map((i) => i.to)} wide />;
}
