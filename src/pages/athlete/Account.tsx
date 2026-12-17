import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, LogOut } from 'lucide-react';
import { downloadMyData } from '../../services/exportData';
import { useToast } from '../../contexts/ToastContext';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';
import { InstallInstructions } from '../Install';
import PasswordCard from '../../components/PasswordCard';
import AccentPicker from '../../components/AccentPicker';
import AvatarUploader from '../../components/AvatarUploader';
import PushCard from '../../components/PushCard';
import { Button } from '../../components/ui/Button';
import { PageHeader, Section } from '../../components/ui/Misc';
import { formatDateBR, ageFrom } from '../../utils/format';
import { experienceLabel } from '../../utils/constants';

export default function Account() {
  const { profile, athlete, signOut } = useAuth();
  const { theme, toggle } = useTheme();
  const toast = useToast();
  const [exporting, setExporting] = useState(false);
  const exportar = async () => {
    if (!athlete || !profile) return;
    setExporting(true);
    try { await downloadMyData(athlete.id, profile.email); }
    catch { toast.error('Não foi possível baixar seus dados. Tente de novo.'); }
    finally { setExporting(false); }
  };
  return (
    <div className="space-y-5">
      <PageHeader title="Minha conta" />
      <Section title="Meus dados">
        {profile && <div className="mb-4"><AvatarUploader userId={profile.id} name={athlete?.full_name ?? profile.full_name ?? ''} /></div>}
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div><dt className="text-xs text-gray-500">Nome</dt><dd className="font-semibold">{athlete?.full_name ?? profile?.full_name}</dd></div>
          <div><dt className="text-xs text-gray-500">E-mail</dt><dd className="font-semibold">{profile?.email}</dd></div>
          {athlete && <>
            <div><dt className="text-xs text-gray-500">Na assessoria desde</dt><dd className="font-semibold">{formatDateBR(athlete.start_date)}</dd></div>
            <div><dt className="text-xs text-gray-500">Idade</dt><dd className="font-semibold">{ageFrom(athlete.birth_date) ?? '—'}</dd></div>
            <div><dt className="text-xs text-gray-500">Nível</dt><dd className="font-semibold">{experienceLabel(athlete.experience_level)}</dd></div>
            <div><dt className="text-xs text-gray-500">Objetivos</dt><dd>{athlete.goals || '—'}</dd></div>
          </>}
        </dl>
        <p className="mt-3 text-xs text-gray-500">Para corrigir seus dados cadastrais, fale com o seu professor.</p>
      </Section>
      <Section title="Aparência">
        <div className="space-y-4">
          <Button variant="secondary" onClick={toggle}>Tema: {theme === 'dark' ? 'escuro' : 'claro'} (alternar)</Button>
          <div>
            <p className="label">Cor do aplicativo</p>
            <AccentPicker />
            <p className="mt-2 text-xs text-gray-500">A escolha fica salva na sua conta e vale em todos os aparelhos.</p>
          </div>
        </div>
      </Section>
      <PushCard />
      <PasswordCard />
      {athlete && (
        <Section title="Privacidade e dados">
          <p className="mb-3 text-sm text-gray-600 dark:text-gray-400">Baixe uma cópia de tudo o que está registrado em seu nome.</p>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" disabled={exporting} onClick={() => void exportar()}><Download size={16} /> {exporting ? 'Gerando…' : 'Baixar meus dados'}</Button>
            <Link to="/privacidade" className="text-sm font-medium text-brand-600 hover:underline dark:text-brand-400">Aviso de privacidade</Link>
          </div>
        </Section>
      )}
      <Section title="Instalar como aplicativo"><InstallInstructions /></Section>
      <Button variant="secondary" onClick={() => void signOut()}><LogOut size={16} /> Sair da conta</Button>
    </div>
  );
}
