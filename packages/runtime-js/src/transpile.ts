import * as ts from "typescript"

export const transpileStrategySource = (
  source: string,
):
  | { ok: true; code: string }
  | {
      ok: false
      message: string
      location?: { line: number; column: number }
    } => {
  const output = ts.transpileModule(source, {
    compilerOptions: {
      isolatedModules: true,
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
    reportDiagnostics: true,
  })

  const error = output.diagnostics?.find(
    (diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error,
  )

  if (error !== undefined) {
    const position =
      error.file && error.start !== undefined
        ? error.file.getLineAndCharacterOfPosition(error.start)
        : undefined
    return {
      ok: false,
      ...(position && {
        location: { line: position.line + 1, column: position.character + 1 },
      }),
      message: ts.flattenDiagnosticMessageText(error.messageText, "\n"),
    }
  }

  return { ok: true, code: output.outputText }
}
