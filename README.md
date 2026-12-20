# Leitor de Livros — app do celular (PWA)

App do celular do projeto Leitor de Livros. O programa do computador gera os audiobooks e envia para o
Google Drive de cada pessoa; este app entra com a mesma conta Google, mostra a biblioteca, baixa os
áudios para ouvir sem internet e sincroniza o "onde parou" com o computador.

- Endereço: https://jhonygabrielguerguti-hash.github.io/leitor-de-livros/
- Instalar no Android: abrir no Chrome → menu ⋮ → **Adicionar à tela inicial**.
- Acesso ao Drive com o escopo `drive.file`: o app só enxerga os arquivos que o Leitor de Livros criou.
  Nenhuma senha ou chave fica guardada no app; o acesso do Google dura 1 hora e fica só na memória.
- Atualização: a versão nova fica esperando e só entra quando a pessoa toca em **Atualizar**.
  Ao publicar uma versão nova, mude `VERSAO` em `sw.js`.

Arquivos: `index.html`, `estilo.css`, `app.js`, `sw.js` (offline e atualização), `manifest.webmanifest`, ícones.
