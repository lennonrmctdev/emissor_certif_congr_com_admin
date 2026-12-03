# Certifica

Aplicação single-page demonstrativa para administrar eventos e emitir certificados de participação.

## Executar

Sirva esta pasta por HTTP local (por exemplo, `python -m http.server 8000`) e abra `http://localhost:8000`.

## Acesso inicial

- Perfil: Admin
- CPF: `000.000.000-00`
- Senha provisória: `1234`

No primeiro acesso, crie uma nova senha com pelo menos oito caracteres. Contas criadas pelo administrador e contas de participantes também começam com a senha provisória `1234` e exigem a troca no primeiro acesso.

Se um usuário esquecer a senha, o administrador pode abrir **Gestão da plataforma → Usuários → Redefinir senha**. A senha temporária volta a ser `1234` e deverá ser alterada no próximo acesso. Como esta versão não envia e-mails e não tem backend, a redefinição é feita pelo administrador.

Na aba **Personalização**, o administrador pode definir nome e frase da entidade, enviar/remover a logo, escolher as cores principal e de destaque e personalizar a identificação e o rodapé do certificado. Essas opções são aplicadas ao cabeçalho, à tela inicial e aos certificados.

Esta demonstração mantém uma única identidade visual por navegador. Para várias empresas compartilharem uma instalação, cada uma com seus próprios usuários, eventos, certificados e identidade visual, será necessário implementar contas de organização (multi-tenant) e armazenamento isolado no backend.

O evento demonstrativo “Congresso de Tecnologia e Inovação” e sua arte de certificado são incluídos automaticamente. O administrador pode cadastrar eventos com um banner horizontal (exibido no painel, na lista de eventos e na tela acessada pelo link) e enviar separadamente uma imagem de fundo para a arte do certificado. O certificado é gerado em PDF A4 paisagem: uma página quando não há conteúdo programático e duas páginas quando há ementa ou o evento está configurado como frente e verso. O verso contém o programa e o código de autenticidade.

No cadastro do evento, informe palestrante/instrutor, instituição promotora e logotipo, período, carga horária, modalidade, local/data de emissão e até dois responsáveis com seus cargos. Na inscrição, cada participante confirma o nome completo, o tipo de participação e o documento CPF ou RG que será impresso. O certificado inclui um código único e um link de validação. Nesta demonstração, a validação consulta o armazenamento local do navegador; não é uma verificação pública entre dispositivos.

Na lista de eventos do painel, use **Abrir link do evento** ou **Copiar link** para gerar um endereço direto e legível, por exemplo `?evento=congresso-de-tecnologia&id=ID`. Ao abrir, o participante verá o evento selecionado antes de entrar ou criar uma conta. Links antigos no formato `?evento=ID` continuam compatíveis.

## Limites da demonstração

Os dados e as imagens ficam no `localStorage` do navegador. Por isso, os links diretos só encontram o evento no navegador que já tem os dados cadastrados; não funcionam como links públicos para participantes em outros dispositivos. Além disso, endereços `localhost` ou `127.0.0.1` só abrem no próprio computador. As contas, permissões e emissões também não são compartilhadas entre dispositivos nem protegidas contra alterações feitas pelo próprio usuário do navegador. O hash de senha no cliente não substitui autenticação segura. Para links públicos e uso real, conecte a aplicação a uma API com autenticação, autorização, banco de dados e validação de emissão no servidor.
