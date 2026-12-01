# Dr. Leitão

Projeto acadêmico de organização financeira pessoal do IFES. Permite criar uma conta, registrar receitas e despesas e acompanhar o saldo. O reconhecimento de voz em português brasileiro preenche o formulário para revisão antes do cadastro.

**Integrantes:** José Augusto Costa Breciani, Letícia da Silva Comissario, Raíssa Andrade Dutra e Samiya H. K. Andrade.

## Funcionalidades

- Contas individuais, com senhas armazenadas como hash e sessões persistidas no banco.
- Receitas e despesas com data, categoria e situação; filtros por mês e categoria. O saldo inclui todas as receitas e apenas despesas pagas, respeitando os filtros aplicados.
- Comandos de voz como “comprei uma blusa por 50 reais” e “recebi meu salário de 4000”. O aplicativo sugere os campos para conferência; não salva automaticamente.
- Cadastro de categorias nas configurações, limpeza de lançamentos e exclusão de conta com seus dados.

Os módulos de ensino financeiro, cartão, faturas, plano de quitação, alertas e PDF estão fora deste incremento.

## Executar com Docker

Requisitos: Docker com Compose. Na raiz do projeto:

```bash
docker compose up --build
```

Abra <http://localhost:3000>, crie uma conta e faça os lançamentos. A primeira inicialização aplica as migrações automaticamente. O banco usa um volume Docker persistente: parar os contêineres não apaga os dados. Para somente construir a imagem, execute `docker build -t dr-leitao .`.

O arquivo `compose.yaml` tem credenciais exclusivamente para desenvolvimento local. Nunca as use em produção. Não use `docker compose down -v` se quiser manter os dados locais, pois essa opção remove o volume.

## Executar sem Docker

Requisitos: Node.js 24.15 ou superior da linha 24 (ou 26+) e PostgreSQL acessível. Crie um banco vazio e copie `.env.example` para `.env`. Ajuste `DATABASE_URL` e `SESSION_SECRET` no arquivo; o segredo precisa ter pelo menos 32 caracteres aleatórios. No PowerShell, execute:

```powershell
Copy-Item .env.example .env
npm.cmd ci
node --env-file=.env servidor/index.js
```

Altere `.env` antes do último comando. Em outros terminais, use `npm ci`. Abra <http://localhost:3000>. As migrações versionadas são aplicadas ao iniciar; também podem ser executadas com `node --env-file=.env servidor/migrate.js`. Não compartilhe o `.env` nem a URL do banco.

## Testes

```bash
npm test
```

Sem configuração adicional, os testes de integração usam PostgreSQL embutido em memória e exercitam migrações, sessões, isolamento, filtros, importação e exclusão. Para testar contra um PostgreSQL dedicado, configure `TEST_DATABASE_URL` antes de executar os testes. **Atenção:** os testes apagam os dados das tabelas do aplicativo nesse banco; não aponte para um banco com dados que queira preservar. O GitHub Actions executa os testes em PostgreSQL e constrói a imagem Docker.

## Voz

Use o Chrome, permita o microfone e tenha conexão com a internet. Clique em **Ditar lançamento** e fale, por exemplo:

- “Comprei uma blusa por cinquenta reais”;
- “Paguei conta de luz por 50 reais e 90 centavos”;
- “Recebi meu salário de quatro mil reais”.

A interpretação aceita variações como “gastei 50 reais no mercado”, “recebi dividendo de 45000” e “vendi meu carro por 60000”. Frases com mais de um valor precisam ser separadas em lançamentos individuais. O reconhecimento é configurado para `pt-BR`; essa configuração não garante rejeição perfeita de outros idiomas. Despesas ditadas sugerem a data atual e a situação **paga**; selecione uma categoria cadastrada. Revise e corrija os campos antes de clicar em cadastrar.

O suporte à Web Speech API depende do navegador, do dispositivo e do serviço de reconhecimento, que pode receber o áudio. Caso não esteja disponível, use o cadastro manual. O navegador exige contexto seguro: HTTPS ou localhost.

A transcrição é enviada ao Gemini pelo servidor, usando `GEMINI_API_KEY`. A transcrição pode ser usada pelo Google para melhorar seus produtos no plano gratuito; use dados fictícios na demonstração. O sistema valida a resposta, rejeita frases ambíguas e nunca salva automaticamente. Em caso de limite, erro ou chave ausente, preencha o cadastro manualmente.

## Publicação gratuita: Render + Neon

1. Envie as alterações deste repositório para o GitHub e verifique o workflow **Testar e validar imagem**.
2. Crie um projeto gratuito no [Neon](https://neon.com/) e obtenha a URL de conexão PostgreSQL com SSL habilitado. Guarde-a como segredo.
3. No [Render](https://render.com/), abra **+ New → Blueprint**, conecte o GitHub e selecione este repositório e a branch que contém `render.yaml`. O arquivo precisa estar publicado no GitHub antes dessa etapa. O serviço usa o `Dockerfile`, gera o segredo de sessão e solicita duas variáveis: `DATABASE_URL` com a conexão pooled do Neon e `DATABASE_URL_UNPOOLED` com a conexão direta usada pelas migrações. Não publique essas URLs no repositório.
4. Aguarde o deploy, abra a URL HTTPS criada pelo Render e teste conta, lançamento manual e voz. O serviço aplica as migrações ao iniciar. Novos commits na branch conectada geram deploy depois que os checks do CI passam.
5. Após exportar eventuais dados antigos, desative o GitHub Pages nas configurações do repositório ou atualize o endereço divulgado para a URL do Render. A remoção do workflow antigo não apaga automaticamente uma publicação anterior.

O Render gratuito pode suspender o serviço após inatividade; o primeiro acesso pode demorar. O Neon tem cotas gratuitas de uso. Acompanhe os limites e a disponibilidade nos painéis dos provedores. O sistema não armazena dados persistentes no sistema de arquivos do contêiner.

O PostgreSQL do Neon está integrado à aplicação. O Neon Auth foi ativado no projeto e testado separadamente, mas **a aplicação ainda usa o próprio login com senhas e sessões no PostgreSQL**: a exclusão de usuário pelo SDK do Neon Auth retornou `user_not_found` durante a validação. Não configure o Neon Auth como login do aplicativo até resolver e testar também a exclusão de conta.

## API e estrutura

O contrato está em [api/openapi.yaml](api/openapi.yaml). A API e a interface são servidas pela mesma origem. As operações de escrita exigem o cabeçalho `X-Requested-With: DrLeitao`; a autenticação usa cookie de sessão `HttpOnly` e `SameSite=Lax`. Em produção, a aplicação espera HTTPS atrás do proxy e marca o cookie como `Secure`.

As regras de lançamento compartilhadas ficam em `incremento/regras.js`, a interpretação de voz em `incremento/voz.js`, a API em `servidor/` e as migrações em `servidor/migrations/`.
