import { useRef, useState } from 'react';
import { FileUp } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import { useAsync } from '../hooks/useAsync';
import { expandTargets, listAthletes, listGroupMembers, listGroups } from '../services/athletes';
import { generateWorkoutsFromPlan, savePlan } from '../services/plans';
import { errorMessage } from '../services/db';
import { extractLines } from '../utils/pdfExtract';
import { parsePlan } from '../utils/planParser';
import { ImportReview, type Draft } from './PlanPanel';
import { TargetPicker } from './TargetPicker';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';
import { Spinner } from './ui/Misc';

/** Importa uma planilha em PDF/foto e envia para um ou mais atletas (ou grupos) de uma vez. */
export default function PdfImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { session } = useAuth();
  const toast = useToast();
  const input = useRef<HTMLInputElement>(null);
  const { data, loading } = useAsync(async () => {
    const [athletes, groups, members] = await Promise.all([listAthletes(), listGroups(), listGroupMembers()]);
    return { athletes, groups, members };
  }, []);
  const [aIds, setAIds] = useState<string[]>([]);
  const [gIds, setGIds] = useState<string[]>([]);
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);

  const ids = data ? expandTargets(aIds, gIds, data.members) : [];

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (input.current) input.current.value = '';
    if (!/\.(pdf|png|jpe?g|webp)$/i.test(file.name) && !/^(application\/pdf|image\/)/.test(file.type)) {
      toast.error('Escolha um PDF ou uma foto (JPG/PNG) da planilha.');
      return;
    }
    setReading(true);
    try {
      const { lines, ocr } = await extractLines(file, (m, f) => setProgress(f !== undefined ? `${m} ${Math.round(f * 100)}%` : m));
      setDraft({ data: parsePlan(lines), file: file.name, ocr });
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setReading(false);
      setProgress('');
    }
  }

  function close() {
    setDraft(null);
    setAIds([]);
    setGIds([]);
    onClose();
  }

  if (draft) {
    return (
      <ImportReview
        draft={draft}
        onClose={() => setDraft(null)}
        onSave={async (planData, startDate, generate) => {
          const pid = session!.user.id;
          let workouts = 0;
          for (const athleteId of ids) {
            const planId = await savePlan(pid, athleteId, planData, draft.file, generate ? startDate : null);
            if (generate) workouts += await generateWorkoutsFromPlan(pid, athleteId, planData, startDate, planId);
          }
          toast.success(generate ? `Planilha enviada para ${ids.length} atleta(s): ${workouts} treinos agendados em “Treinos”.` : `Planilha salva para ${ids.length} atleta(s), sem agendar treinos.`);
          close();
        }}
      />
    );
  }

  return (
    <Modal open={open} title="Importar planilha em PDF" onClose={close}>
      <p className="mb-3 text-sm text-gray-600 dark:text-gray-300">
        1) Escolha quem vai receber. 2) Selecione o PDF (ou uma foto) da planilha. 3) Confira o que foi lido e envie: os treinos aparecem em “Treinos” de cada atleta e eles são avisados.
      </p>
      {loading || !data ? <Spinner /> : (
        <div className="space-y-4">
          <TargetPicker athletes={data.athletes} groups={data.groups} athleteIds={aIds} groupIds={gIds} onChange={(a, g) => { setAIds(a); setGIds(g); }} />
          <p className="text-sm text-gray-500">{ids.length} atleta(s) selecionado(s).</p>
          <input ref={input} type="file" accept="application/pdf,.pdf,image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} aria-label="Selecionar PDF ou foto da planilha" />
          {reading && <p className="rounded-[14px] bg-brand-50 p-3 text-sm text-brand-700 dark:bg-brand-500/10 dark:text-brand-300" role="status">{progress || 'Lendo o arquivo…'} (foto ou PDF escaneado: a leitura por OCR pode levar de 10 a 60 segundos)</p>}
          <Button className="w-full" onClick={() => input.current?.click()} loading={reading} disabled={ids.length === 0}>
            <FileUp size={16} aria-hidden /> Escolher PDF ou foto
          </Button>
        </div>
      )}
    </Modal>
  );
}
