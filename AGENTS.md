# Portal F&I — Grupo Brabus

Documento de entrada para qualquer IA que trabalhe neste projeto. Leia antes de alterar qualquer arquivo. Fale com Luis e escreva textos da interface em português do Brasil.

O Portal F&I gerencia a operação de financiamentos e seguros (F&I) das concessionárias Mitsubishi e Suzuki do Grupo Brabus. O responsável é Luis. Os números vêm das bases que ele importa no portal.

## Repositórios (conta GitHub `luisgamadio-spec`)

| Repositório | Visibilidade | Uso |
|---|---|---|
| `portal-fi-v2-homolog` | público | Front-end de desenvolvimento e homologação. GitHub Pages: https://luisgamadio-spec.github.io/portal-fi-v2-homolog/ |
| `portal-fi-v2-piloto` | público | **Produção.** GitHub Pages, domínio `brabus.blistiq.com.br` (arquivo `CNAME`). Não inicie trabalho aqui. |
| `brabus-banco-estrutura` | privado | Estrutura do banco, SQL e Edge Functions do Supabase. |
| `portal-financiamento-brabus-secure` | privado | Versão antiga do portal. Apenas consulta; não é a base para mudanças novas. |

Homolog e produção são repositórios separados. Trabalhe sempre a partir da `main` atualizada do GitHub; não use bundles ou cópias antigas. O `AGENTS.md` do outro repositório ativo traz o mapa específico dele.

## Módulos

O catálogo está em `config/module-registry.json` no front-end (rota, arquivo de entrada e modo de acesso). As rotas usam hash (`#/dashbi`). A página inicial organiza os módulos por `config/landing-groups.json`.

| Módulo | Rota | Arquivo principal | Acesso registrado |
|---|---|---|---|
| Página inicial | `#/landing` | `assets/js/landing.js` | login |
| Análise Geral do Grupo | `#/dashbi` | `assets/js/dashbi.js` | matriz de permissões |
| Brabus Resultados | `#/resultado-mes` | `assets/js/brabus-resultados.js`, `assets/js/brabus-agente.js` | efetivamente só MASTER, só homolog |
| Análise F&I do Grupo | `#/gestao` | `assets/js/gestao.js` | matriz de permissões |
| Coparticipados e Subsidiados | `#/coparticipado` | `assets/js/coparticipado.js` | matriz de permissões |
| Análise de Faturamentos | `#/analise-faturamentos` | `assets/js/analise-faturamentos.js` | permissão de faturamentos |
| Simulador Novos (Mitsubishi) | `#/simulador-novos` | `assets/js/simulador-novos.js` | matriz de permissões |
| Simulador Seminovos | `#/simulador-seminovos` | `assets/js/simulador-seminovos.js` | matriz de permissões |
| Avaliações de Seminovos | `#/avaliacoes` | `assets/js/avaliacoes.js` | matriz de permissões |
| Prospecção | `#/prospeccao` | `assets/js/prospeccao.js` | permissão de prospecção |
| Análise de Score Vendedores | `#/score` | `assets/js/score.js` | matriz de permissões |
| Salários e Comissões | `#/salarios` | `assets/js/salarios-comissoes.js` | matriz de permissões; restrito |
| Painel do Analista F&I | `#/painel-analista-fi` | `assets/js/painel-analista-fi.js` | analista ou MASTER |
| Central de Atendimento F&I | `#/central-atendimento-fi` | `assets/js/central-atendimento-fi.js` | só MASTER |
| Brabus Intelligence | `#/intelligence` | `assets/js/intelligence/` | autorização própria |
| Painel Master | `#/admin` | `assets/js/shell-admin.js` | só MASTER |

O Painel Master reúne usuários, acessos, bases importadas, períodos, fechamento de competência, auditoria e uso de IA. O portal também tem as páginas `primeiro-acesso.html`, `concluir-acesso.html`, `verificar-acesso.html` e `verificar-email.html`.

**Análise Geral do Grupo:** três visões (Grupo, Novos e Seminovos), com filtro de período e loja. Mostra vendas, financiamentos, share, produção, receita, receita de seguro (SPF) e retorno; vendas por loja, veículos e vendedores; planos de Novos (subsidiado, reversão, coparticipado, balão e linear); análise por modelo (Outlander, Triton, Eclipse Cross etc.), com prazo, parcela, entrada e balão; e rankings de lojas e vendedores.

