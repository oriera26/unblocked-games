#!/usr/bin/env node
/**
 * release-notes.mjs · el text de canvis d'una release.
 *
 * Es resumeixen els commits fets des de l'última versió publicada
 * (l'anterior a la que es crea ara) fins al commit actual. Així el text
 * és el mateix si la release la fa un push o un llançament manual, i
 * en el cas del push també hi ha els commits que no havien fet cap
 * release perquè eren només documentació.
 *
 * El format és el mateix que feia el workflow a mà:
 *
 *   ### Títol del commit
 *
 *   Descripció del commit (la resta del missatge).
 *
 * Sortida: el text pel stdout. El workflow l'envolga a `$GITHUB_OUTPUT`.
 */
import { execFileSync } from 'node:child_process';

/** La versió que es crea ara (per no-la comptar com a versió anterior). */
const versioActual = process.argv[2] || '';

/**
 * L'última versió publicada que no és la que es crea ara.
 * @returns {string}
 */
function versioAnterior() {
    let tags = '';
    try {
        tags = execFileSync(
            'git',
            ['tag', '-l', 'v[0-9]*.[0-9]*.[0-9]*', '--sort=-v:refname'],
            { encoding: 'utf8' }
        );
    } catch {
        return '';
    }
    const llista = tags.split('\n').map((t) => t.trim()).filter(Boolean);
    return llista.find((t) => t !== versioActual) || '';
}

/**
 * Els commits del rang, amb el títol i el cos separats per un
 * caràcter de control que no pot aparèixer en un missatge.
 * @returns {Array<{titol: string, cos: string}>}
 */
function commits() {
    const anterior = versioAnterior();
    const args = ['log'];
    if (anterior) args.push(`${anterior}..HEAD`);
    args.push('--pretty=format:%s%x1f%b%x1e');

    let text = '';
    try {
        text = execFileSync('git', args, {
            encoding: 'utf8',
            maxBuffer: 64 * 1024 * 1024
        });
    } catch {
        return [];
    }

    return text
        .split('\x1e')
        .map((bloc) => bloc.trim())
        .filter(Boolean)
        .map((bloc) => {
            const [titol, ...rest] = bloc.split('\x1f');
            return { titol: titol.trim(), cos: rest.join('\x1f').trim() };
        });
}

const llista = commits();

if (!llista.length) {
    console.log('(Cap commit nou respecte de la versió anterior.)');
    process.exit(0);
}

console.log(
    llista
        .map((c) => `### ${c.titol}\n\n${c.cos || '(sense descripció)'}`)
        .join('\n\n')
);
