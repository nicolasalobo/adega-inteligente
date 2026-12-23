# Aplicação web

## Desenvolvimento

```powershell
npm ci
Copy-Item .env.example .env.local
npm run dev
```

O `.env.example` aponta para o branch Neon persistente `fase4-dev-persistente-20261124` (`br-falling-base-beux9a0a`), separado da produção e independente do branch descartável. Neon Auth já permite `localhost`; use contas sintéticas e conteúdo fictício. Sem `NEXT_PUBLIC_NEON_DATABASE_URL`, a aplicação abre uma demonstração salva apenas neste navegador.

## Instalação no celular

Com o aplicativo publicado em HTTPS, no iPhone abra o endereço no Safari e use **Compartilhar → Adicionar à Tela de Início**. No Android, abra no Chrome e use o menu **Instalar aplicativo** ou **Adicionar à tela inicial**, conforme o aparelho. A instalação e a câmera precisam ser verificadas nos aparelhos reais antes da demonstração.

`npm run test:pwa-local` verifica o manifesto, os ícones, o layout em viewport móvel e os erros de instalação informados pelo Chromium. O teste usa Chrome instalado ou o navegador do Playwright; se necessário, defina `PLAYWRIGHT_CHROMIUM_EXECUTABLE`. O contexto de teste é anônimo e não substitui uma instalação real em iPhone ou Android. A aplicação precisa de conexão para consultar e sincronizar a conta.

`npm run test:barcode-camera-local` entrega um código EAN-13 por vídeo sintético ao leitor real da aplicação, verificando busca, cadastro e liberação da câmera no layout móvel. O teste automático não substitui a leitura de um rótulo com a câmera física do aparelho.

## Busca de vinhos no cadastro

