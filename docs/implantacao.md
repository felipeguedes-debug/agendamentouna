# Implantação de uma conta

Roteiro para pôr um consultório novo para funcionar, da criação da conta ao primeiro lembrete respondido. A ordem segue as dependências: o horário precisa do profissional, o tipo precisa de quem atende e onde, a régua precisa dos tipos e das instâncias, e a importação vem depois de tudo isso.

Cada etapa diz quem faz, onde fica na tela e como saber que deu certo. Os nomes das telas são os do menu: **Configurações** reúne os grupos Atendimento, Equipe e Consultório (D-81).

Este guia acompanha o produto. Decisão que muda uma tela ou um passo daqui atualiza o guia junto. O que depende de configuração do servidor (variáveis, Google Cloud, Inngest) está em `docs/publicacao.md`.

## Papéis

| Papel | Na implantação |
| --- | --- |
| Admin da organização | Cria a conta, convida o gestor, os profissionais e as secretárias, e faz tudo o que o gestor faz, em todas as contas da organização |
| Gestor da conta | Cadastra unidades, horários, profissionais, tipos, régua e integrações, e convida secretárias |
| Profissional | Autoriza o próprio Google Agenda, conecta o WhatsApp no celular e instala o app |
| Secretária | Importa pacientes e agenda e acompanha Pendências |
| Operador | Cria a primeira conta de uma organização nova, pelo comando (D-93) |

O gestor convida só secretárias. Gestor e profissional são convidados pelo admin da organização.

## 0. O que coletar antes

Pedir tudo de uma vez evita voltar ao cliente a cada etapa.

| O quê | Para quê |
| --- | --- |
| Nome do consultório e da organização | Aparecem no topo de todas as telas |
| Unidades: nome, endereço completo e fuso | O endereço vai nas mensagens ao paciente. O fuso decide o horário de cada mensagem |
| Profissionais: nome e unidades em que atende | Cada profissional tem agenda, WhatsApp e Google próprios |
| Horário de cada profissional por unidade e dia da semana, e as folgas e férias já marcadas | Mostram as horas livres ao agendar e entram na taxa de ocupação |
| Tipos de atendimento: categoria, nome, nome exibido, duração, valor por profissional, cor, preparo, quem atende e onde | O nome exibido vai na mensagem e no Google, então não pode trazer nome de procedimento sensível (D-14) |
| E-mail e papel de cada pessoa da equipe | Convites |
| Para cada profissional: a instância da WhatsAPI (URL e token) e o número | O lembrete sai pelo número do profissional |
| A conta Google de cada profissional | Vínculo do Google Agenda |
| O token do FlwChat, se o consultório usa a Synkronos | Notas e etiquetas na conversa do paciente |
| Planilha de pacientes e da agenda futura | Importação, nos modelos do sistema |
| Os passos e textos da régua, e a janela de envio | A régua de WhatsApp |

## 1. Criar a conta

**Organização que já existe** (mais um consultório de um cliente): o admin da organização abre **Configurações › Consultório › Contas da organização** e preenche Nova conta, com nome, primeira unidade, endereço e fuso (D-111). Ao criar, ele cai nas Configurações da conta nova, que já alcança, sem convite. O nome não pode repetir outra conta da organização.

**Organização nova** (cliente novo): o operador roda o comando da D-93, com as variáveis de produção num arquivo fora do git, como no item 12 de `docs/publicacao.md`:

```bash
npx tsx --env-file=.env.producao scripts/create-account.ts --organizacao "Nome da organização" --conta "Nome da conta" --unidade "Nome da unidade" --endereco "Endereço" --email admin@exemplo.com
```

O comando mostra o host do banco antes de agir: confira que é o de produção. Ele cria a organização, a conta e a primeira unidade, e manda ao e-mail o convite do primeiro admin, que vale 7 dias e uma vez só. Se vencer, `--reconvidar --conta "Nome da conta" --email ...` gera outro. `--fuso` é opcional; o padrão é America/Fortaleza. Apague `.env.producao` ao terminar.

**Pronto quando:** a conta aparece no seletor do topo, com a organização em cima e a conta embaixo.

## 2. Primeiro acesso do admin

1. O admin abre o link do convite, concorda com os Termos de uso e a Política de privacidade e cria a senha (D-106).
2. Ativa o 2FA em **Segurança**, no menu do usuário. Se alguma conta dele exige 2FA, o sistema leva a pessoa à tela de segurança antes da agenda (D-36).
3. Depois, pode entrar com o Google, desde que o e-mail seja o do convite (D-35).
4. Na primeira entrada em cada conta, abre o pop-up **Primeiros passos**: a lista das etapas deste guia, cada uma com o link da tela e marcada sozinha quando fica pronta. Fechado, ele não volta naquela conta; reabre em **Primeiros passos**, no menu do usuário, ou em **Mais**, no celular. A secretária e o profissional recebem a lista do papel deles (D-112).

