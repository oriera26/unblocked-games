#!/usr/bin/env node
/**
 * check-workflows.mjs · com estan els workflows del push.
 *
 * Fer un push no és el mateix que tot funcioni: hi ha el workflow de
 * *Pages* (que publica el lloc) i el de *Release* (que compila
 * l'instal·lador de Windows i el paquet .deb). Aquesta eina mira què
 * ha passat de veritat a GitHub i diu si s'ha publicat alguna cosa.
 *
 * Les credencials les treu del *Git Credential Manager* (el mateix que
 * fa servir el `git push`) i **no les imprimeix mai**.
 *
 * Ús:
 *   node tools/check-workflows.mjs              # el HEAD actual
 *   node tools/check-workflows.mjs <sha>        # un commit concret
 *   node tools/check-workflows.mjs --watch      # espera que acabin
 */
import { execFileSync } from 'node:child_process';

const REPO = 'oriera26/unblocked-games';

/* --- Els arguments ----------------------------------------------------- */

const args = process.argv.slice(2);
const watch = args.includes('--watch');
const sha = args.find((a) => !a.startsWith('--')) || null;

/* --- Les credencials --------------------------------------------------- */

let token = null;
try {
    const out = execFileSync('git', ['credential', 'fill'], {
        input: 'protocol=https\nhost=github.com\n\n',
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'pipe']
    });
    for (const line of out.split(/\r?\n/)) {
        const i = line.indexOf('=');
        if (i > 0 && line.slice(0, i) === 'password') token = line.slice(i + 1).trim();
    }
} catch {
    /* sense credencials */
}
if (!token) {
    console.error('❌ no hi ha cap credencial al Git Credential Manager');
    process.exit(1);
}

const capcaleres = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'unblocked-games-verificador'
};

/**
 * Una crida a l'API de GitHub.
 *
 * @param {string} ruta
 * @returns {Promise<{status: number, dades: any}>}
 */
async function api(ruta) {
    const url = ruta.startsWith('http') ? ruta : `https://api.github.com${ruta}`;
    const res = await fetch(url, { headers: capcaleres });
    const text = await res.text();
    let dades = null;
    try {
        dades = JSON.parse(text);
    } catch {
        dades = { text: text.slice(0, 300) };
    }
    return { status: res.status, dades };
}

/* --- La consulta ------------------------------------------------------- */

/**
 * El SHA del commit que es vol mirar.
 *
 * L'API de GitHub només accepta el SHA complet, així que si es passa
 * un abreviat (que és el que es fa normalment, copiant-lo de la
 * sortida de `git log`) s'ha d'estendre abans de consultar.
 */
function resolveSha(entrada) {
    const valor = entrada || execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    if (valor.length === 40) return valor;
    try {
        return execFileSync('git', ['rev-parse', valor], { encoding: 'utf8' }).trim();
    } catch {
        return valor;
    }
}

const head = resolveSha(sha);

/**
 * L'estat dels workflows d'un commit.
 *
 * @param {string} ref
 * @returns {Promise<{ok: boolean, línies: string[], errors: string[]}>}
 */
