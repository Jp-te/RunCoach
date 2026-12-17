import { useEffect, useState } from 'react';
import Avatar from '../../components/Avatar';
import Conversation from '../../components/Conversation';
import NoAthleteRecord from '../../components/NoAthleteRecord';
import { PageHeader } from '../../components/ui/Misc';
import { supabase } from '../../integrations/supabase/client';
import { useMe } from './useMe';

export default function Messages() {
  const { athlete } = useMe();
  const [profName, setProfName] = useState<string | null>(null);
  const profId = athlete?.professor_id;
  useEffect(() => {
    if (!profId) return;
    let off = false;
    supabase.from('profiles').select('full_name').eq('id', profId).maybeSingle().then(({ data }) => {
      if (!off && data?.full_name) setProfName(data.full_name);
    });
    return () => { off = true; };
  }, [profId]);
  if (!athlete) return <NoAthleteRecord />;
  return (
    <div>
      <div className="hidden lg:block">
        <PageHeader title="Mensagens" subtitle="Orientações e avisos do seu professor." />
      </div>
      <div className="card flex h-[calc(100dvh-9.5rem)] flex-col overflow-hidden p-0 lg:h-[70vh]">
        <div className="flex items-center gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
          <Avatar userId={athlete.professor_id} name={profName ?? 'Professor'} size={40} />
          <div className="min-w-0">
            <p className="truncate font-display text-2xl leading-none tracking-wide">{(profName ?? 'Seu professor').toUpperCase()}</p>
            <p className="mt-0.5 truncate text-xs text-gray-500">Orientações, avisos e dúvidas</p>
          </div>
        </div>
        <div className="min-h-0 flex-1">
          <Conversation athleteId={athlete.id} professorId={athlete.professor_id} isProfessor={false} />
        </div>
      </div>
    </div>
  );
}