**Brabus Resultados:** o próprio botão Brabus Resultados abre o agente 3D. Não crie outro botão ou nome para ele. A pessoa pergunta por texto ou voz, e a tela monta a resposta daquela pergunta: o carro de pontos (three.js) se transforma no gráfico. Não é uma sequência fixa de telas.

## Arquitetura

- **Front-end:** site estático, sem etapa de build, servido pelo GitHub Pages a partir da `main` (raiz, `.nojekyll`). Mesclar na `main` publica o site. O homolog fica no subcaminho `/portal-fi-v2-homolog/`: use caminhos relativos, nunca caminhos absolutos como `/assets/...`.
- **Acesso aos dados:** página do módulo → `assets/js/adapters/*` (providers e view-models) → RPCs do Supabase. Cálculos financeiros ficam no banco ou nos adaptadores existentes.
- **Supabase:** projeto `yacqlelpzchcotgngwbh` (us-east-2, PostgreSQL 17), **compartilhado por homolog e produção**. Contém Postgres com RLS e RPCs, Supabase Auth, Storage e Edge Functions (Deno), entre elas `resultado-mes` (entendimento de perguntas, transcrição e assuntos fora da Análise Geral), `resultado-mes-v2` (narração do agente 3D, só MASTER) e as da Brabus Intelligence (`brabus-intelligence`, `portal-ai` e suas variantes `-homolog`).
- **Login:** Supabase Auth com e-mail e senha, protegido por Cloudflare Turnstile. No front: `assets/js/auth-boundary.js`, `auth-core.js`, `session-guard.js` e o controle de rotas em `shell.js` e `router.js`. A autorização real é feita no servidor, pela matriz `permissoes_modulos` e por RLS. Esconder um botão não é controle de acesso.
- **Outros serviços:** e-mails enviados pelo Postmark (domínio `notify.blistiq.com.br`); voz pela ElevenLabs; DNS no Registro.br.
- **Configuração:** `index.html` escolhe o arquivo pelo domínio exato:
  - padrão inerte: `assets/js/intelligence-runtime-config.js`;
  - homolog: `assets/js/intelligence-runtime-config.homolog.js`;
  - produção: `assets/js/intelligence-runtime-config.production.js`;
  - local (`localhost`/`127.0.0.1`): `assets/js/intelligence-runtime-config.local.js`, criado só na máquina de teste a partir de `intelligence-runtime-config.example.js`; nunca faça commit dele.
  - `assets/js/environment-guard.js` separa os ambientes. Não trate homolog como produção.
- **Versão e cache:** `version.json` e a meta `portal-versao` são lidos por `assets/js/portal-versao.js`. Os scripts em `index.html` usam `?v=` para atualizar o cache; ao alterar um arquivo, atualize também a versão correspondente.

## Mapa deste repositório (front-end)

- `index.html`: entrada do portal; `assets/js/shell.js` e `router.js` montam a navegação.
- `config/module-registry.json`: contrato dos módulos; `assets/js/module-registry.js` também descreve os módulos no front-end. Módulo novo precisa ser registrado nos lugares adequados.
- `assets/js/<módulo>.js` e `assets/css/<módulo>.css`: tela e estilo de cada módulo.
- `assets/js/adapters/`: dados e regras de apresentação. Análise Geral: `dashbi-real-provider.js`, `dashbi-real-view-model.js` e `dashbi.adapter.js`.
- Brabus Resultados 3D: `assets/js/brabus-agente.js` abre o agente; `assets/js/brabus-3d/` contém `consulta.js` e `dados.js` (dados), `perguntas.js` (interpretação), `resposta.js` (cenas), `app.js` (palco) e `filme.js` (apresentação anterior). `assets/js/br-pontos/` tem o carro de pontos. `resultado-mes.js` é a tela original.
- `assets/js/vendor/`: three.js r160, PptxGenJS e outras bibliotecas servidas pelo próprio portal. Não edite bibliotecas de terceiros.
- `supabase/functions/resultado-mes-v2/index.ts`: Edge Function de narração. O restante do banco e das funções está em `brabus-banco-estrutura`.

Alguns comentários antigos citam pastas `docs/` e `tests/` que não estão neste repositório.

## Regras de negócio

