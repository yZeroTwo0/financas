# Minhas Finanças

App de finanças pessoais (PWA) para iPhone e computador. Feito com React + Vite, dados no Supabase.

## Rodar no computador
1. `npm install`
2. Copie `.env.example` para `.env` e preencha com a URL e a chave anon do Supabase.
3. `npm run dev` e abra o endereço mostrado.

## Configurar o Supabase (uma vez)
1. Crie um projeto grátis em https://supabase.com.
2. Em **SQL Editor**, cole o conteúdo de `supabase/schema.sql` e clique em **Run**.
3. Em **Project Settings > API**, copie a *Project URL* e a chave *anon public*.

## Publicar (GitHub Pages, grátis)
1. Suba este código para um repositório no GitHub.
2. Em **Settings > Secrets and variables > Actions > Variables**, crie `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`.
3. Em **Settings > Pages**, escolha **Source: GitHub Actions**.
4. A cada push na branch `main`, o app é publicado.
5. No Supabase, em **Authentication > URL Configuration**, coloque o endereço do GitHub Pages como *Site URL*.

## Instalar no iPhone
Abra o endereço no Safari, toque em Compartilhar e depois em **Adicionar à Tela de Início**.