A busca autenticada consulta primeiro o catálogo aberto [ELID.wine](https://elid.wine/api), sem chave. O nome digitado é enviado ao serviço quando a pessoa toca em Buscar. Os dados básicos são licenciados em CC BY 4.0 com atribuição exibida no aplicativo. A resposta é uma sugestão sujeita a cobertura e erros: todos os termos textuais devem aparecer na sugestão, e a safra nunca é inferida a partir da pesquisa. Se o resolvedor não trouxer sugestões relacionadas, uma segunda busca textual limitada tenta encontrá-las. Os campos precisam ser conferidos e completados no rótulo. O endpoint compartilha o limite persistente de 30 identificações por hora com a identificação por código; o serviço externo também aplica seus próprios limites.

Quando o ELID não retorna sugestões, a WineAPI pode ser usada como alternativa se houver uma licença apropriada e uma chave em `WINEAPI_API_KEY` no arquivo local `.env.local`. O plano gratuito da WineAPI restringe o uso a fins pessoais e não comerciais. Não use o prefixo `NEXT_PUBLIC_` nessa variável: a chave é lida somente pelas rotas do servidor. Depois, reinicie `npm run dev`. O arquivo `.env.local` já é ignorado pelo Git.

As rotas de busca exigem uma sessão ativa na adega e chamam a WineAPI pelo servidor. A seleção de um resultado carrega os detalhes da ficha; revise os campos preenchidos antes de salvar. Se não houver resultado ou a API estiver indisponível, o cadastro manual continua disponível.

Ao buscar no cadastro, as fichas já existentes na própria adega também aparecem por nome, produtor ou safra, inclusive na demonstração local e quando o catálogo externo falha. Escolher uma ficha exige revisar e confirmar novamente a safra e o reaproveitamento antes de adicionar garrafas.

Nos campos de país, a aplicação sugere nomes comuns em português e padroniza variantes conhecidas; países não listados continuam aceitos. Quando uma prateleira existente usa outra grafia para o mesmo país, o cadastro preserva o valor da regra para que a posição continue compatível com o banco.

## Configuração guiada

No primeiro acesso, a pessoa informa o nome da adega, a quantidade de prateleiras e o tamanho e a organização de cada uma. A revisão permite voltar e corrigir antes de salvar. É possível usar a configuração padrão e editar as prateleiras depois. Contas existentes continuam com seus dados. A gravação guiada só substitui a prateleira inicial intacta e ocorre em uma única transação.

Na demonstração local, **Configurar adega** permite criar uma nova adega vazia após confirmar a substituição dos dados locais. O teste móvel no Chrome pode ser executado com `npm run test:cellar-setup-local`. A migration aditiva `0014_cellar_setup.sql` foi aplicada e conferida na branch Neon de desenvolvimento. A regra do projeto continua proibindo executar migrations ou testes no banco de produção.

## Identificação por EAN-13 e fotografia — Fase 2

O cadastro aceita EAN-13 digitado ou lido pelo scanner `@zxing/browser`. A validação inclui o dígito verificador no cliente, no servidor e na migration. O scanner pede a câmera traseira quando disponível; requer HTTPS, mostra erros de permissão/dispositivo, cancela e libera os tracks de mídia ao fechar ou após uma leitura válida. O cadastro manual e a busca textual WineAPI existentes continuam disponíveis.

A consulta ao Open Food Facts reconhece os estados textuais da API v3 e só apresenta a ficha quando o código retornado corresponde ao solicitado. A compatibilidade foi verificada com uma ficha pública no ambiente de testes do fornecedor; isso não garante que todo vinho esteja no catálogo.

Na busca da coleção, digite um EAN-13 completo ou use **Ler código** para ver as fichas às quais ele foi associado e abrir a localização de cada garrafa. Um código pode corresponder a mais de uma safra. A associação exige confirmação no cadastro e também funciona na demonstração local; ela não identifica automaticamente códigos que ainda não foram associados.

O fluxo autenticado consulta primeiro associações da própria adega sob RLS, depois Open Food Facts, complementa pela WineAPI quando explicitamente habilitada, pode pesquisar a web quando o usuário autoriza e a integração foi habilitada, e só compara ambiguidades com OpenAI quando há chave, flag do servidor e consentimento por busca. A foto é alternativa separada e só é enviada depois de consentimento explícito. Provedores nunca escrevem no inventário; o usuário escolhe uma sugestão, revisa a ficha, informa quantidade e posições e confirma. A associação EAN-vinho e o lote são gravados na mesma transação. O EAN identifica o produto, não a safra. Candidatos e campos extraídos precisam de revisão.

Novas variáveis (todas as integrações opcionais ficam desligadas por padrão):

```text
ENABLE_WINEAPI_IDENTIFICATION=false
BRAVE_SEARCH_API_KEY=
ENABLE_EXTERNAL_WEB_SEARCH=false
OPENAI_API_KEY=
OPENAI_IDENTIFICATION_MODEL=gpt-4.1-mini
ENABLE_OPENAI_IDENTIFICATION=false
```

O endpoint Open Food Facts não recebe chave, usa `no-store` e não mantém cache local de seus dados. A base está sob ODbL e seus conteúdos sob Database Contents License; confirme atribuição, obrigações de compartilhamento e adequação ao produto antes do uso comercial. As fotos do catálogo possuem licença separada e não são copiadas. A WineAPI está desligada por padrão porque os termos publicados restringem o plano gratuito ao uso pessoal e não comercial; não a use comercialmente sem autorização/licença. Brave Search custa atualmente US$ 5/1.000 consultas depois de créditos mensais disponíveis; a configuração requer chave, flag e autorização individual. Chamadas OpenAI não foram habilitadas; custo depende do modelo, volume de tokens e imagens. Configure limites e orçamento no provedor antes de ativar.

A migration `0007_intelligent_wine_identification.sql` cria a associação por adega e vinho (várias safras podem compartilhar o mesmo EAN), valida checksum, RLS de leitura e quotas persistentes de 30 identificações, 5 análises de foto e 5 resoluções por IA por usuário por hora. A validação anterior em Neon real está registrada em `TESTES_APIS.md`. Nesta revisão, as migrations 0008 e 0009 foram aplicadas somente à branch Neon temporária `codex-fase3-validation-20261123`; nenhuma migration foi aplicada à connection string de `web/.env.local` ou a produção.

Para regressão determinística: `npm run test:identification`, `npm run test:phase3:ui-local` e `npm run test:ui-identification-local`. O teste de migrations local requer Docker e usa apenas um container PostgreSQL temporário com Neon Auth simulado; ele não rodou nesta revisão porque o daemon do Docker Desktop estava indisponível. O E2E autenticado da Fase 3 via Data API/Preview ainda está pendente. A consulta real de leitura ao Open Food Facts para os EANs de referência é reproduzível com `npm run test:identification:live`; códigos ausentes podem passar a existir no catálogo no futuro. A rota e os provedores WineAPI/Brave/OpenAI também têm integrações por adaptador/mock; chaves e autorização são necessárias para teste real e mock não conta como integração externa validada.

Fontes de referência dos códigos testados: EAN `7892500022445` aparece como Vinho Chileno Panul Carménère 750 ml no [Atacadão](https://www.atacadao.com.br/vinho-chileno-panul-carmenere-garrafa-com-750ml-82045/p) e em tabela oficial de compras do [Diário Oficial de Mato Grosso do Sul](https://assets.imprensaoficial.ms.gov.br/public/prd/Diario%20Oficial/2026/04/06/DO12118_06_04_2026_SUP_1.pdf). A [busca pública pelo EAN `8436559528924`](https://barcode-list.ru/barcode/RU/%D0%9F%D0%BE%D0%B8%D1%81%D0%BA.htm?barcode=SAUVIGNON) lista Montecruz Cabernet Sauvignon 750 ml; o [produtor confirma o rótulo e a uva](https://bodegasfernandocastro.com/en/wines/montecruz-cabernet-sauvignon/), mas não publica esse EAN. Confirme no rótulo físico. Open Food Facts foi consultado ao vivo para ambos e retornou HTTP 404 sem ficha; isso não confirma nenhuma correspondência externa.

## Instalação no celular

Na tela de entrada, **Explorar demonstração** abre uma adega fictícia sem criar conta. As alterações são temporárias, ficam apenas na memória da página e desaparecem ao voltar ao login ou recarregar. A demonstração permite apresentar o mapa, a busca e o cadastro manual. Consultas a catálogos externos exigem uma conta conectada.

Na tela da adega, use **Instalar app**. O Chrome pode apresentar a instalação do próprio navegador. No iPhone ou iPad, abra no Safari e use **Compartilhar → Adicionar à Tela de Início**. A instalação exige HTTPS em produção. Sem internet, o app mostra um aviso e permite tentar novamente. Os dados da conta permanecem no servidor e precisam de conexão para consulta e alteração.

Após `npm run build`, `npm run test:pwa-offline` verifica no Chrome a orientação de instalação, o aviso sem conexão e a reconexão. A instalação em um aparelho físico ainda precisa ser validada.

## Banco e autenticação

A tela de entrada oferece recuperação de senha por link enviado pelo Neon Auth. O domínio público da aplicação e o endereço `/redefinir-senha` precisam estar autorizados na configuração de autenticação da branch. O envio real depende do serviço de e-mail configurado no Neon. O teste `npm run test:auth-recovery-local` verifica o fluxo no Chrome com respostas simuladas, sem enviar e-mails. A entrega de e-mail e a redefinição em uma conta real ainda precisam ser verificadas em um ambiente autorizado.

O projeto usa Neon Postgres, Neon Auth e a Data API. O cadastro cria a adega e a primeira prateleira; login e consultas usam o endereço público do endpoint, sem senha do banco no navegador. O Postgres aplica RLS para separar os dados por proprietário. O branch de desenvolvimento é Free, persistente (`Expires: Never`) e tem as migrations 0001–0014.

A estrutura 0001–0014 já está aplicada no branch de desenvolvimento. Não reaplique essas migrations. Para migrations futuras ou seed, copie a connection string direta do botão **Connect** no branch `fase4-dev-persistente-20261124` para `DATABASE_URL` dentro de `.env.local`, confira o ID `br-falling-base-beux9a0a` no console e só então execute:

```powershell
npm run db:migrate
```

As migrations 0010–0014 criam a janela de consumo, reforçam a proteção de garrafas, habilitam a edição da ficha e configuram o início guiado. A estrutura 0001–0014 foi aplicada ao desenvolvimento e, com autorização específica, à branch de produção `br-bold-band-bekpj4x6`. Em produção foram conferidos o registro das 14 migrations e a proteção por linha das tabelas da aplicação. Os testes de autenticação, operações de estoque e isolamento entre duas contas foram executados no Neon de desenvolvimento.

A aplicação está publicada em [adega-inteligente-liard.vercel.app](https://adega-inteligente-liard.vercel.app/). A entrada e a demonstração foram conferidas no Chrome. A entrega de e-mails, o uso com uma conta real e a instalação em aparelho físico ainda precisam de validação. O Neon recomenda um provedor de e-mail próprio para produção.

Mantenha `DATABASE_URL` local e privada. O app normal só precisa de `NEXT_PUBLIC_NEON_DATABASE_URL`.

Na Vercel, a compilação identificada por `VERCEL_ENV=production` exige um endpoint público Neon em HTTPS, sem credenciais, e rejeita o endpoint conhecido da branch de desenvolvimento. Isso impede publicar acidentalmente a demonstração local ou essa branch como produção; não verifica se outro endpoint realmente pertence à branch correta nem se seu banco está pronto. Mantenha as variáveis de sistema da Vercel habilitadas e confirme separadamente o ambiente, o esquema, a autenticação e o acesso antes de publicar.

## Dados de demonstração

Depois de criar uma conta no app, a seed opcional adiciona sete rótulos e 26 garrafas em duas prateleiras. Ela pede o e-mail da conta e usa `DATABASE_URL` local. Uma adega que já tenha garrafas não é alterada.

```powershell
npm run db:seed
```

O branch é compartilhado somente como ambiente de desenvolvimento; não cadastre dados reais. Previews e o app local usam o endpoint público do mesmo branch, e a produção permanece em branch separada. Não é necessário instalar Docker para o uso normal do app.

## Histórico e avaliações

A tela Histórico apresenta movimentações, trocas e retiradas, incluindo origem, destino, data e responsável. O banco associa cada evento à conta autenticada; retiradas também registram o motivo opcional. Garrafas retiradas continuam disponíveis para avaliação pelo histórico. Cada avaliação exige nota de 1 a 5 estrelas e aceita comentário opcional; a média considera todas as notas da mesma ficha de vinho e safra, inclusive garrafas retiradas.

Para testar as regras no Neon, use exclusivamente uma branch de teste isolada e siga as instruções de regressão abaixo. O teste cria dados temporários em uma transação e os reverte ao terminar.

### Regressão em branch Neon isolada

Os testes escrevem dados temporários. Crie e confirme uma branch de teste separada antes de executar; nunca aponte `DATABASE_URL` para produção. Configure os IDs obtidos no console Neon, não nomes de branches:

```powershell
$env:TEST_NEON_BRANCH_ID = 'br-id-da-branch-de-teste'
$env:TEST_NEON_PRODUCTION_BRANCH_ID = 'br-id-da-branch-de-producao'
npm run test:phase3
npm run test:auth-rls
npm run test:concurrency
```

Os scripts conferem `neon.branch_id` na conexão e exigem IDs distintos; a confirmação da identidade da branch de produção no console continua necessária. Use credenciais e endpoint exclusivos da branch de teste. `test:phase3` usa transação revertida e JWT simulado; `test:auth-rls` cria duas contas reais de teste pela Neon Auth, verifica permissões pela Data API e apaga seus registros; concorrência usa duas conexões e apaga os próprios registros. Interrupções podem deixar registros de teste. Não execute em uma branch que contenha dados de produção não isolados.

### Preparação limpa de uma branch Neon

Em uma branch de teste sem dados da aplicação, inicialize Neon Auth e ative a Data API com Neon Auth **antes** das migrations. A ativação provisiona o esquema gerenciado `auth` e `auth.uid()`, enquanto Neon Auth fornece `neon_auth.user`; as migrations dependem desses componentes. Não apague nem recrie esquemas gerenciados. Confirme o projeto e a branch da connection string antes de executar `npm run db:migrate`. Esta instrução não autoriza migrations em produção.

### Teste de interface

Instale o Chromium com `npx playwright install chromium`, ou configure `PLAYWRIGHT_CHROMIUM_EXECUTABLE` para um Chrome/Chromium compatível. Em terminal separado, inicie a aplicação em `http://localhost:3101` com `NEXT_PUBLIC_NEON_DATABASE_URL` apontando para a mesma branch Neon isolada de `DATABASE_URL`. Em seguida, configure `TEST_NEON_BRANCH_ID` e `TEST_NEON_PRODUCTION_BRANCH_ID` como acima e execute `npm run test:ui-e2e`. O teste cria uma conta descartável, bloqueia requisições a outros endpoints Neon e remove seus registros ao terminar; interrupções podem deixar dados de teste.

### Exercício de recuperação

Um procedimento validado em 18/11/2026 criou uma branch-snapshot contendo dados descartáveis e, depois de alterar a origem, criou uma segunda branch a partir do snapshot. Foram comparados registros, migrations, definições de funções, ACLs, tabelas e políticas/RLS. Branches Neon são cópias do mesmo provedor, sujeitas a cotas e retenção; este exercício não substitui uma política de backup independente e recuperação de desastre.
