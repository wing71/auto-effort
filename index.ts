// TypeScript — ~/.config/opencode/plugins/auto-effort/index.ts — OpenCode V2 (@opencode/plugin 2.5.x)
//
// Escolhe o esforço de raciocínio de cada turno. Três ideias guiam as regras:
//   1. Na dúvida, "medium". "low" só com certeza (saudação, comando simples, pergunta factual).
//   2. "continue", "ok", "aprovado" herdam o esforço da tarefa em andamento.
//   3. Muitos passos não significam tarefa difícil; erros seguidos, sim.
// Variante escolhida à mão (low/high/max) não é tocada.
//
// Só o que a pessoa digitou conta. Avisos, resumos, skills e conteúdo de anexo não sobem o nível.
//
// Para desligar: crie um arquivo chamado DESLIGADO (ou OFF) nesta pasta (ou use desativar.cmd).
// Vale na próxima mensagem, sem reiniciar. Apague o arquivo para ligar de novo.

import { existsSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { Plugin } from "@opencode/plugin"

export type Effort = "none" | "minimal" | "low" | "medium" | "high" | "xhigh" | "max"
export type Level = "low" | "medium" | "high" | "max"
/** "inherit": a mensagem só manda seguir; "ack": só cumprimenta ou agradece. */
export type Verdict = Level | "inherit" | "ack"

type PartLike = { type?: string; text?: string; result?: { type?: string; value?: unknown } }
type MessageLike = { id?: unknown; role?: string; content?: ReadonlyArray<PartLike> | string }
type VariantLike = { id?: unknown; settings?: Record<string, unknown>; body?: unknown }

export interface Settings {
  debug: boolean
  respectManualVariant: boolean
  /** Teto do modo automático. "high" impede o plugin de usar "max" sozinho. */
  maxLevel: Level
  /** Falhas seguidas (ferramenta ou comando) que sobem um nível; o dobro sobe dois. */
  errorStreak: number
  /** Um turno "low" com tantos passos não era simples: vira "medium". */
  lowStepLimit: number
}

export interface TurnSignals {
  /** Conversa aberta por outra IA: o pedido é longo por natureza, então "max" não vale. */
  subagent: boolean
  /** Textos do usuário, do mais antigo ao mais novo. */
  userTexts: string[]
  steps: number
  /** Identifica a última mensagem do usuário; vazio se ela saiu do contexto. */
  turnKey: string
  /** Falhas desde o último sucesso. */
  errorStreak: number
}

export interface TurnState {
  turnKey: string
  base: Level
  level: Level
}

export interface Choice {
  effort: Effort
  settings: Record<string, unknown>
}

export const DEFAULT_SETTINGS: Settings = {
  debug: false,
  respectManualVariant: true,
  maxLevel: "max",
  errorStreak: 3,
  lowStepLimit: 8,
}

const EFFORTS: readonly Effort[] = ["none", "minimal", "low", "medium", "high", "xhigh", "max"]
const LEVELS: readonly Level[] = ["low", "medium", "high", "max"]

const effort_rank = (effort: Effort) => EFFORTS.indexOf(effort)
const level_rank = (level: Level) => LEVELS.indexOf(level)
const is_effort = (value: unknown): value is Effort => EFFORTS.includes(value as Effort)
const is_level = (value: unknown): value is Level => LEVELS.includes(value as Level)

function shift_level(level: Level, steps: number): Level {
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, level_rank(level) + steps))]!
}
const highest = (a: Level, b: Level): Level => (level_rank(a) >= level_rank(b) ? a : b)
const lowest = (a: Level, b: Level): Level => (level_rank(a) <= level_rank(b) ? a : b)

export function read_settings(raw: unknown): Settings {
  const input = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>
  const bool = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback)
  const int = (value: unknown, fallback: number) =>
    typeof value === "number" && Number.isFinite(value) && value >= 1 ? Math.floor(value) : fallback
  return {
    debug: bool(input.debug, DEFAULT_SETTINGS.debug),
    respectManualVariant: bool(input.respectManualVariant, DEFAULT_SETTINGS.respectManualVariant),
    maxLevel: is_level(input.maxLevel) ? input.maxLevel : DEFAULT_SETTINGS.maxLevel,
    errorStreak: int(input.errorStreak, DEFAULT_SETTINGS.errorStreak),
    lowStepLimit: int(input.lowStepLimit, DEFAULT_SETTINGS.lowStepLimit),
  }
}