**Pronto quando:** o admin vê a agenda vazia da conta nova, com os Primeiros passos por cima.

## 3. Nome da conta e unidades

- **Configurações › Consultório › Nome da conta:** o gestor ajusta o nome do consultório. O nome da organização só o admin muda (D-109).
- **Configurações › Consultório › Unidades e horários:** a primeira unidade já existe. Confira o endereço, que vai nas mensagens, e o fuso, e acrescente as outras unidades (D-86).

**Pronto quando:** cada unidade tem o endereço completo, do jeito que o paciente deve ler.

## 4. Profissionais

**Configurações › Equipe › Profissionais:** cadastre cada profissional e marque as unidades em que atende (D-91). A lista mostra só os ativos, e os desativados ficam atrás de Mostrar inativos (D-110).

Desativar um profissional abre um painel em que o gestor escolhe o que sai junto: o login dele nesta conta, a instância de WhatsApp e o Google (D-107).

**Pronto quando:** todos os profissionais estão na lista, cada um com as suas unidades.

## 5. Horários e exceções

Em **Unidades e horários › Horários e exceções**, escolha o profissional no alto da tela e monte os intervalos de cada dia da semana, cada um com a unidade em que ele atende. O almoço é o espaço entre dois intervalos (D-86).

Folgas, férias e feriados entram em **Exceções**, como dias inteiros, com o motivo e a unidade. Uma exceção pode valer para todos os profissionais de uma vez. Para poucas horas, use Bloquear na agenda.

O horário não impede agendar fora dele: ele mostra as horas livres no Novo agendamento e entra na taxa de ocupação, em Relatórios › Indicadores.

**Pronto quando:** o Novo agendamento de cada profissional mostra as horas livres esperadas.

## 6. Tipos de atendimento

**Configurações › Atendimento › Tipos de atendimento:** para cada tipo, informe categoria, nome, nome exibido, duração, cor e preparo, e marque:

- **Quem atende,** com o valor de cada profissional ao lado;
- **Onde,** entre as unidades da conta.

O agendamento só oferece o tipo para o profissional e a unidade escolhidos, e recusa o que não é oferecido (D-110). Valor e duração são copiados para o agendamento quando ele é criado: mudar o tipo depois não altera o que já foi marcado (D-12).

**Pronto quando:** no Novo agendamento, cada profissional, em cada unidade, vê só os tipos que oferece, com o valor dele.

## 7. Usuários e segurança

- **Configurações › Equipe › Usuários:** convide cada pessoa por e-mail, com o papel. O convite de Profissional pede o cadastro de profissional a que o login se liga. O convite vale 7 dias e uma vez só.
- Uma pessoa pode ter papéis diferentes em contas diferentes, e troca de conta pelo seletor do topo sem sair.
- **Configurações › Consultório › Segurança e integrações:** ligue **Exigir 2FA** para a conta. A tela mostra quem ainda não ativou, inclusive o próprio gestor (D-36, D-71).

No primeiro acesso, cada pessoa vê os Primeiros passos do papel dela: a secretária, o primeiro paciente, o primeiro agendamento e a primeira mudança de status; o profissional, o próprio Google e o app no celular (D-112).

**Pronto quando:** todos aceitaram o convite e ninguém aparece sem 2FA, se a conta exige.

## 8. Google Agenda

Quem autoriza é sempre o profissional, com a conta Google dele (D-01).

1. Em **Profissionais**, abra o profissional e gere o link do Google Agenda, ou mande por e-mail se ele já tem login. O link vale 7 dias e funciona uma vez. O profissional com login também pode vincular sozinho, em **Meu perfil** (D-64).
2. O profissional abre o link, entra com a conta Google dele e autoriza. O sistema cria um calendário secundário, para onde vão os atendimentos.
3. Em **Meu perfil**, o próprio profissional escolhe os calendários que contam como ocupado. Por padrão, entram todos os que o profissional pode editar, menos o secundário. Evento de dia inteiro bloqueia mesmo marcado como livre, porque o Google cria férias e congressos assim; o profissional pode desligar essa regra (D-15).

A primeira sincronização traz os próximos 90 dias do Google como bloqueios "Compromisso Google", sem o conteúdo dos eventos, e leva para o Google os atendimentos já marcados.

Se o app do Google ainda estiver em **Testing** no Google Cloud, a conta do profissional precisa estar em "Usuários de teste", ou o Google recusa antes de voltar ao sistema. Publicado e ainda não verificado, ele passa com o aviso de app não verificado (D-65).

**Pronto quando:** um agendamento de teste aparece no calendário secundário do profissional em até 30 segundos, e um compromisso pessoal dele aparece na agenda como "Compromisso Google".

