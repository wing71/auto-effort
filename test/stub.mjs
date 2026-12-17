// Os testes rodam sem instalar o OpenCode: só a função define é usada ao carregar o plugin.
import { registerHooks } from "node:module"

registerHooks({
  resolve(specifier, context, next) {
    if (specifier !== "@opencode/plugin") return next(specifier, context)
    return { url: "data:text/javascript,export const Plugin = { define: (plugin) => plugin }", shortCircuit: true }
  },
})
