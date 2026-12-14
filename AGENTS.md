# AGENTS.md — tonk-landing

Reglas del repositorio para agentes y contribuciones. Aplican a todo el árbol, en
cualquier rama.

## Modelo de ramas

**Regla.** `main` es la rama de producción y solo recibe merges desde
`development` mediante PR. `development` es la rama de integración: toda rama de
trabajo (`feature/*`, `fix/*`, `chore/*`, etc.) se crea desde `development` y
vuelve a `development` mediante PR.

Excepciones permitidas para mergear a `main` desde una rama que no sea
`development`:

- **Hotfix**: rama `hotfix/*` o PR con label `hotfix`, para corregir una falla
  urgente de producción.
- **Seguridad**: rama `security/*` o PR con label `security`, para resolver un
  problema de seguridad.

Después de mergear un hotfix o un fix de seguridad a `main`, se integra también
en `development` para que no se pierda en el próximo release.

Flujo normal de trabajo:

```bash
git switch development
git pull --ff-only
git switch -c feature/mi-cambio
```

La regla se hace cumplir en GitHub: el workflow
`.github/workflows/branch-policy.yml` corre en cada PR hacia `main` y su job
`branch-policy` falla si la rama de origen no es `development` ni una excepción
(`hotfix/*`, `security/*`, o labels `hotfix`/`security`). El ruleset
`main-branch-policy` exige PR, bloquea push directo, force-push y borrado de
`main`, y exige el check `branch-policy`.

## Autoría de commits y PRs hacia `main`

**Regla.** Todo lo que llega a `main` va a nombre de Rodrigo Hernandez, y los PRs
que apuntan a `main` se abren desde esa cuenta. Motivo: el deploy de Netlify se
gestiona con esa cuenta.

Identidad exacta — no varíes el nombre ni el email:

```text
Rodrigo Hernandez <39744836+rodrigoenzohernandez@users.noreply.github.com>
```

### Commits

Se fija por commit, con `--author`, sin tocar la configuración del clon:

```bash
git commit \
  --author="Rodrigo Hernandez <39744836+rodrigoenzohernandez@users.noreply.github.com>" \
  -m "feat(landing): …"
```

Si la rama ya tiene commits con otra autoría, se reescriben antes del merge:

```bash
GIT_SEQUENCE_EDITOR=: git rebase -i <base> \
  --exec 'git commit --amend --no-edit --author="Rodrigo Hernandez <39744836+rodrigoenzohernandez@users.noreply.github.com>"'
```

No cambies `git config user.name` ni `user.email`: esa configuración es del clon y
la comparten todos los worktrees, así que afectaría a otras ramas y sesiones. Por
eso la autoría se fija con `--author`, commit por commit.

### PRs

- Se crean con la cuenta de Rodrigo (`gh pr create` con el `GH_TOKEN` de esa
  cuenta), nunca desde una cuenta personal.
- Merge con squash: el commit que queda en `main` es único y hereda la autoría del
  PR. Es la forma más simple de cumplir la regla cuando la rama trae commits de
  varias personas.
- Merge con merge commit: el commit de merge también va a nombre de Rodrigo.

### Verificación antes de mergear

```bash
git log --format='%an <%ae>' origin/main..HEAD | sort -u
npm run check:authors
```

Todo lo que no sea la identidad de arriba se reescribe antes del merge. Después de
un rebase o un amend, actualizá los hashes que cites en documentos: un hash
reescrito deja la evidencia apuntando a commits inalcanzables.

## Cómo se hace cumplir

El guard está versionado en `.githooks/` y la lógica vive en
`scripts/check-authors.mjs`, que es la misma que corre el comando manual.

| Hook | Cuándo bloquea |
|---|---|
| `pre-commit` | Commiteás estando en `main` y la autoría que se va a registrar (`--author` o la config) no es la de Rodrigo. |
| `pre-push` | Empujás commits nuevos a `refs/heads/main` con otra autoría, por ejemplo después de mergear localmente una rama con commits ajenos. |

Se activan una vez por clon (los hooks no viajan con el repo):

```bash
npm run setup:hooks
```

`core.hooksPath` es relativo al toplevel de cada worktree, así que la regla cubre
todos tus worktrees de este clon sin configuración extra.

Límites conocidos, para no confiar de más en el guard:

- GitHub no ejecuta hooks locales: el squash merge de un PR cuyo autor no sea
  Rodrigo no lo detecta el guard. Para ese caso manda la regla de PRs.
- La primera publicación de `main` en un remoto no tiene rango contra el cual
  comparar, así que el `pre-push` avisa y deja pasar.
- Un clon sin `npm run setup:hooks` no está protegido. Verificá con
  `git config --get core.hooksPath`.

## Contexto del proyecto

Build, rutas y estructura: [`README.md`](./README.md).

## Skills de agentes

Los skills de terceros viven en `.agents/skills/`. Antes de aplicar `seo-nextjs`, leé [`.agents/skills/seo-nextjs/PROJECT.md`](./.agents/skills/seo-nextjs/PROJECT.md). Esas notas son locales y no forman parte del skill upstream:

- Este sitio usa Next.js App Router en `src/app/[locale]/`, más next-intl. No hay un directorio `app/` en la raíz. `test -d app` no debe tratarse como Pages Router.
- No reemplaces ni reescribas de forma casual el schema, hreflang, x-default, sitemap/robots, llms, ni el copy de fundador/identidad ya reconciliado en el repo.
- Semrush MCP es opcional y se omite salvo que ya esté conectado.

## modern-web-guidance

Notas locales para [`.agents/skills/modern-web-guidance`](./.agents/skills/modern-web-guidance/SKILL.md). No forman parte del skill upstream:

- El App Router está en `src/app/[locale]/` con next-intl.
- El stack usa Chakra UI v3 + Emotion y Framer Motion. Las sugerencias de modernización (`legacy-scan`) son propuestas a revisar, no cambios automáticos.
- No reemplaces componentes de Chakra ni animaciones sin una historia de Jira TL.
- No cambies headers de seguridad fuera de TL-43.
- Usá Baseline como criterio de compatibilidad.
