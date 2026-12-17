# auto-effort

[English](README.md)

Pare de escolher o modo de raciocínio. O que é simples recebe pouco raciocínio; o que é difícil, mais.

- **OpenCode V2:** um plugin que troca o esforço de raciocínio a cada pedido.
- **Claude Code, Codex, Antigravity e ChatGPT:** uma regra curta de texto. Esses programas não deixam um complemento trocar o nível, então o modo fica onde você deixou e a regra orienta quanto pensar.

## Instalar

Baixe `auto-effort.zip` em [Releases](https://github.com/wing71/auto-effort/releases/latest) e extraia.

- **Windows:** abra `instalar.cmd`. O Windows pode avisar que o arquivo foi baixado; dá para ler no Bloco de Notas antes.
- **macOS / Linux:** rode `sh install.sh --pt`.

Depois reinicie os programas e comece uma conversa nova. No OpenCode, deixe a variante do modelo em `default`.

O instalador só põe a regra nos programas que você tem, e nunca mexe num `CLAUDE.md` ou `AGENTS.md` que já tenha texto seu.

**À mão:** copie `index.ts` para `~/.config/opencode/plugins/auto-effort/index.ts`.
Nos outros, cole `regra.md` em `~/.claude/CLAUDE.md` ou `~/.codex/AGENTS.md`.
No ChatGPT, cole `chatgpt.txt` nas Instruções personalizadas.

## Desligar

- **Tudo:** abra `desativar.cmd` (Windows) ou rode `sh install.sh off --pt`. Para religar, instale de novo.
- **Só uma tarefa no OpenCode:** escolha a variante à mão. O plugin nunca muda a sua escolha.

## Como o plugin decide

| Nível | Quando |
|---|---|
| `low` | cumprimento, comando simples, pergunta de resposta direta |
| `medium` | tudo em que ele tiver dúvida |
| `high` | defeito relatado, função de várias partes, refatoração, desempenho, ação destrutiva |
| `max` | vários sinais difíceis num pedido curto, falhas repetidas ou "pense bem" |

- "ok" e "continue" mantêm o nível da tarefa em andamento, até `high`.
- Três falhas seguidas de ferramenta ou comando, inclusive comando morto por sinal, sobem um nível. Tarefa longa, sozinha, não sobe.
- Só conta o que você digitou. Avisos automáticos, resumos da conversa e arquivos anexados são ignorados.
- Se o modelo não tiver o nível escolhido, usa o mais próximo.

Ele não faz nenhuma chamada extra a modelo e não envia nada para lugar nenhum.

## Funciona bem?

Ele reconhece palavras; não entende o pedido. Em 157 frases escritas por outros modelos, que não viram o código:

| | Resultado |
|---|---|
| Nível exato | 64% |
| No máximo um nível de diferença | 98% |
| `max` sem precisar | 1 frase |

Esses níveis também são opinião de outro modelo, então é uma medida aproximada. As frases estão em [`test/blind.json`](https://github.com/wing71/auto-effort/blob/main/test/blind.json).

## Limites

- Testado no OpenCode 2.5.1, no Windows 11. No macOS e no Linux, só o instalador e os testes de unidade são conferidos.
- Reconhece português e inglês. Em outros idiomas, quase tudo vira `medium`.
- Modelos sem esforço ajustável não mudam. Alguns não têm `medium`, e aí `medium` vira `high`.
- Gemini no terminal e outros sites de chat não leem a regra.

## Ajustes

Edite `DEFAULT_SETTINGS`, no começo do `index.ts`. `maxLevel: "high"` impede o uso de `max`; `debug: true` registra cada decisão.

## Contribuir

Errou o nível? Abra uma issue com a frase, o nível que saiu e o que você esperava.
Os testes ficam no repositório, não no zip. Com Node 22.18 ou mais novo, clone e rode `npm test`.

Licença MIT. Sem vínculo com OpenCode, Anthropic, OpenAI ou Google.