## 9. WhatsApp de cada profissional

Cada profissional tem a própria instância da WhatsAPI, ligada ao número que o consultório já usa para ele (D-05, D-94).

1. No painel da WhatsAPI, crie a instância e leia o QR Code com o celular desse número. O WhatsApp aceita quatro aparelhos conectados, e cada número usa dois: a WhatsAPI e a Synkronos.
2. Em **Profissionais**, abra o profissional e registre a URL e o token da instância e o número. O sistema testa o token antes de salvar e configura sozinho o webhook que recebe as respostas. O token nunca volta para a tela.
3. A tela mostra a situação da conexão. A régua mostra a de todas as instâncias.

Para os primeiros testes, use um celular da equipe como paciente, nunca um paciente real.

**Pronto quando:** a instância aparece como conectada.

## 10. Régua de WhatsApp

**Configurações › Atendimento › Régua de WhatsApp.** A conta nova não tem régua.

1. Crie a régua. Ela nasce com um passo, ao agendar, que só lembra.
2. Monte até 4 passos. Cada passo tem o momento (ao agendar, alguns dias antes num horário fixo, ou algumas horas antes), os status elegíveis (só Agendado, ou Agendado e Confirmado), a ação (pedir confirmação ou só lembrar) e o texto (D-06).
3. Os textos usam as variáveis `{primeiro_nome}`, `{profissional}`, `{tipo}`, `{data_extenso}`, `{hora}`, `{endereco}`, `{preparo}` e `{valor}`. A mensagem que pede confirmação deve dizer ao paciente que responda 1 para confirmar, 2 para remarcar e 3 para cancelar.
4. Ligue a régua aos tipos e aos profissionais a que ela se aplica.
5. Ajuste a janela de envio, os dias e a margem antes do atendimento. Passo que cai fora da janela é antecipado ou adiado, sem passar da margem (D-52).
6. Confira a prévia, que mostra os disparos de um atendimento fictício.

Regras que a equipe precisa conhecer:

- Paciente sem consentimento de contato não recebe nada. O consentimento é marcado no cadastro, na importação ou depois, na ficha do paciente (D-47).
- O mesmo paciente recebe no máximo uma mensagem automática a cada 4 horas (D-07).
- A resposta só vale se for exatamente 1, sim ou confirmo; 2 ou remarcar; 3, não ou cancelar. Qualquer outro texto marca Respondeu sem confirmar, e a secretária responde pela Synkronos (D-08, D-55).
- Mudar a régua não altera o que sai nas próximas 24 horas (D-53).

**Pronto quando:** um agendamento de teste para o celular da equipe recebe a mensagem, e a resposta 1 muda o status para Confirmado.

## 11. Synkronos (se o consultório usa)

**Configurações › Consultório › Segurança e integrações:** cole o token do FlwChat. O sistema confere o token, cria as etiquetas e assina o webhook. Consultórios podem dividir uma conta da Synkronos; o token de uma empresa que já está conectada junta a conta nova a ela (D-73).

A secretária age na Synkronos por duas **etiquetas de comando** no contato (D-66, D-70):

- **Confirmar na agenda:** o agendamento vira Confirmado e a régua para.
- **Contato manual na agenda:** os pedidos de confirmação param, e o status não muda.

As etiquetas "Agenda: ..." são saída do sistema e não fazem nada se aplicadas à mão. A conversa do paciente recebe uma nota a cada mudança, só com o nome exibido do tipo, sem nome do paciente nem observação.

**Pronto quando:** a tela mostra a conexão ativa, e a etiqueta Confirmar na agenda num contato de teste confirma o agendamento.

## 12. Importação de pacientes e agenda

**Pacientes › Importar.** Baixe os modelos na própria tela e importe nesta ordem:

1. **Pacientes** (`nome;celular;convenio;observacoes;consentimento_whatsapp;data_nascimento;...`). O celular identifica o paciente: quem já existe não é duplicado nem alterado. Sem `sim` no consentimento, o paciente fica fora da régua até ser marcado na ficha. A data de nascimento (DD/MM/AAAA) é opcional e alimenta o relatório de Aniversariantes (D-114).
   - **Só `nome` e `celular` são obrigatórios.** As outras colunas do modelo são opcionais e podem ficar de fora: como conheceu o consultório, quem indicou, e-mail, CPF, profissão, endereço e responsável (D-115).
   - **`como_conheceu`** aceita: Instagram, Google, Site, Indicação de paciente, Indicação de médico, Convênio, Passou em frente e Outro.
   - **CPF, CEP, UF ou e-mail inválido** põe a linha no relatório de erros. Corrija a célula ou deixe-a vazia.
   - O que faltar entra depois, na ficha do paciente, em **Editar cadastro**.
