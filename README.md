# Site de Receitas & Vitrine de Fotos

Aplicação Node.js + Express + SQLite para gerenciar receitas (com filtros, partes de preparo e exportação PDF) e exibir uma vitrine pública de fotos com pedidos via WhatsApp.

## Onde fica cada coisa

```text
Site-receitas/
├── api/index.js          # Entrypoint serverless (Vercel)
├── database/receitas.db  # Banco de dados único (receitas, vitrine e usuários)
├── docs/                 # Arquivos de exemplo (receitas-exemplo.csv)
├── lib/                  # Camada compartilhada (db, upload, rateLimit)
├── modulos/
│   ├── auth/             # Login, primeiro acesso e troca de senha
│   ├── receitas/         # Caderno de receitas (área logada)
│   └── vitrine/          # Vitrine pública de fotos + pedido WhatsApp
├── public/               # CSS compartilhado, portal inicial e uploads de imagens
│   └── uploads/
│       ├── galeria/      # Fotos da vitrine
│       └── receitas/     # Fotos das receitas
├── scripts/              # Utilitários (ex.: reset-login.js)
├── tests/                # Testes automatizados (node --test)
└── server.js             # Servidor Express principal
```

## Login e Senha

Por segurança, a senha nunca fica salva em texto puro em arquivos — ela é gravada criptografada (`scrypt`) na tabela `usuarios` dentro de `database/receitas.db`.

Se você esquecer o usuário ou a senha:

```bash
npm run reset-login
```

Esse comando limpa apenas os usuários cadastrados (sem apagar receitas nem fotos). Depois disso, acesse `/login.html` para criar um novo usuário e senha na tela de **Primeiro acesso**.

## Comandos

- Iniciar localmente: `npm start` (abre em `http://localhost:3000`)
- Rodar testes: `npm test`
- Redefinir login/senha: `npm run reset-login`
