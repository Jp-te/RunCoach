import Conversation from '../../components/Conversation';
import NoAthleteRecord from '../../components/NoAthleteRecord';
import { PageHeader } from '../../components/ui/Misc';
import { useMe } from './useMe';

export default function Messages() {
  const { athlete } = useMe();
  if (!athlete) return <NoAthleteRecord />;
  return (
    <div>
      <div className="hidden lg:block">
        <PageHeader title="Mensagens" subtitle="Orientações e avisos do seu professor." />
      </div>
      <div className="card flex h-[calc(100dvh-9.5rem)] flex-col overflow-hidden p-0 lg:h-[70vh]">
        <div className="flex items-center gap-3 border-b border-gray-200 px-4 py-3 dark:border-gray-800">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-500 font-display text-xl text-on-brand" aria-hidden>P</span>
          <div className="min-w-0">
            <p className="font-display text-2xl leading-none tracking-wide">SEU PROFESSOR</p>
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
