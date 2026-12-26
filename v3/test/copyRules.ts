import ts from 'typescript'

/** One string that breaks an interface-text rule: its line, the text as judged, and the rule it breaks. */
export interface CopyProblem {
  line: number
  text: string
  problem: string
}

interface Shown {
  node: ts.Node
  text: string
}

// Stands in for an inserted value. A number is one word and has no letters, so a bare value is never judged.
const VALUE = '0'

// Props, attributes and object keys whose strings reach the screen. Anything else (ids, classes, types, keys) is not text.
const SHOWN_NAMES = new Set(['label', 'title', 'name', 'text', 'heading', 'placeholder', 'unit', 'message', 'shortcut', 'alt', 'aria-label', 'ariaLabel'])

const BANNED = /\b(?:CDI|TPI|MSC|LODES|ACS|GEOID|isochrones?|travelsheds?|walksheds?|service\s+areas?)\b/i
// The name that the rule gives to what is around transit routes.
const ADA = /ADA service area/gi
const SERVICE_OK = new Set(['Service and cost', 'Service equity', 'Service Equity', 'Service Levels', 'Service filter', 'Service change screening'])
const INSTRUCTION_START = /^(?:click |select a|choose a|drag |drop |use this|press |tip:|note:)/i
// Matched in any case: a lower-case "you can" mid-sentence is as much an instruction as the capitalized form.
const INSTRUCTION_ANYWHERE = /successfully|you can/i

const normalize = (text: string) => text.replace(/\s+/g, ' ').trim()

const bannedTerm = (all: string) => { const text = all.replace(ADA, ''); return (BANNED.test(text) && text !== 'Travelshed' && text !== 'Walksheds') || /\bServices\b/.test(text) || (/\bService\b/.test(text) && !SERVICE_OK.has(text)) }

function problemsIn(text: string): string[] {
  if (!/\p{L}/u.test(text)) return []
  const found: string[] = []
  if (text.split(' ').length > 6) found.push('too long')
  if (bannedTerm(text)) found.push('banned term')
  if (INSTRUCTION_START.test(text) || INSTRUCTION_ANYWHERE.test(text)) found.push('instruction')
  if (/[.!]$/.test(text)) found.push('sentence')
  return found
}

const unwrap = (node: ts.Expression): ts.Expression => (ts.isParenthesizedExpression(node) ? unwrap(node.expression) : node)

// The text a string expression shows. Each inserted value of a template becomes one placeholder word.
function textOf(node: ts.Expression): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((span) => ` ${VALUE} ${span.literal.text}`).join('')
  return undefined
}

// Every string an expression can show, taken from its ternary and logical branches. The condition is not text.
function stringTexts(expr: ts.Expression): Shown[] {
  const node = unwrap(expr)
  const text = textOf(node)
  if (text !== undefined) return [{ node, text }]
  if (ts.isConditionalExpression(node)) return [...stringTexts(node.whenTrue), ...stringTexts(node.whenFalse)]
  if (ts.isBinaryExpression(node)) {
    const { kind } = node.operatorToken
    if (kind === ts.SyntaxKind.AmpersandAmpersandToken) return stringTexts(node.right)
    if (kind === ts.SyntaxKind.BarBarToken || kind === ts.SyntaxKind.QuestionQuestionToken) return [...stringTexts(node.left), ...stringTexts(node.right)]
  }
  return []
}

// JSX text and inserted values between two elements read as one sentence, so they are judged together.
function segmentsOf(children: readonly ts.JsxChild[]): Shown[] {
  const out: Shown[] = []
  let text = ''
  let first: ts.Node | undefined
  const add = (node: ts.Node, piece: string) => {
    first ??= node
    text += piece
  }
  const flush = () => {
    if (first) out.push({ node: first, text })
    text = ''
    first = undefined
  }
  for (const child of children) {
    if (ts.isJsxText(child)) add(child, child.text)
    else if (ts.isJsxExpression(child)) {
      if (!child.expression) continue
      const inline = textOf(unwrap(child.expression))
      if (inline !== undefined) add(child, inline)
      else {
        out.push(...stringTexts(child.expression))
        add(child, ` ${VALUE} `)
      }
    } else flush()
  }
  flush()
  return out
}

const keyOf = (name: ts.PropertyName) => (ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : '')

/** Finds every string in a .ts or .tsx source that reaches the screen and breaks a copy rule. */
export function findCopyProblems(fileName: string, source: string): CopyProblem[] {
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const problems: CopyProblem[] = []
  const judge = ({ node, text }: Shown) => {
    const shown = normalize(text)
    const line = file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1
    for (const problem of problemsIn(shown)) problems.push({ line, text: shown, problem })
  }
  const visit = (node: ts.Node): void => {
    if (ts.isJsxElement(node) || ts.isJsxFragment(node)) segmentsOf(node.children).forEach(judge)
    if (ts.isJsxAttribute(node) && node.initializer && SHOWN_NAMES.has(node.name.getText(file))) {
      if (ts.isStringLiteral(node.initializer)) judge({ node: node.initializer, text: node.initializer.text })
      else if (ts.isJsxExpression(node.initializer) && node.initializer.expression) stringTexts(node.initializer.expression).forEach(judge)
    }
    if (ts.isPropertyAssignment(node) && SHOWN_NAMES.has(keyOf(node.name))) stringTexts(node.initializer).forEach(judge)
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && ts.isPropertyAccessExpression(node.left) && SHOWN_NAMES.has(node.left.name.text)) {
      stringTexts(node.right).forEach(judge)
    }
    ts.forEachChild(node, visit)
  }
  visit(file)
  return problems
}
