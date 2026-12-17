import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { z } from 'zod';
import { useAuth } from '../../contexts/AuthContext';
import { Logo } from '../../layouts/AppShell';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { errorMessage } from '../../services/db';

const loginSchema = z.object({
  email: z.string().trim().email('Informe um e-mail válido.'),
  password: z.string().min(8, 'A senha deve ter pelo menos 8 caracteres.'),
});
const signupSchema = loginSchema.extend({
  name: z.string().trim().min(3, 'Informe seu nome completo.'),
});

export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50 via-white to-gray-100 p-4 dark:from-gray-950 dark:via-gray-950 dark:to-gray-900">
      <div className="w-full max-w-md">
        <div className="mb-6 flex justify-center">
          <Logo />
        </div>
        <div className="card p-6 sm:p-8">
          <h1 className="text-xl font-extrabold">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{subtitle}</p>}
          <div className="mt-5">{children}</div>
        </div>
        <p className="mt-4 text-center text-sm">
          <Link to="/instalar" className="font-medium text-brand-600 dark:text-brand-400 hover:underline">
            Instalar o RunCoach no celular
          </Link>
          <span className="mx-2 text-gray-400">·</span>
          <Link to="/privacidade" className="font-medium text-brand-600 dark:text-brand-400 hover:underline">
            Privacidade
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function Login() {
  const { signIn, signUp, signInWithGoogle } = useAuth();
  const [mode, setMode] = useState<'entrar' | 'primeiro'>('entrar');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  // Volta do Google com erro (ex.: e-mail que o professor não cadastrou) -> mensagem amigável.
  useEffect(() => {
    const raw = `${window.location.search}&${window.location.hash.replace(/^#\/?[^?&]*[?&]?/, '')}`;
    const q = new URLSearchParams(raw.replace(/^\?/, ''));
    const desc = q.get('error_description') ?? '';
    if (!q.get('error') && !desc) return;
    setFormError(
      /database error|não autorizado|nao autorizado|saving new user/i.test(desc)
        ? 'Este e-mail não foi cadastrado pelo seu professor. Peça a ele para cadastrar o seu e-mail do Google e tente de novo.'
        : 'Não foi possível entrar com o Google. Tente de novo ou use e-mail e senha.',
    );
    window.history.replaceState(null, '', window.location.pathname + '#/login');
  }, []);

  async function google() {
    setFormError('');
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setFormError(errorMessage(err));
      setBusy(false);
    }
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    setInfo('');
    const parsed = (mode === 'entrar' ? loginSchema : signupSchema).safeParse({ name, email, password });
    if (!parsed.success) {
      const errs: Record<string, string> = {};
      parsed.error.issues.forEach((i) => (errs[String(i.path[0])] ??= i.message));
      setErrors(errs);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      if (mode === 'entrar') await signIn(email, password);
      else {
        const { needsConfirmation } = await signUp(email, password, name);
        if (needsConfirmation) setInfo('Conta criada! Enviamos um link de confirmação para o seu e-mail. Confirme e depois entre.');
      }
    } catch (err) {
      setFormError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthCard
      title={mode === 'entrar' ? 'Entrar' : 'Primeiro acesso'}
      subtitle={
        mode === 'entrar'
          ? 'Acesse sua conta de professor ou atleta.'
          : 'Use o mesmo e-mail que o seu professor cadastrou para você.'
      }
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        {mode === 'primeiro' && (
          <Field label="Nome completo" error={errors.name}>
            <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
          </Field>
        )}
        <Field label="E-mail" error={errors.email}>
          <input className="input" type="email" inputMode="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </Field>
        <Field label="Senha" error={errors.password} hint={mode === 'primeiro' ? 'Mínimo de 8 caracteres.' : undefined}>
          <input
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'}
          />
        </Field>
        {formError && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950 dark:text-red-300">
            {formError}
          </p>
        )}
        {info && (
          <p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-800 dark:bg-green-950 dark:text-green-300">
            {info}
          </p>
        )}
        <Button type="submit" loading={busy} className="w-full">
          {mode === 'entrar' ? 'Entrar' : 'Criar minha conta'}
        </Button>
      </form>

      <div className="my-4 flex items-center gap-3 text-xs text-gray-500">
        <span className="h-px flex-1 bg-gray-200 dark:bg-gray-800" /> ou <span className="h-px flex-1 bg-gray-200 dark:bg-gray-800" />
      </div>
      <button
        type="button"
        onClick={() => void google()}
        disabled={busy}
        className="flex w-full items-center justify-center gap-3 rounded-xl border border-gray-300 bg-white px-4 py-3 text-sm font-semibold text-gray-800 transition hover:bg-gray-50 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 dark:hover:bg-gray-800"
      >
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.1 5.5c4.3-4 6.7-9.8 6.7-16.9z" />
          <path fill="#FBBC05" d="M10.5 28.7a14.5 14.5 0 0 1 0-9.4l-7.9-6.1a24 24 0 0 0 0 21.6l7.9-6.1z" />
          <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.1-5.5c-2 1.4-4.6 2.3-8.8 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
        </svg>
        Continuar com o Google
      </button>
      {mode === 'primeiro' && (
        <p className="mt-2 text-center text-xs text-gray-500">Use o e-mail do Google que o seu professor cadastrou.</p>
      )}

      <div className="mt-4 flex flex-col gap-2 text-center text-sm">
        {mode === 'entrar' && (
          <Link to="/esqueci-senha" className="font-medium text-brand-600 dark:text-brand-400 hover:underline">
            Esqueci minha senha
          </Link>
        )}
        <button
          className="font-medium text-gray-600 hover:underline dark:text-gray-300"
          onClick={() => {
            setMode(mode === 'entrar' ? 'primeiro' : 'entrar');
            setErrors({});
            setFormError('');
            setInfo('');
          }}
        >
          {mode === 'entrar' ? 'Primeiro acesso? Crie sua senha' : 'Já tenho conta — entrar'}
        </button>
      </div>
    </AuthCard>
  );
}
