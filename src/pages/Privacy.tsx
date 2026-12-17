import { AuthCard } from './auth/Login';

/** Aviso de privacidade em linguagem simples. Não substitui orientação jurídica. */
export default function Privacy() {
  return (
    <AuthCard title="Privacidade" subtitle="Como o RunCoach trata os seus dados">
      <div className="space-y-4 text-sm leading-relaxed">
        <section>
          <h2 className="font-bold">Quais dados guardamos</h2>
          <p className="text-gray-600 dark:text-gray-400">
            Nome, e-mail, data de nascimento, nível e objetivos (cadastrados pelo seu professor); os treinos que ele
            monta; o que você registra (tempos, distâncias, percurso de GPS, esforço percebido, observações, resultados de
            TAF); mensagens do chat; foto de perfil e a cor do app, se você escolher.
          </p>
        </section>
        <section>
          <h2 className="font-bold">Localização (GPS)</h2>
          <p className="text-gray-600 dark:text-gray-400">
            A localização só é lida enquanto você grava uma corrida, com a tela do app aberta. O percurso é salvo na sua
            conta e fica visível para você e para o seu professor. Não rastreamos você fora da gravação.
          </p>
        </section>
        <section>
          <h2 className="font-bold">Quem vê o quê</h2>
          <p className="text-gray-600 dark:text-gray-400">
            Atleta: vê apenas os próprios dados. Professor: vê os dados dos atletas que ele cadastrou. Ninguém de fora da
            relação professor–atleta tem acesso. A regra é aplicada no banco de dados, não só na tela.
          </p>
        </section>
        <section>
          <h2 className="font-bold">Notificações</h2>
          <p className="text-gray-600 dark:text-gray-400">
            Só são enviadas se você ativar nas configurações da sua conta, e podem ser desligadas a qualquer momento.
          </p>
        </section>
        <section>
          <h2 className="font-bold">Seus direitos</h2>
          <p className="text-gray-600 dark:text-gray-400">
            Você pode baixar os seus dados em <strong>Minha conta → Baixar meus dados</strong>. Para corrigir cadastro ou
            pedir a exclusão da conta e dos dados, fale com o seu professor, que gerencia as contas dos atletas.
          </p>
        </section>
        <section>
          <h2 className="font-bold">Onde ficam</h2>
          <p className="text-gray-600 dark:text-gray-400">
            Em um banco de dados na nuvem (Supabase, região São Paulo), com acesso por login e criptografia em trânsito.
            Dados de saúde e de localização são sensíveis: o app não os vende nem os usa para publicidade.
          </p>
        </section>
        <p className="text-xs text-gray-500">
          Este texto é um resumo informativo do funcionamento do app, não um parecer jurídico. O professor responsável pela
          assessoria é quem decide como os dados dos atletas são usados.
        </p>
      </div>
    </AuthCard>
  );
}
