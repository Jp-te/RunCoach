import { useState, type FormEvent } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { useToast } from '../../contexts/ToastContext';
import { addAthlete, addProfessor, deleteAthlete, transferAthlete, type AdminAthlete, type AdminProfile } from '../../services/admin';
import { errorMessage } from '../../services/db';

interface Base { onClose: () => void; onDone: () => void }

export function TransferDialog({ athlete, professors, onClose, onDone }: Base & { athlete: AdminAthlete; professors: AdminProfile[] }) {
  const toast = useToast();
  const options = professors.filter((p) => p.id !== athlete.professor_id);
  const [to, setTo] = useState(options[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await transferAthlete(athlete.id, to);
      toast.success(`${athlete.full_name} agora é de outro professor (${r.treinos} treinos e ${r.mensagens} mensagens movidos).`);
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open title={`Trocar professor · ${athlete.full_name}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Novo professor">
          <select className="input" value={to} onChange={(e) => setTo(e.target.value)} required>
            {options.length === 0 && <option value="">Nenhum outro professor</option>}
            {options.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}
          </select>
        </Field>
        <ul className="list-disc space-y-1 pl-5 text-xs text-gray-600 dark:text-gray-300">
          <li>Vão para o novo professor: cadastro, treinos, registros, resultados, mensagens, calendário, anotações e planos deste aluno.</li>
          <li>O histórico continua do aluno e ele segue treinando sem perder nada.</li>
          <li>Ficam com o professor antigo: planilhas-modelo e dados de TAF (presos às provas dele). A categoria do aluno é limpa.</li>
          <li>A troca fica registrada na auditoria.</li>
        </ul>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy} disabled={!to}>Trocar professor</Button>
        </div>
      </form>
    </Modal>
  );
}

export function NewAthleteDialog({ professors, defaultProfessor, onClose, onDone }: Base & { professors: AdminProfile[]; defaultProfessor?: string }) {
  const toast = useToast();
  const [prof, setProf] = useState(defaultProfessor || professors[0]?.id || '');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await addAthlete(prof, name, email);
      toast.success('Aluno cadastrado. Ele cria a conta no app com este e-mail.');
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open title="Novo aluno" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Professor responsável">
          <select className="input" value={prof} onChange={(e) => setProf(e.target.value)} required>
            {professors.map((p) => <option key={p.id} value={p.id}>{p.full_name || p.email}</option>)}
          </select>
        </Field>
        <Field label="Nome"><input className="input" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} /></Field>
        <Field label="E-mail" hint="O aluno usa este e-mail para criar a conta e a senha dele no app."><input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy} disabled={!prof}>Cadastrar aluno</Button>
        </div>
      </form>
    </Modal>
  );
}

export function NewProfessorDialog({ onClose, onDone }: Base) {
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await addProfessor(email);
      toast.success('E-mail autorizado. A pessoa cria a conta no app com este e-mail e vira professor.');
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open title="Novo professor" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="E-mail do professor" hint="Depois de autorizado, ele cria a própria senha pela tela de cadastro do app e recebe o e-mail de confirmação.">
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" loading={busy}>Autorizar professor</Button>
        </div>
      </form>
    </Modal>
  );
}

export function DeleteAthleteDialog({ athlete, onClose, onDone }: Base & { athlete: AdminAthlete }) {
  const toast = useToast();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = typed.trim().toLowerCase() === athlete.full_name.trim().toLowerCase();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await deleteAthlete(athlete.id, typed);
      toast.success('Aluno excluído definitivamente.');
      onDone();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal open title="Excluir aluno definitivamente" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <p className="rounded-lg bg-red-50 p-3 text-sm text-red-900 dark:bg-red-900/20 dark:text-red-200">
          Isso apaga <strong>{athlete.full_name}</strong> e todo o histórico dele (treinos, resultados, mensagens) e a conta de login. Não dá para desfazer.
          Se só quer pausar o acesso, use <strong>Desativar</strong>.
        </p>
        <Field label={`Para confirmar, digite o nome: ${athlete.full_name}`}>
          <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
        </Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancelar</Button>
          <Button type="submit" variant="danger" loading={busy} disabled={!ok}>Excluir para sempre</Button>
        </div>
      </form>
    </Modal>
  );
}