async function estat(ref) {
    const línies = [];
    const errors = [];

    const runs = await api(`/repos/${REPO}/actions/runs?head_sha=${ref}&per_page=50`);
    if (runs.status !== 200) {
        return {
            ok: false,
            línies: [`❌ l'API de workflows ha respost ${runs.status}`],
            errors: [`l'API de workflows ha respost ${runs.status}`]
        };
    }

    const llista = runs.dades.workflow_runs ?? [];
    if (!llista.length) {
        línies.push('⚠️  encara no hi ha cap workflow per a aquest commit.');
        return { ok: false, línies, errors: ['cap workflow encara'] };
    }

    for (const r of llista) {
        /* Un workflow que encara corre **no** està bé: només ho és
           quan ha acabat i ha sortit verd. Si no, l'eina donaria per
           bo un build que encara no s'ha acabat. */
        const acabat = r.status === 'completed';
        const mal = !acabat || (r.conclusion && r.conclusion !== 'success');
        línies.push(
            `${mal ? '❌' : '✅'} ${r.name} — ${r.status}/${r.conclusion ?? '—'} ` +
            `· ${r.event} · ${r.head_branch} · ${r.html_url}`
        );
        if (!acabat) errors.push(`${r.name}: encara en marxa (${r.status})`);
        else if (r.conclusion !== 'success') errors.push(`${r.name}: ${r.conclusion}`);

        const jobs = await api(r.jobs_url);
        for (const j of jobs.dades.jobs ?? []) {
            /* Un job saltat no és un error: és el que passa quan el
               commit porta la marca «[skip release]» (la feina «build»
               i la «release» no tenen res a fer) o quan el job no toca
               a aquest runner (la comprovació del paquet només es fa
               a Windows). El que sí és un error és un job que acaba
               malament o que encara corre. */
            const saltat = j.conclusion === 'skipped';
            const jmal =
                !saltat &&
                (j.status !== 'completed' || (j.conclusion && j.conclusion !== 'success'));
            línies.push(
                `   ${saltat ? '·' : jmal ? '❌' : '·'} ${j.name}: ${j.status}/${j.conclusion ?? '—'}` +
                (saltat ? ' (saltat)' : '')
            );
            for (const s of j.steps ?? []) {
                /* Els passos saltats tampoc són errors (és el checkout
                   i el càlcul de versió quan hi ha la marca). */
                if (s.conclusion && s.conclusion !== 'success' && s.conclusion !== 'skipped') {
                    línies.push(`      ⚠️  pas «${s.name}»: ${s.conclusion}`);
                }
            }
        }
    }

    return { ok: errors.length === 0, línies, errors };
}

/* --- L'execució -------------------------------------------------------- */

async function unaVolta() {
    console.log(`=== els workflows del commit ${head.slice(0, 8)} ===`);
    const r = await estat(head);
    for (const l of r.línies) console.log('  ' + l);

    console.log('\n=== el desplegament de Pages ===');
    const pages = await api(`/repos/${REPO}/pages`);
    if (pages.status === 200) {
        console.log(`  url:    ${pages.dades.html_url}`);
        console.log(`  estat:  ${pages.dades.status} · ${pages.dades.https_enforced ? 'HTTPS' : 'sense HTTPS'}`);
        if (pages.dades.deployment) {
            console.log(`  deploy: ${pages.dades.deployment.status} (${pages.dades.deployment.created_at})`);
        }
    } else {
        console.log(`  l'API de Pages ha respost ${pages.status}`);
    }

    console.log('\n=== l\'últim Release ===');
    const rel = await api(`/repos/${REPO}/releases/latest`);
    if (rel.status === 200) {
        console.log(`  tag:      ${rel.dades.tag_name}`);
        console.log(`  publicat: ${rel.dades.published_at}`);
        for (const a of rel.dades.assets) {
            console.log(`  · ${a.name} (${(a.size / 1024 / 1024).toFixed(1)} MB)`);
        }
    } else {
        console.log(`  l'API de releases ha respost ${rel.status}`);
    }

    return r;
}

if (watch) {
    /* Es torna a mirar fins que tot sigui verd (amb un límit de temps,
       que si no podria quedar esperant tota la nit). */
    const limit = Date.now() + 45 * 60 * 1000;
    let darrera = null;
    while (Date.now() < limit) {
        const r = await unaVolta();
        const clau = JSON.stringify(r.errors) + r.línies.length;
        if (r.ok) {
            console.log('\n✅ tot verd.');
            process.exit(0);
        }
        if (clau === darrera) {
            console.log('\n(encara en marxa; es torna a mirar…)');
        } else {
            console.log('\n(hi ha coses a esperar)');
        }
        darrera = clau;
        /* Es torna a mirar d'aquí a 45 segons. */
        await new Promise((res) => setTimeout(res, 45000));
    }
    console.error('\n❌ s\'ha esgotat el temps d\'espera.');
    process.exit(1);
}

const r = await unaVolta();
if (!r.ok) {
    console.error(`\n❌ ${r.errors.length} workflow(s) amb problema: ${r.errors.join(', ')}`);
    process.exit(1);
}
console.log('\n✅ tots els workflows del commit són verds.');
