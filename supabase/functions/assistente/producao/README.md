# assistente em produção

A função publicada é um stub que baixa `fontes-fn/fontes/assistente/ast-carregador-AAAAMMDD.js`
do Storage, confere o SHA-256 fixado no stub e executa. Este `carregador.js` é a cópia exata do que
está no Storage: ele baixa o pacote `ast-9a8deb9923e8.js`, aplica os ajustes e sobe o servidor.

2026-12-15: mensagens para o cliente (sugestão e retomada) nunca citam o código do imóvel; falam do
tipo e do bairro, com o link do imóvel logo depois.
