# Effect traits audit scanner

Reproduces the lint and detector counts in [the audit](../effect-traits-audit-2026-12.md). The judgment counts come
from reviewers, not from this scanner: the audit lists each verified finding. From the repository root, after
`pnpm install`:

````sh
awk '/^```js$/{f=1;next}/^```$/{f=0}f' docs/effect-traits-audit-2026-12/scan.md > /tmp/traits-scan.mjs
node /tmp/traits-scan.mjs . findings.tsv
````

It prints per-trait counts and writes every hit with file:line to `findings.tsv`.

```js
// Reproduces the effect-traits audit lint and detector counts (docs/effect-traits-audit-2026-12.md).
// Heuristic detectors over packages/*/src, syntax only (no type checker), plus the
// vendored Oxlint trait rules forced on. Detector precision is in the audit doc.
// Usage, from the repo root after `pnpm install`:
//   node docs/effect-traits-audit-2026-12/scan.mjs . findings.tsv
import fs from "node:fs"
import path from "node:path"
import { createRequire } from "node:module"

const root = path.resolve(process.argv[2])
const out = process.argv[3]
const require = createRequire(path.join(root, "package.json"))
const ts = require("typescript")

const EFFECT_MODS = new Set([
  "Array",
  "Arr",
  "Option",
  "Effect",
  "Record",
  "Stream",
  "Result",
  "Either",
  "String",
  "Str",
  "Chunk",
  "HashMap",
  "HashSet",
  "Struct",
  "Number",
  "Order",
  "Predicate",
  "Function",
  "Layer",
  "Schema",
  "Match",
  "Duration",
  "DateTime",
  "Sink",
  "Exit",
  "Cause",
  "Iterable",
  "BigDecimal"
])
const PRED_METHODS = new Set([
  "filter",
  "some",
  "every",
  "find",
  "findIndex",
  "findLast",
  "findFirst",
  "findFirstIndex",
  "findLastIndex",
  "partition"
])
const OPTION_PRODUCERS =
  /^(Option\.(some|none|fromNullable|fromNullishOr|fromNullOr|fromUndefinedOr|liftPredicate|filter|map|flatMap|orElse|fromIterable|firstSomeOf)|(Array|Arr)\.(findFirst|findLast|head|last|get|findFirstIndex|findLastIndex)|(HashMap|Record|MutableHashMap)\.get)\b/

const findings = []
const add = (trait, file, sf, node, note) => {
  const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf))
  findings.push({ trait, file, line: line + 1, note })
}

function* walkFiles(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === "dist" || e.name === "generated" || e.name.startsWith(".")) continue
    const p = path.join(dir, e.name)
    if (e.isDirectory()) yield* walkFiles(p)
    else if (/\.(ts|tsx)$/.test(e.name) && !e.name.endsWith(".d.ts")) yield p
  }
}

const lineOf = (sf, pos) => sf.getLineAndCharacterOfPosition(pos).line
const isMultiLine = (sf, n) => lineOf(sf, n.getStart(sf)) !== lineOf(sf, n.getEnd())
const calleeText = (sf, call) => call.expression.getText(sf)
const modFnOf = (sf, call) => {
  const e = call.expression
  if (ts.isPropertyAccessExpression(e) && ts.isIdentifier(e.expression) && EFFECT_MODS.has(e.expression.text))
    return `${e.expression.text}.${e.name.text}`
  return null
}
const isEmptyArray = (n) => n && ts.isArrayLiteralExpression(n) && n.elements.length === 0
const unparen = (n) => {
  while (n && ts.isParenthesizedExpression(n)) n = n.expression
  return n
}

// Return expressions of a function-like (arrow concise body included), branches of conditionals expanded.
function returnExprs(fn) {
  const res = []
  const pushExpr = (e) => {
    e = unparen(e)
    if (e && ts.isConditionalExpression(e)) {
      pushExpr(e.whenTrue)
      pushExpr(e.whenFalse)
    } else if (e) res.push(e)
  }
  if (!fn.body) return res
  if (!ts.isBlock(fn.body)) {
    pushExpr(fn.body)
    return res
  }
  const visit = (n) => {
    if (ts.isFunctionLike(n) && n !== fn) return
    if (ts.isReturnStatement(n) && n.expression) pushExpr(n.expression)
    ts.forEachChild(n, visit)
  }
  visit(fn.body)
  return res
}

function mutatesState(sf, fn) {
  let hit = null
  const visit = (n) => {
    if (hit) return
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
      const m = n.expression.name.text
      if (["push", "add", "set", "delete", "splice", "unshift", "clear", "pop", "shift"].includes(m)) {
        const recv = n.expression.expression.getText(sf)
        if (
          !/^(Array|Arr|Option|Effect|Record|HashMap|HashSet|Schema|Map|Set|url|params|searchParams|headers)$/.test(
            recv
          ) &&
          !/^(MutableHashMap|MutableHashSet|MutableRef)$/.test(recv)
        )
          hit = `${recv}.${m}(...)`
        if (/^(MutableHashMap|MutableHashSet|MutableRef)$/.test(recv)) hit = `${recv}.${m}(...)`
      }
    }
    if (
      (ts.isPostfixUnaryExpression(n) || ts.isPrefixUnaryExpression(n)) &&
      (n.operator === ts.SyntaxKind.PlusPlusToken || n.operator === ts.SyntaxKind.MinusMinusToken)
    )
      hit = n.getText(sf)
    if (
      ts.isBinaryExpression(n) &&
      [ts.SyntaxKind.EqualsToken, ts.SyntaxKind.PlusEqualsToken, ts.SyntaxKind.MinusEqualsToken].includes(
        n.operatorToken.kind
      )
    ) {
      // assignment to a non-local (declared outside fn)
      const target = n.left.getText(sf)
      const localDecl = new Set()
      const collect = (m) => {
        if (ts.isVariableDeclaration(m) && ts.isIdentifier(m.name)) localDecl.add(m.name.text)
        ts.forEachChild(m, collect)
      }
      collect(fn)
      const base = target.split(/[.[]/)[0]
      if (!localDecl.has(base)) hit = target + " " + n.operatorToken.getText(sf)
    }
    ts.forEachChild(n, visit)
  }
  if (fn.body) visit(fn.body)
  return hit
}

function scanFile(abs) {
  const rel = path.relative(root, abs)
  const src = fs.readFileSync(abs, "utf8")
  const sf = ts.createSourceFile(
    abs,
    src,
    ts.ScriptTarget.Latest,
    true,
    abs.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS
  )
  const lines = src.split("\n")

  // separate-top-level-definitions
  const stmts = sf.statements.filter((s) => !ts.isImportDeclaration(s) && !ts.isExportDeclaration(s))
  const isDef = (s) =>
    ts.isFunctionDeclaration(s) ||
    ts.isClassDeclaration(s) ||
    ts.isInterfaceDeclaration(s) ||
    ts.isTypeAliasDeclaration(s) ||
    ts.isVariableStatement(s) ||
    ts.isEnumDeclaration(s)
  const declName = (s) => {
    if (ts.isVariableStatement(s)) {
      const d = s.declarationList.declarations[0]
      return d && ts.isIdentifier(d.name) ? d.name.text : null
    }
    return s.name && ts.isIdentifier(s.name) ? s.name.text : null
  }
  for (let i = 1; i < stmts.length; i++) {
    const a = stmts[i - 1],
      b = stmts[i]
    if (!isDef(a) || !isDef(b)) continue
    const aEnd = lineOf(sf, a.getEnd())
    const bStart = lineOf(sf, b.getStart(sf)) // getStart skips leading comments
    const bFull = lineOf(sf, b.getFullStart() + (b.getFullText(sf).length - b.getFullText(sf).trimStart().length))
    if (Math.min(bStart, bFull) - aEnd !== 1) continue
    if (!isMultiLine(sf, a) && !isMultiLine(sf, b)) continue // compact constant group
    const an = declName(a),
      bn = declName(b)
    if (an && bn && an === bn) continue // schema + derived type
    add(
      "separate-top-level-definitions",
      rel,
      sf,
      b,
      `no blank line after ${an ?? "definition"} before ${bn ?? "definition"}`
    )
  }

  const visit = (node) => {
    // choose-pipes-by-step-count
    if (ts.isCallExpression(node)) {
      const ct = calleeText(sf, node)
      if (ct === "pipe" && node.arguments.length === 2) {
        const subject = node.arguments[0]
        if (!isMultiLine(sf, subject))
          add(
            "choose-pipes-by-step-count",
            rel,
            sf,
            node,
            `one-step pipe(): ${node.getText(sf).slice(0, 80).replace(/\s+/g, " ")}`
          )
      }
      if (
        ts.isPropertyAccessExpression(node.expression) &&
        node.expression.name.text === "pipe" &&
        node.arguments.length === 1
      ) {
        const recv = node.expression.expression
        const stepText = node.arguments[0].getText(sf)
        const recvText = recv.getText(sf)
        const schemaish =
          /^Schema\./.test(stepText) || /^Schema\./.test(recvText) || /\bSchema\b/.test(recvText.split("(")[0])
        if (!isMultiLine(sf, recv) && !schemaish && !ts.isClassDeclaration(node.parent))
          add(
            "choose-pipes-by-step-count",
            rel,
            sf,
            node,
            `one-step .pipe(): ${node.getText(sf).slice(0, 80).replace(/\s+/g, " ")}`
          )
      }
      const outer = modFnOf(sf, node)
      if (outer && node.arguments.length >= 1) {
        const first = unparen(node.arguments[0])
        if (first && ts.isCallExpression(first)) {
          const inner = modFnOf(sf, first)
          if (
            inner &&
            !/\.(make|of|some|succeed|fail|gen|fn|struct|tuple|fromNullable|fromIterable|sync|tryPromise|try|all|empty|none|left|right|ok|err)$/.test(
              inner
            ) &&
            !/^(Effect\.(gen|fn)|Schema\.|Layer\.(mergeAll|effect|succeed|scoped))/.test(outer)
          )
            add("choose-pipes-by-step-count", rel, sf, node, `nested steps ${outer}(${inner}(...))`)
        }
      }

      // give-each-step-one-job: flatMap callback returning [] in some branch
      const name = ts.isPropertyAccessExpression(node.expression) ? node.expression.name.text : ""
      if (
        name === "flatMap" &&
        (/^(Array|Arr)\.flatMap$/.test(ct) || !EFFECT_MODS.has(node.expression.expression?.getText?.(sf) ?? ""))
      ) {
        const cb = node.arguments.find((a) => ts.isArrowFunction(a) || ts.isFunctionExpression(a))
        if (cb) {
          const rets = returnExprs(cb)
          const hasEmpty = rets.some(isEmptyArray)
          const hasNestedMatchEmpty = rets.some(
            (r) => ts.isCallExpression(r) && /\.match$/.test(calleeText(sf, r)) && /=>\s*\[\s*\]/.test(r.getText(sf))
          )
          if (hasEmpty || hasNestedMatchEmpty)
            add("give-each-step-one-job", rel, sf, node, `flatMap callback returns [] to filter`)
        }
      }

      // keep-predicates-pure
      if (PRED_METHODS.has(name)) {
        const cb = node.arguments.find((a) => ts.isArrowFunction(a) || ts.isFunctionExpression(a))
        if (cb) {
          const m = mutatesState(sf, cb)
          if (m) add("keep-predicates-pure", rel, sf, node, `predicate mutates: ${m}`)
        }
      }

      // use-named-combinators: Option.match onNone -> null/undefined/[] ; Object.fromEntries(Object.entries
      if (ct === "Option.match" || (ct === "Option.match" && node.arguments.length === 1)) {
        const obj = node.arguments.find((a) => ts.isObjectLiteralExpression(a))
        if (obj) {
          const prop = (k) => obj.properties.find((p) => p.name && p.name.getText(sf) === k)
          const none = prop("onNone"),
            some = prop("onSome")
          const noneBody =
            none && ts.isPropertyAssignment(none) && ts.isArrowFunction(none.initializer)
              ? unparen(none.initializer.body)
              : null
          const someFn =
            some && ts.isPropertyAssignment(some) && ts.isArrowFunction(some.initializer) ? some.initializer : null
          const someBody = someFn && !ts.isBlock(someFn.body) ? unparen(someFn.body) : null
          if (noneBody && someBody) {
            const nt = noneBody.getText(sf)
            if ((nt === "null" || nt === "undefined") && !ts.isConditionalExpression(someBody))
              add(
                "use-named-combinators",
                rel,
                sf,
                node,
                `Option.match onNone:()=>${nt} — Option.map + getOr${nt === "null" ? "Null" : "Undefined"}`
              )
            if (isEmptyArray(noneBody) && ts.isArrayLiteralExpression(someBody) && someBody.elements.length === 1)
              add(
                "use-named-combinators",
                rel,
                sf,
                node,
                `Option.match onNone:()=>[] onSome:[x] — Option.map + toArray`
              )
            if (nt === "false" && someBody.getText(sf) === "true")
              add("use-named-combinators", rel, sf, node, `Option.match false/true — Option.isSome`)
          }
        }
      }
      if (ct === "Object.fromEntries" && node.arguments[0] && /Object\.entries\(/.test(node.arguments[0].getText(sf)))
        add("use-named-combinators", rel, sf, node, `Object.fromEntries(Object.entries(...)) — Record.map/filter`)
    }

    // sequence-effects-with-gen: yield* inside object literal / array literal / call arg / ternary branch
    if (ts.isYieldExpression(node) && node.asteriskToken) {
      // Skip parentheses, keeping the outermost one: it is the node the parent holds as a child.
      let outer = node
      while (outer.parent && ts.isParenthesizedExpression(outer.parent)) outer = outer.parent
      const p = outer.parent
      let ctx = null
      if (ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)) ctx = "object literal"
      else if (ts.isArrayLiteralExpression(p)) ctx = "array literal"
      else if (ts.isCallExpression(p) && p.arguments.includes(outer)) ctx = "call argument"
      else if (ts.isConditionalExpression(p) && p.condition !== outer) ctx = "ternary branch"
      else if (ts.isTemplateSpan(p)) ctx = "template literal"
      if (ctx) add("sequence-effects-with-gen", rel, sf, node, `yield* inside ${ctx}`)
    }
    // sequence-effects-with-gen: pipe chains with >=2 flatMap/andThen/tap callbacks reading args
    if (
      ts.isCallExpression(node) &&
      (calleeText(sf, node) === "pipe" ||
        (ts.isPropertyAccessExpression(node.expression) && node.expression.name.text === "pipe"))
    ) {
      const seqSteps = node.arguments.filter(
        (a) =>
          ts.isCallExpression(a) &&
          /^Effect\.(flatMap|andThen|tap)$/.test(calleeText(sf, a)) &&
          a.arguments.some((cb) => (ts.isArrowFunction(cb) || ts.isFunctionExpression(cb)) && cb.parameters.length > 0)
      )
      if (seqSteps.length >= 2)
        add(
          "sequence-effects-with-gen",
          rel,
          sf,
          node,
          `${seqSteps.length} Effect.flatMap/andThen/tap callbacks chained in one pipe`
        )
    }

    // prefer-union-variant-guards (candidates): x._tag === "Lit"
    if (
      ts.isBinaryExpression(node) &&
      [ts.SyntaxKind.EqualsEqualsEqualsToken, ts.SyntaxKind.ExclamationEqualsEqualsToken].includes(
        node.operatorToken.kind
      )
    ) {
      const sides = [node.left, node.right]
      const tagSide = sides.find((s) => ts.isPropertyAccessExpression(s) && s.name.text === "_tag")
      const litSide = sides.find((s) => ts.isStringLiteral(s))
      if (tagSide && litSide) {
        add("prefer-union-variant-guards", rel, sf, node, `${node.getText(sf).slice(0, 70)}`)
        findings[findings.length - 1].tag = litSide.text
      }
    }

    // derive-tagged-constructors (candidates): object literal with _tag: "Lit"
    if (ts.isObjectLiteralExpression(node)) {
      const tagProp = node.properties.find(
        (p) =>
          ts.isPropertyAssignment(p) &&
          p.name.getText(sf).replace(/["']/g, "") === "_tag" &&
          ts.isStringLiteral(p.initializer)
      )
      if (tagProp)
        add("derive-tagged-constructors", rel, sf, node, `object literal { _tag: ${tagProp.initializer.getText(sf)} }`)
    }

    // qualify-variant-constructors: destructured taggedEnum
    if (
      ts.isVariableDeclaration(node) &&
      ts.isObjectBindingPattern(node.name) &&
      node.initializer &&
      /Data\.taggedEnum|TaggedEnum|\.cases\b/.test(node.initializer.getText(sf).slice(0, 80))
    )
      add(
        "qualify-variant-constructors",
        rel,
        sf,
        node,
        `destructured variant constructors: ${node.name.getText(sf).slice(0, 60)}`
      )

    // name-option-bindings-maybe (candidates)
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      let init = unparen(node.initializer)
      let viaYield = false
      if (ts.isYieldExpression(init) && init.expression) {
        init = unparen(init.expression)
        viaYield = true
      }
      const it = init.getText(sf)
      const isOpt =
        (!viaYield && OPTION_PRODUCERS.test(it)) ||
        (viaYield && /^Effect\.(option|optionFromOptional)\(/.test(it)) ||
        (ts.isCallExpression(init) &&
          /^pipe$/.test(calleeText(sf, init)) &&
          !viaYield &&
          /Option\.(map|filter|flatMap|fromNullable|liftPredicate)\b|(Array|Arr)\.(findFirst|head|last)\b/.test(
            init.arguments.at(-1)?.getText(sf) ?? ""
          ) &&
          !/Option\.(getOr|match|isSome|isNone|toArray)|getOrElse|getOrNull|getOrUndefined/.test(it))
      const annotatedOpt = node.type && /^Option\.Option</.test(node.type.getText(sf))
      if (
        (isOpt || annotatedOpt) &&
        !/^maybe[A-Z]/.test(node.name.text) &&
        !/Option\.(getOr|match|isSome|isNone|toArray|getOrThrow)/.test(it.split("\n")[0])
      )
        add("name-option-bindings-maybe", rel, sf, node, `Option binding \`${node.name.text}\``)
    }

    // represent-missing-lookups-explicitly (candidates): Schema.NullOr / T | null in type annotations
    if (ts.isCallExpression(node) && /^Schema\.(NullOr|NullishOr)$/.test(calleeText(sf, node)))
      add("represent-missing-lookups-explicitly", rel, sf, node, calleeText(sf, node))
    if (
      ts.isUnionTypeNode(node) &&
      node.types.some((t) => t.kind === ts.SyntaxKind.LiteralType && t.literal.kind === ts.SyntaxKind.NullKeyword)
    ) {
      // skip React returns: function return type ReactNode | null etc
      const t = node.getText(sf)
      if (!/ReactNode|JSX\.Element|ReactElement|HTMLElement|Element\b/.test(t))
        add("represent-missing-lookups-explicitly", rel, sf, node, `type ${t.slice(0, 60)}`)
    }

    // prefer-direct-types (candidates)
    if (ts.isIndexedAccessTypeNode(node)) {
      const idx = node.indexType.getText(sf)
      if (
        !/^("Service"|'Service'|"Type"|'Type'|"Encoded"|number)$/.test(idx) &&
        !ts.isIndexedAccessTypeNode(node.parent)
      )
        add("prefer-direct-types", rel, sf, node, `indexed access ${node.getText(sf).slice(0, 60)}`)
    }
    if (
      ts.isTypeReferenceNode(node) &&
      /^(Extract|Exclude|Parameters|ReturnType|NonNullable|Awaited|InstanceType|ConstructorParameters)$/.test(
        node.typeName.getText(sf)
      )
    )
      add("prefer-direct-types", rel, sf, node, `computed ${node.getText(sf).slice(0, 60)}`)

    // reserve-early-returns-for-guards (mechanical part): unbraced if-return; two-alternative if/return/return tail
    if (ts.isIfStatement(node) && ts.isReturnStatement(node.thenStatement))
      add("reserve-early-returns-for-guards", rel, sf, node, `unbraced early return`)
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isArrowFunction(node) ||
        ts.isFunctionExpression(node) ||
        ts.isMethodDeclaration(node)) &&
      node.body &&
      ts.isBlock(node.body)
    ) {
      const st = node.body.statements
      if (
        st.length === 2 &&
        ts.isIfStatement(st[0]) &&
        !st[0].elseStatement &&
        ts.isReturnStatement(st[1]) &&
        st[1].expression
      ) {
        const thenS = st[0].thenStatement
        const thenRet = ts.isReturnStatement(thenS)
          ? thenS
          : ts.isBlock(thenS) && thenS.statements.length === 1 && ts.isReturnStatement(thenS.statements[0])
            ? thenS.statements[0]
            : null
        if (thenRet && thenRet.expression) {
          const a = thenRet.expression.getText(sf),
            b = st[1].expression.getText(sf)
          // both returns are values of the same kind (not a stop/fail/void)
          const stop =
            /^(undefined|null|false|Effect\.(void|fail|die|succeed\(undefined\))|Option\.none\(\)|\[\]|""|0)$/.test(
              a
            ) || /Effect\.(fail|die)\b|yield\* Effect\.fail/.test(a)
          if (!stop)
            add(
              "reserve-early-returns-for-guards",
              rel,
              sf,
              st[0],
              `if-return/return pair of alternatives: ${a.slice(0, 30)} | ${b.slice(0, 30)}`
            )
        }
      }
    }

    // space-control-flow-by-phase: function bodies with >=8 statements and no blank line
    if (
      (ts.isFunctionDeclaration(node) ||
        ts.isArrowFunction(node) ||
        ts.isFunctionExpression(node) ||
        ts.isMethodDeclaration(node)) &&
      node.body &&
      ts.isBlock(node.body)
    ) {
      const st = node.body.statements
      if (st.length >= 8) {
        const s0 = lineOf(sf, node.body.getStart(sf)),
          s1 = lineOf(sf, node.body.getEnd())
        const hasBlank = lines.slice(s0 + 1, s1).some((l) => l.trim() === "")
        if (!hasBlank) add("space-control-flow-by-phase", rel, sf, node, `${st.length} statements, no blank line`)
      }
    }

    // name-parameters-with-an-object: non-callback functions with >=3 positional params, or 2 non-subject params sharing a type
    const fnLike =
      ts.isFunctionDeclaration(node) ||
      ((ts.isArrowFunction(node) || ts.isFunctionExpression(node)) && ts.isVariableDeclaration(node.parent)) ||
      ts.isMethodDeclaration(node)
    if (fnLike) {
      const ps = node.parameters.filter((p) => ts.isIdentifier(p.name) && p.name.text !== "this")
      const types = ps
        .slice(1)
        .map((p) => p.type?.getText(sf))
        .filter(Boolean)
      const dupType = types.length >= 2 && new Set(types).size < types.length
      if (ps.length >= 4 || (ps.length >= 3 && dupType))
        add(
          "name-parameters-with-an-object",
          rel,
          sf,
          node,
          `${ps.length} positional params (${ps.map((p) => p.name.text).join(", ")})`
        )
    }

    // constrain-match-results-once: `as T` in match branch callbacks
    if (ts.isAsExpression(node) && node.type.getText(sf) !== "const") {
      let p = node.parent,
        depth = 0,
        fn = null
      while (p && depth < 6) {
        if (!fn && (ts.isArrowFunction(p) || ts.isFunctionExpression(p))) fn = p
        if (
          fn &&
          ts.isCallExpression(p) &&
          /(\.match|\$match|Match\.(when|tag|tags|tagsExhaustive|orElse|exhaustive|type|value|discriminator|discriminators))$|\.match$/.test(
            calleeText(sf, p)
          )
        ) {
          add("constrain-match-results-once", rel, sf, node, `cast in match branch: ${node.getText(sf).slice(0, 60)}`)
          break
        }
        p = p.parent
        depth++
      }
    }

    // explain-surprises (mechanical part): section-banner comments
    ts.forEachChild(node, visit)
  }
  visit(sf)
  lines.forEach((l, i) => {
    if (/^\s*\/\/\s*([-=─━#*]{3,}|region\b|endregion\b)/.test(l) || /^\s*\/\*\s*[-=─━*]{3,}/.test(l))
      findings.push({
        trait: "explain-surprises-not-statements",
        file: rel,
        line: i + 1,
        note: "section-banner comment"
      })
  })

  // prefer-effect-array-helpers (loop part): for-of/for with .push into outer let/const array
  const visit2 = (n) => {
    if ((ts.isForOfStatement(n) || ts.isForStatement(n)) && n.statement) {
      const body = n.statement.getText(sf)
      const pushTarget = body.match(/\b([A-Za-z_$][\w$]*)\.push\(/)
      const hasYield = /\byield\*|\bawait\b|\bbreak\b|\breturn\b/.test(body)
      if (pushTarget && !hasYield) {
        // accumulator declared just before the loop as empty array
        const prev = (n.parent && ts.isBlock(n.parent)) || ts.isSourceFile(n.parent) ? n.parent.statements : null
        const idx = prev ? prev.indexOf(n) : -1
        const accDeclared =
          idx > 0 &&
          prev
            .slice(Math.max(0, idx - 3), idx)
            .some(
              (s) =>
                ts.isVariableStatement(s) &&
                s.declarationList.declarations.some(
                  (d) =>
                    ts.isIdentifier(d.name) &&
                    d.name.text === pushTarget[1] &&
                    d.initializer &&
                    /^\[\s*\]$/.test(d.initializer.getText(sf).replace(/\s+/g, ""))
                )
            )
        if (accDeclared)
          add("prefer-effect-array-helpers", rel, sf, n, `for loop pushing into accumulator ${pushTarget[1]}`)
      }
    }
    ts.forEachChild(n, visit2)
  }
  visit2(sf)
}

const pkgs = fs
  .readdirSync(path.join(root, "packages"))
  .filter((p) => p !== "docs" && fs.existsSync(path.join(root, "packages", p, "src")))
for (const p of pkgs)
  for (const f of walkFiles(path.join(root, "packages", p, "src"))) {
    try {
      scanFile(f)
    } catch (e) {
      console.error("ERR", f, e.message)
    }
  }
// prefer-union-variant-guards: keep only tags that belong to a union exposing a guard
// (Schema.TaggedUnion, Schema.toTaggedUnion, Data.taggedEnum) in the same package.
const guardedTags = new Map()
for (const p of pkgs) {
  const tags = new Set()
  for (const f of walkFiles(path.join(root, "packages", p, "src"))) {
    const t = fs.readFileSync(f, "utf8")
    if (t.includes("TaggedUnion")) {
      for (const m of t.matchAll(/Schema\.(?:TaggedStruct|TaggedClass<[^>]*>\(\))\(\s*"([^"]+)"/g)) tags.add(m[1])
      for (const m of t.matchAll(/Schema\.TaggedUnion\(\{([\s\S]*?)\}\)/g))
        for (const k of m[1].matchAll(/^\s*([A-Za-z_]\w*)\s*:/gm)) tags.add(k[1])
    }
    for (const m of t.matchAll(/Data\.TaggedEnum<\{([\s\S]*?)\}>/g))
      for (const k of m[1].matchAll(/(?:^|[;{\s])([A-Za-z_]\w*)\s*:\s*\{/g)) tags.add(k[1])
  }
  guardedTags.set(p, tags)
}
const kept = findings.filter((x) => {
  if (x.trait !== "prefer-union-variant-guards") return true
  return guardedTags.get(x.file.split("/")[1]).has(x.tag)
})

// Oxlint trait rules, forced on in report mode.
import { spawnSync } from "node:child_process"
import os from "node:os"
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "traits-"))
fs.writeFileSync(
  path.join(tmp, ".oxlintrc.json"),
  JSON.stringify({
    jsPlugins: [{ name: "effect", specifier: path.join(root, "tools/oxlint/effect-traits/effect.ts") }],
    categories: { correctness: "off" },
    ignorePatterns: ["**/dist/**", "**/generated/**", "**/node_modules/**", "packages/docs/**"],
    rules: {
      "effect/dispatch-unions-exhaustively": "warn",
      "effect/separate-yields-from-the-return": "warn",
      "effect/prefer-effect-array-helpers": "warn",
      "eslint/no-nested-ternary": "warn"
    }
  })
)
const OX = {
  "eslint(no-nested-ternary)": "avoid-nested-ternaries",
  "effect(dispatch-unions-exhaustively)": "dispatch-unions-exhaustively",
  "effect(separate-yields-from-the-return)": "separate-yields-from-the-return",
  "effect(prefer-effect-array-helpers)": "prefer-effect-array-helpers"
}
const srcDirs = pkgs.map((p) => `packages/${p}/src`)
const ox = spawnSync("pnpm", ["exec", "oxlint", "-c", path.join(tmp, ".oxlintrc.json"), "-f", "json", ...srcDirs], {
  cwd: root,
  encoding: "utf8",
  maxBuffer: 1 << 28
})
for (const d of JSON.parse(ox.stdout).diagnostics) {
  if (!OX[d.code]) continue
  kept.push({ trait: OX[d.code], file: d.filename, line: d.labels[0].span.line, note: d.message })
}
fs.rmSync(tmp, { recursive: true })

for (const x of kept)
  if (x.trait === "sequence-effects-with-gen" && x.note.includes("ternary branch"))
    x.trait = "sequence-effects-with-gen (ternary yield, disputed)"
kept.sort((a, b) => a.trait.localeCompare(b.trait) || a.file.localeCompare(b.file) || a.line - b.line)
fs.writeFileSync(
  out,
  "trait\tfile\tline\tnote\n" +
    kept.map((x) => [x.trait, x.file, x.line, x.note.replace(/\s+/g, " ")].join("\t")).join("\n") +
    "\n"
)
const counts = {}
for (const x of kept) counts[x.trait] = (counts[x.trait] ?? 0) + 1
console.log(
  Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `${n}\t${t}`)
    .join("\n")
)
```
