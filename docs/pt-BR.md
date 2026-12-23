# O servidor salvou. A outra pessoa viu?

Ana acompanha a célula B2. Bia grava 15. O servidor confirma a edição para Bia. Se ele esquecer a assinatura de Ana quando sair da memória, a tela dela continua mostrando o valor antigo. Uma consulta posterior devolve 15 e esconde o problema.

Abra a pasta do projeto. Use Node.js 22 a partir de 22.19 ou Node.js 24 ou superior.

```sh
npm ci
npm run test:workers -- --reporter=verbose
```

A primeira etapa instala o ambiente de teste. A segunda executa o Worker local, sem publicar nada. O teste da versão com defeito passa quando detecta a mensagem que faltou.

| Momento da interrupção | Assinatura só em memória | Assinatura restaurada |
| --- | --- | --- |
| Depois de Ana assinar | A atualização some | Ana recebe 15 |
| Depois da edição | Ana já recebeu 15 | Ana recebe 15 |
| Depois de cada uma das duas ações | A atualização some | Ana recebe 15 |

Cada comparação executa duas sessões de controle e repete cada cenário duas vezes. Em `ana/0`, o zero indica a primeira mensagem que Ana esperava. O teste só encerra uma ação depois de receber um marcador em cada conexão.

Se aparecer `inconclusive`, leia a causa antes de atribuir a diferença à retomada. Um prazo esgotado também pode indicar um erro no próprio teste. Confira se cada execução começa com uma instância nova e se algum horário ou identificador aleatório entrou na comparação.

Para conhecer o formato do relatório sem instalar dependências, rode `node examples/local.js`. Esse comando simula a sessão em memória. Para exercitar os dois WebSockets, use o teste de Worker acima.