2. **Agenda** (`data;hora;profissional;unidade;tipo;paciente;celular;...`). Profissional, unidade e tipo têm de estar escritos como no cadastro. Reenviar a mesma planilha não duplica.

Linhas com erro não entram e voltam num relatório, que não fica guardado: corrija e reenvie só essas.

Os agendamentos importados entram com a régua desligada (D-48). Revise a agenda e ligue a régua em lote, na mesma tela. Só os futuros em Agendado ou Confirmado entram.

**Pronto quando:** a agenda das próximas semanas bate com a planilha, e a régua está ligada.

## 13. App do profissional

O profissional abre o sistema no celular e instala o app como mostra o quadro **Instale no celular**: no Android, pelo menu do Chrome, em Instalar app; no iPhone, pelo Safari, em Compartilhar e depois Adicionar à Tela de Início. O app abre direto na agenda do dia dele (D-76).

- Pelo sino no alto do app, em **Notificações e este aparelho**, ele pode manter o aparelho conectado por 30 dias desde o último uso. Sem isso, a sessão termina depois de 12 horas sem uso. Isso não pula o 2FA (D-77).
- No mesmo lugar, ele liga os avisos de confirmação: o celular avisa quando um paciente confirma. O aviso mostra só o horário, nunca o nome do paciente, porque aparece na tela bloqueada (D-78). No iPhone, os avisos só funcionam com o app instalado na Tela de Início.
- Sem internet, a agenda sai da tela: nada fica guardado no aparelho.

**Pronto quando:** o profissional recebe no celular o aviso da confirmação de teste.

## 14. Teste de ponta a ponta antes de ligar

Com um paciente de teste cujo celular é da equipe e que deu consentimento:

| Passo | O que esperar |
| --- | --- |
| Agendar com um tipo que tem régua | A mensagem sai pelo número do profissional, dentro da janela |
| Responder 1 | Status Confirmado. O título do evento no Google muda e o app do profissional avisa |
| Responder com outro texto num segundo agendamento | Respondeu sem confirmar, em Pendências |
| Mover o evento no Google | Pendência para aceitar ou reverter |
| Criar um compromisso pessoal no Google | Bloqueio "Compromisso Google" na agenda |
| Aplicar Confirmar na agenda na Synkronos | Status Confirmado |
| Cancelar o agendamento | O evento some do Google e a régua para |

Ao terminar, cancele os agendamentos e faça a exclusão do titular do paciente de teste na ficha dele (D-49).

## 15. Primeiras semanas

- **Pendências,** todo dia: os Sem confirmação para ligar, as respostas, as mudanças do Google e os atendimentos sem baixa (D-84).
- **Configurações › Consultório › Saúde da operação:** entrega do WhatsApp, motivos do que não saiu, instâncias desconectadas e falhas do Google e do CRM (D-101).
- **Relatórios › Indicadores:** taxa de falta, confirmação automática, ocupação e valor previsto e realizado, por conta; o admin vê o consolidado da organização (D-74).
- **Relatórios:** Faturamento, Pacientes, Faltas, Aniversariantes e Reativação. A secretária vê todos menos Faturamento; o profissional, o faturamento e as faltas dele. Só gestor e admin baixam a planilha, e cada download fica na trilha (D-113).
- **Trilha de auditoria:** quem fez o quê na conta, com os nomes dos campos e nunca os valores (D-87).
- O operador acompanha todas as organizações com `npm run operador:saude -- --dias 7`, com as variáveis de produção.

## Resumo

| # | Etapa | Quem | Onde |
| --- | --- | --- | --- |
| 1 | Criar a conta | Admin, ou operador numa organização nova | Contas da organização, ou `conta:criar` |
| 2 | Primeiro acesso e 2FA | Admin | Convite e menu do usuário |
| 3 | Nome e unidades | Gestor | Nome da conta, Unidades e horários |
| 4 | Profissionais | Gestor | Profissionais |
| 5 | Horários e exceções | Gestor | Unidades e horários |
| 6 | Tipos de atendimento | Gestor | Tipos de atendimento |
| 7 | Usuários e 2FA da conta | Admin e gestor | Usuários, Segurança e integrações |
| 8 | Google Agenda | Gestor e profissional | Profissionais, Meu perfil |
| 9 | WhatsApp | Gestor e profissional | Painel da WhatsAPI, Profissionais |
| 10 | Régua | Gestor | Régua de WhatsApp |
| 11 | Synkronos | Gestor | Segurança e integrações |
| 12 | Importação | Secretária ou gestor | Pacientes › Importar |
| 13 | App do profissional | Profissional | Celular |
| 14 | Teste de ponta a ponta | Gestor | Agenda, Google, WhatsApp |
| 15 | Acompanhamento | Gestor, secretária e operador | Pendências, Saúde, Relatórios |
