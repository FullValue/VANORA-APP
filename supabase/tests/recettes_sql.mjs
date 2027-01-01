// Joue les recettes .sql sur une base vide en mémoire (PGlite), avec toutes les migrations jusqu'à 039. Jamais en production.
// Une recette : node recettes_sql.mjs vendeur ; sans nom : toutes, l'une après l'autre.
// Base : dossier supabase/ de ce dépôt, ou variable VANORA_SUPABASE si le fichier est copié ailleurs.
import { PGlite } from "@electric-sql/pglite"
import fs from "node:fs"

const ROOT = process.env.VANORA_SUPABASE ?? "/Users/m/Desktop/VANORA-APP/supabase"
const read = (f) => fs.readFileSync(`${ROOT}/${f}`, "utf8")
const migration = (f) => read(f).replace(/create extension[^;]*;/g, "")
const numbered = (from, to) =>
  fs.readdirSync(ROOT).filter((f) => /^\d{3}_.*\.sql$/.test(f) && !/a_executer|a_coller|^016/.test(f))
    .filter((f) => Number(f.slice(0, 3)) >= from && Number(f.slice(0, 3)) <= to).sort()

const full = ["tests/vendeur_stub_supabase.sql", "schema.sql", ...numbered(2, 39)]
const SUITES = {
  rattachement: ["tests/cercle_stub_supabase.sql", "032_cercle_v2.sql", "tests/rattachement_stub.sql", "034_cercle_rattachement.sql", "034_cercle_rattachement.sql"],
  vendeur: full,
  boutique: full,
  notifications: full,
}

// psql lit une instruction à la fois et continue après une erreur : même chose ici
function statements(sql) {
  const out = []
  let start = 0, i = 0
  while (i < sql.length) {
    const c = sql[i]
    if (c === "-" && sql[i + 1] === "-") i = (sql.indexOf("\n", i) + 1 || sql.length)
    else if (c === "'") { do i = sql.indexOf("'", i + 1); while (sql[i + 1] === "'" && ++i); i++ }
    else if (c === "$") {
      const tag = /^\$\w*\$/.exec(sql.slice(i, i + 40))?.[0]
      i = tag ? sql.indexOf(tag, i + tag.length) + tag.length : i + 1
    } else if (c === ";") { out.push(sql.slice(start, ++i)); start = i }
    else i++
  }
  return [...out, sql.slice(start)].filter((s) => s.replace(/--.*$/gm, "").trim())
}

function recette(name) {
  const vars = {}
  const sql = read(`tests/${name}_recette.sql`).split("\n").filter((l) => {
    const m = /^\\set (\w+) (.*)$/.exec(l)
    if (m && /^'/.test(m[2])) vars[m[1]] = m[2].slice(1, -1).replace(/\\'/g, "'")
    return !l.startsWith("\\")
  }).join("\n")
  return statements(sql.replace(/(?<![:\w]):([a-z]\w*)\b/g, (all, v) => vars[v] ?? all))
}

async function run(name) {
  const db = new PGlite()
  for (const f of SUITES[name]) {
    try { await db.exec(migration(f)) } catch (e) { console.log(`KO ${name} : migration ${f} : ${e.message}`); process.exitCode = 1; return }
  }
  const errors = []
  for (const s of recette(name)) {
    try { await db.exec(s) } catch (e) { errors.push(`${e.message} <- ${s.trim().replace(/\s+/g, " ").slice(0, 160)}`) }
  }
  await db.exec("reset role")
  const { rows } = name === "vendeur"
    ? await db.query("select what as cas, ok, '' as detail from t_res order by n")
    : await db.query("select cas, ok, detail from resultats")
  const bad = rows.filter((r) => !r.ok)
  console.log(`${name} : ${rows.length - bad.length}/${rows.length}${errors.length ? `, ${errors.length} erreur(s) SQL` : ""}`)
  for (const r of bad) console.log(`  KO ${r.cas} ${r.detail ?? ""}`)
  for (const e of errors) console.log(`  ERREUR ${e}`)
  if (bad.length || errors.length) process.exitCode = 1
}

for (const name of process.argv[2] ? [process.argv[2]] : Object.keys(SUITES)) await run(name)