1. **A Análise Geral do Grupo é a fonte da verdade para todos os números**: grupo, loja, departamento, modelo, vendedor, plano, parcela e produção. Use as mesmas RPCs, `operational_metrics` e `operational_model_metrics`, e os mesmos view-models. Os valores devem bater no centavo. Não crie cálculos paralelos nem grave números fixos no código.
   - Receita total = retorno + receita SPF (seguro líquido, 70% do bruto). Share = financiamentos ÷ vendas. Ticket = produção ÷ financiamentos. Retorno médio = receita total ÷ produção.
   - Na contagem de contratos com seguro, o Brabus Resultados ignora o seguro simbólico de R$ 1,00 (`master_operational_spf_audit_period`, só MASTER); a receita do seguro continua igual à da Análise Geral.
   - Não misture numa mesma afirmação dimensões diferentes, como uma loja e um departamento. Uma loja pode ter Novos e Seminovos.
   - O motor antigo do Brabus Resultados guarda cópias em `br_base_fato` e outras tabelas `br_*`. Elas não substituem a Análise Geral.
2. **Período da diretoria:** mês de vendas do calendário, do dia 1 ao último dia (30 ou 31). No mês em andamento, do dia 1 até hoje, comparado com os mesmos dias do mês anterior. A competência de comissões (fechamento entre dias fora do mês civil) é **outra visão** e só entra quando o pedido for de comissões.
3. **Salário nunca é mostrado.** Não inclua salário em telas, respostas, narrações, exportações, testes ou documentação. O Brabus Resultados recusa perguntas sobre salário e comissão. O módulo restrito de Salários e Comissões existente mantém suas permissões; não amplie o acesso a ele.
4. **Brabus Resultados é exclusivo do perfil MASTER e só existe no homolog.** Não o leve para produção nem libere outros perfis sem decisão explícita de Luis. Mantenha a verificação no servidor (`brn_perfis_liberados`).
5. **Banco compartilhado com a produção:** toda mudança de banco ou de Edge Function pode afetar a produção imediatamente. Faça **somente mudanças aditivas**: novas tabelas, novas RPCs ou novas Edge Functions com nomes novos. Nunca altere nem apague objetos existentes (tabelas, funções, políticas RLS, permissões ou Edge Functions), inclusive com `CREATE OR REPLACE` sobre algo existente. Toda tabela nova precisa de RLS ativado. Se uma correção parecer exigir alteração de objeto existente, pare e leve a proposta a Luis.

## Papéis das IAs (organograma definido em 30/12/2026)

O Portal F&I funciona como uma empresa. Luis é o dono e dá a palavra final. O **CEO do Portal F&I** (Grok Bot) recebe as demandas de Luis, divide em tarefas, escolhe quem executa cada uma pelo ponto forte de cada IA e confere o resultado antes de levar a Luis. Os papéis abaixo são o padrão, e o CEO pode realocar uma tarefa quando outra IA for mais adequada.

| IA | Cargo | Faz | Branch |
|---|---|---|---|
| **Grok Bot** (CEO do Portal F&I) | CEO, produto e coordenação | recebe as demandas, divide e distribui as tarefas, confere os números contra a Análise Geral, aprova o visual e prepara o merge com o OK de Luis | `grok/<assunto>` |
| **Claude Code** | Engenharia principal | funcionalidades complexas que mexem em vários arquivos, arquitetura, refatorações, SQL aditivo, RPCs e Edge Functions | `claude/<assunto>` |
| **Codex** | Qualidade e revisão | revisa todo PR (código, segurança, permissões, RLS e dados pessoais), escreve testes, investiga e corrige bugs | `codex/<assunto>` |
| **Grok** (Grok Build) | Interface e design | telas, CSS, animações e 3D (como o Brabus Resultados), voz e acabamento visual | `grok/<assunto>` |
| **Kimi K3** (Moonshot AI) | Dados, documentação e volume | confere os números contra a Análise Geral com SQL só de leitura, faz tarefas em lote, testes de regressão em massa, documentação e protótipos rápidos de novas ideias | `kimi/<assunto>` |

