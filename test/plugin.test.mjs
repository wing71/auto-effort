import assert from "node:assert/strict"
import { readFileSync, rmSync, writeFileSync } from "node:fs"
import { test } from "node:test"
import plugin, * as m from "../index.ts"

const load = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url), "utf8"))
const user = (id, text) => ({ id, role: "user", content: [{ type: "text", text }] })
const assistant = { role: "assistant", content: [] }
const exit = (code) => ({
  role: "tool",
  content: [{ type: "tool-result", result: { type: "content", value: [{ text: "x" }, { text: `Exit code: ${code}` }] } }],
})
const failures = (n) => Array(n).fill([assistant, exit(1)]).flat()
const LOADED = "investigue a arquitetura, refatore tudo, audite a seguranca, erro falha bug"

function run(messages, { origins, previous, settings } = {}) {
  return m.resolve_level(previous, m.analyze_messages(messages, origins), { ...m.DEFAULT_SETTINGS, ...settings })
}

test("frases conhecidas", () => {
  for (const [text, expected] of load("./phrases.json")) {
    assert.ok(expected.split(" ").includes(m.classify_request(text)), `${text} -> ${m.classify_request(text)}, esperado ${expected}`)
  }
})

// Frases escritas por outros modelos, sem ver o código. Serve de piso, não de meta: não ajuste
// palavras só para subir este número.
test("frases cegas: perto do esperado e quase sem max indevido", () => {
  const levels = ["low", "medium", "high", "max"]
  const phrases = load("./blind.json")
  let exact = 0, near = 0, wrong_max = 0
  for (const [text, expected] of phrases) {
    const verdict = m.classify_request(text)
    const level = verdict === "ack" ? "low" : verdict === "inherit" ? "medium" : verdict
    const distance = Math.abs(levels.indexOf(level) - levels.indexOf(expected))
    if (distance === 0) exact++
    if (distance <= 1) near++
    if (level === "max" && expected !== "max") wrong_max++
  }
  assert.ok(exact / phrases.length >= 0.6, `exatos: ${exact}/${phrases.length}`)
  assert.ok(near / phrases.length >= 0.95, `até um nível: ${near}/${phrases.length}`)
  assert.ok(wrong_max <= 2, `max indevido: ${wrong_max}`)
})

test("aviso automático e resumo não sobem o nível", () => {
  const origins = new Map([["1", true], ["2", false], ["3", false]])
  const request = user("1", "ajuste a cor do botão")
  const notice = user("2", `Instructions from: AGENTS.md ${LOADED}`)
  assert.equal(run([request, assistant, notice], { origins }).level, "medium")
  assert.equal(run([request, assistant, notice]).level, "medium", "sem consulta à sessão")
  const previous = run([request], { origins })
  const after = run([user("3", `<conversation-checkpoint>${LOADED}`)], { origins, previous })
  assert.deepEqual([after.level, after.turnKey], ["medium", "1"])
})

test("conteúdo de anexo não conta", () => {
  assert.equal(m.classify_request(`Quantas linhas tem?\n<file name="a.txt">\n${LOADED}\n</file>`), "medium")
  assert.equal(m.classify_request(`ok\n<file name="a.txt">\n${LOADED}`), "inherit")
})

test("subagente e texto longo não chegam a max", () => {
  const order = user("1", `You are a subagent spawned by another session.\n${LOADED}`)
  assert.equal(run([order]).level, "high")
  assert.equal(run([order, ...failures(6)]).level, "high")
  assert.equal(m.classify_request(`${LOADED}. `.repeat(20)), "high")
})

test("ok herda a tarefa, sem arrastar max", () => {
  assert.equal(run([user("1", "o jogo fecha sozinho"), assistant, user("2", "ok")]).level, "high")
  assert.equal(run([user("1", "investigue o deadlock que trava o editor"), assistant, user("2", "ok")]).level, "high")
  assert.equal(run([user("1", "qual a versão do node?"), assistant, user("2", "ok")]).level, "medium")
  assert.equal(run([user("1", "ok")]).level, "medium")
})

test("falhas seguidas sobem o nível; passos não", () => {
  const request = user("1", "ajuste a cor do botão")
  assert.equal(run([request, ...failures(2)]).level, "medium")
  assert.equal(run([request, ...failures(3)]).level, "high")
  assert.equal(run([request, ...failures(6)]).level, "max")
  assert.equal(run([request, ...failures(2), assistant, exit(0), ...failures(2)]).level, "medium")
  assert.equal(run([request, ...Array(100).fill(assistant)]).level, "medium")
  assert.equal(run([user("1", "git status"), ...Array(8).fill(assistant)]).level, "medium")
})