// ---------------------------------------------------------------------------
// Classificação do pedido. Os padrões abaixo rodam sobre texto minúsculo e sem acento.

const HELLO =
  "(oi+|ola|opa|e ai|hi|hey( there)?|hello|yo|bom dia+|boa (tarde|noite)|good (morning|afternoon|evening))"
const SMALL_TALK =
  "(,? *(tudo (bem|certo|bom)( ai)?|beleza|blz|como vai|how'?s it going|how are you|what'?s up))"
const THANKS =
  "((muito )?obrigad[oa]|valeu|vlw|thanks?( you)?( a lot| so much)?|thank you( so much)?|thx|show|top)"
const ACK_RE = new RegExp(
  `^((${HELLO}${SMALL_TALK}?)|tudo (bem|certo|bom)( ai)?(?= *\\?)|${THANKS}|testando|teste)([\\s,.!]*(cara|mano|amigo|man|that worked|funcionou|deu certo))?[\\s.!?,]*$`,
)
/** Cumprimento antes do pedido: sai antes de classificar. */
const GREETING_RE = new RegExp(`^${HELLO}${SMALL_TALK}?[\\s,.!?:]+`)

const GO = "(ok(ay)?|sim|beleza|blz|certo|perfeito|isso|entao|entendi|aprovad[oa]|yes|yep|sure|show|top|bora|vai|pode|manda|isso mesmo|tudo (bem|certo)|pode ser|sounds good|looks good|yes please|please)"
const NEXT =
  "(continu[ae]r?|prossig[ao]|prossegue|segue|seguir|pode (seguir|continuar|fazer|mesclar|commitar|aplicar|ir)|faz(er)?( isso| ai)?|faca( isso)?|aplique|aplica|corrija|salve|encerre|registre|execut(e|ar)|go( ahead)?|do it|apply|continue|keep going|ship it|vai em frente|manda ver)"
const INHERIT_RE = new RegExp(
  `^(${GO}[\\s,.!]*){0,3}(${NEXT}( (de onde parou|do seu jeito|por favor|entao|agora))?)?([\\s,.!]*(${THANKS}|por favor|please))?[\\s.!,]*$`,
)
/** Acima disso não é só um "ok". Também evita expressão regular lenta em texto longo. */
const SHORT_REPLY = 120

const MECHANICAL_RE =
  /^(ok,? )?(me )?(rod[ae]|abr[ae]|mostr[ae]|list[ae]|leia|(run|show|open|list|read)( me)?( the)?|cat|ls|dir|pwd|git (status|diff|log|branch|show)|(npm|pnpm|yarn|bun) (run )?[\w:-]+)\b( [^\s,;]+){0,4}[\s.!?]*$/