Regras da equipe:
- **Quem escreve não revisa.** Todo PR é revisado por outra IA, normalmente o Codex. Quando o Codex for o autor, o Claude revisa.
- Mudança em autenticação, permissões, RLS, Edge Functions ou dados pessoais precisa de **duas revisões** de IAs diferentes do autor, sendo uma delas do Codex ou do Claude.
- Todo número novo exibido no portal é conferido pelo Kimi ou pelo CEO contra a Análise Geral antes do merge.
- Uma IA por arquivo de cada vez: confira os PRs abertos antes de começar. Se precisar sair do seu cargo, mencione no PR.
- Esta divisão não dá a nenhuma IA permissão para fazer merge, aplicar SQL ou publicar Edge Functions.

## Fluxo obrigatório

1. Crie uma branch a partir da `main` atualizada, por exemplo `grok/<assunto>`, `claude/<assunto>`, `codex/<assunto>` ou `kimi/<assunto>`. Evite force push.
2. Abra um **pull request para a `main` do homolog**. Para mudanças de banco, abra o PR em `brabus-banco-estrutura` e referencie os PRs relacionados. Quem muda as regras deste documento atualiza os dois `AGENTS.md`.
3. Descreva no PR o que mudou, os testes feitos e se há impacto em banco, permissões ou produção.
4. **Só Luis faz o merge**, ou o Grok com a aprovação explícita de Luis para aquele PR. Nenhuma outra IA faz merge.
5. Depois de publicado, confira a página de homolog. Aplicar SQL ou publicar Edge Function também exige aprovação de Luis.
6. **Promoção para produção:** apenas depois de aprovada no homolog, e só por Luis ou pelo Grok com aprovação dele. Leve somente a mudança aprovada por um PR em `portal-fi-v2-piloto`, preservando `CNAME`, a configuração de produção e as exclusões do que é só homolog (como o Brabus Resultados).
7. **Nunca faça push direto na `main` da produção**, nem na `main` de qualquer outro repositório.

## Segurança e privacidade

- Nenhum segredo no repositório: nada de `service_role`, chaves secretas do Supabase, tokens, senhas ou chaves de APIs (ElevenLabs, OpenAI, Postmark). Elas ficam nos **Supabase Secrets** ou no cofre de Luis. No front-end só entram a chave publicável do Supabase e a site key pública do Turnstile, que já existem.
- Os repositórios públicos, e também seus PRs, issues, capturas de tela e logs, **nunca** recebem segredos ou dados pessoais: CPF, nomes de pessoas reais, e-mails, telefones, dados de clientes ou planilhas. Use dados fictícios nos testes.
- Não copie conteúdo do repositório privado para um repositório público sem revisar. Este projeto privado também não deve receber novos dados pessoais.
- Saídas de testes com números reais ficam fora dos repositórios. Se um segredo for exposto, pare e avise Luis; não basta apagar o arquivo.
- Não afrouxe RLS, permissões ou `verify_jwt` das Edge Functions. Não envie e-mails nem grave dados reais durante testes.

## Como testar

O front-end não tem suite de testes nem `package.json` versionados. Faça as verificações abaixo e registre o resultado no PR.

```bash
# Sintaxe de cada arquivo JS alterado
node --check assets/js/<arquivo>.js

# Servidor local no mesmo subcaminho do homolog
mkdir -p /tmp/portal-teste
ln -s "$PWD" /tmp/portal-teste/portal-fi-v2-homolog
python3 -m http.server 8000 --bind 127.0.0.1 --directory /tmp/portal-teste
# Abra http://127.0.0.1:8000/portal-fi-v2-homolog/
```

- Sem a configuração local, o portal usa o modo padrão inerte. Para testar com dados, use um backend simulado local (veja `intelligence-runtime-config.example.js`) ou intercepte as chamadas num navegador com Playwright.
- Abra pelo mesmo botão que o usuário usa, em desktop e celular. Confirme que não há erro de console e que nenhum arquivo retorna 404.
- Se mudar números, compare cada valor, no centavo, com a Análise Geral do Grupo no mesmo período e filtro. Registre no PR apenas o necessário, sem dados pessoais.
- Se mudar acesso, teste um perfil MASTER e um perfil sem permissão. Teste também que perguntas sobre salário são recusadas.
- No Brabus Resultados, a tela deve parecer um produto: um destaque principal ocupando pelo menos metade do palco, no máximo quatro medidas, textos curtos e o carro de pontos presente.
- Depois da publicação em homolog, abra o site publicado com o cache atualizado.