test("comando morto por sinal ou tempo conta como falha", () => {
  const request = user("1", "ajuste a cor do botão")
  for (const code of ["143 (SIGTERM)", "137 (SIGKILL)", "unknown", "124"]) {
    const messages = [request, assistant, exit(1), assistant, exit(code), assistant, exit(1)]
    assert.equal(run(messages).level, "high", code)
  }
  assert.equal(run([request, ...failures(2), assistant, exit("0\n"), ...failures(2)]).level, "medium")
})

test("avisos são reconhecidos mesmo sem consultar a sessão", () => {
  const notices = [
    "New skills are available in addition to those previously listed:",
    "The available skills have changed. This list supersedes the previous available skills list.",
    "The following skills have changed. Each entry replaces the previously listed skill with the same ID:",
    "The following skill IDs are no longer available and must not be used: x.",
    "The following shell command was executed by the user:",
    "The following MCP server instructions have changed.",
    "Instructions for the following MCP servers are no longer available: x.",
    "New tools are available:",
    "The working directory has been changed to /x.",
    "Today's date is now: x",
  ]
  for (const notice of notices) {
    const state = run([user("1", "ajuste a cor do botão"), assistant, user("2", `${notice}\n${LOADED}`)])
    assert.deepEqual([state.level, state.turnKey], ["medium", "1"], notice)
  }
  assert.equal(run([user("1", "The following function crashes on startup")]).level, "high")
  assert.equal(run([user("1", "New button crashes on startup")]).level, "high")
})

test("ok com agradecimento herda a tarefa", () => {
  for (const reply of ["ok, obrigado", "ok, valeu", "pode, obrigado", "sim, por favor", "tudo certo"]) {
    assert.equal(run([user("1", "o jogo fecha sozinho"), assistant, user("2", reply)]).level, "high", reply)
  }
})

test("teto configurável", () => {
  assert.equal(run([user("1", "ajuste"), ...failures(6)], { settings: { maxLevel: "high" } }).level, "high")
})

test("escolha da opção do modelo", () => {
  const choices = (...names) => m.read_choices(names.map((id) => ({ id, settings: { reasoningEffort: id } })))
  assert.equal(m.pick_choice(choices("low", "high", "max"), "medium").effort, "high")
  assert.equal(m.pick_choice(choices("none", "high"), "medium").effort, "high")
  assert.equal(m.pick_choice(choices("high", "max"), "low").effort, "high")
  assert.equal(m.pick_choice([], "low"), undefined)
  assert.deepEqual(m.read_choices([{ id: "x", settings: { reasoningEffort: "high" }, body: {} }]), [])
  for (const [variant, manual] of [["default", false], ["auto", false], [undefined, false], ["max", true]]) {
    assert.equal(m.is_manual_variant(variant), manual)
  }
})

test("texto enorme não trava", () => {
  for (const text of ["<div a>".repeat(150_000), " \n".repeat(500_000) + "x", "ok, ".repeat(260_000) + "z", "ok" + " ".repeat(19_000) + "x", "o que e um " + "a ".repeat(9_000) + "!"]) {
    const start = performance.now()
    m.classify_request(text)
    assert.ok(performance.now() - start < 3000)
  }
})

test("gancho: aplica, respeita escolha manual e desliga", async () => {
  let hook
  let queries = 0
  await plugin.setup({
    options: {},
    model: {
      transform: async (fn) => fn({
        list: () => [{ providerID: "p", id: "m", variants: ["low", "high"].map((id) => ({ id, settings: { reasoningEffort: id } })) }],
      }),
    },
    session: {
      hook: async (_name, fn) => { hook = fn },
      context: async () => { queries++; return [{ id: "1", type: "user" }] },
    },
  })
  const call = async (variant = "default") => {
    const options = { maxTokens: 1 }
    await hook({ sessionID: "s", model: { providerID: "p", id: "m", variant }, messages: [user("1", "git status")], options })
    return options.reasoningEffort
  }
  assert.equal(await call(), "low")
  assert.equal(await call(), "low")
  assert.equal(queries, 1, "não consulta a sessão a cada passo")
  assert.equal(await call("high"), undefined)
  for (const name of ["OFF", "DESLIGADO"]) {
    const file = new URL(`../${name}`, import.meta.url)
    writeFileSync(file, "")
    try { assert.equal(await call(), undefined) } finally { rmSync(file) }
  }
  assert.equal(await call(), "low")
})