// Perguntas de resposta direta. "por que" fica fora: costuma pedir análise.
const FACT_QUESTION_RE =
  /^(ok,? )?((e )?(qual|quais|quant[oa]s?|onde|quando|quem|que horas|o que (e|falta|significa)|what('?s| is| are)|which|where|when|who)\b|me de o )/
// "Como faço tal coisa" em geral. Sobre este código ou projeto, precisa ler antes de responder.
const HOW_TO_RE =
  /\b(como (que )?(eu )?(vejo|listo|faco|desfaco|instalo|abro|mudo|apago|crio|rodo)|da pra|how (do|can) i|how to|is there a|does \w+ have|what does|what'?s the (diff|command)|whats the (diff|command)|qual (o )?comando)\b/
const THIS_CODE_RE = /\b(ess[ea]s?|est[ea]s?|ness[ea]s?|dess[ea]s?|nest[ea]s?|this|these|that|our|noss[oa])\b/
const MEANING_RE = /\b(o que (significa|quer dizer)|what does .{1,40} mean)\b/


// Pergunta sobre um conceito, em uma frase só: "o que é um deadlock?". A palavra difícil é o
// assunto, não a tarefa. Com artigo definido ("the build") ou gerúndio, fala de um caso concreto.
const CONCEPT_RE =
  /^(e )?((me )?(explica|explique|diz|diga) |(can you )?(explain|tell me) )?(o que (e|sao)|(qual )?(e )?a diferenca entre|(what( is|'?s| are) )?(the )?difference between|what( is|'?s| are))(( an?| uma?)? (?!(the|o|os|as|que|wrong|missing|needed|required|best|necessari\w+|precis\w+|melhor)\b)(?!\w+ing \w)[\w/+#.-]+( (?!(the|o|os|as|para|pra|to)\b)[\w/+#.-]+){0,9})[\s?.!]*$/
/** "Uma frase.", "in one line": diz o tamanho da resposta, não muda a pergunta. */
const BREVITY_RE =
  /[\s,.;?!]+((responda |resuma |explique |answer )?((em|in) )?((so|apenas|just) )?(uma?|duas|dois|one|two|1|2) (frases?|linhas?|paragrafos?|palavras?|sentences?|lines?|words?)|resumidamente|briefly|em poucas palavras)[\s.!]*$/
const INDEFINITE_RE = /\b(um|uma|an?|entre|between) /
const HOW_IT_WORKS_RE = /^(me )?(explica|explique|explain) (como|how) /
/** Só o nome do assunto, sem dizer o que fazer: "o algoritmo de dijkstra". */
const BARE_TOPIC_RE = /^(o|a|os|as|the) [\w-]+( (de|do|da|of) [\w-]+)?[\s.!?]*$/
const ACTION_RE =
  /\b(refator(e|a|ar)|refactor|migr(e|a|ar|ate)|otimiz(e|a|ar)|optimize|audit(e|a|ar)?|investig(ue|a|ar|ate)|debug|corrij\w*|corrig\w*|arrum\w*|consert\w*|fix|projeto|project|codigo|code|meu|minha|my|aqui|here)\b/
/** Como organizar algo é decisão de projeto, mesmo em forma de pergunta. */
const DESIGN_QUESTION_RE =
  /\b(melhor (jeito|forma|maneira)|best way|como (eu )?(devo|deveria)|how should (i|we))\b.{0,20}\b(estrutur|organiz|model|projet|structur|organis|design|architect|divid|split)/
const TYPO_RE = /\b(erros? (de )?(digitacao|ortografia|portugues)|typos?|spelling (errors?|mistakes?))\b/

const NO_PROBLEM_RE =
  /\b(sem|nenhuma?|zero|0|no|without)( mais)?( nenhuma?)? (erros?|falhas?|fail(s|ed|ures?)?|bugs?|errors?|problemas?)\b|\b(nao|n) (tem|tenha|teve|ha|deu|da|de)( nenhum| mais)? (erros?|falhas?|bugs?|problemas?)\b|\b(doesn'?t|does not) have (any )?(errors?|bugs?|issues)\b|\b(error handling|tratamento de erros?|error (page|message)|(pagina|mensagem) de erro)\b/g

const SYMPTOM_RE = new RegExp(
  [
    "\\b(erros?|errors?|exceptions?|stack ?trace|traceback|panic|segfault|bugs?|bugad[oa])\\b",
    "\\b(crash\\w*|falh(a|as|ou|ando|am)|fail(s|ed|ing|ure)?|trav(a|ou|ando|ad[oa]|am)|congel(a|ou|ando))\\b",
    "\\b(quebr(ou|ad[oa]s?)|pior(ou|aram)|errad[oa]s?|tort[oa]s?|broken)\\b",
    "\\b(some|sumiu|sumiram|sumindo|desaparec\\w+|atravess(a|am|ando|ou))\\b",
    "\\b(nao|n)( \\w+){0,2} (funcion\\w+|aparec\\w+|carreg\\w+|abr(e|iu|indo)|respond\\w+|consig\\w+|anim(a|am|ou)|salv(a|ou)|volta|da (pra|para)|deu certo|acontece)\\b",
    "\\bcontinuam? (a mesma|com|sem|igual)\\b|\\b(nao|n) tem como\\b|\\b(falls? through|disappears?|stuck|freez\\w+|hangs?)\\b",
    "\\bnada acontece\\b|\\bsem (conseguir|funcionar)\\b|\\b(doesn'?t|does not|isn'?t|not) work",
    "\\b(fecha|fechou|reinicia|desliga) sozinh",
    "\\btela (\\w+ )?(preta|branca)\\b|\\bcarregando infinit",
    "\\b(parou|param|pararam) de\\b|\\b(nao|n) faz nada\\b|\\b(lent[oa]s?|lentidao|esquent(a|ando))\\b",
    "\\b(duplic(ando|ad[oa]s?)|repetid[oa]s?|atrasad[oa]s?|valor diferente|fica(m|ndo)? pres[oa]s?)\\b",
    "\\b(cai|caiu|caindo) (toda|todo|sempre|quando|sozinh)|\\b(vem|veio|fica|ficou) (vazi[oa]|em branco)\\b|\\bninguem consegue\\b",
    "\\b(wrong|blank|slow(er|ly)?|laggy|randomly|twice|duplicated?s?|leak(s|ing)?|out of sync|missing)\\b",
    "\\b(does|do|did)(n'?t| not) (\\w+ )?(load|show|appear|open|start|save|send|respond|update|render|connect|run)\\b|\\bdoes nothing\\b",
    "\\b(stopped|stops|keeps?) \\w+ing\\b|\\b(logged|locked|timed|times) out\\b|\\b(is|are) not (being )?\\w+(ed|ing|ent)\\b",
    "\\b(corromp\\w+|corrupt\\w*|dessincroniz\\w+|desync\\w*|drains?|drops? to|racing|lag(s|ging)?|perde(m|ndo)? (a|o|as|os)|loses?|losing)\\b",
    "\\bfps (baix\\w+|ca(i|iu|indo)|oscil\\w*|ruim|horrivel|despenc\\w*|drops?|dropp\\w+|is (low|bad))\\b|\\b(baixo|pouco|queda (de|no)|low|bad|only|so|a|at|to|pra|para)( \\d+)? fps\\b",
    "\\b(tak(es|ing)|lev(a|ando)|demor(a|ando)) .{0,12}\\d+ ?(s|seg\\w*|sec\\w*|min\\w*)\\b|\\bfechando sozinh|\\b(nao|n|not) chega\\b",
    "\\b(get|getting|returns?|throws?) an? (4|5)\\d\\d\\b|\\b(nobody|no one) can\\b|\\b(now|anymore) it (doesn'?t|won'?t)\\b|\\bwon'?t \\w+\\b",
  ].join("|"),
)

// O conserto anterior não resolveu: repetir o mesmo raciocínio raso não ajuda.
const RETRY_RE = /\b(de novo|novamente|outra vez|ainda (nao|n|esta|continua)|continuam? (a mesma|com|sem|igual)|still)\b/

// Defeito que vai e vem é o mais difícil de achar.
const INTERMITTENT_RE =
  /\b(as vezes|de vez em quando|do nada|aleatori\w+|intermitent\w*|sometimes|randomly|once (a|in a)|every now and then|occasionally)\b/
const NO_CLUE_RE =
  /\b(reproduzir|repro(duce)?|ja tentei|tried everything|no idea why|nothing useful|(nao|n) sei (o )?(pq|por que|porque))\b/

const DEEP_PATTERNS: readonly RegExp[] = [
  /\barquitet|\barchitect/,
  /\brefator|\brefactor/,
  /\bmigrar?\b|\bmigracao\b|\bmigrat/,
  /\bdebug|\bdepur/,
  /\bconcorrencia\b|\brace condition|\bdeadlock|\bmulti.?thread|\bassincron/,
  /\bmemory leak|\bvazamento de mem/,
  /\botimiz(a|e|ar|acao)\b|\bperformance\b|\bdesempenho\b/,
  /\bvulnerab|\bseguranca\b|\bsecurity\b/,
  /\baudit/,
  /\binvestig|\bdiagnost|\bcausa raiz\b|\broot cause\b|\bacha(r)? a causa\b/,
  /\balgoritm|\balgorithm/,
  /\bcompilador|\bparser\b|\bshaders?\b|\bcriptograf/,
  /\bmicros?servi|\bschema\b|\bmulti.?tenant\b|\bmodelagem\b/,
  /\bplanej(e|ar|amento)\b|\bespecificacao\b|\bspec\b/,
  /\bdo zero\b|\bfrom scratch\b/,
  /\bmonolit\w*\b|\bsem parar o (sistema|servico)\b|\b(zero )?downtime\b|\brollback\b|\bmulti.?region\b/,
  /\bidempoten|\btempo real\b|\breal.?time\b|\bwebsockets?\b/,
]

const BUILD_RE =
  /\b(implement\w*|(re)?cri(e|ar|a)|(re)?constru(a|ir)|desenvolv\w+|refaca|refazer|montar?|monte|build|create|adicion(a|e|ar)|add|faz(er)?|faca|quero um[a]?|make)\b/
const PROJECT_RE = /\b(jogo|game|site|app|aplicativo|sistema|plataforma|servidor|server|api|plugin|mod|simulador(es)?)\b/
/** O projeto é o que se constrói, não onde: "crie um site", e não "crie um botão no site". */
const NEW_PROJECT_RE = new RegExp(
  `\\b(cri(e|ar|a)|constru(a|ir)|desenvolv\\w+|implement(e|a|ar)?|montar?|build|create)( (?!(no|na|nos|nas|do|da|dos|das|de|em|pro|pra|para|ao|in|on|to|for|of|into)\\b)[\\w-]+){0,3} ${PROJECT_RE.source}`,
)
const BREADTH_RE = /\b(tudo|todos|todas|cada um|cada uma|inteir[oa]|everything|all the)\b/
const RISK_RE =
  /\b(apag|delet|exclu|remov|limp|reescrev|drop)\w*\b.{0,50}\b(banco|database|tabelas?|tables?|historico|history|saves?|backups?|branch|producao|production|repositorio|repository)\b|\bforce.?push\b|\bforca\w* o push\b|\breset --hard\b|\bem producao\b/

const THINK_MORE_RE = /\b(ultrathink|think (hard|deeply)|pens[ea] (bem|com calma|bastante|profundamente)|com muito cuidado)\b/
const THINK_LESS_RE =
  /\b(rapidinho|resposta (curta|rapida)|sem pensar muito|nao precisa pensar|quick answer)\b/

// Linha de código colada sem ```: termina em ; { } ou começa com comentário ou import.
const CODE_LINE_RE = /^.*[;{}]\s*$|^\s*(\/\/|\/\*|import |export |#include ).*$/gm

const FILE_RE = /\b[\w-]+\.(tsx?|jsx?|mjs|cjs|cs|cpp|hpp|c|h|py|lua|rs|go|java|kt|json|md|html|css|scss|sql|sh|ya?ml|xml|ini)\b/g

function normalize(text: string): string {
  return text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
}

const LONG_TEXT = 600
// O começo do texto basta para classificar, e evita expressão regular lenta em colagem enorme.
const MAX_TEXT = 20_000
const SUBAGENT_RE = /^\s*You are a subagent spawned by another session\.?/

export function classify_request(text: string): Verdict {
  const without_attachments = text
    .slice(0, MAX_TEXT)
    .replace(SUBAGENT_RE, " ")
    // Anexos e blocos inseridos pelo programa: <file name="...">conteúdo</file>.
    .replace(/<([a-z][\w-]*)(\s[^>]*)?>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(file|system-reminder)(\s[^>]*)?>[\s\S]*$/i, " ")
    .replace(/^\s*Attached file:.*$/gim, " ")
    .replace(/@\S+\.(png|jpe?g|webp|gif)\b/gi, " ")
  const has_attachment = without_attachments !== text.slice(0, MAX_TEXT)
  const full = normalize(without_attachments).trim()
  if (full.length === 0) return has_attachment ? "medium" : "inherit"
  if (full.length <= SHORT_REPLY) {
    if (ACK_RE.test(full)) return "ack"
    if (INHERIT_RE.test(full)) return "inherit"
  }

  // Código colado, URLs e caminhos não dizem o quanto o pedido é difícil.
  const prose = full
    .replace(GREETING_RE, "")
    .replace(/```[\s\S]*?(```|$)/g, " ")
    .replace(CODE_LINE_RE, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\b[a-z]:\\\S+/g, " ")
    .replace(NO_PROBLEM_RE, " ")
    .replace(TYPO_RE, "typo")
    .replace(/[ \t]+/g, " ")
    .trim()

  const deep = DEEP_PATTERNS.filter((pattern) => pattern.test(prose)).length
  const symptom = SYMPTOM_RE.test(prose)
  let score = Math.min(deep, 3) * 2
  if (symptom) score += 2
  if (RETRY_RE.test(prose)) score += 1
  if (RISK_RE.test(prose)) score += 2
  if (DESIGN_QUESTION_RE.test(prose)) score += 2
  if (INTERMITTENT_RE.test(prose)) score += symptom || deep > 0 ? 2 : 1
  if (NO_CLUE_RE.test(prose)) score += 1
  // Construir várias partes: "login com google, recuperação de senha e tela de perfil".
  const parts = prose.match(/,| (e|and|com|with|\+) /g)?.length ?? 0
  if (BUILD_RE.test(prose) && (parts >= 3 || (parts >= 2 && prose.length > 60) || NEW_PROJECT_RE.test(prose))) score += 2
  if (BREADTH_RE.test(prose)) score += 1
  if (prose.length > 400) score += 1
  if ((prose.match(/^\s*([-*]|\d+[.)])\s+/gm)?.length ?? 0) >= 3) score += 1
  if (new Set(prose.match(FILE_RE) ?? []).size >= 3) score += 1

  // Texto longo junta palavras-chave por acaso; "max" só vale quando o pedido é curto e claro.
  let level: Level = score >= 5 && prose.length <= LONG_TEXT ? "max" : score >= 2 ? "high" : "medium"
  if (score === 0 && !has_attachment) {
    if (MECHANICAL_RE.test(prose)) level = "low"
    else if (prose.length <= 90 && TYPO_RE.test(prose) && !/ (e|and) |,/.test(prose)) level = "low"
    else if (prose.length <= 90 && FACT_QUESTION_RE.test(prose)) level = "low"
    else if (prose.length <= 110 && HOW_TO_RE.test(prose) && !THIS_CODE_RE.test(prose)) level = "low"
  }
  if (prose.length <= 90 && MEANING_RE.test(prose) && !THIS_CODE_RE.test(prose)) level = "low"
  if (prose.length <= 110 && !has_attachment && !THIS_CODE_RE.test(prose) && !ACTION_RE.test(prose)) {
    if (CONCEPT_RE.test(prose.replace(BREVITY_RE, "")) && (!symptom || INDEFINITE_RE.test(prose))) level = "low"
    else if (score === 2 && !symptom && (HOW_IT_WORKS_RE.test(prose) || BARE_TOPIC_RE.test(prose))) level = "medium"
  }
  if (THINK_MORE_RE.test(prose)) level = highest(shift_level(level, 1), "high")
  else if (THINK_LESS_RE.test(prose)) level = shift_level(level, -1)
  return level
}

// ---------------------------------------------------------------------------
// Estado do turno.

function message_text(message: MessageLike): string {
  if (typeof message.content === "string") return message.content
  return (message.content ?? [])
    .filter((part) => part.type === "text" && typeof part.text === "string")
    .map((part) => part.text!)
    .join("\n")
}

/**
 * Comando que terminou mal chega como resultado normal. O fim pode ser "Exit code: 1",
 * "Exit code: 143 (SIGTERM)" ou "Exit code: unknown"; com sucesso, o OpenCode não escreve a linha.
 */
function is_failure(part: PartLike): boolean {
  if (part.result?.type === "error") return true
  const value = part.result?.value
  const last = Array.isArray(value) ? (value[value.length - 1] as PartLike | undefined)?.text : value
  return typeof last === "string" && /(^|\n)Exit code: (?!0\s*$)\S[^\n]*\s*$/.test(last)
}

// Reserva para quando a sessão não puder ser consultada.
const AUTOMATIC_RE = new RegExp(
  "^\\s*(" +
    [
      "<[a-z][\\w-]*[ >]",
      "## Objective\\b",
      "Instructions (from: |for the following MCP servers )",
      "(New|Your|The previous working directory) instructions (apply from|as the|no longer apply)",
      "User requested that active |The server restarted |The working directory has been changed to |Today's date",
      "(The following|The available|New) (skills?|tools?|tool namespaces|MCP servers?|machines|project references|environment secrets) ",
      "The following shell command was executed by the user:",
    ].join("|") +
    ")",
)

/**
 * O OpenCode entrega avisos automáticos, skills e resumos com papel "user". Só conta como pedido
 * o que a pessoa escreveu: `origins` diz, por id, se a sessão registrou a mensagem como dela.
 * Id que a sessão não conhece cai na checagem pelo começo do texto.
 */
export function analyze_messages(
  messages: ReadonlyArray<MessageLike>,
  origins?: ReadonlyMap<string, boolean>,
): TurnSignals {
  const userTexts: string[] = []
  let turnKey = ""
  let steps = 0
  let errorStreak = 0
  for (const message of messages) {
    if (message.role === "user") {
      const text = message_text(message)
      const id = typeof message.id === "string" ? message.id : undefined
      const human = (id ? origins?.get(id) : undefined) ?? !AUTOMATIC_RE.test(text)
      if (!human) continue
      userTexts.push(text)
      turnKey = id ?? `${userTexts.length}:${text}`
      steps = 0
      errorStreak = 0
    } else if (message.role === "assistant") {
      steps++
    } else if (message.role === "tool" && typeof message.content !== "string") {
      for (const part of message.content ?? []) {
        if (part.type === "tool-result") errorStreak = is_failure(part) ? errorStreak + 1 : 0
      }
    }
  }
  const subagent = userTexts.some((text) => SUBAGENT_RE.test(text))
  return { subagent, userTexts, turnKey, steps, errorStreak }
}

function base_level(texts: readonly string[], previous: TurnState | undefined): Level {
  const current = texts.length > 0 ? classify_request(texts[texts.length - 1]!) : "inherit"
  if (current === "ack") return "low"
  if (current !== "inherit") return current
  for (let index = texts.length - 2; index >= 0; index--) {
    const verdict = classify_request(texts[index]!)
    if (verdict === "ack" || verdict === "inherit") continue
    // "ok, pode" depois de uma pergunta simples costuma autorizar trabalho de verdade.
    // E "max" vale só para o pedido que o mereceu: não se arrasta de "ok" em "ok".
    return lowest(highest(verdict, "medium"), "high")
  }
  // A tarefa original saiu do contexto (compactação): vale o que o plugin lembrava.
  return lowest(highest(previous?.base ?? "medium", "medium"), "high")
}

export function resolve_level(
  previous: TurnState | undefined,
  signals: TurnSignals,
  settings: Pick<Settings, "maxLevel" | "errorStreak" | "lowStepLimit">,
): TurnState {
  // Sem pedido no contexto (compactação no meio da tarefa), o turno continua o mesmo.
  const turnKey = signals.turnKey || previous?.turnKey || ""
  const same_turn = previous !== undefined && previous.turnKey === turnKey
  const base = same_turn ? previous.base : base_level(signals.userTexts, previous)

  let level = base
  if (level === "low" && signals.steps >= settings.lowStepLimit) level = "medium"
  if (signals.errorStreak >= settings.errorStreak * 2) level = shift_level(level, 2)
  else if (signals.errorStreak >= settings.errorStreak) level = shift_level(level, 1)
  // Dentro do turno só sobe: alternar o esforço a cada passo confunde e pode perder cache.
  if (same_turn) level = highest(level, previous.level)

  if (signals.subagent) level = lowest(level, "high")
  return { turnKey, base, level: lowest(level, settings.maxLevel) }
}

// ---------------------------------------------------------------------------
// Do nível para o que o modelo oferece.

/**
 * Lê os esforços anunciados pelo modelo. Cada provedor escreve de um jeito (reasoningEffort,
 * effort + thinking, enableThinking...), então guarda o bloco inteiro, não só o nome.
 * Variantes que dependem de "body" não podem ser aplicadas por este hook e ficam de fora.
 */
export function read_choices(variants: ReadonlyArray<VariantLike> | undefined): Choice[] {
  const choices: Choice[] = []
  for (const variant of variants ?? []) {
    const settings = variant.settings
    if (!settings || Object.keys(settings).length === 0 || variant.body !== undefined) continue
    const effort = [settings.reasoningEffort, settings.effort, variant.id].find(is_effort)
    if (effort && !choices.some((choice) => choice.effort === effort)) choices.push({ effort, settings })
  }
  return choices.sort((a, b) => effort_rank(a.effort) - effort_rank(b.effort))
}

/** Escolhe a opção mais próxima do nível; empate sobe. "low" e "max" usam as pontas. */
export function pick_choice(choices: readonly Choice[], level: Level): Choice | undefined {
  if (choices.length === 0) return undefined
  if (level === "max") return choices[choices.length - 1]
  if (level === "low") {
    for (const effort of ["low", "minimal", "none"] as const) {
      const found = choices.find((choice) => choice.effort === effort)
      if (found) return found
    }
    return choices[0]
  }
  // "none" desliga o raciocínio: só serve para "low".
  const thinking = choices.filter((choice) => choice.effort !== "none")
  const target = effort_rank(level)
  return [...(thinking.length > 0 ? thinking : choices)].sort((a, b) => {
    const distance = Math.abs(effort_rank(a.effort) - target) - Math.abs(effort_rank(b.effort) - target)
    return distance !== 0 ? distance : effort_rank(b.effort) - effort_rank(a.effort)
  })[0]
}

/** O OpenCode grava "default" quando ninguém escolheu variante. */
export function is_manual_variant(variant: unknown): boolean {
  return typeof variant === "string" && variant !== "" && variant !== "default" && variant !== "auto"
}

const MAX_SESSIONS = 512
const OFF_FILES = ["./DESLIGADO", "./OFF"].map((name) => fileURLToPath(new URL(name, import.meta.url)))

interface SessionMemory {
  turn?: TurnState
  /** Mensagens com papel "user" já consultadas: true se a pessoa escreveu. */
  origins: Map<string, boolean>
}

export default Plugin.define({
  id: "auto-effort",
  async setup(ctx) {
    const settings = read_settings(ctx.options)
    const choices_by_model = new Map<string, Choice[]>()
    const sessions = new Map<string, SessionMemory>()

    // Roda de novo sempre que o catálogo de modelos muda.
    await ctx.model.transform((editor) => {
      choices_by_model.clear()
      for (const model of editor.list()) {
        const choices = read_choices(model.variants as ReadonlyArray<VariantLike> | undefined)
        if (choices.length > 0) choices_by_model.set(`${model.providerID}/${model.id}`, choices)
      }
    })

    await ctx.session.hook("context", async (event) => {
      if (OFF_FILES.some((file) => existsSync(file))) return
      const key = `${event.model.providerID}/${event.model.id}`
      if (settings.respectManualVariant && is_manual_variant(event.model.variant)) return
      const choices = choices_by_model.get(key)
      if (!choices) {
        if (settings.debug) console.log(`[auto-effort] ${key} não oferece esforço ajustável`)
        return
      }
      const messages = event.messages as unknown as ReadonlyArray<MessageLike>
      const session = String(event.sessionID)
      const memory: SessionMemory = sessions.get(session) ?? { origins: new Map() }
      // Reinserir mantém as sessões ativas no fim do Map; a primeira é a mais parada.
      sessions.delete(session)
      sessions.set(session, memory)
      if (sessions.size > MAX_SESSIONS) sessions.delete(sessions.keys().next().value!)

      // Consulta a sessão só quando aparece mensagem nova, não a cada passo.
      const ids = messages.filter((m) => m.role === "user" && typeof m.id === "string").map((m) => m.id as string)
      if (ids.some((id) => !memory.origins.has(id))) {
        try {
          const context = (await ctx.session.context({ sessionID: event.sessionID })) as unknown
          const list = (Array.isArray(context) ? context : (context as { data?: unknown }).data) as
            ReadonlyArray<{ id?: unknown; type?: unknown }>
          memory.origins = new Map(list.map((m) => [String(m.id), m.type === "user"]))
          // Mensagem que a sessão não listou: decide pelo texto e não pergunta de novo a cada passo.
          for (const m of messages) {
            if (m.role !== "user" || typeof m.id !== "string" || memory.origins.has(m.id)) continue
            memory.origins.set(m.id, !AUTOMATIC_RE.test(message_text(m)))
          }
        } catch {
          // Sem a consulta, analyze_messages reconhece os avisos pelo texto.
        }
      }

      const signals = analyze_messages(messages, memory.origins)
      const state = resolve_level(memory.turn, signals, settings)
      memory.turn = state

      const choice = pick_choice(choices, state.level)
      if (!choice) return
      Object.assign(event.options, choice.settings)
      if (settings.debug) {
        console.log(
          `[auto-effort] ${key} passo=${signals.steps} pedidos=${signals.userTexts.length} falhas=${signals.errorStreak} ` +
            `base=${state.base} nivel=${state.level} esforco=${choice.effort}`,
        )
      }
    })
  },
})
